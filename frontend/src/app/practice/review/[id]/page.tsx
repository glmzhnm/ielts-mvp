"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { firstNumber, localTitle, type Kind, type Part } from "@/lib/practice";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { Spinner, StateCard } from "@/components/ui";
import { PracticeQuestions } from "@/components/PracticeQuestions";

type Review = {
  id: string;
  kind: Kind;
  test_code: string;
  test_title: Record<string, string>;
  part: number | null;
  correct: number;
  total: number;
  band: number | null;
  duration_sec: number | null;
  parts: Part[];
  voices: Record<string, { name: string }> | null;
};

type Mark = { n: string; quote: string; ok: boolean };

/** Подсвечивает в тексте цитаты-доказательства и подписывает их номером вопроса. */
function Highlighted({ text, marks }: { text: string; marks: Mark[] }) {
  const lower = text.toLowerCase();
  // Одна и та же цитата у нескольких вопросов — одна подсветка с номерами «4, 8»
  const byQuote = new Map<string, Mark>();
  for (const m of marks) {
    const key = m.quote.toLowerCase();
    const prev = byQuote.get(key);
    byQuote.set(key, prev ? { ...prev, n: `${prev.n}, ${m.n}`, ok: prev.ok && m.ok } : m);
  }
  const found = [...byQuote.values()]
    .map((m) => ({ ...m, at: lower.indexOf(m.quote.toLowerCase()) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out: React.ReactNode[] = [];
  let pos = 0;
  for (const m of found) {
    if (m.at < pos) continue; // цитаты пересеклись — вторую не выделяем
    out.push(text.slice(pos, m.at));
    out.push(
      <mark key={m.n} className={`rounded px-0.5 ${m.ok ? "bg-mint-soft" : "bg-coral-soft"}`}>
        <sup className="mr-0.5 font-bold">{m.n}</sup>
        {text.slice(m.at, m.at + m.quote.length)}
      </mark>,
    );
    pos = m.at + m.quote.length;
  }
  out.push(text.slice(pos));
  return <>{out}</>;
}

function marksOf(part: Part): Mark[] {
  return part.groups.flatMap((g) =>
    g.questions
      .filter((q) => q.evidence)
      .map((q) => ({ n: String(firstNumber(q)), quote: q.evidence as string, ok: Object.values(q.result ?? {}).every(Boolean) })),
  );
}

function SourceText({ r, part }: { r: Review; part: Part }) {
  const [open, setOpen] = useState(false);
  const marks = marksOf(part);
  return (
    <div className="space-y-3">
      <button onClick={() => setOpen((o) => !o)} className="btn btn-secondary btn-sm">
        <Icon name={open ? "x" : "eye"} className="h-4 w-4" />
        {open ? t("practice.hide") : t(r.kind === "reading" ? "practice.showText" : "practice.showScript")}
      </button>
      {open && (
        <div className="rounded-2xl border border-line bg-surface p-5 text-[15px] leading-relaxed">
          {part.passages?.map((ps, k) => (
            <div key={k} className={`space-y-3 ${k > 0 ? "mt-6 border-t border-line pt-5" : ""}`}>
              <p className="font-display text-lg font-bold">{ps.title}</p>
              {ps.paragraphs.map((par, i) => (
                <div key={i} className="flex gap-3">
                  {par.label && <span className="font-display w-5 shrink-0 font-extrabold text-brand">{par.label}</span>}
                  <div>
                    {par.heading && <p className="font-bold">{par.heading}</p>}
                    <Highlighted text={par.text} marks={marks} />
                  </div>
                </div>
              ))}
            </div>
          ))}
          {part.script && (
            <dl className="space-y-2.5">
              {part.script.map((l, i) => (
                <div key={i} className="grid gap-x-3 sm:grid-cols-[7rem_1fr]">
                  <dt className="text-xs font-bold uppercase tracking-wide text-ink-3 sm:pt-1">{r.voices?.[l.v]?.name ?? l.v}</dt>
                  <dd>
                    <Highlighted text={l.t} marks={marks} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewView({ id }: { id: string }) {
  const [r, setR] = useState<Review | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  useEffect(() => {
    api<Review>(`/api/practice/attempts/${id}`)
      .then(setR)
      .catch((e) => setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error"));
  }, [id]);

  if (failed) {
    return (
      <StateCard kind={failed} onRetry={failed === "error" ? () => window.location.reload() : undefined}>
        <Link href="/practice" className="btn btn-secondary">
          {t("practice.toList")}
        </Link>
      </StateCard>
    );
  }
  if (!r) {
    return (
      <Container as="main" className="flex justify-center py-16">
        <Spinner />
      </Container>
    );
  }

  const pct = Math.round((r.correct / r.total) * 100);
  const again = `/practice/${r.kind}/${r.test_code}${r.part ? `?part=${r.part}` : ""}`;
  return (
    <Container as="main" className="space-y-6 py-8">
      <section className="gradient-brand rise flex flex-col gap-6 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="flex-1">
          <p className="text-sm text-white/75">
            {r.kind === "reading" ? "Reading" : "Listening"} · {localTitle(r.test_title)}
            {r.part ? ` · ${t("practice.partLabel", { n: r.part })}` : ""}
          </p>
          <p className="font-display mt-2 text-4xl font-extrabold tabular-nums">{t("practice.score", { correct: r.correct, total: r.total })}</p>
          <div className="mt-3 h-2 max-w-sm overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
          {r.duration_sec != null && <p className="mt-3 text-sm text-white/75">{t("practice.time", { min: Math.max(1, Math.round(r.duration_sec / 60)) })}</p>}
        </div>
        <div className="glass rounded-2xl p-5 sm:w-64">
          {r.band != null ? (
            <>
              <p className="text-sm text-white/80">{t("practice.bandApprox")}</p>
              <p className="font-display text-5xl font-extrabold tabular-nums">{r.band.toFixed(1)}</p>
              <p className="mt-2 text-xs leading-snug text-white/70">{t("practice.bandNote")}</p>
            </>
          ) : (
            <p className="text-sm leading-snug text-white/85">{t("practice.partOnly")}</p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link href={again} className="btn btn-primary">
          <Icon name="repeat" className="h-4 w-4" />
          {t("practice.again")}
        </Link>
        <Link href="/practice" className="btn btn-secondary">
          {t("practice.toList")}
        </Link>
      </div>

      {r.parts.map((part) => (
        <section key={part.number} className="card space-y-6 p-5 sm:p-7">
          <h2 className="text-xl font-extrabold">{part.title}</h2>
          <SourceText r={r} part={part} />
          <PracticeQuestions
            groups={part.groups}
            answers={Object.fromEntries(
              part.groups.flatMap((g) => g.questions.map((q) => [String(firstNumber(q)), (q.your ?? "") as string | string[]])),
            )}
            evidenceLabel={r.kind === "reading" ? "practice.evidence" : "practice.evidenceAudio"}
          />
        </section>
      ))}
    </Container>
  );
}

export default function PracticeReviewPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <ReviewView id={id} />
    </RequireAuth>
  );
}
