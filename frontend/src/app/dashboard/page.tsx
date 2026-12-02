"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey, intlLocale } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon, type IconName } from "@/components/Icon";
import { Trend, Wave, bandLabel, bandTone } from "@/components/ui";

type MockRow = { id: string; status: string; started_at: string; overall: number | null };

function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [mocks, setMocks] = useState<MockRow[] | null>(null);
  const [vocabDue, setVocabDue] = useState(0);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  // Номер дня — для «Совета дня» (ленивая инициализация: читаем время один раз)
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));

  useEffect(() => {
    api<MockRow[]>("/api/mocks").then(setMocks).catch(() => setMocks([]));
    api<{ due: number }>("/api/vocab").then((r) => setVocabDue(r.due)).catch(() => {});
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
  const tiles: [string, IconName, string, string, string][] = [
    ["/practice", "headphones", t("dash.tilesPractice"), t("dash.tilesPracticeHint"), "bg-violet-soft text-violet"],
    [
      vocabDue > 0 ? "/vocab/review" : "/vocab",
      "book",
      t("dash.tilesVocab"),
      vocabDue > 0 ? t("dash.tilesVocabDue", { n: vocabDue }) : t("dash.tilesVocabHint"),
      "bg-brand-soft text-brand",
    ],
    ["/mic-test", "mic", t("dash.tilesMic"), t("dash.tilesMicHint"), "bg-mint-soft text-mint"],
    ["/profile", "target", t("dash.tilesProfile"), t("dash.tilesProfileHint"), "bg-coral-soft text-coral"],
    ["/buy", "cart", t("dash.tilesBuy"), t("dash.tilesBuyHint"), "bg-sun-soft text-[#a26b00]"],
  ];
  const today = new Date().toLocaleDateString(intlLocale(), { weekday: "long", day: "numeric", month: "long" });

  // Кнопки-ссылки: на lg — компактные «пилюли» справа от приветствия, на мобильных — карточки под главной карточкой
  const tileLinks = (compact: boolean) =>
    tiles.map(([href, icon, title, hint, tone]) =>
      compact ? (
        <Link key={href} href={href} title={hint} className="card card-hover flex items-center gap-2.5 py-2 pl-2 pr-4 text-sm font-semibold">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tone}`}>
            <Icon name={icon} className="h-4 w-4" />
          </span>
          {title}
        </Link>
      ) : (
        <Link key={href} href={href} className="card card-hover flex items-center gap-4 p-4">
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
            <Icon name={icon} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">{title}</span>
            <span className="block text-xs leading-snug text-ink-3">{hint}</span>
          </span>
          <Icon name="chevron" className="h-4 w-4 text-ink-3" />
        </Link>
      ),
    );

  return (
    <Container as="main" className="space-y-6 py-6 lg:py-8">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{today}</p>
          <h1 className="mt-1.5 text-3xl font-extrabold">{user.name ? t("dash.hello", { name: user.name }) : t("dash.helloAnon")}</h1>
          <p className="mt-1 text-ink-2">{t("dash.subtitle")}</p>
        </div>
        <nav className="hidden gap-2 lg:flex">{tileLinks(true)}</nav>
      </div>

      {/* lg: [синяя карточка | прогресс | мои экзамены (2 ряда)] / [совет дня на 2 колонки] */}
      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr_1.2fr] lg:grid-rows-[auto_1fr]">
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

        {/* Кнопки на мобильных и планшетах */}
        <section className="grid gap-3 sm:grid-cols-2 lg:hidden">{tileLinks(false)}</section>

        {/* Мои экзамены: на lg — правая колонка на оба ряда, длинный список прокручивается внутри */}
        <section className="rise flex min-h-0 flex-col lg:row-span-2" style={{ animationDelay: "0.15s" }}>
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
            </div>
          )}
          {!!mocks?.length && (
            <ul className="card divide-y divide-line overflow-hidden lg:max-h-[22rem] lg:overflow-y-auto">
              {mocks.map((m) => (
                <li key={m.id}>
                  <Link
                    href={m.status === "in_progress" ? `/mock/${m.id}` : `/report/${m.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
                  >
                    <BandBadge band={m.overall} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {new Date(m.started_at).toLocaleDateString(intlLocale(), { day: "numeric", month: "long" })}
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

        {/* Совет дня: на lg — под синей карточкой и прогрессом, в одну строку */}
        <aside className="card rise relative flex items-start gap-4 overflow-hidden p-5 lg:col-span-2" style={{ animationDelay: "0.2s" }}>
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
      {error && <p className="notice notice-error">{error}</p>}
    </Container>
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
