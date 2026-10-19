"use client";

// Экран экзамена. Логика: шаг с бэкенда -> экзаменатор говорит -> (Part 2: подготовка) -> запись ответа
// (VAD или «Закончил») -> загрузка -> следующий шаг. Текст вопросов не показываем — как на реальном экзамене.

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { api, apiUpload } from "@/lib/api";
import { Mic, Recording, type MicSupport, type RecordingResult } from "@/lib/recorder";
import { Speaker, type SpeechItem } from "@/lib/speaker";
import { LevelMeter } from "@/components/LevelMeter";
import { MicUnavailable } from "@/components/MicUnavailable";
import { RequireAuth } from "@/components/RequireAuth";

type Rec = { max_sec: number; silence_sec: number; no_speech_sec: number; prep_sec?: number };
type Progress = { index: number; total: number };
type Step =
  | { type: "question"; part: number; order: number; speech: SpeechItem[]; rec: Rec; progress: Progress }
  | {
      type: "cue_card";
      part: number;
      order: number;
      speech: SpeechItem[];
      start_speech: SpeechItem[];
      cue_card: { title: string; points: string[] };
      rec: Rec;
      progress: Progress;
    }
  | { type: "done"; speech: SpeechItem[] };
type StateResp = { session_id: string; status: string; step: Step };
type AnswerStep = Exclude<Step, { type: "done" }>;

type Phase = "ready" | "examiner" | "prep" | "answer" | "thinking" | "upload_error" | "mic_error" | "done";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Exam({ id }: { id: string }) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [step, setStep] = useState<Step | null>(null);
  const [micState, setMicState] = useState<MicSupport>("ok");
  const [handoffUrl, setHandoffUrl] = useState<string>();
  const [level, setLevel] = useState({ level: 0, speaking: false });
  const [elapsed, setElapsed] = useState(0);
  const [prepLeft, setPrepLeft] = useState(0);
  const [notes, setNotes] = useState("");
  const [canRepeat, setCanRepeat] = useState(false);

  const mic = useRef(new Mic());
  const speaker = useRef(new Speaker());
  const rec = useRef<Recording | null>(null);
  const alive = useRef(true);
  const repeatUsed = useRef(false);
  const repeatRequested = useRef(false);
  const prepSkip = useRef<(() => void) | null>(null);
  const notesRef = useRef("");
  const pending = useRef<{ step: AnswerStep; result: RecordingResult } | null>(null);

  // Предупреждение при попытке закрыть вкладку посреди экзамена
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (phase !== "ready" && phase !== "done") {
        e.preventDefault();
        e.returnValue = t("exam.leaveWarning");
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [phase]);

  useEffect(() => {
    const m = mic.current;
    const sp = speaker.current;
    alive.current = true; // StrictMode в dev делает mount -> cleanup -> mount, восстанавливаем флаг
    return () => {
      alive.current = false;
      rec.current?.cancel();
      sp.stop();
      m.close();
    };
  }, []);

  // Таймер ответа
  useEffect(() => {
    if (phase !== "answer") return;
    const iv = setInterval(() => setElapsed(rec.current?.elapsedSec ?? 0), 250);
    return () => clearInterval(iv);
  }, [phase]);

  async function start() {
    speaker.current.unlock(); // строго внутри клика — иначе iOS не даст играть звук
    const support = await mic.current.open();
    setMicState(support);
    if (support !== "ok") {
      setPhase("mic_error");
      // Ссылка, которая перенесёт вход во внешний браузер и вернёт сюда же
      api<{ url: string }>("/api/auth/handoff", { body: { next: `/mock/${id}` } })
        .then((r) => setHandoffUrl(r.url))
        .catch(() => {});
      return;
    }
    const s = await api<StateResp>(`/api/mocks/${id}/state`);
    void runStep(s.step);
  }

  async function runStep(st: Step) {
    if (!alive.current) return;
    setStep(st);
    if (st.type === "done") {
      setPhase("examiner");
      await speaker.current.playAll(st.speech);
      mic.current.close();
      setPhase("done");
      return;
    }
    repeatUsed.current = false;
    setCanRepeat(false);
    setPhase("examiner");
    await speaker.current.playAll(st.speech);
    if (st.type === "cue_card") {
      await prepCountdown(st.rec.prep_sec ?? 60);
      setPhase("examiner");
      await speaker.current.playAll(st.start_speech);
    }
    const result = await recordAnswer(st);
    if (result) await submit(st, result);
  }

  function prepCountdown(sec: number): Promise<void> {
    setPhase("prep");
    setPrepLeft(sec);
    return new Promise((resolve) => {
      const endAt = Date.now() + sec * 1000;
      const iv = setInterval(() => {
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        setPrepLeft(left);
        if (left <= 0) finish();
      }, 250);
      const finish = () => {
        clearInterval(iv);
        prepSkip.current = null;
        resolve();
      };
      prepSkip.current = finish;
    });
  }

  /** Запись ответа. Если нажали «Повторить вопрос» — запись выбрасывается, вопрос звучит ещё раз. */
  async function recordAnswer(st: AnswerStep): Promise<RecordingResult | null> {
    while (alive.current) {
      setElapsed(0);
      const r = new Recording(mic.current, {
        maxMs: st.rec.max_sec * 1000,
        silenceMs: st.rec.silence_sec * 1000,
        noSpeechMs: st.rec.no_speech_sec * 1000,
        onLevel: (l, speaking) => setLevel({ level: l, speaking }),
      });
      rec.current = r;
      setCanRepeat(!repeatUsed.current && st.type === "question");
      setPhase("answer");
      try {
        return await r.done;
      } catch {
        if (!repeatRequested.current) return null; // размонтировали страницу
        repeatRequested.current = false;
        setPhase("examiner");
        await speaker.current.play(st.speech[st.speech.length - 1]); // вопрос — последний элемент
      }
    }
    return null;
  }

  function repeatQuestion() {
    if (repeatUsed.current) return;
    repeatUsed.current = true;
    repeatRequested.current = true;
    setCanRepeat(false);
    rec.current?.cancel();
  }

  async function submit(st: AnswerStep, result: RecordingResult) {
    pending.current = { step: st, result };
    setPhase("thinking"); // нейтральная пауза — в Part 3 в это время генерируется follow-up
    const form = new FormData();
    form.append("part", String(st.part));
    form.append("order", String(st.order));
    form.append("client_duration", result.durationSec.toFixed(2));
    form.append("repeat_used", String(repeatUsed.current));
    if (st.type === "cue_card") form.append("notes", notesRef.current);
    form.append("file", result.blob, "answer");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const resp = await apiUpload<StateResp>(`/api/mocks/${id}/answers`, form);
        pending.current = null;
        return runStep(resp.step);
      } catch {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    setPhase("upload_error");
  }

  const p = step && step.type !== "done" ? step : null;

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col p-6">
      {p && (
        <p className="text-center text-xs uppercase tracking-wider text-stone-400">
          {t("exam.progress", { part: p.part, index: p.progress.index, total: p.progress.total })}
        </p>
      )}

      {phase === "ready" && (
        <section className="mt-6 space-y-4">
          <h1 className="text-xl font-semibold">{t("exam.title")}</h1>
          <ul className="list-disc space-y-2 pl-5 text-sm text-stone-700">
            <li>{t("exam.rules1")}</li>
            <li>{t("exam.rules2")}</li>
            <li>{t("exam.rules3")}</li>
            <li>{t("exam.rules4")}</li>
          </ul>
          <button onClick={start} className="w-full rounded-md bg-stone-900 px-4 py-3 text-white">
            {t("exam.start")}
          </button>
        </section>
      )}

      {phase === "mic_error" && (
        <div className="mt-6">
          <MicUnavailable reason={micState} externalUrl={handoffUrl} />
        </div>
      )}

      {/* Карточка Part 2 видна во время подготовки и ответа — как на реальном экзамене */}
      {p?.type === "cue_card" && ["prep", "answer", "examiner"].includes(phase) && (
        <div className="mt-6 rounded-lg border border-stone-300 bg-white p-5">
          <p className="font-medium">{p.cue_card.title}</p>
          <p className="mt-3 text-sm text-stone-500">{t("exam.cueYouShouldSay")}</p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {p.cue_card.points.map((pt) => (
              <li key={pt}>{pt}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8">
        {phase === "examiner" && <Pulse label={t("exam.examinerSpeaking")} />}
        {phase === "thinking" && <Pulse label={t("exam.thinking")} muted />}

        {phase === "prep" && p?.type === "cue_card" && (
          <div className="w-full space-y-3">
            <p className="text-center text-sm font-medium">
              {t("exam.prepTitle")} · {t("exam.prepLeft", { sec: prepLeft })}
            </p>
            <textarea
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                notesRef.current = e.target.value;
              }}
              placeholder={t("exam.notes")}
              className="h-32 w-full rounded-md border border-stone-300 p-3 text-sm"
            />
            <button onClick={() => prepSkip.current?.()} className="w-full rounded-md border border-stone-400 px-4 py-2 text-sm">
              {t("exam.startSpeakingNow")}
            </button>
          </div>
        )}

        {phase === "answer" && p && (
          <div className="w-full space-y-4 text-center">
            <p className="text-sm text-stone-500">{t("exam.yourAnswer")}</p>
            <p className="font-mono text-3xl tabular-nums">{fmt(elapsed)}</p>
            <LevelMeter level={level.level} speaking={level.speaking} />
            <div className="flex gap-3">
              {canRepeat && (
                <button onClick={repeatQuestion} className="flex-1 rounded-md border border-stone-400 px-4 py-3 text-sm">
                  {t("exam.repeat")}
                </button>
              )}
              <button onClick={() => rec.current?.stop()} className="flex-1 rounded-md bg-stone-900 px-4 py-3 text-white">
                {t("exam.done")}
              </button>
            </div>
          </div>
        )}

        {phase === "upload_error" && (
          <div className="space-y-3 text-center">
            <p className="text-red-600">{t("exam.uploadError")}</p>
            <button
              onClick={() => pending.current && submit(pending.current.step, pending.current.result)}
              className="rounded-md bg-stone-900 px-4 py-2 text-white"
            >
              {t("exam.retryUpload")}
            </button>
          </div>
        )}

        {phase === "done" && (
          <div className="space-y-4 text-center">
            <h2 className="text-xl font-semibold">{t("exam.finishedTitle")}</h2>
            <p className="text-sm text-stone-600">{t("exam.finishedText")}</p>
            <Link href={`/report/${id}`} className="inline-block rounded-md bg-stone-900 px-5 py-3 text-white">
              {t("exam.toReport")}
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

function Pulse({ label, muted = false }: { label: string; muted?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <span className={`h-16 w-16 animate-pulse rounded-full ${muted ? "bg-stone-300" : "bg-stone-800"}`} />
      <p className="text-sm text-stone-600">{label}</p>
    </div>
  );
}

export default function MockPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth consent>
      <Exam id={id} />
    </RequireAuth>
  );
}
