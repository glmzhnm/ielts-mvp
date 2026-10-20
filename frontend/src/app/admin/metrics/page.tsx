"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi } from "@/lib/admin";
import { PageTitle, Stat } from "@/components/AdminUi";
import { Spinner } from "@/components/ui";

type M = { n: number; mae: number | null; qwk: number | null; bias?: number | null };
type Resp = { human: Record<string, M>; real_exam_overall: M; sessions_rated: number };
const KEYS = ["fluency", "lexical", "grammar", "pronunciation", "overall"];
const COLOR: Record<string, string> = {
  fluency: "var(--brand)",
  lexical: "var(--sun)",
  grammar: "var(--mint)",
  pronunciation: "var(--violet)",
  overall: "var(--ink)",
};

export default function AdminMetrics() {
  const [d, setD] = useState<Resp | null>(null);
  useEffect(() => {
    adminApi<Resp>("/api/admin/metrics").then(setD).catch(() => {});
  }, []);
  if (!d) return <Spinner className="mx-auto mt-20 h-10 w-10" />;
  const v = (x: number | null | undefined) => (x == null ? "—" : x);
  return (
    <div className="rise">
      <PageTitle title={t("admin.metricsTitle")} hint={t("admin.metricsHint")} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <Stat icon="users" label={t("admin.statRatedMocks")} value={d.sessions_rated} tone="bg-violet-soft text-violet" />
        <Stat
          icon="target"
          label={t("admin.realExamsShort")}
          value={`${d.real_exam_overall.n} · MAE ${v(d.real_exam_overall.mae)} · QWK ${v(d.real_exam_overall.qwk)}`}
          tone="bg-mint-soft text-mint"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {KEYS.map((k) => {
          const m = d.human[k];
          return (
            <div key={k} className="card p-5">
              <p className="flex items-center gap-2 text-sm font-bold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[k] }} />
                {k === "overall" ? "Overall" : t(`report.crit.${k}` as MessageKey)}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                {(
                  [
                    ["MAE", m.mae],
                    ["QWK", m.qwk],
                    ["Bias", m.bias],
                    ["n", m.n],
                  ] as [string, number | null | undefined][]
                ).map(([label, val]) => (
                  <div key={label} className="rounded-xl bg-paper p-2.5">
                    <dt className="text-[11px] font-semibold text-ink-3">{label}</dt>
                    <dd className="font-display text-lg font-extrabold tabular-nums">{v(val)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>
    </div>
  );
}
