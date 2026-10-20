"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { openExternal } from "@/lib/telegram";
import { useQueryParam } from "@/lib/useQuery";
import { RequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";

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

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold">{t("buy.title")}</h1>
        <p className="mt-2 text-ink-2">{t("buy.subtitle")}</p>
      </div>
      {failed && <p className="notice notice-error">{t("buy.failed")}</p>}

      {!order && (
        <div className="grid gap-4 sm:grid-cols-3">
          {pkgs.map((p) => {
            const intro = p.amount_kzt < p.regular_amount_kzt;
            const featured = intro || (best?.code === p.code && !pkgs.some((x) => x.amount_kzt < x.regular_amount_kzt));
            return (
              <div
                key={p.code}
                className={`card relative flex flex-col p-6 ${featured ? "ring-2 ring-brand" : ""}`}
              >
                {intro && <span className="chip absolute -top-3 left-5 bg-sun text-ink">{t("buy.introBadge")}</span>}
                {!intro && best?.code === p.code && (
                  <span className="chip absolute -top-3 left-5 bg-mint text-white">{t("buy.bestBadge")}</span>
                )}
                <p className="font-display text-lg font-bold">{p.title}</p>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="font-display text-4xl font-extrabold tabular-nums">{p.amount_kzt.toLocaleString("ru-RU")} ₸</span>
                  {intro && (
                    <span className="text-sm text-ink-3 line-through">{p.regular_amount_kzt.toLocaleString("ru-RU")} ₸</span>
                  )}
                </p>
                <p className="mt-1 text-sm text-ink-3">
                  {t("buy.perMock", { price: Math.round(p.amount_kzt / p.mocks).toLocaleString("ru-RU") })}
                </p>
                <button onClick={() => buy(p.code)} className={`btn mt-6 w-full ${featured ? "btn-primary" : "btn-secondary"}`}>
                  {t("buy.button")}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {order?.mode === "fake_door" && (
        <div className="card p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sun-soft text-[#a26b00]">
            <Icon name="clock" />
          </span>
          <p className="mt-4 text-lg font-bold">{t("buy.fakeDoorTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("buy.fakeDoorText")}</p>
          {sent ? (
            <p className="notice notice-ok mt-4">{t("buy.thanks")}</p>
          ) : (
            <form onSubmit={sendContact} className="mt-4 flex flex-col gap-2 sm:flex-row">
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
        <div className="card p-6 text-sm">
          <p className="text-lg font-bold">{t("buy.manualTitle", { id: order.order_id })}</p>
          <p className="mt-2 leading-relaxed text-ink-2">{order.instructions}</p>
        </div>
      )}

      {order?.mode === "redirect" && <p className="text-sm text-ink-2">{t("buy.redirecting")}</p>}
      {error && <p className="notice notice-error">{error}</p>}
    </main>
  );
}

export default function BuyPage() {
  return (
    <RequireAuth>
      <Buy />
    </RequireAuth>
  );
}
