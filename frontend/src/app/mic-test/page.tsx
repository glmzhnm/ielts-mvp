"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { Mic, Recording, type MicSupport, type RecordingResult } from "@/lib/recorder";
import { tgReady } from "@/lib/telegram";
import { apiUpload } from "@/lib/api";
import { LevelMeter } from "@/components/LevelMeter";
import { MicUnavailable } from "@/components/MicUnavailable";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { Container } from "@/components/Container";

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

  const busy = state === "recording" || state === "uploading";
  return (
    <Container as="main" className="space-y-6 py-8 sm:py-12">
      <PageHeader eyebrow={t("mic.eyebrow")} title={t("mic.title")} subtitle={t("mic.intro")} />

      {support !== "ok" && <MicUnavailable reason={support} />}

      <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="card rise flex flex-col items-center p-8 text-center sm:p-10" style={{ animationDelay: "0.05s" }}>
        {/* Большая кнопка-микрофон: кольцо пульсирует по громкости */}
        <div className="relative flex h-44 w-44 items-center justify-center">
          {state === "recording" && (
            <span
              className="absolute inset-3 rounded-full bg-mint/20 transition-transform duration-100"
              style={{ transform: `scale(${1 + level.level * 0.4})` }}
            />
          )}
          <button
            onClick={state === "recording" ? () => rec.current?.stop() : start}
            disabled={state === "uploading"}
            className={`relative flex h-32 w-32 items-center justify-center rounded-full text-white shadow-xl transition ${
              state === "recording" ? (level.speaking ? "bg-mint" : "bg-coral") : "gradient-brand hover:scale-105"
            }`}
            aria-label={state === "recording" ? t("mic.stop") : t("mic.start")}
          >
            <Icon name={state === "recording" ? "stop" : "mic"} className="h-12 w-12" />
          </button>
        </div>
        <p className="font-display mt-4 text-xl font-bold">
          {state === "recording"
            ? t("mic.recording", { sec: Math.floor(elapsed) })
            : state === "uploading"
              ? t("mic.uploading")
              : state === "done"
                ? t("mic.again")
                : t("mic.start")}
        </p>
        <p className="mt-1 text-sm text-ink-3">{busy ? t("mic.speakHint") : t("mic.tapHint")}</p>
        {state === "recording" && (
          <div className="mt-6 w-full">
            <LevelMeter level={level.level} speaking={level.speaking} />
          </div>
        )}
      </section>

      <div className="space-y-6">
      {error && <p className="notice notice-error">{error}</p>}

      {!info && (
        <section className="card rise p-6 sm:p-8" style={{ animationDelay: "0.1s" }}>
          <p className="eyebrow">{t("mic.checklistTitle")}</p>
          <ul className="mt-4 space-y-3 text-sm text-ink-2">
            {[t("mic.check1"), t("mic.check2"), t("mic.check3")].map((x) => (
              <li key={x} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-mint-soft text-mint">
                  <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} />
                </span>
                {x}
              </li>
            ))}
          </ul>
        </section>
      )}

      {info && result && (
        <section className="card rise overflow-hidden p-0">
          <div className="flex items-center gap-3 border-b border-line bg-mint-soft px-6 py-4 text-mint">
            <Icon name="check" className="h-5 w-5" strokeWidth={2.4} />
            <p className="font-semibold">{t("mic.uploaded")}</p>
          </div>
          <div className="space-y-4 p-6">
            <audio className="w-full" controls src={playbackUrl} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {(
                [
                  [t("mic.lblSize"), `${Math.round(info.size_bytes / 1024)} KB`],
                  [t("mic.lblFormat"), info.content_type],
                  [t("mic.lblServer"), `${info.duration_sec ?? "—"} s`],
                  [t("mic.lblClient"), `${result.durationSec.toFixed(1)} s`],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-paper p-3">
                  <dt className="text-xs text-ink-3">{k}</dt>
                  <dd className="mt-0.5 truncate font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-ink-3">{t("mic.stoppedBy", { reason: t(`mic.reason.${result.stoppedBy}` as MessageKey) })}</p>
          </div>
        </section>
      )}
      </div>
      </div>
    </Container>
  );
}
