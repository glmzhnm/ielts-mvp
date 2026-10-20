"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";

type RealExam = { id: number; exam_date: string; overall: number } & Record<string, number | null | string>;
const CRIT = ["fluency", "lexical", "grammar", "pronunciation"] as const;
const BANDS = Array.from({ length: 19 }, (_, i) => (i / 2).toString());

function BandSelect({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <select value={value} required={required} onChange={(e) => onChange(e.target.value)} className="input !w-24 !py-1.5">
      <option value="">—</option>
      {BANDS.map((b) => (
        <option key={b}>{b}</option>
      ))}
    </select>
  );
}

function Profile() {
  const { user } = useAuth();
  const [list, setList] = useState<RealExam[]>([]);
  const [form, setForm] = useState<Record<string, string>>({ exam_date: "", overall: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<RealExam[]>("/api/me/real-exams").then(setList).catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body: Record<string, unknown> = { exam_date: form.exam_date, overall: Number(form.overall) };
      for (const k of CRIT) body[k] = form[k] ? Number(form[k]) : null;
      const r = await api<RealExam>("/api/me/real-exams", { body });
      setList([r, ...list]);
      setForm({ exam_date: "", overall: "" });
      setMsg({ ok: true, text: t("profile.saved") });
    } catch {
      setMsg({ ok: false, text: t("profile.invalid") });
    }
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-8 px-4 py-10">
      <h1 className="text-3xl font-extrabold">{t("profile.title")}</h1>
      <section className="card p-5 text-sm text-ink-2">
        <h2 className="eyebrow mb-1">{t("profile.account")}</h2>
        <p>{user?.email ?? (user?.telegram_id ? `Telegram ${user.name ?? ""}` : "")}</p>
      </section>

      <section>
        <h2 className="text-xl font-bold">{t("profile.realExamTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("profile.realExamHint")}</p>
        <form onSubmit={submit} className="card mt-4 space-y-3 p-5 text-sm">
          <label className="flex items-center justify-between gap-3">
            {t("profile.examDate")}
            <input
              type="date"
              required
              value={form.exam_date}
              onChange={(e) => setForm({ ...form, exam_date: e.target.value })}
              className="input !w-auto !py-1.5"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("profile.overall")}
            <BandSelect required value={form.overall} onChange={(v) => setForm({ ...form, overall: v })} />
          </label>
          <p className="pt-2 text-ink-3">{t("profile.optional")}</p>
          {CRIT.map((k) => (
            <label key={k} className="flex items-center justify-between gap-3">
              {t(`report.crit.${k}` as MessageKey)}
              <BandSelect value={form[k] ?? ""} onChange={(v) => setForm({ ...form, [k]: v })} />
            </label>
          ))}
          <button className="btn btn-primary w-full">{t("profile.submit")}</button>
          {msg && <p className={`notice ${msg.ok ? "notice-ok" : "notice-error"}`}>{msg.text}</p>}
        </form>
      </section>

      {list.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{t("profile.myResults")}</h2>
          <ul className="card divide-y divide-line text-sm">
            {list.map((r) => (
              <li key={r.id} className="p-4">
                {new Date(r.exam_date).toLocaleDateString("ru-RU")}: <b>{r.overall}</b>
                {CRIT.some((k) => r[k] != null) && (
                  <span className="text-ink-3"> ({CRIT.map((k) => r[k] ?? "—").join(" / ")})</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <Profile />
    </RequireAuth>
  );
}
