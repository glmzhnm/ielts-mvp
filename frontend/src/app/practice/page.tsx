"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { localTitle, type Kind } from "@/lib/practice";
import { TASK_KINDS, taskLabel } from "@/lib/writing";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon, type IconName } from "@/components/Icon";
import { PageHeader } from "@/components/ui";

type Best = { attempt_id: string; correct: number; total: number; band: number | null } | null;
type TestRow = {
  code: string;
  title: Record<string, string>;
  minutes: number;
  locked: boolean;
  best: Best;
  parts: { title: string; questions: number; best: Best }[];
};
type Overview = Record<Kind, TestRow[]>;

const KIND_META: Record<Kind, [IconName, string]> = {
  reading: ["book", "bg-violet-soft text-violet"],
  listening: ["headphones", "bg-mint-soft text-mint"],
};

function bestLabel(b: Best): string | null {
  if (!b) return null;
  return t("practice.best", { score: `${b.correct}/${b.total}${b.band != null ? ` · ${b.band.toFixed(1)}` : ""}` });
}

function TestCard({ kind, row }: { kind: Kind; row: TestRow }) {
  const base = `/practice/${kind}/${row.code}`;
  return (
    <div className="card rise flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-bold">{localTitle(row.title)}</p>
          <p className="text-sm text-ink-3">{t("practice.fullMeta", { min: row.minutes })}</p>
        </div>
        {bestLabel(row.best) && <span className="chip bg-mint-soft text-mint">{bestLabel(row.best)}</span>}
      </div>
      {row.locked ? (
        <Link href="/buy" className="btn btn-secondary">
          <Icon name="lock" className="h-4 w-4" />
          {t("practice.locked")}
        </Link>
      ) : (
        <>
          <Link href={base} className="btn btn-primary">
            <Icon name="play" className="h-4 w-4" />
            {t("practice.fullTest")}
          </Link>
          <ul className="grid gap-2 sm:grid-cols-2">
            {row.parts.map((p, i) => (
              <li key={i}>
                <Link href={`${base}?part=${i + 1}`} className="card-hover flex items-center justify-between gap-2 rounded-xl border border-line px-3.5 py-2.5 text-sm">
                  <span>
                    <span className="block font-semibold">{p.title}</span>
                    <span className="block text-xs text-ink-3">{bestLabel(p.best) ?? t("practice.partMeta", { n: p.questions })}</span>
                  </span>
                  <Icon name="chevron" className="h-4 w-4 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Practice() {
  const [data, setData] = useState<Overview | null>(null);
  useEffect(() => {
    api<Overview>("/api/practice").then(setData).catch(() => setData({ reading: [], listening: [] }));
  }, []);

  return (
    <Container as="main" className="space-y-10 py-8 sm:py-12">
      <PageHeader eyebrow={t("practice.eyebrow")} title={t("practice.title")} subtitle={t("practice.subtitle")} />

      {(["reading", "listening"] as Kind[]).map((kind) => (
        <section key={kind} className="space-y-4">
          <h2 className="flex items-center gap-3 text-xl font-extrabold">
            <span className={`flex h-10 w-10 items-center justify-center rounded-2xl ${KIND_META[kind][1]}`}>
              <Icon name={KIND_META[kind][0]} className="h-5 w-5" />
            </span>
            {kind === "reading" ? "Reading" : "Listening"}
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {!data && <div className="skeleton h-48" />}
            {data?.[kind].map((row) => <TestCard key={row.code} kind={kind} row={row} />)}
          </div>
        </section>
      ))}

      <section className="space-y-4">
        <h2 className="flex items-center gap-3 text-xl font-extrabold">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sun-soft text-[#a26b00]">
            <Icon name="pen" className="h-5 w-5" />
          </span>
          Writing
        </h2>
        <Link href="/practice/writing" className="card card-hover rise flex items-center gap-4 p-5">
          <span className="min-w-0 flex-1">
            <span className="block font-display text-lg font-bold">{t("writing.title")}</span>
            <span className="block text-sm text-ink-3">{t("practice.writingHint")}</span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {TASK_KINDS.map((k) => (
                <span key={k} className="chip bg-surface-2 text-ink-2 ring-1 ring-line/70">{taskLabel(k)}</span>
              ))}
            </span>
          </span>
          <Icon name="chevron" className="h-5 w-5 shrink-0 text-ink-3" />
        </Link>
      </section>

      <Link href="/vocab" className="card card-hover flex items-center gap-4 p-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Icon name="message" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold">{t("dash.tilesVocab")}</span>
          <span className="block text-sm text-ink-3">{t("practice.vocabHint")}</span>
        </span>
        <Icon name="chevron" className="h-5 w-5 text-ink-3" />
      </Link>
    </Container>
  );
}

export default function PracticePage() {
  return (
    <RequireAuth>
      <Practice />
    </RequireAuth>
  );
}
