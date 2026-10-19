"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { ShareButton } from "@/components/ShareButton";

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

  if (!data) return <p className="p-6">{t("common.loading")}</p>;
  if (data.status === "in_progress")
    return (
      <Centered>
        <p>{t("report.notFinished")}</p>
        <Link href={`/mock/${id}`} className="mt-4 inline-block underline">
          {t("exam.continue")}
        </Link>
      </Centered>
    );
  if (data.status === "failed") return <Centered>{t("report.failed")}</Centered>;
  if (!data.report)
    return (
      <Centered>
        <span className="mx-auto mb-4 block h-12 w-12 animate-pulse rounded-full bg-stone-300" />
        <p>{t("report.waiting")}</p>
        <p className="mt-2 text-sm text-stone-500">{t("report.waitingHint")}</p>
      </Centered>
    );

  const r = data.report;
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 p-6">
      <section className="text-center">
        <h1 className="text-lg font-semibold">{t("report.title")}</h1>
        <p className="mt-4 text-sm text-stone-500">{t("report.overall")}</p>
        <p className="text-6xl font-bold tabular-nums">{r.overall.toFixed(1)}</p>
        <div className="mt-4">
          <ShareButton band={r.overall} />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {CRITERIA.map((k) => (
          <div key={k} className="rounded-lg border border-stone-200 bg-white p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-medium">{t(`report.crit.${k}` as MessageKey)}</p>
              <p className="text-2xl font-semibold tabular-nums">{r.criteria[k].band.toFixed(1)}</p>
            </div>
            <p className="mt-2 text-sm text-stone-600">{r.criteria[k].justification}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">{t("report.summary")}</h2>
        <p className="text-sm leading-relaxed">{r.summary}</p>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">{t("report.priorities")}</h2>
        <ol className="space-y-4">
          {r.priorities.map((p, i) => (
            <li key={i} className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="font-medium">
                {i + 1}. {p.title}
              </p>
              <p className="mt-1 text-sm text-stone-700">{p.explanation}</p>
              {p.examples.map((ex, j) => (
                <div key={j} className="mt-3 rounded bg-stone-50 p-3 text-sm">
                  <p>
                    <span className="text-stone-500">{t("report.youSaid")}: </span>
                    <span className="italic">“{ex.quote}”</span>
                  </p>
                  <p className="mt-1">
                    <span className="text-stone-500">{t("report.better")}: </span>
                    <span className="text-emerald-800">“{ex.better}”</span>
                  </p>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">{t("report.metrics")}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric value={r.metrics.wpm} label={t("report.m.wpm")} />
          <Metric value={r.metrics.pauses_05} label={t("report.m.pauses")} />
          <Metric value={r.metrics.pauses_05_mean} label={t("report.m.pauseMean")} />
          <Metric value={r.metrics.fillers} label={t("report.m.fillers")} />
          <Metric value={r.metrics.total_words} label={t("report.m.words")} />
          <Metric value={r.metrics.mtld} label={t("report.m.mtld")} />
          <Metric value={`${Math.round(r.metrics.b2plus_ratio * 100)}%`} label={t("report.m.b2")} />
        </div>
      </section>

      {r.pronunciation && (
        <section>
          <h2 className="mb-2 font-semibold">{t("report.pron")}</h2>
          <p className="text-sm text-stone-600">
            {t("report.pronScores", {
              acc: r.pronunciation.accuracy,
              flu: r.pronunciation.fluency,
              pros: r.pronunciation.prosody,
            })}
          </p>
          {r.pronunciation.problem_words.length > 0 && (
            <>
              <p className="mt-3 text-sm font-medium">{t("report.pronWords")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {r.pronunciation.problem_words.map((w) => (
                  <span key={w.word} className="rounded-full bg-violet-100 px-3 py-1 text-sm text-violet-900">
                    {w.word} <span className="text-violet-500">{Math.round(w.accuracy)}</span>
                  </span>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold">{t("report.improved")}</h2>
        <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-4 text-sm">
          {r.improved_answer.question && <p className="font-medium">{r.improved_answer.question}</p>}
          {r.improved_answer.original && (
            <p>
              <span className="text-stone-500">{t("report.original")}: </span>
              {r.improved_answer.original}
            </p>
          )}
          <p>
            <span className="text-stone-500">{t("report.improvedVersion", { band: r.improved_answer.target_band })}: </span>
            <span className="text-emerald-800">{r.improved_answer.improved}</span>
          </p>
          <p className="text-stone-600">{r.improved_answer.why_ru}</p>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">{t("report.transcripts")}</h2>
        <Legend />
        <div className="mt-4 space-y-6">
          {r.answers.map((a) => (
            <AnswerBlock key={`${a.part}-${a.order}`} sessionId={id} a={a} />
          ))}
        </div>
      </section>

      <Link href="/dashboard" className="block text-center text-sm underline">
        {t("report.toDashboard")}
      </Link>
    </main>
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
    <div className="rounded-lg border border-stone-200 bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-stone-400">{t("report.part", { part: a.part })}</p>
      <p className="mt-1 text-sm font-medium">{a.question}</p>
      <p className="mt-3 text-[15px] leading-8">
        {a.tokens.length === 0 && <span className="text-stone-400">{t("report.noSpeech")}</span>}
        {a.tokens.map((tok, i) =>
          tok.t === "pause" ? (
            <span key={i} className="mx-1 rounded bg-stone-200 px-1.5 py-0.5 text-xs text-stone-600">
              {tok.sec}s
            </span>
          ) : (
            <span key={i}>
              <span
                title={tok.err !== undefined ? `→ ${errs.get(tok.err)?.correction}` : undefined}
                className={[
                  tok.flags.includes("filler") ? "rounded bg-amber-200 px-0.5" : "",
                  tok.err !== undefined ? "underline decoration-red-500 decoration-2 underline-offset-4" : "",
                  tok.flags.includes("pron") ? "text-violet-700 underline decoration-violet-400 decoration-dotted" : "",
                ].join(" ")}
              >
                {tok.text}
              </span>{" "}
            </span>
          ),
        )}
      </p>
      {a.grammar_errors.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {a.grammar_errors.map((e) => (
            <li key={e.id}>
              <span className="text-red-600 line-through">{e.fragment}</span> →{" "}
              <span className="text-emerald-800">{e.correction}</span>
              <span className="text-stone-500"> — {e.explanation_ru}</span>
            </li>
          ))}
        </ul>
      )}
      {a.answer_id && (
        <div className="mt-3">
          {audioUrl ? (
            <audio controls autoPlay src={audioUrl} className="w-full" />
          ) : (
            <button onClick={listen} className="text-sm text-blue-700 underline">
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
    <p className="flex flex-wrap items-center gap-3 text-xs text-stone-600">
      <span>{t("report.legend")}</span>
      <span className="rounded bg-stone-200 px-1.5">1.2s</span> {t("report.legend.pause")}
      <span className="rounded bg-amber-200 px-1">um</span> {t("report.legend.filler")}
      <span className="underline decoration-red-500 decoration-2">error</span> {t("report.legend.grammar")}
      <span className="text-violet-700 underline decoration-dotted">word</span> {t("report.legend.pron")}
    </p>
  );
}

function Metric({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-3 text-center">
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-stone-500">{label}</p>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-md p-10 text-center">{children}</main>;
}

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <ReportView id={id} />
    </RequireAuth>
  );
}
