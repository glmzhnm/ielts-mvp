"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtShort } from "@/lib/admin";
import { Icon } from "@/components/Icon";
import { PageTitle, Stat, StatusPill } from "@/components/AdminUi";
import { bandTone } from "@/components/ui";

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

  // Сводка по загруженной странице списка
  const items = data?.items ?? [];
  const scored = items.filter((r) => r.scores);
  const avg = scored.length ? scored.reduce((a, r) => a + r.scores!.overall, 0) / scored.length : null;
  const cost = items.reduce((a, r) => a + r.cost_usd, 0);
  const rated = items.filter((r) => r.human_ratings > 0).length;

  return (
    <div className="rise">
      <PageTitle title={t("admin.nav.mocks")} hint={data ? t("admin.total", { n: data.total }) : undefined}>
        <div className="flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1">
          {["", ...STATUSES].map((s) => (
            <button
              key={s || "all"}
              onClick={() => setStatus(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${status === s ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"}`}
            >
              {s ? t(`dash.status.${s}` as MessageKey) : t("admin.filterAll")}
            </button>
          ))}
        </div>
      </PageTitle>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon="headphones" label={t("admin.statMocks")} value={data?.total ?? "—"} />
        <Stat icon="chart" label={t("admin.statAvg")} value={avg != null ? avg.toFixed(2) : "—"} tone="bg-mint-soft text-mint" />
        <Stat icon="wallet" label={t("admin.statCost")} value={`$${cost.toFixed(2)}`} tone="bg-sun-soft text-[#a26b00]" />
        <Stat icon="users" label={t("admin.statRated")} value={`${rated} / ${items.length}`} tone="bg-violet-soft text-violet" />
      </div>

      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="table-clean">
            <thead>
              <tr>
                <th>{t("admin.col.date")}</th>
                <th>{t("admin.col.user")}</th>
                <th>{t("admin.col.status")}</th>
                <th>{t("admin.col.overall")}</th>
                <th>{t("admin.col.crit")}</th>
                <th>{t("admin.col.cost")}</th>
                <th>{t("admin.col.rated")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data === null &&
                [0, 1, 2, 3].map((i) => (
                  <tr key={i}>
                    <td colSpan={8}>
                      <div className="skeleton h-6" />
                    </td>
                  </tr>
                ))}
              {data?.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-ink-3">
                    {t("admin.empty")}
                  </td>
                </tr>
              )}
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap font-semibold">{fmtShort(r.started_at)}</td>
                  <td>
                    <span className="block max-w-[14rem] truncate" title={r.user}>
                      {r.user}
                    </span>
                    {r.is_free && <span className="text-xs text-ink-3">{t("admin.free")}</span>}
                  </td>
                  <td>
                    <StatusPill status={r.status} kind="dash.status" />
                  </td>
                  <td>
                    {r.scores ? (
                      <span className={`font-display inline-flex h-8 min-w-10 items-center justify-center rounded-lg px-2 text-sm font-extrabold ${bandTone(r.scores.overall)}`}>
                        {r.scores.overall.toFixed(1)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="whitespace-nowrap tabular-nums text-ink-2">
                    {r.scores ? `${r.scores.fluency} · ${r.scores.lexical} · ${r.scores.grammar} · ${r.scores.pronunciation}` : "—"}
                  </td>
                  <td className="tabular-nums">${r.cost_usd.toFixed(3)}</td>
                  <td>{r.human_ratings || "—"}</td>
                  <td>
                    <Link href={`/admin/mocks/${r.id}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-paper hover:text-brand">
                      <Icon name="chevron" className="h-4 w-4" />
                    </Link>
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
