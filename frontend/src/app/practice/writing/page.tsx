"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatDayMonth } from "@/lib/format";
import { localTitle } from "@/lib/practice";
import { TASK_KINDS, taskLabel, typeLabel, type CheckRow, type Quota, type TaskKind, type WritingTask } from "@/lib/writing";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PageHeader, StateCard, bandTone } from "@/components/ui";
import { QuotaCard } from "@/components/WritingUi";

type Overview = { tasks: WritingTask[]; quota: Quota; checks: CheckRow[] };

function TaskCard({ task }: { task: WritingTask }) {
  return (
    <Link href={`/practice/writing/${task.code}`} className="card card-hover rise flex flex-col gap-2 p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="chip bg-surface-2 text-ink-2 ring-1 ring-line/70">{typeLabel(task.type)}</span>
        {task.best && <span className={`chip tabular-nums ${bandTone(task.best.overall)}`}>{t("writing.best", { band: task.best.overall.toFixed(1) })}</span>}
      </div>
      <p className="font-display text-lg font-bold">{localTitle(task.topic)}</p>
      <p className="line-clamp-2 text-sm text-ink-2">{task.prompt.split("\n")[0]}</p>
      <p className="mt-auto pt-1 text-xs text-ink-3">{t("writing.taskMeta", { min: task.minutes, words: task.min_words })}</p>
    </Link>
  );
}

function History({ checks }: { checks: CheckRow[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-extrabold">{t("writing.history")}</h2>
      {checks.length === 0 ? (
        <p className="text-sm text-ink-2">{t("writing.historyEmpty")}</p>
      ) : (
        <ul className="card divide-y divide-line">
          {checks.map((c) => (
            <li key={c.id}>
              <Link href={`/practice/writing/check/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.topic ? localTitle(c.topic) : c.prompt_preview}</span>
                  <span className="block text-xs text-ink-3">
                    {taskLabel(c.task)} · {formatDayMonth(c.created_at)} · {t("writing.meta", { words: c.words })}
                  </span>
                </span>
                {c.status === "done" && c.overall != null ? (
                  <span className={`chip tabular-nums ${bandTone(c.overall)}`}>{c.overall.toFixed(1)}</span>
                ) : (
                  <span className={`chip ${c.status === "failed" ? "bg-coral-soft text-coral" : "bg-brand-soft text-brand"}`}>{t(`writing.status.${c.status}` as "writing.status.queued")}</span>
                )}
                <Icon name="chevron" className="h-4 w-4 shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Writing() {
  const [data, setData] = useState<Overview | null | "error">(null);
  const [kind, setKind] = useState<TaskKind>("task2");
  useEffect(() => {
    api<Overview>("/api/writing").then(setData).catch(() => setData("error"));
  }, []);
  if (data === "error") return <StateCard kind="error" onRetry={() => window.location.reload()} />;

  return (
    <Container as="main" className="space-y-8 py-8 sm:py-12">
      <PageHeader eyebrow={t("writing.eyebrow")} title={t("writing.title")} subtitle={t("writing.subtitle")}>
        <Link href="/practice" className="btn btn-secondary btn-sm">
          {t("practice.toList")}
        </Link>
      </PageHeader>
      {data ? <QuotaCard q={data.quota} /> : <div className="skeleton h-24" />}

      <section className="space-y-4">
        <div className="flex gap-1.5 overflow-x-auto" role="tablist">
          {TASK_KINDS.map((k) => (
            <button key={k} role="tab" aria-selected={k === kind} onClick={() => setKind(k)} className={`btn btn-sm shrink-0 ${k === kind ? "btn-primary" : "btn-secondary"}`}>
              {taskLabel(k)}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!data && [0, 1, 2].map((i) => <div key={i} className="skeleton h-40" />)}
          {data?.tasks.filter((x) => x.task === kind).map((x) => <TaskCard key={x.code} task={x} />)}
          <Link href={`/practice/writing/custom?task=${kind}`} className="card card-hover flex flex-col justify-center gap-2 border-dashed p-5">
            <span className="flex items-center gap-2 font-display text-lg font-bold">
              <Icon name="pen" className="h-5 w-5 text-brand" />
              {t("writing.custom")}
            </span>
            <span className="text-sm text-ink-2">{t("writing.customHint")}</span>
          </Link>
        </div>
      </section>

      {data && <History checks={data.checks} />}
    </Container>
  );
}

export default function WritingPage() {
  return (
    <RequireAuth>
      <Writing />
    </RequireAuth>
  );
}
