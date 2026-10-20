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
import { Icon } from "@/components/Icon";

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
  const rules = [t("exam.rules1"), t("exam.rules2"), t("exam.rules3"), t("exam.rules4")];

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6 sm:px-6">
      {/* Прогресс по частям экзамена */}
      {p && (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-500"
                  style={{ width: n < p.part ? "100%" : n === p.part ? `${(p.progress.index / p.progress.total) * 100}%` : "0%" }}
                />
              </div>
            ))}
          </div>
          <p className="text-center text-xs font-medium text-ink-3">
            {t("exam.progress", { part: p.part, index: p.progress.index, total: p.progress.total })}
          </p>
        </div>
      )}

      {phase === "ready" && (
        <section className="card mt-4 p-6 sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Icon name="headphones" className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold">{t("exam.title")}</h1>
          <ol className="mt-5 space-y-3">
            {rules.map((r, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed text-ink-2">
                <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paper text-xs font-extrabold text-ink">
                  {i + 1}
                </span>
                {r}
              </li>
            ))}
          </ol>
          <button onClick={start} className="btn btn-primary btn-lg mt-7 w-full">
            <Icon name="mic" />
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
        <div className="card mt-6 border-l-4 border-l-sun p-5">
          <p className="eyebrow">{t("exam.cueTitle")}</p>
          <p className="mt-2 text-lg font-bold leading-snug">{p.cue_card.title}</p>
          <p className="mt-3 text-sm text-ink-3">{t("exam.cueYouShouldSay")}</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {p.cue_card.points.map((pt) => (
              <li key={pt} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sun" />
                {pt}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10">
        {phase === "examiner" && <Examiner label={t("exam.examinerSpeaking")} />}
        {phase === "thinking" && <Thinking label={t("exam.thinking")} />}

        {phase === "prep" && p?.type === "cue_card" && (
          <div className="w-full space-y-4">
            <div className="text-center">
              <p className="eyebrow">{t("exam.prepTitle")}</p>
              <p className="font-display mt-1 text-5xl font-extrabold tabular-nums">{fmt(prepLeft)}</p>
            </div>
            <textarea
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                notesRef.current = e.target.value;
              }}
              placeholder={t("exam.notes")}
              className="input h-36 resize-none bg-[repeating-linear-gradient(transparent,transparent_27px,var(--line)_28px)] leading-7"
            />
            <button onClick={() => prepSkip.current?.()} className="btn btn-secondary w-full">
              {t("exam.startSpeakingNow")}
            </button>
          </div>
        )}

        {phase === "answer" && p && (
          <div className="w-full space-y-6 text-center">
            {/* Кнопка-микрофон «дышит» в такт голосу */}
            <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
              <span
                className="absolute inset-0 rounded-full bg-mint/20 transition-transform duration-100"
                style={{ transform: `scale(${1 + level.level * 0.6})` }}
              />
              <span className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg ${level.speaking ? "bg-mint" : "bg-ink-2"}`}>
                <Icon name="mic" className="h-8 w-8" />
              </span>
            </div>
            <div>
              <p className="text-sm font-medium text-ink-2">{level.speaking ? t("exam.listening") : t("exam.yourAnswer")}</p>
              <p className="font-display mt-1 text-4xl font-extrabold tabular-nums">{fmt(elapsed)}</p>
            </div>
            <LevelMeter level={level.level} speaking={level.speaking} />
            <div className="flex gap-3">
              {canRepeat && (
                <button onClick={repeatQuestion} className="btn btn-secondary flex-1">
                  <Icon name="repeat" className="h-4 w-4" />
                  {t("exam.repeat")}
                </button>
              )}
              <button onClick={() => rec.current?.stop()} className="btn btn-primary flex-1">
                <Icon name="check" className="h-4 w-4" strokeWidth={2.4} />
                {t("exam.done")}
              </button>
            </div>
          </div>
        )}

        {phase === "upload_error" && (
          <div className="w-full space-y-3 text-center">
            <p className="notice notice-error">{t("exam.uploadError")}</p>
            <button
              onClick={() => pending.current && submit(pending.current.step, pending.current.result)}
              className="btn btn-primary"
            >
              {t("exam.retryUpload")}
            </button>
          </div>
        )}

        {phase === "done" && (
          <div className="card w-full space-y-4 p-8 text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mint-soft text-mint">
              <Icon name="check" className="h-8 w-8" strokeWidth={2.4} />
            </span>
            <h2 className="text-2xl font-extrabold">{t("exam.finishedTitle")}</h2>
            <p className="text-sm text-ink-2">{t("exam.finishedText")}</p>
            <Link href={`/report/${id}`} className="btn btn-primary btn-lg">
              {t("exam.toReport")}
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

/** Экзаменатор говорит: аватар с расходящимися кругами. */
function Examiner({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative flex h-28 w-28 items-center justify-center">
        <span className="ripple absolute inset-0 rounded-full bg-brand/30" />
        <span className="ripple ripple-delay absolute inset-0 rounded-full bg-brand/30" />
        <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-brand text-white shadow-lg">
          <Icon name="headphones" className="h-10 w-10" />
        </span>
      </div>
      <p className="text-sm font-medium text-ink-2">{label}</p>
    </div>
  );
}

/** Нейтральная пауза между вопросами. */
function Thinking({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex h-24 w-24 items-center justify-center gap-1.5 rounded-full bg-surface shadow-sm ring-1 ring-line">
        {[0, 1, 2].map((i) => (
          <span key={i} className="dot h-2.5 w-2.5 rounded-full bg-brand" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </div>
      <p className="text-sm font-medium text-ink-3">{label}</p>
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
