"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";
import { Icon, type IconName } from "@/components/Icon";

type MockRow = { id: string; status: string; started_at: string; overall: number | null };

function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [mocks, setMocks] = useState<MockRow[] | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api<MockRow[]>("/api/mocks").then(setMocks).catch(() => setMocks([]));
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

  const lastBand = mocks?.find((m) => m.overall != null)?.overall;
  const tiles: [string, IconName, string, string, string][] = [
    ["/mic-test", "mic", t("dash.tilesMic"), t("dash.tilesMicHint"), "bg-mint-soft text-mint"],
    ["/profile", "target", t("dash.tilesProfile"), t("dash.tilesProfileHint"), "bg-violet-soft text-violet"],
    ["/buy", "cart", t("dash.tilesBuy"), t("dash.tilesBuyHint"), "bg-sun-soft text-[#a26b00]"],
  ];

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold">{user.name ? t("dash.hello", { name: user.name }) : t("dash.helloAnon")}</h1>
        <p className="mt-2 text-ink-2">{t("dash.subtitle")}</p>
      </div>

      {/* Главная карточка: сколько моков и кнопка старта */}
      <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-white/5" />
        <div className="pointer-events-none absolute right-8 top-8 h-3 w-3 rounded-full bg-sun" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="flex gap-8">
            <div>
              <p className="text-sm text-white/75">{t("dash.available")}</p>
              <p className="font-display mt-1 text-5xl font-extrabold tabular-nums">{total}</p>
            </div>
            {lastBand != null && (
              <div>
                <p className="text-sm text-white/75">{t("dash.lastBand")}</p>
                <p className="font-display mt-1 text-5xl font-extrabold tabular-nums">{lastBand.toFixed(1)}</p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="chip bg-white/15">{t("dash.freeLeft", { n: user.free_mocks_left })}</span>
            <span className="chip bg-white/15">{t("dash.paidLeft", { n: user.paid_mocks_left })}</span>
          </div>
        </div>
        <div className="relative mt-6">
          {unfinished || total > 0 ? (
            <button onClick={startMock} disabled={starting} className="btn btn-lg w-full bg-white text-brand hover:bg-brand-soft sm:w-auto">
              <Icon name="mic" />
              {unfinished ? t("exam.continue") : t("dash.start")}
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-white/85">{t("dash.noMocks")}</p>
              <Link href="/buy" className="btn btn-lg w-full bg-white text-brand hover:bg-brand-soft sm:w-auto">
                <Icon name="cart" />
                {t("dash.buy")}
              </Link>
            </div>
          )}
        </div>
      </section>
      {error && <p className="notice notice-error">{error}</p>}

      <section className="grid gap-3 sm:grid-cols-3">
        {tiles.map(([href, icon, title, hint, tone]) => (
          <Link key={href} href={href} className="card group flex items-center gap-4 p-4 transition hover:-translate-y-0.5">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
              <Icon name={icon} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-xs leading-snug text-ink-3">{hint}</span>
            </span>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">{t("dash.history")}</h2>
        {mocks?.length === 0 && (
          <div className="card flex items-center gap-3 p-5 text-sm text-ink-3">
            <Icon name="clock" className="h-5 w-5" />
            {t("dash.historyEmpty")}
          </div>
        )}
        {!!mocks?.length && (
          <ul className="card divide-y divide-line overflow-hidden">
            {mocks.map((m) => (
              <li key={m.id}>
                <Link
                  href={m.status === "in_progress" ? `/mock/${m.id}` : `/report/${m.id}`}
                  className="flex items-center gap-4 p-4 transition hover:bg-surface-2"
                >
                  <BandBadge band={m.overall} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {new Date(m.started_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {m.overall != null ? t("dash.band", { band: m.overall }) : t(`dash.status.${m.status}` as MessageKey)}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-sm font-medium text-brand">
                    {m.status === "in_progress" ? t("dash.continue") : t("dash.open")}
                    <Icon name="arrow" className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function BandBadge({ band }: { band: number | null }) {
  if (band == null)
    return (
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-paper text-ink-3">
        <Icon name="clock" className="h-5 w-5" />
      </span>
    );
  // Цвет по уровню: до 5.5 — тёплый, 6–6.5 — синий, от 7 — мятный
  const tone = band >= 7 ? "bg-mint-soft text-mint" : band >= 6 ? "bg-brand-soft text-brand" : "bg-sun-soft text-[#a26b00]";
  return (
    <span className={`font-display flex h-11 w-11 items-center justify-center rounded-2xl text-sm font-extrabold tabular-nums ${tone}`}>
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
