"use client";

// Общее для страниц Reading и Listening: шапка теста, загрузка теста, черновик ответов и сдача.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { clock, isAnswered, loadDraft, saveDraft, type Answers, type Part } from "@/lib/practice";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { StateCard } from "@/components/ui";

/** Шапка теста: части, таймер, «Сдать». Общая для Reading и Listening. */
export function TestBar({
  title,
  tabs,
  active,
  onTab,
  left,
  unanswered,
  onSubmit,
  submitting,
}: {
  title: string;
  tabs: string[];
  active: number;
  onTab: (i: number) => void;
  left: number | null;
  unanswered: number;
  onSubmit: () => void;
  submitting: boolean;
}) {
  return (
    <div className="sticky top-14 z-10 -mx-4 border-b border-line bg-paper/95 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto truncate font-display font-bold">{title}</p>
        {left != null && (
          <span className={`chip tabular-nums ${left < 300 ? "bg-coral-soft text-coral" : "bg-surface text-ink-2"}`}>
            <Icon name="clock" className="h-3.5 w-3.5" />
            {t("practice.timeLeft", { time: clock(left) })}
          </span>
        )}
        <button onClick={onSubmit} disabled={submitting} className="btn btn-primary btn-sm">
          {t("practice.submit")}
        </button>
      </div>
      {tabs.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto">
          {tabs.map((label, i) => (
            <button
              key={label}
              onClick={() => onTab(i)}
              className={`shrink-0 rounded-xl px-3 py-1 text-sm font-semibold ${i === active ? "bg-ink text-white" : "text-ink-2 hover:bg-surface"}`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto shrink-0 self-center text-xs text-ink-3">{t("practice.unanswered", { n: unanswered })}</span>
        </div>
      )}
    </div>
  );
}

/** Общая логика сдачи: черновик ответов, подсчёт пропусков, отправка и переход к разбору. */
export function useAttempt(kind: "reading" | "listening", code: string, part: number | null, parts: Part[]) {
  const router = useRouter();
  const draftKey = `practice:${kind}:${code}:${part ?? "full"}`;
  // Страницы теста рендерятся только в браузере (после загрузки теста), так что localStorage уже доступен
  const [answers, setAnswers] = useState<Answers>(() => loadDraft(draftKey));
  const [submitting, setSubmitting] = useState(false);
  const [startedAt] = useState(() => Date.now());

  const setAnswer = useCallback(
    (n: number, v: string | string[]) =>
      setAnswers((a) => {
        const next = { ...a, [String(n)]: v };
        saveDraft(draftKey, next);
        return next;
      }),
    [draftKey],
  );

  const unanswered = parts.flatMap((p) => p.groups.flatMap((g) => g.questions)).filter((q) => !isAnswered(answers, q)).length;

  const submit = useCallback(
    async (force = false) => {
      if (submitting) return;
      if (!force && unanswered > 0 && !window.confirm(t("practice.submitConfirm", { n: unanswered }))) return;
      setSubmitting(true);
      try {
        const r = await api<{ id: string }>(`/api/practice/${kind}/${code}/attempts`, {
          body: { part, answers, duration_sec: Math.round((Date.now() - startedAt) / 1000) },
        });
        saveDraft(draftKey, null);
        router.push(`/practice/review/${r.id}`);
      } catch {
        setSubmitting(false);
        window.alert(t("common.error"));
      }
    },
    [submitting, unanswered, kind, code, part, answers, draftKey, router, startedAt],
  );

  return { answers, setAnswer, unanswered, submit, submitting };
}

/** Загрузка теста: null — грузится, "locked" — нужен платный доступ, "missing" — нет такого, "error" — не загрузился. */
export function useTest<T>(kind: string, code: string) {
  const [test, setTest] = useState<T | null | "locked" | "missing" | "error">(null);
  useEffect(() => {
    api<T>(`/api/practice/${kind}/${code}`)
      .then(setTest)
      .catch((e) =>
        setTest(e instanceof ApiError && e.status === 402 ? "locked" : e instanceof ApiError && e.status === 404 ? "missing" : "error"),
      );
  }, [kind, code]);
  return test;
}

export function TestUnavailable({ reason }: { reason: "locked" | "missing" | "error" }) {
  const toList = (
    <Link href="/practice" className="btn btn-secondary">
      {t("practice.toList")}
    </Link>
  );
  if (reason !== "locked")
    return (
      <StateCard kind={reason} onRetry={reason === "error" ? () => window.location.reload() : undefined}>
        {toList}
      </StateCard>
    );
  return (
    <Container as="main" className="max-w-xl py-12 sm:py-16">
      <div className="card rise flex flex-col items-center gap-3 p-8 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sun-soft text-[#a26b00]">
          <Icon name="lock" className="h-7 w-7" />
        </span>
        <p className="mt-2 leading-relaxed text-ink-2">{t("practice.locked")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Link href="/buy" className="btn btn-primary">
            {t("dash.tilesBuy")}
          </Link>
          {toList}
        </div>
      </div>
    </Container>
  );
}
