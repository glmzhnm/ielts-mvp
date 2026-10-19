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
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-xl font-semibold">{t("consent.title")}</h1>
      <p className="mt-4 text-sm leading-relaxed text-stone-700">{t("consent.text")}</p>
      <Link href="/legal/privacy" className="mt-2 inline-block text-sm text-blue-700 underline">
        {t("consent.privacy")}
      </Link>
      <label className="mt-6 flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>{t("consent.checkbox")}</span>
      </label>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <button
        disabled={!checked}
        onClick={submit}
        className="mt-6 w-full rounded-md bg-stone-900 px-4 py-3 text-white disabled:opacity-40"
      >
        {t("consent.submit")}
      </button>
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
