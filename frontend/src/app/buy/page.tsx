"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { openExternal } from "@/lib/telegram";
import { useQueryParam } from "@/lib/useQuery";
import { RequireAuth } from "@/components/RequireAuth";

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

  return (
    <main className="mx-auto w-full max-w-md space-y-6 p-6">
      <div>
        <h1 className="text-xl font-semibold">{t("buy.title")}</h1>
        <p className="mt-1 text-sm text-stone-600">{t("buy.subtitle")}</p>
      </div>
      {failed && <p className="text-sm text-red-600">{t("buy.failed")}</p>}

      {!order && (
        <div className="space-y-3">
          {pkgs.map((p) => (
            <div key={p.code} className="flex items-center justify-between rounded-lg border border-stone-200 bg-white p-4">
              <div>
                <p className="font-medium">{p.title}</p>
                <p className="text-sm text-stone-500">
                  {p.amount_kzt < p.regular_amount_kzt && (
                    <span className="mr-1 line-through">{p.regular_amount_kzt.toLocaleString("ru-RU")} ₸</span>
                  )}
                  {p.amount_kzt.toLocaleString("ru-RU")} ₸ ·{" "}
                  {t("buy.perMock", { price: Math.round(p.amount_kzt / p.mocks).toLocaleString("ru-RU") })}
                </p>
              </div>
              <button onClick={() => buy(p.code)} className="rounded-md bg-stone-900 px-4 py-2 text-white">
                {t("buy.button")}
              </button>
            </div>
          ))}
        </div>
      )}

      {order?.mode === "fake_door" && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-medium">{t("buy.fakeDoorTitle")}</p>
          <p className="mt-1">{t("buy.fakeDoorText")}</p>
          {sent ? (
            <p className="mt-3 text-emerald-700">{t("buy.thanks")}</p>
          ) : (
            <form onSubmit={sendContact} className="mt-3 flex gap-2">
              <input
                required
                minLength={3}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={t("buy.contact")}
                className="flex-1 rounded-md border border-stone-300 px-3 py-2"
              />
              <button className="rounded-md bg-stone-900 px-3 py-2 text-white">{t("buy.sendContact")}</button>
            </form>
          )}
        </div>
      )}

      {order?.mode === "manual" && (
        <div className="rounded-lg border border-stone-300 bg-white p-4 text-sm">
          <p className="font-medium">{t("buy.manualTitle", { id: order.order_id })}</p>
          <p className="mt-1">{order.instructions}</p>
        </div>
      )}

      {order?.mode === "redirect" && <p className="text-sm">{t("buy.redirecting")}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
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
