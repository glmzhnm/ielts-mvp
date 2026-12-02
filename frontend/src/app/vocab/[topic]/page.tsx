"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { StateCard } from "@/components/ui";
import { LevelChip, ListenButton, topicTitle, translation, type VocabWord } from "@/components/VocabUi";

type TopicResp = { code: string; title: Record<string, string>; words: VocabWord[] };

function Topic({ code }: { code: string }) {
  const [data, setData] = useState<TopicResp | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [due, setDue] = useState<number | null>(null);

  useEffect(() => {
    api<TopicResp>(`/api/vocab/topics/${code}`).then(setData).catch((e) => setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error"));
  }, [code]);

  function mark(ids: number[], added: boolean) {
    setData((d) => d && { ...d, words: d.words.map((w) => (ids.includes(w.id) ? { ...w, added, learned: added && w.learned } : w)) });
  }

  async function add(ids: number[]) {
    mark(ids, true);
    try {
      const r = await api<{ due: number }>("/api/vocab/deck", { body: { word_ids: ids } });
      setDue(r.due);
    } catch {
      mark(ids, false);
    }
  }

  async function remove(id: number) {
    mark([id], false);
    await api(`/api/vocab/deck/${id}`, { method: "DELETE" }).catch(() => mark([id], true));
  }

  if (failed) {
    return (
      <StateCard kind={failed} onRetry={failed === "error" ? () => window.location.reload() : undefined}>
        <Link href="/vocab" className="btn btn-secondary">
          {t("vocab.allTopics")}
        </Link>
      </StateCard>
    );
  }

  const notAdded = data?.words.filter((w) => !w.added) ?? [];

  return (
    <Container as="main" className="space-y-6 py-8 sm:py-12">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/vocab" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-3 hover:text-ink">
            <Icon name="chevron" className="h-4 w-4 rotate-180" />
            {t("vocab.allTopics")}
          </Link>
          {data ? (
            <h1 className="mt-2 text-3xl font-extrabold">{topicTitle(data.title)}</h1>
          ) : (
            <div className="skeleton mt-2 h-9 w-64" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {notAdded.length > 0 && (
            <button onClick={() => add(notAdded.map((w) => w.id))} className="btn btn-secondary">
              <Icon name="check" className="h-4 w-4" />
              {t("vocab.addAll")}
            </button>
          )}
          {due != null && due > 0 && (
            <Link href="/vocab/review" className="btn btn-primary">
              <Icon name="repeat" className="h-4 w-4" />
              {t("vocab.reviewCta", { n: due })}
            </Link>
          )}
        </div>
      </div>

      <ul className="grid gap-3 lg:grid-cols-2">
        {!data && [0, 1, 2, 3].map((i) => <li key={i} className="skeleton h-40" />)}
        {data?.words.map((w) => {
          const tr = translation(w);
          return (
            <li key={w.id} className="card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-xl font-bold leading-snug">{w.word}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                    <span className="italic">{w.pos}</span>
                    <LevelChip level={w.level} />
                    {w.learned && <span className="chip bg-mint-soft text-[11px] text-mint">{t("vocab.learned")}</span>}
                  </p>
                </div>
                <ListenButton wordId={w.id} className="shrink-0" />
              </div>
              <p className="text-sm leading-relaxed text-ink-2">
                {w.definition}
                {tr && <span className="block font-semibold text-ink">{tr}</span>}
              </p>
              <p className="rounded-xl bg-paper px-3.5 py-2.5 text-sm italic leading-relaxed text-ink-2">{w.example}</p>
              <div className="mt-auto flex justify-end">
                {w.added ? (
                  <button onClick={() => remove(w.id)} className="btn btn-sm text-mint hover:bg-surface" title={t("vocab.remove")}>
                    <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />
                    {t("vocab.inDeck")}
                  </button>
                ) : (
                  <button onClick={() => add([w.id])} className="btn btn-sm btn-secondary">
                    {t("vocab.add")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Container>
  );
}

export default function VocabTopicPage() {
  const { topic } = useParams<{ topic: string }>();
  return (
    <RequireAuth>
      <Topic code={topic} />
    </RequireAuth>
  );
}
