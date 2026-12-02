"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { LevelChip, ListenButton, translation, type VocabWord } from "@/components/VocabUi";

type ReviewResp = { cards: VocabWord[]; due: number };
type Rating = "again" | "hard" | "good" | "easy";
const RATINGS: [Rating, string][] = [
  ["again", "bg-coral-soft text-coral"],
  ["hard", "bg-sun-soft text-[#a26b00]"],
  ["good", "bg-mint-soft text-mint"],
  ["easy", "bg-brand-soft text-brand"],
];

function Review() {
  const [cards, setCards] = useState<VocabWord[] | null>(null);
  const [due, setDue] = useState(0);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    api<ReviewResp>("/api/vocab/review")
      .then((r) => {
        setCards(r.cards);
        setDue(r.due);
      })
      .catch(() => setCards([]));
  }, []);
  useEffect(load, [load]);

  const card = cards?.[0];

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card || sending) return;
      setSending(true);
      try {
        const r = await api<{ due: number }>(`/api/vocab/review/${card.id}`, { body: { rating } });
        setDone((n) => n + 1);
        setShown(false);
        const rest = cards!.slice(1);
        // Пачка кончилась, а повторять ещё есть что (в т. ч. «не вспомнил» через 10 мин) — догружаем
        if (rest.length === 0 && r.due > 0) load();
        else {
          setCards(rest);
          setDue(r.due);
        }
      } finally {
        setSending(false);
      }
    },
    [card, cards, sending, load],
  );

  // Пробел — показать ответ, 1–4 — оценка
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!card) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        void rate(RATINGS[Number(e.key) - 1][0]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, shown, rate]);

  if (cards === null) {
    return (
      <Container as="main" className="max-w-xl py-10">
        <div className="skeleton h-80" />
      </Container>
    );
  }

  if (!card) {
    return (
      <Container as="main" className="max-w-xl py-10">
        <section className="card rise flex flex-col items-center gap-4 p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-mint-soft text-mint">
            <Icon name={done ? "check" : "book"} className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-extrabold">{done ? t("vocab.doneTitle") : t("vocab.reviewTitle")}</h1>
          <p className="text-ink-2">{done ? t("vocab.doneText", { n: done }) : t("vocab.emptyDeck")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/vocab" className="btn btn-primary">
              {t("vocab.toTopics")}
            </Link>
            <Link href="/dashboard" className="btn btn-secondary">
              {t("nav.dashboard")}
            </Link>
          </div>
        </section>
      </Container>
    );
  }

  const tr = translation(card);
  return (
    <Container as="main" className="max-w-xl space-y-4 py-8">
      <div className="flex items-center justify-between">
        <Link href="/vocab" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-3 hover:text-ink">
          <Icon name="chevron" className="h-4 w-4 rotate-180" />
          {t("vocab.allTopics")}
        </Link>
        <span className="chip bg-paper text-ink-2">{t("vocab.left", { n: due })}</span>
      </div>

      <section key={card.id} className="card rise flex min-h-[22rem] flex-col p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-3">
            <span className="italic">{card.pos}</span>
            <LevelChip level={card.level} />
          </div>
          <ListenButton wordId={card.id} />
        </div>
        <p className="font-display mt-6 text-center text-3xl font-extrabold leading-tight sm:text-4xl">{card.word}</p>

        {shown ? (
          <div className="rise mt-6 space-y-3 border-t border-line pt-5">
            <p className="leading-relaxed text-ink-2">{card.definition}</p>
            {tr && <p className="text-lg font-semibold">{tr}</p>}
            <p className="rounded-xl bg-paper px-3.5 py-2.5 italic leading-relaxed text-ink-2">{card.example}</p>
          </div>
        ) : (
          <p className="mt-4 text-center text-sm text-ink-3">{t("vocab.recall")}</p>
        )}

        <div className="mt-auto pt-6">
          {shown ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RATINGS.map(([r, tone], i) => (
                <button key={r} onClick={() => rate(r)} disabled={sending} className={`btn flex-col !gap-0 !py-2.5 ${tone} hover:opacity-90`}>
                  <span className="font-bold">{t(`vocab.rate.${r}` as MessageKey)}</span>
                  <span className="hidden text-[11px] opacity-60 sm:block">{i + 1}</span>
                </button>
              ))}
            </div>
          ) : (
            <button onClick={() => setShown(true)} className="btn btn-primary btn-lg w-full">
              <Icon name="eye" />
              {t("vocab.show")}
            </button>
          )}
        </div>
      </section>
    </Container>
  );
}

export default function VocabReviewPage() {
  return (
    <RequireAuth>
      <Review />
    </RequireAuth>
  );
}
