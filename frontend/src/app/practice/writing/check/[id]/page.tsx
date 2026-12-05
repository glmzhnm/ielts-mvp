"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { localTitle } from "@/lib/practice";
import { CRITERIA, categoryLabel, criterionName, taskLabel, type Check, type Issue } from "@/lib/writing";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { Spinner, StateCard, bandLabel, bandTone } from "@/components/ui";
import { WritingVisual } from "@/components/WritingVisual";

const POLL_MS = 4000;

/** Текст ответа с подсвеченными ошибками; номер у фрагмента = номер в списке ошибок. */
function MarkedEssay({ essay, issues, active, onPick }: { essay: string; issues: Issue[]; active: number | null; onPick: (i: number) => void }) {
  const marks = issues
    .map((x, i) => ({ ...x, i }))
    .filter((x) => x.start != null && x.end != null)
    .sort((a, b) => (a.start as number) - (b.start as number));
  const out: React.ReactNode[] = [];
  let pos = 0;
  for (const m of marks) {
    const start = m.start as number;
    if (start < pos) continue;
    out.push(essay.slice(pos, start));
    out.push(
      <mark
        key={m.i}
        onClick={() => onPick(m.i)}
        className={`cursor-pointer rounded px-0.5 underline decoration-coral decoration-2 underline-offset-4 ${active === m.i ? "bg-coral-soft ring-2 ring-coral/40" : "bg-coral-soft/60"}`}
      >
        <sup className="mr-0.5 font-bold text-coral">{m.i + 1}</sup>
        {essay.slice(start, m.end as number)}
      </mark>,
    );
    pos = m.end as number;
  }
  out.push(essay.slice(pos));
  return <div className="whitespace-pre-wrap text-[15px] leading-loose">{out}</div>;
}

function Waiting({ check, onRetry, retrying }: { check: Check; onRetry: () => void; retrying: boolean }) {
  const failed = check.status === "failed";
  return (
    <Container as="main" className="max-w-xl py-12 sm:py-16">
      <div className="card rise flex flex-col items-center gap-3 p-8 text-center">
        {failed ? (
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-coral-soft text-coral">
            <Icon name="alert" className="h-7 w-7" />
          </span>
        ) : (
          <Spinner className="h-12 w-12" />
        )}
        <p className="mt-2 font-display text-xl font-extrabold">{failed ? t("writing.status.failed") : t("writing.checking")}</p>
        <p className="text-sm leading-relaxed text-ink-2">{failed ? t("writing.failed") : check.can_retry ? t("writing.stuck") : t("writing.checkingHint")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {check.can_retry && (
            <button onClick={onRetry} disabled={retrying} className="btn btn-primary">
              <Icon name="repeat" className="h-4 w-4" />
              {t("writing.retry")}
            </button>
          )}
          <Link href="/practice/writing" className="btn btn-secondary">
            {t("writing.toList")}
          </Link>
        </div>
      </div>
    </Container>
  );
}

function Result({ c }: { c: Check }) {
  const r = c.report!;
  const [active, setActive] = useState<number | null>(null);
  const [showImproved, setShowImproved] = useState(false);
  const again = c.task_code ? `/practice/writing/${c.task_code}` : `/practice/writing/custom?task=${c.task}`;
  const overall = c.overall ?? 0;

  function pick(i: number) {
    setActive(i);
    document.getElementById(`issue-${i}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <Container as="main" className="space-y-6 py-8">
      <section className="gradient-brand rise flex flex-col gap-6 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white/75">
            Writing · {taskLabel(c.task)} · {t("writing.meta", { words: c.words })}
          </p>
          <p className="font-display mt-2 text-2xl font-extrabold sm:text-3xl">{c.topic ? localTitle(c.topic) : t("writing.custom")}</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {CRITERIA.map((k) => (
              <li key={k} className="flex items-center justify-between gap-3 rounded-xl bg-white/12 px-3 py-2 text-sm">
                <span className="truncate">{criterionName(k, c.task)}</span>
                <span className="font-display font-extrabold tabular-nums">{r.criteria[k].band.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="glass rounded-2xl p-5 sm:w-64">
          <p className="text-sm text-white/80">{t("writing.bandApprox")}</p>
          <p className="font-display text-5xl font-extrabold tabular-nums">{overall.toFixed(1)}</p>
          <p className="text-sm font-semibold text-white/90">{bandLabel(overall)}</p>
          <p className="mt-2 text-xs leading-snug text-white/70">{t("writing.bandNote")}</p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link href={again} className="btn btn-primary">
          <Icon name="repeat" className="h-4 w-4" />
          {t("writing.again")}
        </Link>
        <Link href="/practice/writing" className="btn btn-secondary">
          {t("writing.toList")}
        </Link>
      </div>

      <section className="card grid gap-5 p-5 sm:p-7 md:grid-cols-[3fr_2fr]">
        <p className="leading-relaxed">{r.summary}</p>
        {r.strengths.length > 0 && (
          <div>
            <p className="eyebrow mb-2">{t("writing.strengths")}</p>
            <ul className="space-y-1.5 text-sm">
              {r.strengths.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {CRITERIA.map((k) => {
          const cr = r.criteria[k];
          return (
            <div key={k} className="card space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-lg font-bold">{criterionName(k, c.task)}</h2>
                <span className={`chip tabular-nums ${bandTone(cr.band)}`}>{cr.band.toFixed(1)}</span>
              </div>
              <p className="text-sm leading-relaxed text-ink-2">{cr.comment}</p>
              {cr.evidence.length > 0 && (
                <ul className="space-y-1">
                  {cr.evidence.map((q, i) => (
                    <li key={i} className="border-l-2 border-line pl-3 text-sm italic text-ink-3">
                      “{q}”
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      <section className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="card space-y-3 p-5 sm:p-7">
          <h2 className="text-xl font-extrabold">{t("writing.yourText")}</h2>
          {r.issues.some((x) => x.start != null) && <p className="text-sm text-ink-3">{t("writing.issuesHint")}</p>}
          <MarkedEssay essay={c.essay} issues={r.issues} active={active} onPick={pick} />
        </div>
        <div className="space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <h2 className="text-xl font-extrabold">{r.issues.length ? t("writing.issues", { n: r.issues.length }) : t("writing.noIssues")}</h2>
          <ol className="space-y-2">
            {r.issues.map((x, i) => (
              <li
                key={i}
                id={`issue-${i}`}
                onClick={() => setActive(i)}
                className={`card space-y-1.5 p-4 text-sm transition ${active === i ? "ring-2 ring-coral/50" : ""}`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-coral">{i + 1}</span>
                  <span className="chip bg-surface-2 text-ink-2 ring-1 ring-line/70">{categoryLabel(x.category)}</span>
                </div>
                <p>
                  <span className="text-coral line-through decoration-coral/60">{x.fragment}</span>
                  <Icon name="arrow" className="mx-1.5 inline h-3.5 w-3.5 text-ink-3" />
                  <span className="font-semibold text-mint">{x.correction}</span>
                </p>
                <p className="text-ink-2">{x.explanation}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {r.vocabulary.length > 0 && (
        <section className="card space-y-3 p-5 sm:p-7">
          <h2 className="text-xl font-extrabold">{t("writing.vocab")}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {r.vocabulary.map((v, i) => (
              <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm ring-1 ring-line/70">
                <span className="text-ink-3">{v.original}</span>
                <Icon name="arrow" className="mx-1.5 inline h-3.5 w-3.5 text-ink-3" />
                <span className="font-semibold text-brand">{v.better.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.paragraphs.length > 0 && (
        <section className="card space-y-3 p-5 sm:p-7">
          <h2 className="text-xl font-extrabold">{t("writing.paragraphs")}</h2>
          <ol className="space-y-3">
            {r.paragraphs.map((p) => (
              <li key={p.paragraph} className="flex gap-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft font-display font-extrabold text-brand">{p.paragraph}</span>
                <span>
                  <span className="block font-semibold capitalize">{p.role}</span>
                  <span className="text-ink-2">{p.comment}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {r.improved && (
        <section className="card space-y-3 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold">{t("writing.improved", { band: r.improved_band.toFixed(1) })}</h2>
            <button onClick={() => setShowImproved((s) => !s)} className="btn btn-secondary btn-sm">
              <Icon name={showImproved ? "x" : "eye"} className="h-4 w-4" />
              {showImproved ? t("practice.hide") : t("writing.showImproved")}
            </button>
          </div>
          <p className="text-sm text-ink-3">{t("writing.improvedHint")}</p>
          {showImproved && <div className="whitespace-pre-wrap rounded-2xl bg-mint-soft/50 p-5 text-[15px] leading-loose ring-1 ring-mint/20">{r.improved}</div>}
        </section>
      )}

      <details className="card p-5 sm:p-7">
        <summary className="cursor-pointer font-display text-lg font-bold">{t("writing.taskLabel")}</summary>
        <div className="mt-4 space-y-3 text-[15px] leading-relaxed">
          <p className="whitespace-pre-line font-semibold">{c.prompt}</p>
          {c.visual && <WritingVisual v={c.visual} />}
          <p className="whitespace-pre-line text-ink-2">{c.tail}</p>
        </div>
      </details>
    </Container>
  );
}

function CheckView({ id }: { id: string }) {
  const [c, setC] = useState<Check | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(
    () =>
      api<Check>(`/api/writing/checks/${id}`)
        .then((x) => {
          setC(x);
          setFailed(null);
        })
        .catch((e) => setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error")),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);
  // Пока проверка в очереди или идёт — опрашиваем
  const pending = c?.status === "queued" || c?.status === "checking";
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, load]);

  async function retry() {
    setRetrying(true);
    try {
      await api(`/api/writing/checks/${id}/retry`, { method: "POST" });
      await load();
    } catch (e) {
      window.alert(e instanceof ApiError && e.detail === "writing_quota" ? t("writing.quotaOut") : t("common.error"));
    }
    setRetrying(false);
  }

  if (failed && !c) {
    return (
      <StateCard kind={failed} onRetry={failed === "error" ? () => void load() : undefined}>
        <Link href="/practice/writing" className="btn btn-secondary">
          {t("writing.toList")}
        </Link>
      </StateCard>
    );
  }
  if (!c) {
    return (
      <Container as="main" className="flex justify-center py-16">
        <Spinner />
      </Container>
    );
  }
  if (c.status !== "done" || !c.report) return <Waiting check={c} onRetry={retry} retrying={retrying} />;
  return <Result c={c} />;
}

export default function WritingCheckPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <CheckView id={id} />
    </RequireAuth>
  );
}
