"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { Mic, Recording, type MicSupport, type RecordingResult } from "@/lib/recorder";
import { tgReady } from "@/lib/telegram";
import { apiUpload } from "@/lib/api";
import { LevelMeter } from "@/components/LevelMeter";
import { MicUnavailable } from "@/components/MicUnavailable";

type UploadInfo = {
  size_bytes: number;
  content_type: string;
  duration_sec: number | null;
  client_duration_sec: number | null;
};

export default function MicTestPage() {
  const mic = useRef<Mic | null>(null);
  const rec = useRef<Recording | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "uploading" | "done">("idle");
  const [support, setSupport] = useState<MicSupport>("ok");
  const [level, setLevel] = useState({ level: 0, speaking: false });
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<RecordingResult | null>(null);
  const [info, setInfo] = useState<UploadInfo | null>(null);
  const [error, setError] = useState("");

  const playbackUrl = useMemo(() => (result ? URL.createObjectURL(result.blob) : ""), [result]);

  useEffect(() => {
    tgReady();
    return () => mic.current?.close();
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => setElapsed(rec.current?.elapsedSec ?? 0), 200);
    return () => clearInterval(id);
  }, [state]);

  async function start() {
    setError("");
    setInfo(null);
    setResult(null);
    if (!mic.current) {
      const m = new Mic();
      const s = await m.open();
      setSupport(s);
      if (s !== "ok") return;
      mic.current = m;
    }
    const r = new Recording(mic.current, {
      maxMs: 60_000,
      silenceMs: 2500,
      noSpeechMs: 10_000,
      onLevel: (l, speaking) => setLevel({ level: l, speaking }),
    });
    rec.current = r;
    setState("recording");
    const res = await r.done;
    setResult(res);
    setState("uploading");
    try {
      const form = new FormData();
      form.append("file", res.blob, "answer");
      form.append("client_duration", res.durationSec.toFixed(2));
      setInfo(await apiUpload<UploadInfo>("/api/mic-test/upload", form));
    } catch {
      setError(t("mic.uploadFailed"));
    }
    setState("done");
  }

  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-xl font-semibold">{t("mic.title")}</h1>
      <p className="mt-2 text-sm text-stone-600">{t("mic.intro")}</p>

      {support !== "ok" && (
        <div className="mt-4">
          <MicUnavailable reason={support} />
        </div>
      )}

      {state === "recording" && (
        <div className="mt-6 space-y-3">
          <p>{t("mic.recording", { sec: Math.floor(elapsed) })}</p>
          <LevelMeter level={level.level} speaking={level.speaking} />
          <button className="rounded-md border border-stone-400 px-4 py-2" onClick={() => rec.current?.stop()}>
            {t("mic.stop")}
          </button>
        </div>
      )}

      {state === "uploading" && <p className="mt-6">{t("mic.uploading")}</p>}

      {(state === "idle" || state === "done") && (
        <button className="mt-6 rounded-md bg-stone-900 px-5 py-3 text-white" onClick={start}>
          {state === "done" ? t("mic.again") : t("mic.start")}
        </button>
      )}

      {error && <p className="mt-4 text-red-600">{error}</p>}

      {info && result && (
        <div className="mt-6 space-y-1 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm">
          <p className="font-medium">{t("mic.uploaded")}</p>
          <p>{t("mic.size", { kb: Math.round(info.size_bytes / 1024) })}</p>
          <p>{t("mic.format", { type: info.content_type })}</p>
          <p>{t("mic.durationServer", { sec: info.duration_sec ?? "—" })}</p>
          <p>{t("mic.durationClient", { sec: result.durationSec.toFixed(1) })}</p>
          <p>{t("mic.stoppedBy", { reason: t(`mic.reason.${result.stoppedBy}` as MessageKey) })}</p>
          <audio className="mt-2 w-full" controls src={playbackUrl} />
        </div>
      )}
    </main>
  );
}
