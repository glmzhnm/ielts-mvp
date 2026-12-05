"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatDayMonth } from "@/lib/format";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon, type IconName } from "@/components/Icon";
import { Trend, Wave, bandLabel, bandTone } from "@/components/ui";

type MockRow = { id: string; status: string; started_at: string; overall: number | null };
type Best = { correct: number; total: number; band: number | null } | null;
type PracticeTest = { best: Best; parts: { best: Best }[] };
type PracticeOverview = Record<"reading" | "listening", PracticeTest[]>;
type VocabStats = { due: number; added: number; learned: number };
type WritingOverview = { checks: { status: string; overall: number | null }[] };

/** Лучший балл за полный тест вида; partsOnly — проходил только отдельные части. */
function bestOf(tests: PracticeTest[] | undefined): { band: number | null; partsOnly: boolean } {
  const bands = (tests ?? []).map((x) => x.best?.band).filter((b): b is number => b != null);
  const anyPart = (tests ?? []).some((x) => x.parts.some((pt) => pt.best));
  return { band: bands.length ? Math.max(...bands) : null, partsOnly: !bands.length && anyPart };
}

function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [mocks, setMocks] = useState<MockRow[] | null>(null);
  const [vocab, setVocab] = useState<VocabStats | null>(null);
  const [practice, setPractice] = useState<PracticeOverview | null>(null);
  const [writing, setWriting] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  // Номер дня — для «Совета дня» (ленивая инициализация: читаем время один раз)
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));

  useEffect(() => {
    api<MockRow[]>("/api/mocks").then(setMocks).catch(() => setMocks([]));
    api<VocabStats>("/api/vocab").then(setVocab).catch(() => {});
    api<PracticeOverview>("/api/practice").then(setPractice).catch(() => {});
    // Лучший балл Writing за всё время
    api<WritingOverview>("/api/writing")
      .then((w) => {
        const bands = w.checks.map((c) => c.overall).filter((b): b is number => b != null);
        if (bands.length) setWriting(Math.max(...bands));
      })
      .catch(() => {});
  }, []);

  if (!user) return null;
  const total = user.free_mocks_left + user.paid_mocks_left;
  const unfinished = mocks?.find((m) => m.status === "in_progress");

  async function startMock() {
    setError("");
    setStarting(true);
    try {
      const r = await api<{ session_id: string }>("/api/mocks", { method: "POST" });
      router.push(`/mock/${r.session_id}`);
    } catch (e) {
      setStarting(false);
      if (e instanceof ApiError && e.status === 403) router.push("/consent?next=/dashboard");
      else if (e instanceof ApiError && e.status === 402) setError(t("exam.noMocks"));
      else setError(t("exam.startFailed"));
    }
  }

  const scored = (mocks ?? []).filter((m) => m.overall != null);
  const lastBand = scored[0]?.overall ?? null;
  const trend = scored.slice(0, 8).map((m) => m.overall as number).reverse();
  const delta = trend.length >= 2 ? trend[trend.length - 1] - trend[trend.length - 2] : null;
  // «Совет дня» меняется раз в сутки
  const tips: MessageKey[] = ["dash.tip1", "dash.tip2", "dash.tip3", "dash.tip4", "dash.tip5", "dash.tip6"];
  const tip = tips[day % tips.length];
  const today = formatDayMonth(new Date(), { weekday: true });

  return (
    <Container as="main" className="space-y-6 py-6 lg:py-8">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{today}</p>
          <h1 className="mt-1.5 text-3xl font-extrabold">{user.name ? t("dash.hello", { name: user.name }) : t("dash.helloAnon")}</h1>
          <p className="mt-1 text-ink-2">{t("dash.subtitle")}</p>
        </div>
      </div>

      {/* lg: [синяя карточка | прогресс | мои экзамены (2 ряда)] / [совет дня на 2 колонки] */}
      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr_1.2fr] lg:grid-rows-[auto_auto_1fr]">
        {/* Главная карточка: сколько моков и кнопка старта */}
        <section className="gradient-brand rise relative overflow-hidden rounded-[1.75rem] p-6" style={{ animationDelay: "0.05s" }}>
          <Wave className="pointer-events-none absolute -bottom-2 right-0 h-20 opacity-20" bars={26} color="#fff" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-white/75">{t("dash.available")}</p>
              <p className="font-display mt-1 text-5xl font-extrabold tabular-nums">{total}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {user.free_mocks_left > 0 && <span className="chip glass">{t("dash.freeLeft", { n: user.free_mocks_left })}</span>}
                <span className="chip glass">{t("dash.paidLeft", { n: user.paid_mocks_left })}</span>
                {user.paid_mocks_left > 0 && user.paid_mocks_expire_at && (
                  <span className="chip glass">{t("dash.paidUntil", { date: formatDate(user.paid_mocks_expire_at) })}</span>
                )}
              </div>
            </div>
            <span className="glass hidden h-12 w-12 items-center justify-center rounded-2xl sm:flex">
              <Icon name="headphones" className="h-6 w-6" />
            </span>
          </div>
          <div className="relative mt-6">
            {unfinished || total > 0 ? (
              <button onClick={startMock} disabled={starting} className="btn btn-lg w-full bg-white text-brand shadow-lg hover:bg-brand-soft">
                <Icon name="mic" />
                {unfinished ? t("exam.continue") : t("dash.start")}
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-white/85">{t("dash.noMocks")}</p>
                <Link href="/buy" className="btn btn-lg w-full bg-white text-brand hover:bg-brand-soft">
                  <Icon name="cart" />
                  {t("dash.buy")}
                </Link>
              </div>
            )}
            {error && <p className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-sm">{error}</p>}
            <Link href="/mic-test" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 hover:text-white">
              <Icon name="mic" className="h-4 w-4" />
              {t("dash.tilesMic")}
            </Link>
          </div>
        </section>

        {/* Прогресс */}
        <section className="card rise flex flex-col p-6" style={{ animationDelay: "0.1s" }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">{t("dash.progress")}</p>
              {lastBand != null ? (
                <>
                  <p className="font-display mt-1.5 text-4xl font-extrabold tabular-nums">{lastBand.toFixed(1)}</p>
                  <p className="text-sm text-ink-3">{bandLabel(lastBand)}</p>
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("dash.progressEmpty")}</p>
              )}
            </div>
            {delta != null && delta !== 0 && (
              <span className={`chip ${delta > 0 ? "bg-mint-soft text-mint" : "bg-coral-soft text-coral"}`}>
                {delta > 0 ? "+" : ""}
                {delta.toFixed(1)}
              </span>
            )}
          </div>
          <div className="mt-auto pt-3">
            {trend.length >= 2 ? (
              <Trend values={trend} />
            ) : (
              <div className="flex h-24 items-end gap-2">
                {[0.3, 0.45, 0.4, 0.6, 0.55, 0.75].map((h, i) => (
                  <span key={i} className="flex-1 rounded-t-lg bg-paper" style={{ height: `${h * 100}%` }} />
                ))}
              </div>
            )}
          </div>
        </section>


        <PracticeCard data={practice} writing={writing} />
        <VocabCard data={vocab} />

        {/* Мои экзамены: на lg — правая колонка на оба ряда, длинный список прокручивается внутри */}
        <section className="rise flex min-h-0 flex-col lg:col-start-3 lg:row-span-2 lg:row-start-1" style={{ animationDelay: "0.15s" }}>
          <h2 className="mb-3 text-lg font-bold">{t("dash.history")}</h2>
          {mocks === null && (
            <div className="card space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton h-12" />
              ))}
            </div>
          )}
          {mocks?.length === 0 && (
            <div className="card flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-3">
                <Icon name="calendar" className="h-6 w-6" />
              </span>
              <p className="text-sm text-ink-2">{t("dash.historyEmpty")}</p>
              <p className="max-w-xs text-xs leading-relaxed text-ink-3">{t("dash.historyEmptyHint")}</p>
              <Link href="/mic-test" className="btn btn-secondary btn-sm mt-1">
                <Icon name="mic" className="h-4 w-4" />
                {t("dash.tilesMic")}
              </Link>
            </div>
          )}
          {!!mocks?.length && (
            <ul className="card divide-y divide-line overflow-hidden lg:max-h-[30rem] lg:overflow-y-auto">
              {mocks.map((m) => (
                <li key={m.id}>
                  <Link
                    href={m.status === "in_progress" ? `/mock/${m.id}` : `/report/${m.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
                  >
                    <BandBadge band={m.overall} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {formatDayMonth(m.started_at)}
                      </span>
                      <span className="block truncate text-xs text-ink-3">
                        {m.overall != null ? bandLabel(m.overall) : t(`dash.status.${m.status}` as MessageKey)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 text-sm font-semibold text-brand">
                      {m.status === "in_progress" ? t("dash.continue") : t("dash.open")}
                      <Icon name="arrow" className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Совет дня: на lg — нижняя строка на всю ширину */}
        <aside className="card rise relative flex items-start gap-4 overflow-hidden p-5 lg:col-span-3" style={{ animationDelay: "0.2s" }}>
          <span className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-sun-soft" />
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sun text-ink">
            <Icon name="sparkles" className="h-5 w-5" />
          </span>
          <div className="relative">
            <p className="eyebrow">{t("dash.tipTitle")}</p>
            <p className="mt-1 leading-relaxed text-ink-2">{t(tip)}</p>
          </div>
        </aside>
      </div>
    </Container>
  );
}

/** Лучший результат Reading, Listening и Writing и ссылка в практику. */
function PracticeCard({ data, writing }: { data: PracticeOverview | null; writing: number | null }) {
  const rows: [string, IconName, string, ReturnType<typeof bestOf>][] = [
    ["Reading", "book", "bg-violet-soft text-violet", bestOf(data?.reading)],
    ["Listening", "headphones", "bg-mint-soft text-mint", bestOf(data?.listening)],
    ["Writing", "pen", "bg-sun-soft text-[#a26b00]", { band: writing, partsOnly: false }],
  ];
  const empty = rows.every(([, , , r]) => r.band == null && !r.partsOnly);
  return (
    <section className="card rise flex flex-col p-6" style={{ animationDelay: "0.12s" }}>
      <p className="eyebrow">{t("nav.practice")}</p>
      {data === null ? (
        <div className="mt-3 space-y-2">
          <div className="skeleton h-12" />
          <div className="skeleton h-12" />
          <div className="skeleton h-12" />
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map(([label, icon, tone, r]) => (
            <li key={label} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-2.5 ring-1 ring-line/70">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon name={icon} className="h-4.5 w-4.5" />
              </span>
              <span className="flex-1 text-sm font-semibold">{label}</span>
              {r.band != null ? (
                <span className={`chip tabular-nums ${bandTone(r.band)}`}>{r.band.toFixed(1)}</span>
              ) : (
                <span className="text-xs text-ink-3">{r.partsOnly ? t("dash.practicePartOnly") : "—"}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {empty && data !== null && <p className="mt-3 text-sm leading-relaxed text-ink-2">{t("dash.practiceEmpty")}</p>}
      <div className="min-h-4 flex-1" />
      <Link href="/practice" className="btn btn-secondary w-full">
        {t("dash.practiceOpen")}
        <Icon name="arrow" className="h-4 w-4" />
      </Link>
    </section>
  );
}

/** Словарь: сколько слов ждёт повторения, сколько в колоде и выучено. */
function VocabCard({ data }: { data: VocabStats | null }) {
  const stats: [number, string][] = [
    [data?.due ?? 0, t("vocab.statDue")],
    [data?.added ?? 0, t("vocab.statAdded")],
    [data?.learned ?? 0, t("vocab.statLearned")],
  ];
  return (
    <section className="card rise flex flex-col p-6" style={{ animationDelay: "0.14s" }}>
      <p className="eyebrow">{t("dash.tilesVocab")}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {stats.map(([n, label], i) => (
          <div key={label} className={`rounded-2xl p-3 text-center ${i === 0 && n > 0 ? "bg-sun-soft" : "bg-surface-2 ring-1 ring-line/70"}`}>
            <p className="font-display text-2xl font-extrabold tabular-nums">{data ? n : "·"}</p>
            <p className="mt-0.5 text-[11px] leading-tight text-ink-3">{label}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-2">{t("dash.tilesVocabHint")}</p>
      <div className="min-h-4 flex-1" />
      {data && data.due > 0 ? (
        <Link href="/vocab/review" className="btn btn-primary w-full">
          <Icon name="repeat" className="h-4 w-4" />
          {t("vocab.reviewCta", { n: data.due })}
        </Link>
      ) : (
        <Link href="/vocab" className="btn btn-secondary w-full">
          {t("vocab.allTopics")}
          <Icon name="arrow" className="h-4 w-4" />
        </Link>
      )}
    </section>
  );
}

function BandBadge({ band }: { band: number | null }) {
  if (band == null)
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-paper text-ink-3">
        <Icon name="clock" className="h-5 w-5" />
      </span>
    );
  return (
    <span className={`font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold tabular-nums ${bandTone(band)}`}>
      {band.toFixed(1)}
    </span>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <Dashboard />
    </RequireAuth>
  );
}
