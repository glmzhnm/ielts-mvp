"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtDate } from "@/lib/admin";

type Row = {
  id: string;
  user: string;
  status: string;
  started_at: string;
  is_free: boolean;
  scores: null | { fluency: number; lexical: number; grammar: number; pronunciation: number; overall: number };
  cost_usd: number;
  human_ratings: number;
};

const STATUSES = ["in_progress", "submitted", "scoring", "scored", "failed"];

export default function AdminMocks() {
  const [status, setStatus] = useState("");
  const [data, setData] = useState<{ total: number; items: Row[] } | null>(null);

  useEffect(() => {
    adminApi<{ total: number; items: Row[] }>(`/api/admin/mocks${status ? `?status=${status}` : ""}`)
      .then(setData)
      .catch(() => setData({ total: 0, items: [] }));
  }, [status]);

  return (
    <div>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border border-stone-300 px-2 py-1">
          <option value="">{t("admin.filterAll")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`dash.status.${s}` as MessageKey)}
            </option>
          ))}
        </select>
        {data && <span className="text-stone-500">{t("admin.total", { n: data.total })}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-300 text-stone-500">
            <tr>
              <th className="py-2 pr-3">{t("admin.col.date")}</th>
              <th className="pr-3">{t("admin.col.user")}</th>
              <th className="pr-3">{t("admin.col.status")}</th>
              <th className="pr-3">{t("admin.col.overall")}</th>
              <th className="pr-3">{t("admin.col.crit")}</th>
              <th className="pr-3">{t("admin.col.cost")}</th>
              <th className="pr-3">{t("admin.col.rated")}</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((r) => (
              <tr key={r.id} className="border-b border-stone-100 hover:bg-white">
                <td className="py-2 pr-3 whitespace-nowrap">
                  <Link href={`/admin/mocks/${r.id}`} className="text-blue-700 underline">
                    {fmtDate(r.started_at)}
                  </Link>
                </td>
                <td className="pr-3">
                  {r.user} {r.is_free && <span className="text-xs text-stone-400">({t("admin.free")})</span>}
                </td>
                <td className="pr-3">{t(`dash.status.${r.status}` as MessageKey)}</td>
                <td className="pr-3 font-medium">{r.scores?.overall ?? "—"}</td>
                <td className="pr-3 whitespace-nowrap">
                  {r.scores ? `${r.scores.fluency} / ${r.scores.lexical} / ${r.scores.grammar} / ${r.scores.pronunciation}` : "—"}
                </td>
                <td className="pr-3">{r.cost_usd.toFixed(3)}</td>
                <td className="pr-3">{r.human_ratings || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
