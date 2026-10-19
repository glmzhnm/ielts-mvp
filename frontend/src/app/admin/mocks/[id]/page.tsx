"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtDate } from "@/lib/admin";

const CRIT = ["fluency", "lexical", "grammar", "pronunciation"] as const;
type Bands = Record<(typeof CRIT)[number] | "overall", number>;
type Detail = {
  id: string;
  user: string;
  status: string;
  error: string | null;
  started_at: string;
  part2_notes: string | null;
  answers: {
    id: number;
    part: number;
    order: number;
    question: string;
    is_followup: boolean;
    duration_sec: number | null;
    repeat_used: boolean;
    transcript: string | null;
    audio_url: string | null;
  }[];
  score:
    | null
    | (Bands & {
        model_version: string;
        criteria: Record<string, { justification: string }> | null;
        llm_bands: Record<string, number> | null;
      });
  ratings: (Bands & { id: number; rater_name: string; comment: string | null; created_at: string })[];
};

export default function AdminMockDetail() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => adminApi<Detail>(`/api/admin/mocks/${id}`).then(setD), [id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!d) return <p>{t("common.loading")}</p>;

  async function rescore() {
    await adminApi(`/api/admin/mocks/${id}/rescore`, { method: "POST" });
    setMsg(t("admin.rescoreQueued"));
  }

  return (
    <div className="space-y-6">
      <Link href="/admin" className="text-sm text-stone-500">
        {t("admin.back")}
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-lg font-semibold">
          {d.user} · {fmtDate(d.started_at)}
        </h1>
        <span className="rounded bg-stone-200 px-2 py-0.5 text-sm">{t(`dash.status.${d.status}` as MessageKey)}</span>
        {d.status !== "in_progress" && (
          <button onClick={rescore} className="rounded border border-stone-400 px-3 py-1 text-sm">
            {t("admin.rescore")}
          </button>
        )}
        {msg && <span className="text-sm text-emerald-700">{msg}</span>}
      </div>
      {d.error && (
        <p className="rounded bg-red-50 p-3 text-sm text-red-700">
          {t("admin.error")}: {d.error}
        </p>
      )}

      {d.score && (
        <section className="rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="font-medium">
            {t("admin.modelScores")}: {d.score.overall}
          </h2>
          <p className="text-xs text-stone-400">{d.score.model_version}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {CRIT.map((k) => (
              <li key={k}>
                <b>{t(`report.crit.${k}` as MessageKey)}</b>: {d.score![k]}
                {d.score!.llm_bands && (
                  <span className="text-stone-400">
                    {" "}
                    ({t("admin.llmRaw")}: {d.score!.llm_bands[k]})
                  </span>
                )}
                <span className="text-stone-600"> — {d.score!.criteria?.[k]?.justification}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {d.part2_notes && (
            <p className="text-sm">
              <b>{t("admin.notes")}:</b> {d.part2_notes}
            </p>
          )}
          {d.answers.map((a) => (
            <div key={a.id} className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
              <p className="text-xs text-stone-400">
                Part {a.part}.{a.order} · {a.duration_sec ?? "?"}s {a.is_followup && `· ${t("admin.followup")}`}{" "}
                {a.repeat_used && `· ${t("admin.repeat")}`}
              </p>
              <p className="font-medium">{a.question}</p>
              <p className="mt-1 text-stone-700">{a.transcript || <i className="text-stone-400">{t("admin.noTranscript")}</i>}</p>
              {a.audio_url && <audio controls preload="none" src={a.audio_url} className="mt-2 w-full" />}
            </div>
          ))}
        </div>
        <RatingPanel id={id} ratings={d.ratings} onSaved={load} />
      </section>
    </div>
  );
}

function RatingPanel({ id, ratings, onSaved }: { id: string; ratings: Detail["ratings"]; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, string>>({ rater_name: "" });
  const [status, setStatus] = useState("");
  const bands = Array.from({ length: 19 }, (_, i) => (i / 2).toString());

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await adminApi(`/api/admin/mocks/${id}/ratings`, {
        body: {
          rater_name: form.rater_name,
          ...Object.fromEntries(CRIT.map((k) => [k, Number(form[k])])),
          overall: form.overall ? Number(form.overall) : null,
          comment: form.comment || null,
        },
      });
      setStatus(t("admin.saved"));
      onSaved();
    } catch {
      setStatus(t("common.error"));
    }
  }

  return (
    <aside className="space-y-4">
      <div>
        <h2 className="font-medium">{t("admin.ratings")}</h2>
        {ratings.length === 0 && <p className="text-sm text-stone-500">{t("admin.noRatings")}</p>}
        {ratings.map((r) => (
          <p key={r.id} className="text-sm">
            <b>{r.rater_name}</b>: {r.fluency}/{r.lexical}/{r.grammar}/{r.pronunciation} → {r.overall}
            {r.comment && <span className="text-stone-500"> — {r.comment}</span>}
          </p>
        ))}
      </div>
      <form onSubmit={save} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3 text-sm">
        <h3 className="font-medium">{t("admin.addRating")}</h3>
        <input
          required
          placeholder={t("admin.rater")}
          value={form.rater_name}
          onChange={(e) => setForm({ ...form, rater_name: e.target.value })}
          className="w-full rounded border border-stone-300 px-2 py-1"
        />
        {CRIT.map((k) => (
          <label key={k} className="flex items-center justify-between gap-2">
            <span>{t(`report.crit.${k}` as MessageKey)}</span>
            <select
              required
              value={form[k] ?? ""}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              className="rounded border border-stone-300 px-1"
            >
              <option value="" />
              {bands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex items-center justify-between gap-2">
          <span>{t("admin.overallAuto")}</span>
          <select value={form.overall ?? ""} onChange={(e) => setForm({ ...form, overall: e.target.value })} className="rounded border border-stone-300 px-1">
            <option value="" />
            {bands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <textarea
          placeholder={t("admin.comment")}
          value={form.comment ?? ""}
          onChange={(e) => setForm({ ...form, comment: e.target.value })}
          className="w-full rounded border border-stone-300 px-2 py-1"
        />
        <button className="w-full rounded bg-stone-900 py-1.5 text-white">{t("admin.save")}</button>
        {status && <p className="text-emerald-700">{status}</p>}
      </form>
    </aside>
  );
}
