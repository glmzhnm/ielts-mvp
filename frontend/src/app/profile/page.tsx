"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey, intlLocale } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { Initials, PageHeader, bandTone } from "@/components/ui";

type RealExam = { id: number; exam_date: string; overall: number } & Record<string, number | null | string>;
const CRIT = ["fluency", "lexical", "grammar", "pronunciation"] as const;
const BANDS = Array.from({ length: 19 }, (_, i) => (i / 2).toString());

function BandSelect({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <select value={value} required={required} onChange={(e) => onChange(e.target.value)} className="input !w-24 shrink-0 !py-2">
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

  const display = user?.name || user?.email || "Speakmo";
  return (
    <Container as="main" className="space-y-8 py-8 sm:py-12">
      <PageHeader eyebrow={t("profile.eyebrow")} title={t("profile.title")} />

      <section className="card rise flex items-center gap-5 p-6" style={{ animationDelay: "0.05s" }}>
        <Initials name={display} />
        <div className="min-w-0">
          <p className="font-display truncate text-xl font-bold">{display}</p>
          <p className="flex items-center gap-1.5 truncate text-sm text-ink-3">
            <Icon name={user?.telegram_id ? "message" : "user"} className="h-4 w-4" />
            {user?.email ?? (user?.telegram_id ? `Telegram ${user.name ?? ""}` : "")}
          </p>
        </div>
        <div className="ml-auto hidden gap-2 sm:flex">
          {!!user?.free_mocks_left && <span className="chip bg-paper text-ink-2">{t("dash.freeLeft", { n: user.free_mocks_left })}</span>}
          <span className="chip bg-paper text-ink-2">{t("dash.paidLeft", { n: user?.paid_mocks_left ?? 0 })}</span>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="card rise p-6 sm:p-8" style={{ animationDelay: "0.1s" }}>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-soft text-violet">
            <Icon name="target" />
          </span>
          <h2 className="mt-4 text-xl font-bold">{t("profile.realExamTitle")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("profile.realExamHint")}</p>
          <form onSubmit={submit} className="mt-6 space-y-3 text-sm">
            <label className="flex items-center justify-between gap-3">
              <span className="font-semibold">{t("profile.examDate")}</span>
              <input
                type="date"
                required
                value={form.exam_date}
                onChange={(e) => setForm({ ...form, exam_date: e.target.value })}
                className="input !w-auto !py-2"
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="font-semibold">{t("profile.overall")}</span>
              <BandSelect required value={form.overall} onChange={(v) => setForm({ ...form, overall: v })} />
            </label>
            <p className="eyebrow pt-3">{t("profile.optional")}</p>
            {CRIT.map((k) => (
              <label key={k} className="flex items-center justify-between gap-3 text-ink-2">
                {t(`report.crit.${k}` as MessageKey)}
                <BandSelect value={form[k] ?? ""} onChange={(v) => setForm({ ...form, [k]: v })} />
              </label>
            ))}
            <button className="btn btn-primary mt-3 w-full">{t("profile.submit")}</button>
            {msg && <p className={`notice ${msg.ok ? "notice-ok" : "notice-error"}`}>{msg.text}</p>}
          </form>
        </section>

        <section className="rise" style={{ animationDelay: "0.15s" }}>
          <h2 className="mb-3 text-xl font-bold">{t("profile.myResults")}</h2>
          {list.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 p-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-paper text-ink-3">
                <Icon name="calendar" className="h-6 w-6" />
              </span>
              <p className="text-sm text-ink-2">{t("profile.noResults")}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {list.map((r) => (
                <li key={r.id} className="card flex items-center gap-4 p-4">
                  <span className={`font-display flex h-12 w-12 items-center justify-center rounded-2xl text-base font-extrabold ${bandTone(Number(r.overall))}`}>
                    {Number(r.overall).toFixed(1)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{new Date(r.exam_date).toLocaleDateString(intlLocale(), { day: "numeric", month: "long", year: "numeric" })}</p>
                    {CRIT.some((k) => r[k] != null) && (
                      <p className="text-xs text-ink-3">{CRIT.map((k) => r[k] ?? "—").join(" · ")}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Container>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <Profile />
    </RequireAuth>
  );
}
