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
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <div className="card p-6 sm:p-8">
      <h1 className="text-2xl font-extrabold">{t("mic.title")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("mic.intro")}</p>

      {support !== "ok" && (
        <div className="mt-4">
          <MicUnavailable reason={support} />
        </div>
      )}

      {state === "recording" && (
        <div className="mt-6 space-y-3">
          <p className="font-display text-lg font-bold">{t("mic.recording", { sec: Math.floor(elapsed) })}</p>
          <LevelMeter level={level.level} speaking={level.speaking} />
          <button className="btn btn-secondary" onClick={() => rec.current?.stop()}>
            {t("mic.stop")}
          </button>
        </div>
      )}

      {state === "uploading" && <p className="mt-6 text-ink-2">{t("mic.uploading")}</p>}

      {(state === "idle" || state === "done") && (
        <button className="btn btn-primary mt-6 w-full" onClick={start}>
          {state === "done" ? t("mic.again") : t("mic.start")}
        </button>
      )}

      {error && <p className="notice notice-error mt-4">{error}</p>}

      {info && result && (
        <div className="notice notice-ok mt-6 space-y-1">
          <p className="font-medium">{t("mic.uploaded")}</p>
          <p>{t("mic.size", { kb: Math.round(info.size_bytes / 1024) })}</p>
          <p>{t("mic.format", { type: info.content_type })}</p>
          <p>{t("mic.durationServer", { sec: info.duration_sec ?? "—" })}</p>
          <p>{t("mic.durationClient", { sec: result.durationSec.toFixed(1) })}</p>
          <p>{t("mic.stoppedBy", { reason: t(`mic.reason.${result.stoppedBy}` as MessageKey) })}</p>
          <audio className="mt-2 w-full" controls src={playbackUrl} />
        </div>
      )}
      </div>
    </main>
  );
}
