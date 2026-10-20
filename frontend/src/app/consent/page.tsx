"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { RequireAuth } from "@/components/RequireAuth";

function ConsentForm() {
  const { refresh } = useAuth();
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!checked) return setError(t("consent.required"));
    try {
      await api<User>("/api/me/consent", { body: { agree: true } });
      await refresh();
      router.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
    } catch {
      setError(t("common.error"));
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <div className="card p-6 sm:p-8">
      <h1 className="text-2xl font-extrabold">{t("consent.title")}</h1>
      <p className="mt-4 text-sm leading-relaxed text-ink-2">{t("consent.text")}</p>
      <Link href="/legal/privacy" className="link mt-2 inline-block text-sm">
        {t("consent.privacy")}
      </Link>
      <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl bg-paper p-4 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--brand)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>{t("consent.checkbox")}</span>
      </label>
      {error && <p className="notice notice-error mt-3">{error}</p>}
      <button
        disabled={!checked}
        onClick={submit}
        className="btn btn-primary btn-lg mt-6 w-full"
      >
        {t("consent.submit")}
      </button>
      </div>
    </main>
  );
}

export default function ConsentPage() {
  return (
    <RequireAuth>
      <ConsentForm />
    </RequireAuth>
  );
}
