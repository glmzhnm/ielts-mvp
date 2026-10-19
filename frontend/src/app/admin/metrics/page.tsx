"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi } from "@/lib/admin";

type M = { n: number; mae: number | null; qwk: number | null; bias?: number | null };
type Resp = { human: Record<string, M>; real_exam_overall: M; sessions_rated: number };
const KEYS = ["fluency", "lexical", "grammar", "pronunciation", "overall"];

export default function AdminMetrics() {
  const [d, setD] = useState<Resp | null>(null);
  useEffect(() => {
    adminApi<Resp>("/api/admin/metrics").then(setD).catch(() => {});
  }, []);
  if (!d) return <p>{t("common.loading")}</p>;
  const v = (x: number | null | undefined) => (x == null ? "—" : x);
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{t("admin.metricsTitle")}</h1>
      <p className="text-sm text-stone-600">{t("admin.metricsHint")}</p>
      <p className="text-sm">{t("admin.sessionsRated", { n: d.sessions_rated })}</p>
      <table className="text-sm">
        <thead className="text-left text-stone-500">
          <tr>
            <th className="pr-6">{t("admin.criterion")}</th>
            <th className="pr-6">n</th>
            <th className="pr-6">MAE</th>
            <th className="pr-6">QWK</th>
            <th className="pr-6">Bias</th>
          </tr>
        </thead>
        <tbody>
          {KEYS.map((k) => (
            <tr key={k} className="border-t border-stone-200">
              <td className="py-1 pr-6">{k === "overall" ? "Overall" : t(`report.crit.${k}` as MessageKey)}</td>
              <td className="pr-6">{d.human[k].n}</td>
              <td className="pr-6">{v(d.human[k].mae)}</td>
              <td className="pr-6">{v(d.human[k].qwk)}</td>
              <td className="pr-6">{v(d.human[k].bias)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm">
        {t("admin.realExams", { n: d.real_exam_overall.n, mae: v(d.real_exam_overall.mae), qwk: v(d.real_exam_overall.qwk) })}
      </p>
    </div>
  );
}
