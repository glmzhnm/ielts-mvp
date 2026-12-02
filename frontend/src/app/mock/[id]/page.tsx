"use client";

// Экран экзамена. Логика: шаг с бэкенда -> экзаменатор говорит -> (Part 2: подготовка) -> запись ответа
// (VAD или «Закончил») -> загрузка -> следующий шаг. Текст вопросов не показываем — как на реальном экзамене.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { api, apiUpload, ApiError } from "@/lib/api";
import { Mic, Recording, type MicSupport, type RecordingResult } from "@/lib/recorder";
import { Speaker, type SpeechItem } from "@/lib/speaker";
import { LevelMeter } from "@/components/LevelMeter";
import { MicUnavailable } from "@/components/MicUnavailable";
import { RequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { StateCard, Wave } from "@/components/ui";
import { Container } from "@/components/Container";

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
  const router = useRouter();
  // Мок проверяем заранее: неверная/чужая ссылка — «не нашлось», законченный — сразу к отчёту
  const [access, setAccess] = useState<"loading" | "ok" | "missing" | "error">("loading");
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

  useEffect(() => {
    api<{ status: string }>(`/api/mocks/${id}/report`)
      .then((r) => (r.status === "in_progress" ? setAccess("ok") : router.replace(`/report/${id}`)))
      .catch((e) => setAccess(e instanceof ApiError && e.status === 404 ? "missing" : "error"));
  }, [id, router]);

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
    try {
      const s = await api<StateResp>(`/api/mocks/${id}/state`);
      void runStep(s.step);
    } catch {
      mic.current.close();
      setAccess("error");
    }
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
  const rules: [Parameters<typeof Icon>[0]["name"], string][] = [
    ["clock", t("exam.rules1")],
    ["headphones", t("exam.rules2")],
    ["mic", t("exam.rules3")],
    ["repeat", t("exam.rules4")],
  ];

  // На lg карточка Part 2 слева, экзаменатор/запись справа; остальные шаги — по центру
  const cueVisible = p?.type === "cue_card" && ["prep", "answer", "examiner"].includes(phase);

  if (access === "missing" || access === "error")
    return (
      <StateCard kind={access} onRetry={access === "error" ? () => window.location.reload() : undefined}>
        <Link href="/dashboard" className="btn btn-secondary">{t("exam.toDashboard")}</Link>
      </StateCard>
    );

  return (
    <Container as="main" className="flex flex-1 flex-col py-6">
      {/* Шаги экзамена: Part 1 · Part 2 · Part 3 */}
      {p && (
        <div className="rise">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((n) => {
              const done = n < p.part;
              const cur = n === p.part;
              return (
                <div key={n} className="flex flex-1 items-center gap-2">
                  <span
                    className={`font-display flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold transition ${
                      cur ? "bg-brand text-white shadow-md" : done ? "bg-mint-soft text-mint" : "bg-surface text-ink-3 ring-1 ring-line"
                    }`}
                  >
                    {done && <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.8} />}
                    {t("exam.part", { n })}
                  </span>
                  {n < 3 && (
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                      <span
                        className="block h-full rounded-full bg-brand transition-[width] duration-500"
                        style={{ width: done ? "100%" : cur ? `${(p.progress.index / p.progress.total) * 100}%` : "0%" }}
                      />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-ink-3">
            {t("exam.progress", { part: p.part, index: p.progress.index, total: p.progress.total })}
          </p>
        </div>
      )}

      <div className={cueVisible ? "grid flex-1 items-center gap-6 lg:grid-cols-2 lg:gap-10" : `mx-auto flex w-full flex-1 flex-col ${phase === "ready" ? "max-w-4xl" : "max-w-2xl"}`}>
      {phase === "ready" && (
        <section className="card rise mt-2 overflow-hidden p-0">
          <div className="gradient-brand relative px-6 pb-8 pt-7 sm:px-8">
            <Wave className="pointer-events-none absolute bottom-0 right-4 h-20 opacity-25" bars={26} color="#fff" />
            <span className="glass flex h-12 w-12 items-center justify-center rounded-2xl">
              <Icon name="headphones" className="h-6 w-6" />
            </span>
            <h1 className="relative mt-5 text-2xl font-extrabold sm:text-3xl">{t("exam.title")}</h1>
            <div className="relative mt-4 flex flex-wrap gap-2 text-xs">
              {[1, 2, 3].map((n) => (
                <span key={n} className="chip glass">
                  {t("exam.part", { n })}
                </span>
              ))}
              <span className="chip glass">11–14 min</span>
            </div>
          </div>
          <ul className="grid gap-4 p-6 sm:p-8 md:grid-cols-2">
            {rules.map(([icon, r]) => (
              <li key={r} className="flex gap-4 text-sm leading-relaxed text-ink-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Icon name={icon} className="h-4.5 w-4.5" />
                </span>
                <span className="pt-1.5">{r}</span>
              </li>
            ))}
          </ul>
          <div className="px-6 pb-6 sm:px-8 sm:pb-8">
            <button onClick={start} disabled={access !== "ok"} className="btn btn-primary btn-lg w-full">
              <Icon name="mic" />
              {t("exam.start")}
            </button>
          </div>
        </section>
      )}

      {phase === "mic_error" && (
        <div className="mt-6">
          <MicUnavailable reason={micState} externalUrl={handoffUrl} />
        </div>
      )}

      {/* Карточка Part 2 видна во время подготовки и ответа — как на реальном экзамене */}
      {p?.type === "cue_card" && cueVisible && (
        <div className="card rise mt-6 overflow-hidden p-0 lg:mt-0">
          <div className="flex items-center gap-2 border-b border-line bg-sun-soft px-5 py-2.5">
            <Icon name="book" className="h-4 w-4 text-[#a26b00]" />
            <p className="eyebrow !text-[#a26b00]">{t("exam.cueTitle")}</p>
          </div>
          <div className="p-5">
            <p className="font-display text-xl font-bold leading-snug">{p.cue_card.title}</p>
            <p className="mt-3 text-sm font-semibold text-ink-3">{t("exam.cueYouShouldSay")}</p>
            <ul className="mt-2 space-y-2 text-sm">
              {p.cue_card.points.map((pt) => (
                <li key={pt} className="flex gap-2.5">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-sun" />
                  {pt}
                </li>
              ))}
            </ul>
            {/* Заметки остаются на экране и во время ответа — по ним рассказывают, как на реальном экзамене */}
            <textarea
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                notesRef.current = e.target.value;
              }}
              placeholder={t("exam.notes")}
              className="input mt-4 h-40 resize-none bg-[repeating-linear-gradient(transparent,transparent_27px,var(--line)_28px)] leading-7"
            />
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10">
        {phase === "examiner" && <Examiner label={t("exam.examinerSpeaking")} />}
        {phase === "thinking" && <Thinking label={t("exam.thinking")} />}

        {phase === "prep" && p?.type === "cue_card" && (
          <div className="rise w-full space-y-5">
            <div className="flex items-center justify-center gap-5">
              <Ring value={prepLeft / (p.rec.prep_sec ?? 60)} color="var(--sun)" size={104}>
                <span className="font-display text-2xl font-extrabold tabular-nums">{fmt(prepLeft)}</span>
              </Ring>
              <div>
                <p className="font-display text-lg font-bold">{t("exam.prepTitle")}</p>
                <p className="text-sm text-ink-3">{t("exam.prepHint")}</p>
              </div>
            </div>
            <button onClick={() => prepSkip.current?.()} className="btn btn-secondary w-full">
              <Icon name="mic" className="h-4 w-4" />
              {t("exam.startSpeakingNow")}
            </button>
          </div>
        )}

        {phase === "answer" && p && (
          <div className="rise w-full space-y-7 text-center">
            {/* Кольцо = сколько времени ответа прошло из лимита; микрофон «дышит» в такт голосу */}
            <div className="relative mx-auto w-fit">
              <Ring value={Math.min(1, elapsed / p.rec.max_sec)} color={level.speaking ? "var(--mint)" : "var(--brand)"} size={176} stroke={8}>
                <span
                  className="absolute rounded-full bg-mint/15 transition-transform duration-100"
                  style={{ inset: 22, transform: `scale(${1 + level.level * 0.35})` }}
                />
                <span
                  className={`relative flex h-24 w-24 items-center justify-center rounded-full text-white shadow-xl transition-colors ${
                    level.speaking ? "bg-mint" : "bg-brand"
                  }`}
                >
                  <Icon name="mic" className="h-10 w-10" />
                </span>
              </Ring>
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-2">{level.speaking ? t("exam.listening") : t("exam.quiet")}</p>
              <p className="font-display mt-1 text-4xl font-extrabold tabular-nums">
                {fmt(elapsed)} <span className="text-lg text-ink-3">/ {fmt(p.rec.max_sec)}</span>
              </p>
            </div>
            <LevelMeter level={level.level} speaking={level.speaking} />
            <div className="flex gap-3">
              {canRepeat && (
                <button onClick={repeatQuestion} className="btn btn-secondary flex-1 py-3.5">
                  <Icon name="repeat" className="h-4 w-4" />
                  {t("exam.repeat")}
                </button>
              )}
              <button onClick={() => rec.current?.stop()} className="btn btn-primary flex-1 py-3.5">
                <Icon name="check" className="h-5 w-5" strokeWidth={2.4} />
                {t("exam.done")}
              </button>
            </div>
          </div>
        )}

        {phase === "upload_error" && (
          <div className="card w-full space-y-4 p-6 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-coral-soft text-coral">
              <Icon name="alert" className="h-6 w-6" />
            </span>
            <p className="text-ink-2">{t("exam.uploadError")}</p>
            <button
              onClick={() => pending.current && submit(pending.current.step, pending.current.result)}
              className="btn btn-primary"
            >
              <Icon name="repeat" className="h-4 w-4" />
              {t("exam.retryUpload")}
            </button>
          </div>
        )}

        {phase === "done" && (
          <div className="card rise relative w-full overflow-hidden p-8 text-center sm:p-10">
            {/* Конфетти из точек бренда */}
            {[
              ["left-[12%] top-6 bg-sun", "h-3 w-3"],
              ["right-[14%] top-10 bg-brand", "h-2 w-2"],
              ["left-[22%] bottom-10 bg-mint", "h-2 w-2"],
              ["right-[20%] bottom-8 bg-violet", "h-3 w-3"],
              ["left-1/2 top-4 bg-coral", "h-2 w-2"],
            ].map(([pos, sz]) => (
              <span key={pos} className={`float absolute rounded-full ${pos} ${sz}`} />
            ))}
            <span className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-mint text-white shadow-lg">
              <Icon name="check" className="h-10 w-10" strokeWidth={2.6} />
            </span>
            <h2 className="mt-6 text-3xl font-extrabold">{t("exam.finishedTitle")}</h2>
            <p className="mx-auto mt-2 max-w-sm text-ink-2">{t("exam.finishedText")}</p>
            <Link href={`/report/${id}`} className="btn btn-primary btn-lg mt-7">
              {t("exam.toReport")}
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
          </div>
        )}
      </div>
      </div>
    </Container>
  );
}

/** Круговой индикатор (0–1) с содержимым по центру. */
function Ring({ value, color, size, stroke = 7, children }: { value: number; color: string; size: number; stroke?: number; children: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * Math.max(0, Math.min(1, value))} ${c}`}
          className="transition-[stroke-dasharray] duration-300"
        />
      </svg>
      {children}
    </div>
  );
}

/** Экзаменатор говорит: аватар с расходящимися кругами и волной. */
function Examiner({ label }: { label: string }) {
  return (
    <div className="rise flex flex-col items-center gap-6">
      <div className="relative flex h-40 w-40 items-center justify-center">
        <span className="ripple absolute inset-4 rounded-full bg-brand/25" />
        <span className="ripple ripple-delay absolute inset-4 rounded-full bg-brand/25" />
        <span className="gradient-brand relative flex h-32 w-32 items-center justify-center rounded-full shadow-[0_20px_40px_-15px_rgb(54_81_212/0.8)]">
          <Wave className="h-12" bars={9} color="#fff" />
        </span>
      </div>
      <p className="font-display text-lg font-bold text-ink-2">{label}</p>
    </div>
  );
}

/** Нейтральная пауза между вопросами. */
function Thinking({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex h-32 w-32 items-center justify-center gap-2 rounded-full bg-surface shadow-sm ring-1 ring-line">
        {[0, 1, 2].map((i) => (
          <span key={i} className="dot h-3 w-3 rounded-full bg-brand" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </div>
      <p className="font-display text-lg font-bold text-ink-3">{label}</p>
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
