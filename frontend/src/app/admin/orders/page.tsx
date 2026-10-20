"use client";

import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtDate } from "@/lib/admin";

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

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-stone-500">
          <tr>
            {["order", "date", "user", "package", "amount", "status", "provider", "contact"].map((c) => (
              <th key={c} className="py-2 pr-4">
                {t(`admin.col.${c}` as MessageKey)}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="border-t border-stone-200">
              <td className="py-2 pr-4">#{o.id}</td>
              <td className="pr-4 whitespace-nowrap">{fmtDate(o.created_at)}</td>
              <td className="pr-4">{o.user}</td>
              <td className="pr-4">{o.package_code}</td>
              <td className="pr-4">{o.amount_kzt}</td>
              <td className="pr-4">{t(`admin.order.${o.status}` as MessageKey)}</td>
              <td className="pr-4">{o.provider}</td>
              <td className="pr-4">{o.contact ?? "—"}</td>
              <td className="space-x-2 whitespace-nowrap">
                {o.status === "created" && (
                  <button onClick={() => act(o.id, "confirm")} className="rounded bg-emerald-700 px-2 py-1 text-white">
                    {t("admin.confirm")}
                  </button>
                )}
                {(o.status === "created" || o.status === "paid") && (
                  <button onClick={() => act(o.id, "cancel")} className="rounded border px-2 py-1">
                    {t(o.status === "paid" ? "admin.cancelPaid" : "admin.cancel")}
                  </button>
                )}
                <button onClick={() => act(o.id, "delete")} className="rounded border border-red-300 px-2 py-1 text-red-700">
                  {t("admin.delete")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
