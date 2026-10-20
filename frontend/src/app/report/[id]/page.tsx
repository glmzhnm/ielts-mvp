"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { ShareButton } from "@/components/ShareButton";
import { BandBar, BandRing, Icon } from "@/components/Icon";

type Token = { t: "word"; text: string; flags: string[]; err?: number; pron?: number } | { t: "pause"; sec: number };
type GrammarErr = { id: number; fragment: string; correction: string; type: string; explanation_ru: string; found: boolean };
type ReportAnswer = {
  answer_id: number | null;
  part: number;
  order: number;
  question: string;
  tokens: Token[];
  grammar_errors: GrammarErr[];
};
type Report = {
  overall: number;
  criteria: Record<string, { band: number; justification: string; evidence: string[] }>;
  summary: string;
  priorities: { title: string; explanation: string; examples: { quote: string; better: string }[] }[];
  improved_answer: { question?: string; original?: string; improved: string; target_band: number; why_ru: string };
  metrics: Record<string, number>;
  pronunciation: null | {
    accuracy: number;
    fluency: number;
    prosody: number;
    problem_words: { word: string; accuracy: number }[];
  };
  answers: ReportAnswer[];
};
type Resp = { status: string; report?: Report };

const CRITERIA = ["fluency", "lexical", "grammar", "pronunciation"] as const;
const CRIT_COLOR: Record<(typeof CRITERIA)[number], string> = {
  fluency: "var(--brand)",
  lexical: "var(--sun)",
  grammar: "var(--mint)",
  pronunciation: "var(--violet)",
};

function ReportView({ id }: { id: string }) {
  const [data, setData] = useState<Resp | null>(null);

  // Пока идёт оценка — опрашиваем бэкенд каждые 3 секунды
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await api<Resp>(`/api/mocks/${id}/report`);
        if (stop) return;
        setData(r);
        if (r.status === "submitted" || r.status === "scoring") timer = setTimeout(load, 3000);
      } catch {
        if (!stop) timer = setTimeout(load, 5000);
      }
    };
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (!data) return <Centered>{t("common.loading")}</Centered>;
  if (data.status === "in_progress")
    return (
      <Centered>
        <p className="text-ink-2">{t("report.notFinished")}</p>
        <Link href={`/mock/${id}`} className="btn btn-primary mt-5">
          {t("exam.continue")}
        </Link>
      </Centered>
    );
  if (data.status === "failed") return <Centered><p className="notice notice-error">{t("report.failed")}</p></Centered>;
  if (!data.report)
    return (
      <Centered>
        <span className="mx-auto mb-6 block h-14 w-14 animate-spin rounded-full border-4 border-brand-soft border-t-brand" />
        <p className="font-display text-lg font-bold">{t("report.waiting")}</p>
        <p className="mt-2 text-sm text-ink-3">{t("report.waitingHint")}</p>
      </Centered>
    );

  const r = data.report;
  return (
    <main className="mx-auto w-full max-w-3xl space-y-10 px-4 py-8 sm:px-6">
      {/* Общий балл */}
      <section className="card flex flex-col items-center gap-6 p-6 sm:flex-row sm:p-8">
        <BandRing band={r.overall} size={150} stroke={13} />
        <div className="flex-1 text-center sm:text-left">
          <p className="eyebrow">{t("report.title")}</p>
          <h1 className="mt-1 text-3xl font-extrabold">
            {t("report.overall")}: {r.overall.toFixed(1)}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">{r.summary}</p>
          <div className="mt-4">
            <ShareButton band={r.overall} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {CRITERIA.map((k) => (
          <div key={k} className="card p-5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold">{t(`report.crit.${k}` as MessageKey)}</p>
              <p className="font-display text-2xl font-extrabold tabular-nums">{r.criteria[k].band.toFixed(1)}</p>
            </div>
            <div className="mt-3">
              <BandBar band={r.criteria[k].band} color={CRIT_COLOR[k]} />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">{r.criteria[k].justification}</p>
          </div>
        ))}
      </section>

      <Section title={t("report.priorities")} icon="target">
        <ol className="space-y-4">
          {r.priorities.map((p, i) => (
            <li key={i} className="card p-5">
              <div className="flex gap-3">
                <span className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sun text-sm font-extrabold text-ink">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{p.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{p.explanation}</p>
                </div>
              </div>
              {p.examples.map((ex, j) => (
                <div key={j} className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-xl bg-coral-soft p-3">
                    <p className="eyebrow !text-coral">{t("report.youSaid")}</p>
                    <p className="mt-1 italic">“{ex.quote}”</p>
                  </div>
                  <div className="rounded-xl bg-mint-soft p-3">
                    <p className="eyebrow !text-mint">{t("report.better")}</p>
                    <p className="mt-1">“{ex.better}”</p>
                  </div>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </Section>

      <Section title={t("report.metrics")} icon="chart">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric value={r.metrics.wpm} label={t("report.m.wpm")} />
          <Metric value={r.metrics.pauses_05} label={t("report.m.pauses")} />
          <Metric value={r.metrics.pauses_05_mean} label={t("report.m.pauseMean")} />
          <Metric value={r.metrics.fillers} label={t("report.m.fillers")} />
          <Metric value={r.metrics.total_words} label={t("report.m.words")} />
          <Metric value={r.metrics.mtld} label={t("report.m.mtld")} />
          <Metric value={`${Math.round(r.metrics.b2plus_ratio * 100)}%`} label={t("report.m.b2")} />
        </div>
      </Section>

      {r.pronunciation && (
        <Section title={t("report.pron")} icon="message">
          <div className="card p-5">
            <p className="text-sm text-ink-2">
              {t("report.pronScores", {
                acc: r.pronunciation.accuracy,
                flu: r.pronunciation.fluency,
                pros: r.pronunciation.prosody,
              })}
            </p>
            {r.pronunciation.problem_words.length > 0 && (
              <>
                <p className="mt-4 text-sm font-semibold">{t("report.pronWords")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.pronunciation.problem_words.map((w) => (
                    <span key={w.word} className="chip bg-violet-soft text-violet">
                      {w.word} <span className="font-normal opacity-70">{Math.round(w.accuracy)}</span>
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </Section>
      )}

      <Section title={t("report.improved")} icon="sparkles">
        <div className="card space-y-4 p-5 text-sm">
          {r.improved_answer.question && <p className="font-bold">{r.improved_answer.question}</p>}
          {r.improved_answer.original && (
            <div className="rounded-xl bg-paper p-4">
              <p className="eyebrow">{t("report.original")}</p>
              <p className="mt-1 leading-relaxed text-ink-2">{r.improved_answer.original}</p>
            </div>
          )}
          <div className="rounded-xl border border-mint/30 bg-mint-soft p-4">
            <p className="eyebrow !text-mint">{t("report.improvedVersion", { band: r.improved_answer.target_band })}</p>
            <p className="mt-1 leading-relaxed">{r.improved_answer.improved}</p>
          </div>
          <p className="leading-relaxed text-ink-2">{r.improved_answer.why_ru}</p>
        </div>
      </Section>

      <Section title={t("report.transcripts")} icon="book">
        <Legend />
        <div className="mt-4 space-y-4">
          {r.answers.map((a) => (
            <AnswerBlock key={`${a.part}-${a.order}`} sessionId={id} a={a} />
          ))}
        </div>
      </Section>

      <div className="text-center">
        <Link href="/dashboard" className="btn btn-secondary">
          {t("report.toDashboard")}
        </Link>
      </div>
    </main>
  );
}

function Section({ title, icon, children }: { title: string; icon: Parameters<typeof Icon>[0]["name"]; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2.5 text-xl font-bold">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Icon name={icon} className="h-4.5 w-4.5" />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function AnswerBlock({ sessionId, a }: { sessionId: string; a: ReportAnswer }) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const errs = new Map(a.grammar_errors.map((e) => [e.id, e]));
  async function listen() {
    if (!a.answer_id) return;
    const r = await api<{ url: string }>(`/api/mocks/${sessionId}/answers/${a.answer_id}/audio`);
    setAudioUrl(r.url);
  }
  return (
    <div className="card p-5">
      <span className="chip bg-paper text-ink-2">{t("report.part", { part: a.part })}</span>
      <p className="mt-2 text-sm font-semibold">{a.question}</p>
      <p className="mt-3 text-[15px] leading-8">
        {a.tokens.length === 0 && <span className="text-ink-3">{t("report.noSpeech")}</span>}
        {a.tokens.map((tok, i) =>
          tok.t === "pause" ? (
            <span key={i} className="mx-1 rounded-md bg-line px-1.5 py-0.5 text-xs text-ink-2">
              {tok.sec}s
            </span>
          ) : (
            <span key={i}>
              <span
                title={tok.err !== undefined ? `→ ${errs.get(tok.err)?.correction}` : undefined}
                className={[
                  tok.flags.includes("filler") ? "rounded bg-sun-soft px-0.5 ring-1 ring-sun/60" : "",
                  tok.err !== undefined ? "underline decoration-coral decoration-2 underline-offset-4" : "",
                  tok.flags.includes("pron") ? "text-violet underline decoration-violet/60 decoration-dotted" : "",
                ].join(" ")}
              >
                {tok.text}
              </span>{" "}
            </span>
          ),
        )}
      </p>
      {a.grammar_errors.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
          {a.grammar_errors.map((e) => (
            <li key={e.id} className="leading-relaxed">
              <span className="text-coral line-through">{e.fragment}</span> →{" "}
              <span className="font-medium text-mint">{e.correction}</span>
              <span className="text-ink-3"> — {e.explanation_ru}</span>
            </li>
          ))}
        </ul>
      )}
      {a.answer_id && (
        <div className="mt-4">
          {audioUrl ? (
            <audio controls autoPlay src={audioUrl} className="w-full" />
          ) : (
            <button onClick={listen} className="btn btn-secondary btn-sm">
              <Icon name="play" className="h-4 w-4" />
              {t("report.listen")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Legend() {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-2">
      <span className="font-semibold">{t("report.legend")}</span>
      <span className="rounded-md bg-line px-1.5">1.2s</span> {t("report.legend.pause")}
      <span className="rounded bg-sun-soft px-1 ring-1 ring-sun/60">um</span> {t("report.legend.filler")}
      <span className="underline decoration-coral decoration-2">error</span> {t("report.legend.grammar")}
      <span className="text-violet underline decoration-dotted">word</span> {t("report.legend.pron")}
    </p>
  );
}

function Metric({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="card p-4 text-center">
      <p className="font-display text-2xl font-extrabold tabular-nums">{value}</p>
      <p className="mt-1 text-xs leading-snug text-ink-3">{label}</p>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-md px-6 py-16 text-center">{children}</main>;
}

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <ReportView id={id} />
    </RequireAuth>
  );
}
