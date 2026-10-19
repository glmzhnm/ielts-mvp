"use client";

import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { adminApi } from "@/lib/admin";

type Row = {
  provider: string;
  operation: string;
  calls: number;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  audio_sec: number;
  characters: number;
};
type Resp = { from: string; to: string; total_usd: number; mocks_scored: number; avg_per_mock_usd: number | null; by_operation: Row[] };

export default function AdminCosts() {
  const [range, setRange] = useState({ from: "", to: "" });
  const [d, setD] = useState<Resp | null>(null);

  const load = useCallback((from: string, to: string) => {
    const q = new URLSearchParams();
    if (from) q.set("date_from", from);
    if (to) q.set("date_to", to);
    adminApi<Resp>(`/api/admin/costs?${q}`).then((r) => {
      setD(r);
      setRange({ from: r.from, to: r.to });
    });
  }, []);

  useEffect(() => {
    load("", "");
  }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{t("admin.costsTitle")}</h1>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {t("admin.from")}
        <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="rounded border px-2 py-1" />
        {t("admin.to")}
        <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="rounded border px-2 py-1" />
        <button onClick={() => load(range.from, range.to)} className="rounded bg-stone-900 px-3 py-1 text-white">
          {t("admin.show")}
        </button>
      </div>
      {d && (
        <>
          <p className="text-sm font-medium">
            {t("admin.costTotal", { total: d.total_usd, mocks: d.mocks_scored, avg: d.avg_per_mock_usd ?? "—" })}
          </p>
          <div className="overflow-x-auto">
            <table className="text-left text-sm">
              <thead className="text-stone-500">
                <tr>
                  {["provider", "operation", "calls", "cost", "tokens", "audio", "chars"].map((c) => (
                    <th key={c} className="pr-6">
                      {t(`admin.col.${c}` as Parameters<typeof t>[0])}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.by_operation.map((r) => (
                  <tr key={r.provider + r.operation} className="border-t border-stone-200">
                    <td className="py-1 pr-6">{r.provider}</td>
                    <td className="pr-6">{r.operation}</td>
                    <td className="pr-6">{r.calls}</td>
                    <td className="pr-6">{r.cost_usd}</td>
                    <td className="pr-6">
                      {r.input_tokens}/{r.output_tokens}
                    </td>
                    <td className="pr-6">{r.audio_sec}</td>
                    <td className="pr-6">{r.characters}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
