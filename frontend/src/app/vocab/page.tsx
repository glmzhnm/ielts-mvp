"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { topicTitle, type VocabTopic } from "@/components/VocabUi";

type Overview = { topics: VocabTopic[]; added: number; learned: number; due: number };

function Vocab() {
  const [data, setData] = useState<Overview | null>(null);

  useEffect(() => {
    api<Overview>("/api/vocab").then(setData).catch(() => setData(null));
  }, []);

  const stats: [number, string][] = data
    ? [
        [data.due, t("vocab.statDue")],
        [data.added, t("vocab.statAdded")],
        [data.learned, t("vocab.statLearned")],
      ]
    : [];

  return (
    <Container as="main" className="space-y-8 py-8 sm:py-12">
      <PageHeader eyebrow={t("vocab.eyebrow")} title={t("vocab.title")} subtitle={t("vocab.subtitle")} />

      {/* Колода: сколько ждёт повторения и кнопка старта */}
      <section className="gradient-brand rise flex flex-col gap-5 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-6 sm:gap-10">
          {data
            ? stats.map(([n, label]) => (
                <div key={label}>
                  <p className="font-display text-4xl font-extrabold tabular-nums">{n}</p>
                  <p className="text-sm text-white/75">{label}</p>
                </div>
              ))
            : [0, 1, 2].map((i) => <div key={i} className="h-14 w-16 rounded-xl bg-white/15" />)}
        </div>
        {data && data.due > 0 ? (
          <Link href="/vocab/review" className="btn btn-lg bg-white text-brand shadow-lg hover:bg-brand-soft">
            <Icon name="repeat" />
            {t("vocab.reviewCta", { n: data.due })}
          </Link>
        ) : (
          <p className="text-sm text-white/80">{data && data.added > 0 ? t("vocab.nothingDue") : t("vocab.emptyDeck")}</p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {!data && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-36" />)}
        {data?.topics.map((tp, i) => {
          const pct = tp.words ? Math.round((tp.learned / tp.words) * 100) : 0;
          return (
            <Link
              key={tp.code}
              href={`/vocab/${tp.code}`}
              className="card card-hover rise flex flex-col gap-3 p-5"
              style={{ animationDelay: `${Math.min(i, 8) * 0.04}s` }}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <Icon name={tp.code === "phrases" ? "message" : "book"} />
                </span>
                <span className="text-xs text-ink-3">{t("vocab.wordsCount", { n: tp.words })}</span>
              </div>
              <p className="font-display text-lg font-bold leading-snug">{topicTitle(tp.title)}</p>
              <div className="mt-auto space-y-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-paper">
                  <div className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
                </div>
                <p className="flex justify-between text-xs text-ink-3">
                  <span>{t("vocab.topicLearned", { learned: tp.learned, total: tp.words })}</span>
                  {tp.added > 0 && <span>{t("vocab.topicAdded", { n: tp.added })}</span>}
                </p>
              </div>
            </Link>
          );
        })}
      </section>
    </Container>
  );
}

export default function VocabPage() {
  return (
    <RequireAuth>
      <Vocab />
    </RequireAuth>
  );
}
