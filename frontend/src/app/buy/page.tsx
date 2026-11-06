"use client";

import { useEffect, useState } from "react";
import { t, intlLocale } from "@/i18n";
import { api } from "@/lib/api";
import { formatUntil } from "@/lib/format";
import { openExternal } from "@/lib/telegram";
import { useQueryParam } from "@/lib/useQuery";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { SellerContact } from "@/components/SellerContact";

type Pkg = {
  code: string;
  mocks: number;
  bonus_mocks: number;
  amount_kzt: number;
  regular_amount_kzt: number;
  discount_pct: number;
  promo: "intro" | "upgrade" | null;
  promo_until: string | null;
  title: string;
};
/** Название пакета на языке интерфейса: «1 мок / 3 мока / 5 моков», «1 mock / 3 mocks». */
function packTitle(n: number): string {
  const cat = new Intl.PluralRules(intlLocale()).select(n);
  return t(cat === "one" ? "buy.packOne" : cat === "few" ? "buy.packFew" : "buy.packMany", { n });
}

type OrderResp = { order_id: number; mode: "fake_door" | "manual" | "redirect"; redirect_url: string | null; instructions: string | null };

function Buy() {
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [validDays, setValidDays] = useState(90);
  const [order, setOrder] = useState<OrderResp | null>(null);
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const failed = useQueryParam("failed");

  useEffect(() => {
    api<{ packages: Pkg[]; valid_days: number }>("/api/payments/packages").then((r) => {
      setPkgs(r.packages);
      setValidDays(r.valid_days);
    });
  }, []);

  async function buy(code: string) {
    setError("");
    try {
      const r = await api<OrderResp>("/api/orders", { body: { package_code: code } });
      setOrder(r);
      if (r.mode === "redirect" && r.redirect_url) openExternal(r.redirect_url);
    } catch {
      setError(t("common.error"));
    }
  }

  async function sendContact(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    await api(`/api/orders/${order.order_id}/contact`, { body: { contact } });
    setSent(true);
  }

  // «Выгоднее всего» — пакет с минимальной ценой за мок (без учёта личных акций)
  const best = pkgs.reduce<Pkg | null>((b, p) => (!b || p.discount_pct > b.discount_pct ? p : b), null);
  // Выделяем пакет с личной акцией (зачёт первого мока, вступительная цена), иначе — самый выгодный
  const featuredCode = (pkgs.find((x) => x.promo === "upgrade") ?? pkgs.find((x) => x.promo === "intro") ?? best)?.code;
  const features = [t("buy.f1"), t("buy.f2"), t("buy.f3"), t("buy.f4")];

  return (
    <Container as="main" className="space-y-10 py-8 sm:py-12">
      <PageHeader eyebrow={t("buy.eyebrow")} title={t("buy.title")} subtitle={t("buy.subtitle")} />
      {failed && <p className="notice notice-error">{t("buy.failed")}</p>}

      {!order && (
        <div className="grid gap-5 md:grid-cols-3">
          {pkgs.length === 0 && [0, 1, 2].map((i) => <div key={i} className="skeleton h-96" />)}
          {pkgs.map((p, i) => {
            const featured = p.code === featuredCode;
            const discounted = p.amount_kzt < p.regular_amount_kzt;
            return (
              <div
                key={p.code}
                className={`rise relative flex flex-col rounded-[1.5rem] p-7 ${
                  featured ? "gradient-brand shadow-[0_30px_60px_-30px_rgb(54_81_212/0.7)]" : "card"
                }`}
                style={{ animationDelay: `${i * 0.06}s` }}
              >
                <div className="absolute -top-3 left-6 flex gap-2">
                  {p.promo === "intro" && <span className="chip bg-sun text-ink shadow-sm">{t("buy.introBadge")}</span>}
                  {p.promo === "upgrade" && <span className="chip bg-sun text-ink shadow-sm">{t("buy.upgradeBadge")}</span>}
                  {!p.promo && !p.bonus_mocks && best?.code === p.code && (
                    <span className="chip bg-mint text-white shadow-sm">{t("buy.bestBadge")}</span>
                  )}
                  {p.bonus_mocks > 0 && (
                    <span className="chip bg-sun text-ink shadow-sm">{t("buy.bonusBadge", { n: p.mocks, b: p.bonus_mocks })}</span>
                  )}
                  {p.discount_pct > 0 && <span className="chip bg-coral text-white shadow-sm">−{p.discount_pct}%</span>}
                </div>
                <p className="font-display text-lg font-bold">
                  {packTitle(p.mocks)}
                  {p.bonus_mocks > 0 && (
                    <span className={featured ? "text-sun" : "text-mint"}> {t("buy.bonusGift", { b: p.bonus_mocks })}</span>
                  )}
                </p>
                <p className="mt-4 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-extrabold tabular-nums">{p.amount_kzt.toLocaleString(intlLocale())}</span>
                  <span className="font-display text-2xl font-extrabold">₸</span>
                  {discounted && (
                    <span className={`ml-1 text-sm line-through ${featured ? "text-white/60" : "text-ink-3"}`}>
                      {p.regular_amount_kzt.toLocaleString(intlLocale())} ₸
                    </span>
                  )}
                </p>
                <p className={`mt-1 text-sm ${featured ? "text-white/75" : "text-ink-3"}`}>
                  {t("buy.perMock", { price: Math.round(p.amount_kzt / (p.mocks + p.bonus_mocks)).toLocaleString(intlLocale()) })}
                  {discounted && (
                    <>
                      {" · "}
                      <span className={`font-semibold ${featured ? "text-sun" : "text-mint"}`}>
                        {t("buy.save", { amount: (p.regular_amount_kzt - p.amount_kzt).toLocaleString(intlLocale()) })}
                      </span>
                    </>
                  )}
                </p>
                {p.promo === "upgrade" && p.promo_until && (
                  <p className={`mt-2 text-sm font-semibold ${featured ? "text-white" : "text-ink"}`}>
                    {t("buy.upgradeUntil", { until: formatUntil(p.promo_until) })}
                  </p>
                )}
                <ul className={`my-7 space-y-2.5 text-sm ${featured ? "text-white/90" : "text-ink-2"}`}>
                  {features.map((f) => (
                    <li key={f} className="flex gap-2.5">
                      <Icon name="check" className={`h-4 w-4 shrink-0 ${featured ? "text-sun" : "text-mint"}`} strokeWidth={2.6} />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => buy(p.code)}
                  className={`btn btn-lg mt-auto w-full ${featured ? "bg-white text-brand hover:bg-brand-soft" : "btn-secondary"}`}
                >
                  {t("buy.button")}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {order?.mode === "fake_door" && (
        <div className="card rise mx-auto max-w-xl p-6 sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sun-soft text-[#a26b00]">
            <Icon name="clock" className="h-6 w-6" />
          </span>
          <p className="mt-5 text-2xl font-extrabold">{t("buy.fakeDoorTitle")}</p>
          <p className="mt-2 leading-relaxed text-ink-2">{t("buy.fakeDoorText")}</p>
          {sent ? (
            <p className="notice notice-ok mt-5 flex gap-2">
              <Icon name="check" className="h-5 w-5 shrink-0" strokeWidth={2.4} />
              {t("buy.thanks")}
            </p>
          ) : (
            <form onSubmit={sendContact} className="mt-5 flex flex-col gap-2 sm:flex-row">
              <input
                required
                minLength={3}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={t("buy.contact")}
                className="input flex-1"
              />
              <button className="btn btn-primary">{t("buy.sendContact")}</button>
            </form>
          )}
        </div>
      )}

      {order?.mode === "manual" && (
        <div className="card rise mx-auto max-w-xl p-6 sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Icon name="wallet" className="h-6 w-6" />
          </span>
          <p className="mt-5 text-2xl font-extrabold">{t("buy.manualTitle", { id: order.order_id })}</p>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-2">{order.instructions}</p>
        </div>
      )}

      {order?.mode !== "redirect" && <SellerContact />}

      {order?.mode === "redirect" && <p className="text-center text-ink-2">{t("buy.redirecting")}</p>}
      {error && <p className="notice notice-error">{error}</p>}

      <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
        <Icon name="shield" className="h-4 w-4" />
        {t("buy.trust")} {t("buy.validity", { days: validDays })}
      </p>
    </Container>
  );
}

export default function BuyPage() {
  return (
    <RequireAuth>
      <Buy />
    </RequireAuth>
  );
}
