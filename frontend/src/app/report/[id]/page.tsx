"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { RequireAuth } from "@/components/RequireAuth";
import { ShareButton } from "@/components/ShareButton";
import { BandBar, Icon } from "@/components/Icon";
import { Radar, Spinner, StateCard, bandLabel } from "@/components/ui";
import { Container } from "@/components/Container";
import { formatUntil } from "@/lib/format";
import { topicTitle } from "@/components/VocabUi";

type Token = { t: "word"; text: string; flags: string[]; err?: number; pron?: number } | { t: "pause"; sec: number };
type GrammarErr = { id: number; fragment: string; correction: string; type: string; explanation_ru: string; found: boolean };
type ReportAnswer = {
  answer_id: number | null;
  part: number;
  order: number;
  question: string;
  tokens: Token[];
  grammar_errors: GrammarErr[];
  has_audio?: boolean; // false — запись удалена по сроку хранения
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

/** Темы словаря под вопросы этого мока — ссылки на слова, которые пригодились бы в ответах */
function VocabForMock({ sessionId }: { sessionId: string }) {
  const [topics, setTopics] = useState<{ code: string; title: Record<string, string> }[]>([]);
  useEffect(() => {
    api<{ topics: { code: string; title: Record<string, string> }[] }>(`/api/vocab/for-mock/${sessionId}`)
      .then((r) => setTopics(r.topics))
      .catch(() => setTopics([]));
  }, [sessionId]);
  if (!topics.length) return null;
  return (
    <section className="card rise flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
        <Icon name="book" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-lg font-extrabold">{t("report.vocabTitle")}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("report.vocabText")}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {topics.map((tp) => (
          <Link key={tp.code} href={`/vocab/${tp.code}`} className="btn btn-secondary">
            {topicTitle(tp.title)}
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Зачёт первого мока: показываем, только если бэкенд вернул личную акцию на пакет (48 ч после первого мока) */
function UpgradeOffer() {
  const [until, setUntil] = useState<string | null>(null);
  useEffect(() => {
    api<{ packages: { promo: string | null; promo_until: string | null }[] }>("/api/payments/packages")
      .then((r) => setUntil(r.packages.find((p) => p.promo === "upgrade")?.promo_until ?? null))
      .catch(() => setUntil(null));
  }, []);
  if (!until) return null;
  return (
    <section className="card rise flex flex-col gap-4 border-2 border-sun p-6 sm:flex-row sm:items-center">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sun-soft text-[#a26b00]">
        <Icon name="cart" className="h-6 w-6" />
      </span>
      <div className="flex-1">
        <p className="text-lg font-extrabold">{t("report.upgradeTitle")}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("report.upgradeText", { until: formatUntil(until) })}</p>
      </div>
      <Link href="/buy" className="btn btn-primary shrink-0">
        {t("report.upgradeCta")}
      </Link>
    </section>
  );
}

function ReportView({ id }: { id: string }) {
  const [data, setData] = useState<Resp | null>(null);
  // missing — такого мока нет или он чужой; failures — сколько раз подряд не ответил бэкенд
  const [missing, setMissing] = useState(false);
  const [failures, setFailures] = useState(0);

  // Пока идёт оценка — опрашиваем бэкенд каждые 3 секунды
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await api<Resp>(`/api/mocks/${id}/report`);
        if (stop) return;
        setData(r);
        setFailures(0);
        if (r.status === "submitted" || r.status === "scoring") timer = setTimeout(load, 3000);
      } catch (e) {
        if (stop) return;
        if (e instanceof ApiError && e.status === 404) return setMissing(true);
        setFailures((n) => n + 1);
        timer = setTimeout(load, 5000);
      }
    };
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (missing)
    return (
      <StateCard kind="missing">
        <Link href="/dashboard" className="btn btn-secondary">{t("report.toDashboard")}</Link>
      </StateCard>
    );
  if (!data && failures >= 2) return <StateCard kind="error" onRetry={() => window.location.reload()} />;
  if (!data)
    return (
      <Centered>
        <Spinner className="mx-auto h-10 w-10" />
      </Centered>
    );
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
        <div className="card p-8">
          <Spinner className="mx-auto mb-6 h-14 w-14" />
          <p className="font-display text-xl font-bold">{t("report.waiting")}</p>
          <p className="mt-2 text-sm text-ink-3">{t("report.waitingHint")}</p>
          <ul className="mt-6 space-y-2 text-left text-sm text-ink-2">
            {(["report.step1", "report.step2", "report.step3", "report.step4"] as MessageKey[]).map((k, i) => (
              <li key={k} className="rise flex items-center gap-3 rounded-xl bg-paper px-3 py-2" style={{ animationDelay: `${i * 0.4}s` }}>
                <span className="dot h-2 w-2 rounded-full bg-brand" style={{ animationDelay: `${i * 0.2}s` }} />
                {t(k)}
              </li>
            ))}
          </ul>
        </div>
      </Centered>
    );

  const r = data.report;
  const nav: [string, MessageKey][] = [
    ["scores", "report.navScores"],
    ["priorities", "report.navPriorities"],
    ["metrics", "report.navMetrics"],
    ...(r.pronunciation ? ([["pron", "report.navPron"]] as [string, MessageKey][]) : []),
    ["improved", "report.navImproved"],
    ["transcripts", "report.navTranscripts"],
  ];
  return (
    <Container as="main" className="space-y-10 py-8">
      {/* Общий балл */}
      <section className="gradient-brand rise relative overflow-hidden rounded-[2rem] p-6 sm:p-10">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border-[28px] border-white/10" />
        <div className="relative flex flex-col items-center gap-8 sm:flex-row">
          <WhiteRing band={r.overall} />
          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-white/70">{t("report.title")}</p>
            <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{bandLabel(r.overall)}</h1>
            <p className="mt-3 leading-relaxed text-white/85">{r.summary}</p>
            <div className="mt-5 [&_button]:border-white/30 [&_button]:bg-white/15 [&_button]:text-white [&_button:hover]:bg-white/25">
              <ShareButton band={r.overall} />
            </div>
          </div>
        </div>
      </section>

      <UpgradeOffer />

      {/* Навигация по отчёту */}
      <nav className="sticky top-14 z-10 -mx-4 overflow-x-auto px-4 py-2 sm:mx-0 sm:px-0">
        <div className="flex w-max gap-2 rounded-2xl border border-line bg-surface/90 p-1.5 shadow-sm backdrop-blur">
          {nav.map(([id, k]) => (
            <a key={id} href={`#${id}`} className="rounded-xl px-3 py-1.5 text-sm font-semibold text-ink-2 transition hover:bg-paper hover:text-ink">
              {t(k)}
            </a>
          ))}
        </div>
      </nav>

      <section id="scores" className="grid scroll-mt-32 items-stretch gap-5 md:grid-cols-[280px_1fr] xl:grid-cols-[320px_1fr]">
        <div className="card flex items-center justify-center p-4">
          <Radar
            axes={CRITERIA.map((k) => ({ label: SHORT[k], value: r.criteria[k].band, color: CRIT_COLOR[k] }))}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {CRITERIA.map((k) => (
            <div key={k} className="card p-5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: CRIT_COLOR[k] }} />
                  {t(`report.crit.${k}` as MessageKey)}
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums">{r.criteria[k].band.toFixed(1)}</p>
              </div>
              <div className="mt-3">
                <BandBar band={r.criteria[k].band} color={CRIT_COLOR[k]} />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">{r.criteria[k].justification}</p>
            </div>
          ))}
        </div>
      </section>

      <Section id="priorities" title={t("report.priorities")} icon="target">
        <ol className="grid gap-4 lg:grid-cols-3">
          {r.priorities.map((p, i) => (
            <li key={i} className="card p-5 sm:p-6">
              <div className="flex gap-4">
                <span className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sun text-base font-extrabold text-ink">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold">{p.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{p.explanation}</p>
                </div>
              </div>
              {p.examples.map((ex, j) => (
                <div key={j} className="mt-4 grid items-stretch gap-2 text-sm sm:grid-cols-[1fr_auto_1fr] lg:grid-cols-1">
                  <div className="rounded-xl bg-coral-soft p-3.5">
                    <p className="eyebrow !text-coral">{t("report.youSaid")}</p>
                    <p className="mt-1 italic leading-relaxed">“{ex.quote}”</p>
                  </div>
                  <span className="hidden items-center text-ink-3 sm:flex lg:hidden">
                    <Icon name="arrow" className="h-5 w-5" />
                  </span>
                  <div className="rounded-xl bg-mint-soft p-3.5">
                    <p className="eyebrow !text-mint">{t("report.better")}</p>
                    <p className="mt-1 leading-relaxed">“{ex.better}”</p>
                  </div>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </Section>

      <Section id="metrics" title={t("report.metrics")} icon="chart">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          <Metric value={r.metrics.wpm} label={t("report.m.wpm")} icon="bolt" />
          <Metric value={r.metrics.pauses_05} label={t("report.m.pauses")} icon="clock" />
          <Metric value={r.metrics.pauses_05_mean} label={t("report.m.pauseMean")} icon="clock" />
          <Metric value={r.metrics.fillers} label={t("report.m.fillers")} icon="message" />
          <Metric value={r.metrics.total_words} label={t("report.m.words")} icon="book" />
          <Metric value={r.metrics.mtld} label={t("report.m.mtld")} icon="sparkles" />
          <Metric value={`${Math.round(r.metrics.b2plus_ratio * 100)}%`} label={t("report.m.b2")} icon="trend" />
        </div>
      </Section>

      <div className={`grid items-start gap-10 ${r.pronunciation ? "lg:grid-cols-2 lg:gap-6" : ""}`}>
      {r.pronunciation && (
        <Section id="pron" title={t("report.pron")} icon="message">
          <div className="card p-5 sm:p-6">
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  ["report.pronAcc", r.pronunciation.accuracy],
                  ["report.pronFlu", r.pronunciation.fluency],
                  ["report.pronPros", r.pronunciation.prosody],
                ] as [MessageKey, number][]
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-paper p-3">
                  <p className="text-xs text-ink-3">{t(k)}</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">{Math.round(v)}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-violet" style={{ width: `${v}%` }} />
                  </div>
                </div>
              ))}
            </div>
            {r.pronunciation.problem_words.length > 0 && (
              <>
                <p className="mt-5 text-sm font-semibold">{t("report.pronWords")}</p>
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

      <Section id="improved" title={t("report.improved")} icon="sparkles">
        <div className="card space-y-4 p-5 text-sm sm:p-6">
          {r.improved_answer.question && <p className="font-display text-lg font-bold">{r.improved_answer.question}</p>}
          <div className={`grid gap-3 ${r.pronunciation ? "md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2" : "md:grid-cols-2"}`}>
            {r.improved_answer.original && (
              <div className="rounded-xl bg-paper p-4">
                <p className="eyebrow">{t("report.original")}</p>
                <p className="mt-1.5 leading-relaxed text-ink-2">{r.improved_answer.original}</p>
              </div>
            )}
            <div className="rounded-xl border border-mint/30 bg-mint-soft p-4">
              <p className="eyebrow !text-mint">{t("report.improvedVersion", { band: r.improved_answer.target_band })}</p>
              <p className="mt-1.5 leading-relaxed">{r.improved_answer.improved}</p>
            </div>
          </div>
          <p className="flex gap-2 leading-relaxed text-ink-2">
            <Icon name="sparkles" className="mt-0.5 h-4 w-4 shrink-0 text-sun" />
            {r.improved_answer.why_ru}
          </p>
        </div>
      </Section>
      </div>

      <VocabForMock sessionId={id} />

      <Section id="transcripts" title={t("report.transcripts")} icon="book">
        <Legend />
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          {r.answers.map((a) => (
            <AnswerBlock key={`${a.part}-${a.order}`} sessionId={id} a={a} />
          ))}
        </div>
      </Section>

      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/dashboard" className="btn btn-secondary">
          {t("report.toDashboard")}
        </Link>
      </div>
    </Container>
  );
}

const SHORT: Record<(typeof CRITERIA)[number], string> = {
  fluency: "Fluency",
  lexical: "Lexical",
  grammar: "Grammar",
  pronunciation: "Pronunc.",
};

/** Белое кольцо балла для синего фона. */
function WhiteRing({ band }: { band: number }) {
  const size = 168;
  const stroke = 14;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#fff"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * band) / 9} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-5xl font-extrabold tabular-nums">{band.toFixed(1)}</span>
        <span className="text-xs font-semibold text-white/70">{t("report.overall")}</span>
      </div>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: Parameters<typeof Icon>[0]["name"]; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32">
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
      {a.answer_id && a.has_audio === false && <p className="mt-4 text-xs text-ink-3">{t("report.audioExpired")}</p>}
      {a.answer_id && a.has_audio !== false && (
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

function Metric({ value, label, icon }: { value: number | string; label: string; icon: Parameters<typeof Icon>[0]["name"] }) {
  return (
    <div className="card p-4">
      <Icon name={icon} className="h-4 w-4 text-ink-3" />
      <p className="font-display mt-2 text-2xl font-extrabold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs leading-snug text-ink-3">{label}</p>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <Container as="main" className="py-16 text-center">
      <div className="mx-auto max-w-md">{children}</div>
    </Container>
  );
}

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <ReportView id={id} />
    </RequireAuth>
  );
}
