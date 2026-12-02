"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { useQueryParam } from "@/lib/useQuery";
import { localTitle, type Part } from "@/lib/practice";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PracticeQuestions } from "@/components/PracticeQuestions";
import { TestBar, TestUnavailable, useAttempt, useTest } from "@/components/PracticeTest";

type Test = { code: string; title: Record<string, string>; minutes: number; parts: Part[] };

function ReadingTest({ test, part }: { test: Test; part: number | null }) {
  const parts = part ? [test.parts[part - 1]] : test.parts;
  const [active, setActive] = useState(0);
  const [tab, setTab] = useState<"text" | "questions">("text");
  const { answers, setAnswer, unanswered, submit, submitting } = useAttempt("reading", test.code, part, parts);
  const total = (part ? (parts[0].minutes ?? 20) : test.minutes) * 60;
  const [left, setLeft] = useState(total);
  const questionsRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left === 0) {
      window.alert(t("practice.timeUp"));
      void submit(true);
    }
  }, [left, submit]);

  const p = parts[active];
  function switchPart(i: number) {
    setActive(i);
    textRef.current?.scrollTo({ top: 0 });
    questionsRef.current?.scrollTo({ top: 0 });
  }

  return (
    <Container as="main" className="space-y-4 py-4">
      <TestBar
        title={part ? `${localTitle(test.title)} · ${p.title}` : localTitle(test.title)}
        tabs={parts.map((x) => x.title)}
        active={active}
        onTab={switchPart}
        left={left}
        unanswered={unanswered}
        onSubmit={() => submit()}
        submitting={submitting}
      />
      {/* Телефон: текст и вопросы по вкладкам; ноутбук — рядом, каждый со своей прокруткой */}
      <div className="flex gap-1.5 lg:hidden">
        {(["text", "questions"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`btn btn-sm flex-1 ${tab === k ? "btn-primary" : "btn-secondary"}`}>
            {t(k === "text" ? "practice.tabText" : "practice.tabQuestions")}
          </button>
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-2 lg:gap-5">
        <article
          ref={textRef}
          className={`card p-5 sm:p-7 lg:block lg:h-[calc(100dvh-12rem)] lg:overflow-y-auto ${tab === "text" ? "block" : "hidden"}`}
        >
          <p className="eyebrow">{p.title}</p>
          {p.passages?.map((ps, k) => (
            <section key={k} className={k > 0 ? "mt-10 border-t border-line pt-8" : ""}>
              <h1 className="font-display mt-1 text-2xl font-extrabold">{ps.title}</h1>
              {ps.intro && <p className="mt-2 text-sm text-ink-3">{ps.intro}</p>}
              <div className="mt-5 space-y-4 text-[15px] leading-relaxed">
                {ps.paragraphs.map((par, i) => (
                  <div key={i} className="flex gap-3">
                    {par.label && <span className="font-display w-5 shrink-0 font-extrabold text-brand">{par.label}</span>}
                    <div>
                      {par.heading && <p className="font-bold">{par.heading}</p>}
                      <p>{par.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </article>
        <div
          ref={questionsRef}
          className={`card p-5 sm:p-7 lg:block lg:h-[calc(100dvh-12rem)] lg:overflow-y-auto ${tab === "questions" ? "block" : "hidden"}`}
        >
          <PracticeQuestions groups={p.groups} answers={answers} onChange={setAnswer} />
          {active < parts.length - 1 && (
            <button onClick={() => switchPart(active + 1)} className="btn btn-secondary mt-8 w-full">
              {parts[active + 1].title}
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </Container>
  );
}

function Page() {
  const { code } = useParams<{ code: string }>();
  const partParam = useQueryParam("part");
  const test = useTest<Test>("reading", code);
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
  return <ReadingTest key={part ?? "full"} test={test} part={part} />;
}

export default function ReadingPage() {
  return (
    <RequireAuth>
      <Page />
    </RequireAuth>
  );
}
