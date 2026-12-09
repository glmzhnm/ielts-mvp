"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { formatDayMonth } from "@/lib/format";
import { api, ApiError, setToken } from "@/lib/api";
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

// Удаление аккаунта: с паролем — после его ввода, у аккаунта через Telegram — по галочке подтверждения
function DeleteAccount({ onDone }: { onDone: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/api/me/delete", { body: { password: password || null } });
      setToken(null); // сессия на сервере уже недействительна
      onDone();
    } catch (x) {
      const s = x instanceof ApiError ? x.status : 0;
      setErr(t(s === 403 ? "profile.delete.wrongPassword" : s === 409 ? "profile.delete.scoring" : "profile.delete.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-6 sm:p-8">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-coral-soft text-coral">
          <Icon name="trash" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold">{t("profile.delete.title")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("profile.delete.hint")}</p>
        </div>
        {!open && (
          <button className="btn btn-secondary btn-sm text-coral" onClick={() => setOpen(true)}>
            {t("profile.delete.open")}
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-5 space-y-3 text-sm">
          <p className="notice notice-error">{t("profile.delete.warning")}</p>
          {user?.has_password ? (
            <label className="block space-y-1.5">
              <span className="font-semibold">{t("profile.delete.password")}</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
              />
            </label>
          ) : (
            <label className="flex items-start gap-2.5">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>{t("profile.delete.confirm")}</span>
            </label>
          )}
          {err && <p className="notice notice-error">{err}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              className="btn bg-coral text-white hover:opacity-90"
              disabled={busy || (user?.has_password ? !password : !sure)}
            >
              {busy ? t("profile.delete.busy") : t("profile.delete.submit")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              {t("profile.delete.cancel")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Deleted() {
  return (
    <Container as="main" className="py-8 sm:py-12">
      <section className="card mx-auto flex max-w-lg flex-col items-start gap-3 p-6 sm:p-8">
        <h1 className="text-xl font-bold">{t("profile.delete.doneTitle")}</h1>
        <p className="text-sm leading-relaxed text-ink-2">{t("profile.delete.doneText")}</p>
        <button
          className="btn btn-secondary"
          // Полная перезагрузка, а не logout(): иначе RequireAuth успевает увести на /login?next=/profile
          onClick={() => window.location.replace("/")}
        >
          {t("profile.delete.home")}
        </button>
      </section>
    </Container>
  );
}

function Profile() {
  const { user } = useAuth();
  const [deleted, setDeleted] = useState(false);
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

  if (deleted) return <Deleted />;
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
                    <p className="text-sm font-semibold">{formatDayMonth(r.exam_date, { year: true })}</p>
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

      <DeleteAccount onDone={() => setDeleted(true)} />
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
