"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { RequireAuth } from "@/components/RequireAuth";
import { Icon, type IconName } from "@/components/Icon";
import { Container } from "@/components/Container";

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

  const points: [IconName, string][] = [
    ["mic", t("consent.p1")],
    ["lock", t("consent.p2")],
    ["sparkles", t("consent.p3")],
  ];

  return (
    <Container as="main" className="py-8 sm:py-12">
      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <section className="gradient-brand rise relative overflow-hidden rounded-[1.75rem] p-6 sm:p-8">
          <span className="glass flex h-12 w-12 items-center justify-center rounded-2xl">
            <Icon name="shield" className="h-6 w-6" />
          </span>
          <h1 className="mt-5 text-2xl font-extrabold sm:text-3xl">{t("consent.title")}</h1>
          <ul className="mt-6 space-y-4">
            {points.map(([icon, text]) => (
              <li key={text} className="flex gap-4 text-sm leading-relaxed text-white/90">
                <span className="glass flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                  <Icon name={icon} className="h-4.5 w-4.5" />
                </span>
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card rise flex flex-col p-6 sm:p-8" style={{ animationDelay: "0.05s" }}>
          <p className="text-sm leading-relaxed text-ink-2">{t("consent.text")}</p>
          <Link href="/legal/privacy" className="link mt-3 inline-block text-sm">
            {t("consent.privacy")}
          </Link>
          <div className="mt-auto pt-6">
            <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${checked ? "border-brand bg-brand-soft" : "border-line bg-paper"}`}>
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--brand)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              <span>{t("consent.checkbox")}</span>
            </label>
            {error && <p className="notice notice-error mt-3">{error}</p>}
            <button disabled={!checked} onClick={submit} className="btn btn-primary btn-lg mt-5 w-full">
              {t("consent.submit")}
              <Icon name="arrow" className="h-5 w-5" />
            </button>
          </div>
        </section>
      </div>
    </Container>
  );
}

export default function ConsentPage() {
  return (
    <RequireAuth>
      <ConsentForm />
    </RequireAuth>
  );
}
