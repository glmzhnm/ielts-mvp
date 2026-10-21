"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { openExternal } from "@/lib/telegram";
import { useQueryParam } from "@/lib/useQuery";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";

type Pkg = { code: string; mocks: number; amount_kzt: number; regular_amount_kzt: number; title: string };
type OrderResp = { order_id: number; mode: "fake_door" | "manual" | "redirect"; redirect_url: string | null; instructions: string | null };

function Buy() {
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [order, setOrder] = useState<OrderResp | null>(null);
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const failed = useQueryParam("failed");

  useEffect(() => {
    api<{ packages: Pkg[] }>("/api/payments/packages").then((r) => setPkgs(r.packages));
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

  // «Выгоднее всего» — пакет с минимальной ценой за мок по обычной цене
  const best = pkgs.reduce<Pkg | null>((b, p) => (!b || p.regular_amount_kzt / p.mocks < b.regular_amount_kzt / b.mocks ? p : b), null);
  const hasIntro = pkgs.some((x) => x.amount_kzt < x.regular_amount_kzt);
  const features = [t("buy.f1"), t("buy.f2"), t("buy.f3"), t("buy.f4")];

  return (
    <Container as="main" className="space-y-10 py-8 sm:py-12">
      <PageHeader eyebrow={t("buy.eyebrow")} title={t("buy.title")} subtitle={t("buy.subtitle")} />
      {failed && <p className="notice notice-error">{t("buy.failed")}</p>}

      {!order && (
        <div className="grid gap-5 md:grid-cols-3">
          {pkgs.length === 0 && [0, 1, 2].map((i) => <div key={i} className="skeleton h-96" />)}
          {pkgs.map((p, i) => {
            const intro = p.amount_kzt < p.regular_amount_kzt;
            const featured = intro || (!hasIntro && best?.code === p.code);
            return (
              <div
                key={p.code}
                className={`rise relative flex flex-col rounded-[1.5rem] p-7 ${
                  featured ? "gradient-brand shadow-[0_30px_60px_-30px_rgb(54_81_212/0.7)]" : "card"
                }`}
                style={{ animationDelay: `${i * 0.06}s` }}
              >
                {intro && <span className="chip absolute -top-3 left-6 bg-sun text-ink shadow-sm">{t("buy.introBadge")}</span>}
                {!intro && best?.code === p.code && (
                  <span className="chip absolute -top-3 left-6 bg-mint text-white shadow-sm">{t("buy.bestBadge")}</span>
                )}
                <p className="font-display text-lg font-bold">{p.title}</p>
                <p className="mt-4 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-extrabold tabular-nums">{p.amount_kzt.toLocaleString("ru-RU")}</span>
                  <span className="font-display text-2xl font-extrabold">₸</span>
                  {intro && (
                    <span className={`ml-1 text-sm line-through ${featured ? "text-white/60" : "text-ink-3"}`}>
                      {p.regular_amount_kzt.toLocaleString("ru-RU")} ₸
                    </span>
                  )}
                </p>
                <p className={`mt-1 text-sm ${featured ? "text-white/75" : "text-ink-3"}`}>
                  {t("buy.perMock", { price: Math.round(p.amount_kzt / p.mocks).toLocaleString("ru-RU") })}
                </p>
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

      {order?.mode === "redirect" && <p className="text-center text-ink-2">{t("buy.redirecting")}</p>}
      {error && <p className="notice notice-error">{error}</p>}

      <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
        <Icon name="shield" className="h-4 w-4" />
        {t("buy.trust")}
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
