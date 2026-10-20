"use client";

import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { adminApi } from "@/lib/admin";
import { Icon } from "@/components/Icon";
import { PageTitle, Stat } from "@/components/AdminUi";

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

  const max = Math.max(0.0001, ...(d?.by_operation.map((r) => r.cost_usd) ?? [0]));

  return (
    <div className="rise">
      <PageTitle title={t("admin.costsTitle")}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="input !w-auto !py-2" aria-label={t("admin.from")} />
          <span className="text-ink-3">—</span>
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="input !w-auto !py-2" aria-label={t("admin.to")} />
          <button onClick={() => load(range.from, range.to)} className="btn btn-primary btn-sm">
            <Icon name="calendar" className="h-4 w-4" />
            {t("admin.show")}
          </button>
        </div>
      </PageTitle>
      {d && (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <Stat icon="wallet" label={t("admin.statTotal")} value={`$${d.total_usd}`} tone="bg-sun-soft text-[#a26b00]" />
            <Stat icon="headphones" label={t("admin.statScored")} value={d.mocks_scored} />
            <Stat icon="chart" label={t("admin.statPerMock")} value={d.avg_per_mock_usd != null ? `$${d.avg_per_mock_usd}` : "—"} tone="bg-mint-soft text-mint" />
          </div>
          <div className="card overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="table-clean">
                <thead>
                  <tr>
                    {["provider", "operation", "calls", "cost", "tokens", "audio", "chars"].map((c) => (
                      <th key={c}>{t(`admin.col.${c}` as Parameters<typeof t>[0])}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.by_operation.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-ink-3">
                        {t("admin.empty")}
                      </td>
                    </tr>
                  )}
                  {d.by_operation.map((r) => (
                    <tr key={r.provider + r.operation}>
                      <td>
                        <span className="chip bg-paper text-ink-2">{r.provider}</span>
                      </td>
                      <td className="font-semibold">{r.operation}</td>
                      <td className="tabular-nums">{r.calls}</td>
                      <td className="min-w-40">
                        <div className="flex items-center gap-2">
                          <span className="w-16 tabular-nums">${r.cost_usd}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper">
                            <span className="block h-full rounded-full bg-sun" style={{ width: `${(r.cost_usd / max) * 100}%` }} />
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums text-ink-2">
                        {r.input_tokens}/{r.output_tokens}
                      </td>
                      <td className="tabular-nums text-ink-2">{r.audio_sec}</td>
                      <td className="tabular-nums text-ink-2">{r.characters}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
