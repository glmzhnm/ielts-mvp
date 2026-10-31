"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtDate, loginAsUser } from "@/lib/admin";
import { BandBar, Icon } from "@/components/Icon";
import { StatusPill } from "@/components/AdminUi";
import { Spinner, bandTone } from "@/components/ui";

const CRIT = ["fluency", "lexical", "grammar", "pronunciation"] as const;
type Bands = Record<(typeof CRIT)[number] | "overall", number>;
type Detail = {
  id: string;
  user: string;
  user_id: number;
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

  if (!d) return <Spinner className="mx-auto mt-20 h-10 w-10" />;

  async function rescore() {
    await adminApi(`/api/admin/mocks/${id}/rescore`, { method: "POST" });
    setMsg(t("admin.rescoreQueued"));
  }

  return (
    <div className="rise space-y-6">
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-3 hover:text-ink">
        <Icon name="chevron" className="h-4 w-4 rotate-180" />
        {t("admin.back")}
      </Link>
      <div className="card flex flex-wrap items-center gap-4 p-5">
        {d.score && (
          <span className={`font-display flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-extrabold ${bandTone(d.score.overall)}`}>
            {d.score.overall.toFixed(1)}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold">{d.user}</h1>
          <p className="text-sm text-ink-3">{fmtDate(d.started_at)}</p>
        </div>
        <StatusPill status={d.status} kind="dash.status" />
        <div className="ml-auto flex items-center gap-3">
          {msg && <span className="text-sm font-semibold text-mint">{msg}</span>}
          <button onClick={() => loginAsUser(d.user_id)} className="btn btn-secondary btn-sm">
            <Icon name="user" className="h-4 w-4" />
            {t("admin.loginAs")}
          </button>
          {d.status !== "in_progress" && (
            <button onClick={rescore} className="btn btn-secondary btn-sm">
              <Icon name="repeat" className="h-4 w-4" />
              {t("admin.rescore")}
            </button>
          )}
        </div>
      </div>
      {d.error && (
        <p className="notice notice-error">
          {t("admin.error")}: {d.error}
        </p>
      )}

      {d.score && (
        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{t("admin.modelScores")}</h2>
            <p className="font-mono text-xs text-ink-3">{d.score.model_version}</p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {CRIT.map((k) => (
              <div key={k} className="rounded-xl bg-paper p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold">{t(`report.crit.${k}` as MessageKey)}</p>
                  <p className="font-display text-xl font-extrabold tabular-nums">
                    {d.score![k]}
                    {d.score!.llm_bands && (
                      <span className="ml-1.5 text-xs font-semibold text-ink-3">
                        {t("admin.llmRaw")} {d.score!.llm_bands[k]}
                      </span>
                    )}
                  </p>
                </div>
                <div className="mt-2">
                  <BandBar band={d.score![k]} />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{d.score!.criteria?.[k]?.justification}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          {d.part2_notes && (
            <div className="notice notice-info">
              <b>{t("admin.notes")}:</b> {d.part2_notes}
            </div>
          )}
          {d.answers.map((a) => (
            <div key={a.id} className="card p-5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip bg-ink text-white">
                  Part {a.part}.{a.order}
                </span>
                <span className="chip bg-paper text-ink-2">
                  <Icon name="clock" className="h-3.5 w-3.5" />
                  {a.duration_sec ?? "?"}s
                </span>
                {a.is_followup && <span className="chip bg-brand-soft text-brand">{t("admin.followup")}</span>}
                {a.repeat_used && <span className="chip bg-sun-soft text-[#a26b00]">{t("admin.repeat")}</span>}
              </div>
              <p className="mt-3 font-semibold">{a.question}</p>
              <p className="mt-2 leading-relaxed text-ink-2">{a.transcript || <i className="text-ink-3">{t("admin.noTranscript")}</i>}</p>
              {a.audio_url && <audio controls preload="none" src={a.audio_url} className="mt-3 w-full" />}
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
    <aside className="space-y-4 lg:sticky lg:top-6">
      <div className="card p-5">
        <h2 className="font-bold">{t("admin.ratings")}</h2>
        {ratings.length === 0 && <p className="mt-1 text-sm text-ink-3">{t("admin.noRatings")}</p>}
        {ratings.map((r) => (
          <p key={r.id} className="mt-2 rounded-xl bg-paper p-2.5 text-sm">
            <b>{r.rater_name}</b>: {r.fluency}/{r.lexical}/{r.grammar}/{r.pronunciation} → {r.overall}
            {r.comment && <span className="text-ink-3"> — {r.comment}</span>}
          </p>
        ))}
      </div>
      <form onSubmit={save} className="card space-y-3 p-5 text-sm">
        <h3 className="font-bold">{t("admin.addRating")}</h3>
        <input
          required
          placeholder={t("admin.rater")}
          value={form.rater_name}
          onChange={(e) => setForm({ ...form, rater_name: e.target.value })}
          className="input"
        />
        {CRIT.map((k) => (
          <label key={k} className="flex items-center justify-between gap-2">
            <span className="text-ink-2">{t(`report.crit.${k}` as MessageKey)}</span>
            <select
              required
              value={form[k] ?? ""}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              className="input !w-20 !py-1.5"
            >
              <option value="" />
              {bands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex items-center justify-between gap-2">
          <span className="text-ink-2">{t("admin.overallAuto")}</span>
          <select value={form.overall ?? ""} onChange={(e) => setForm({ ...form, overall: e.target.value })} className="input !w-20 !py-1.5">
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
          className="input h-20 resize-none"
        />
        <button className="btn btn-primary w-full">{t("admin.save")}</button>
        {status && <p className="font-semibold text-mint">{status}</p>}
      </form>
    </aside>
  );
}
