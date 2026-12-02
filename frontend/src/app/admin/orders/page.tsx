"use client";

import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtShort } from "@/lib/admin";
import { formatMoney } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { PageTitle, Stat, StatusPill } from "@/components/AdminUi";

type O = {
  id: number;
  user: string;
  package_code: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  contact: string | null;
  created_at: string;
};

export default function AdminOrders() {
  const [rows, setRows] = useState<O[]>([]);
  const load = useCallback(() => adminApi<O[]>("/api/admin/orders").then(setRows), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: number, action: "confirm" | "cancel" | "delete") {
    // Отмена оплаченного и удаление снимают начисленные моки — переспрашиваем
    if (action === "delete" && !window.confirm(t("admin.deleteConfirm", { id }))) return;
    if (action === "cancel" && !window.confirm(t("admin.cancelConfirm", { id }))) return;
    const req =
      action === "delete"
        ? adminApi(`/api/admin/orders/${id}`, { method: "DELETE" })
        : adminApi(`/api/admin/orders/${id}/${action}`, { method: "POST" });
    await req.catch(() => {});
    void load();
  }

  const paid = rows.filter((o) => o.status === "paid");
  const open = rows.filter((o) => o.status === "created");
  // Выручка по валютам: старые заказы в тенге, новые в долларах — не складываем разное
  const byCurrency = paid.reduce<Record<string, number>>((a, o) => ({ ...a, [o.currency]: (a[o.currency] ?? 0) + o.amount }), {});
  const revenue = Object.entries(byCurrency).map(([c, sum]) => formatMoney(sum, c)).join(" + ") || formatMoney(0, "USD");

  return (
    <div className="rise">
      <PageTitle title={t("admin.nav.orders")} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon="cart" label={t("admin.statOrders")} value={rows.length} />
        <Stat icon="clock" label={t("admin.statOpen")} value={open.length} tone="bg-sun-soft text-[#a26b00]" />
        <Stat icon="wallet" label={t("admin.statRevenue")} value={revenue} tone="bg-mint-soft text-mint" />
      </div>
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="table-clean">
            <thead>
              <tr>
                {["order", "date", "user", "amount", "status", "contact"].map((c) => (
                  <th key={c}>{t(`admin.col.${c}` as MessageKey)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-ink-3">
                    {t("admin.empty")}
                  </td>
                </tr>
              )}
              {rows.map((o) => (
                <tr key={o.id}>
                  <td>
                    <span className="font-display block font-extrabold">#{o.id}</span>
                    <span className="block text-xs text-ink-3">{o.provider}</span>
                  </td>
                  <td className="whitespace-nowrap text-ink-2">{fmtShort(o.created_at)}</td>
                  <td>
                    <span className="block max-w-[10rem] truncate xl:max-w-[14rem]" title={o.user}>
                      {o.user}
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="block font-semibold tabular-nums">{formatMoney(o.amount, o.currency)}</span>
                    <span className="block text-xs text-ink-3">{o.package_code}</span>
                  </td>
                  <td>
                    <StatusPill status={o.status} kind="admin.order" />
                  </td>
                  <td>
                    <span className="block max-w-[9rem] truncate text-ink-2 xl:max-w-[13rem]" title={o.contact ?? undefined}>
                      {o.contact ?? "—"}
                    </span>
                  </td>
                  <td>
                    <div className="flex justify-end gap-1.5 whitespace-nowrap">
                      {o.status === "created" && (
                        <button
                          onClick={() => act(o.id, "confirm")}
                          className="btn btn-sm bg-mint !px-2.5 text-white hover:opacity-90"
                          title={t("admin.confirm")}
                          aria-label={t("admin.confirm")}
                        >
                          <Icon name="check" className="h-4 w-4" strokeWidth={2.4} />
                          <span className="hidden 2xl:inline">{t("admin.confirmShort")}</span>
                        </button>
                      )}
                      {(o.status === "created" || o.status === "paid") && (
                        <button
                          onClick={() => act(o.id, "cancel")}
                          className="btn btn-secondary btn-sm !px-2.5"
                          title={t(o.status === "paid" ? "admin.cancelPaid" : "admin.cancel")}
                          aria-label={t(o.status === "paid" ? "admin.cancelPaid" : "admin.cancel")}
                        >
                          <Icon name={o.status === "paid" ? "repeat" : "x"} className="h-4 w-4" />
                          <span className="hidden 2xl:inline">{t(o.status === "paid" ? "admin.cancelPaidShort" : "admin.cancel")}</span>
                        </button>
                      )}
                      <button
                        onClick={() => act(o.id, "delete")}
                        className="btn btn-sm !px-2 text-coral hover:bg-coral-soft"
                        aria-label={t("admin.delete")}
                        title={t("admin.delete")}
                      >
                        <Icon name="trash" className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
