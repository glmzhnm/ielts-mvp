"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { Speaker, type SpeechItem } from "@/lib/speaker";
import { useQueryParam } from "@/lib/useQuery";
import { localTitle, type Part } from "@/lib/practice";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { Wave } from "@/components/ui";
import { PracticeQuestions } from "@/components/PracticeQuestions";
import { TestBar, TestUnavailable, useAttempt, useTest } from "@/components/PracticeTest";

type Test = { code: string; title: Record<string, string>; minutes: number; parts: Part[] };
type Phase = "intro" | "prepare" | "playing" | "done";

// Как на экзамене: перед каждой частью — время прочитать вопросы, после записи — 2 минуты на проверку
const PREPARE_SEC = 30;
const CHECK_SEC = 120;

function ListeningTest({ test, part }: { test: Test; part: number | null }) {
  const parts = part ? [test.parts[part - 1]] : test.parts;
  const partNumber = (i: number) => (part ?? i + 1);
  const [phase, setPhase] = useState<Phase>("intro");
  const [active, setActive] = useState(0);
  const [line, setLine] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [deadline, setDeadline] = useState(0);
  const [error, setError] = useState(false);
  const { answers, setAnswer, unanswered, submit, submitting } = useAttempt("listening", test.code, part, parts);
  const speaker = useRef<Speaker | null>(null);
  const stopped = useRef(false);

  // Уход со страницы — звук прекращается
  useEffect(
    () => () => {
      stopped.current = true;
      speaker.current?.stop();
    },
    [],
  );

  const lineItem = (pi: number, i: number) =>
    api<SpeechItem>(`/api/practice/listening/${test.code}/parts/${partNumber(pi)}/lines/${i}`);

  async function play(pi: number) {
    setPhase("playing");
    const total = parts[pi].lines ?? 0;
    try {
      // Следующая реплика грузится, пока звучит текущая, — без пауз на загрузку
      let next = lineItem(pi, 0);
      for (let i = 0; i < total; i++) {
        if (stopped.current) return;
        const item = await next;
        if (i + 1 < total) next = lineItem(pi, i + 1);
        setLine(i);
        await speaker.current!.play(item);
      }
    } catch {
      setError(true);
      return;
    }
    if (stopped.current) return;
    if (pi + 1 < parts.length) {
      setActive(pi + 1);
      wait("prepare", PREPARE_SEC);
    } else {
      wait("done", CHECK_SEC);
    }
  }

  function wait(next: "prepare" | "done", sec: number) {
    setCountdown(sec);
    setDeadline(Date.now() + sec * 1000);
    setPhase(next);
  }

  function start() {
    // unlock() — синхронно по нажатию, иначе iOS не даст проиграть звук
    speaker.current = new Speaker();
    speaker.current.unlock();
    wait("prepare", PREPARE_SEC);
  }

  // Что делать, когда отсчёт кончился: перед частью — включить запись, после записи — сдать тест
  const onTimeUp = useRef<() => void>(() => {});
  useEffect(() => {
    onTimeUp.current = () => {
      if (phase === "prepare") void play(active);
      else if (phase === "done") void submit(true);
    };
  });
  useEffect(() => {
    if (phase !== "prepare" && phase !== "done") return;
    const id = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setCountdown(Math.max(0, left));
      if (left <= 0) {
        clearInterval(id);
        onTimeUp.current();
      }
    }, 500);
    return () => clearInterval(id);
  }, [phase, deadline]);

  const p = parts[active];
  const title = part ? `${localTitle(test.title)} · ${p.title}` : localTitle(test.title);

  if (phase === "intro") {
    return (
      <Container as="main" className="max-w-xl py-10">
        <section className="card rise flex flex-col items-center gap-4 p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-mint-soft text-mint">
            <Icon name="headphones" className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-extrabold">{title}</h1>
          <p className="leading-relaxed text-ink-2">{t("practice.listenIntro")}</p>
          <p className="text-sm font-semibold">{t("practice.headphones")}</p>
          <button onClick={start} className="btn btn-primary btn-lg w-full">
            <Icon name="play" />
            {t("practice.startListening")}
          </button>
        </section>
      </Container>
    );
  }

  return (
    <Container as="main" className="max-w-3xl space-y-4 py-4">
      <TestBar
        title={title}
        tabs={phase === "done" ? parts.map((x) => x.title) : []}
        active={active}
        onTab={setActive}
        left={phase === "done" ? countdown : null}
        unanswered={unanswered}
        onSubmit={() => submit()}
        submitting={submitting}
      />

      {/* Состояние записи */}
      <section className="card flex flex-wrap items-center gap-4 p-4">
        {error ? (
          <p className="notice notice-error w-full">{t("practice.audioError")}</p>
        ) : phase === "prepare" ? (
          <>
            <Icon name="clock" className="h-6 w-6 text-sun" />
            <p className="mr-auto font-semibold">{t("practice.readTime", { n: countdown })}</p>
            <button onClick={() => onTimeUp.current()} className="btn btn-secondary btn-sm">
              {t("practice.skip")}
            </button>
          </>
        ) : phase === "playing" ? (
          <>
            <Wave className="h-8 w-16 text-brand" bars={10} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t("practice.playing", { part: p.title })}</p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper">
                <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${((line + 1) / (p.lines || 1)) * 100}%` }} />
              </div>
            </div>
          </>
        ) : (
          <>
            <Icon name="check" className="h-6 w-6 text-mint" />
            <p className="font-semibold">{t("practice.audioDone")}</p>
          </>
        )}
      </section>

      <section className="card p-5 sm:p-7">
        <p className="eyebrow">{p.title}</p>
        {p.context && <p className="mt-1 text-sm italic text-ink-2">{p.context}</p>}
        <div className="mt-5">
          <PracticeQuestions groups={p.groups} answers={answers} onChange={setAnswer} />
        </div>
      </section>
    </Container>
  );
}

function Page() {
  const { code } = useParams<{ code: string }>();
  const partParam = useQueryParam("part");
  const test = useTest<Test>("listening", code);
  if (partParam === undefined || test === null) {
    return (
      <Container as="main" className="py-8">
        <div className="skeleton h-96" />
      </Container>
    );
  }
  if (test === "locked" || test === "missing" || test === "error") return <TestUnavailable reason={test} />;
  const n = Number(partParam);
  const part = n >= 1 && n <= test.parts.length ? n : null;
  return <ListeningTest key={part ?? "full"} test={test} part={part} />;
}

export default function ListeningPage() {
  return (
    <RequireAuth>
      <Page />
    </RequireAuth>
  );
}
