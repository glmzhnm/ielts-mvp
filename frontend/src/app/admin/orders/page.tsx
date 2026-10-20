"use client";

import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtDate } from "@/lib/admin";
import { Icon } from "@/components/Icon";
import { PageTitle, Stat, StatusPill } from "@/components/AdminUi";

type O = {
  id: number;
  user: string;
  package_code: string;
  amount_kzt: number;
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
  const revenue = paid.reduce((a, o) => a + o.amount_kzt, 0);

  return (
    <div className="rise">
      <PageTitle title={t("admin.nav.orders")} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon="cart" label={t("admin.statOrders")} value={rows.length} />
        <Stat icon="clock" label={t("admin.statOpen")} value={open.length} tone="bg-sun-soft text-[#a26b00]" />
        <Stat icon="wallet" label={t("admin.statRevenue")} value={`${revenue.toLocaleString("ru-RU")} ₸`} tone="bg-mint-soft text-mint" />
      </div>
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="table-clean">
            <thead>
              <tr>
                {["order", "date", "user", "package", "amount", "status", "provider", "contact"].map((c) => (
                  <th key={c}>{t(`admin.col.${c}` as MessageKey)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-ink-3">
                    {t("admin.empty")}
                  </td>
                </tr>
              )}
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="font-display font-extrabold">#{o.id}</td>
                  <td className="whitespace-nowrap">{fmtDate(o.created_at)}</td>
                  <td>
                    <span className="block max-w-[12rem] truncate">{o.user}</span>
                  </td>
                  <td>{o.package_code}</td>
                  <td className="whitespace-nowrap font-semibold tabular-nums">{o.amount_kzt.toLocaleString("ru-RU")} ₸</td>
                  <td>
                    <StatusPill status={o.status} kind="admin.order" />
                  </td>
                  <td className="text-ink-2">{o.provider}</td>
                  <td className="text-ink-2">{o.contact ?? "—"}</td>
                  <td>
                    <div className="flex justify-end gap-1.5 whitespace-nowrap">
                      {o.status === "created" && (
                        <button onClick={() => act(o.id, "confirm")} className="btn btn-sm bg-mint text-white hover:opacity-90">
                          <Icon name="check" className="h-4 w-4" strokeWidth={2.4} />
                          {t("admin.confirm")}
                        </button>
                      )}
                      {(o.status === "created" || o.status === "paid") && (
                        <button onClick={() => act(o.id, "cancel")} className="btn btn-secondary btn-sm">
                          {t(o.status === "paid" ? "admin.cancelPaid" : "admin.cancel")}
                        </button>
                      )}
                      <button
                        onClick={() => act(o.id, "delete")}
                        className="btn btn-sm text-coral hover:bg-coral-soft"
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
