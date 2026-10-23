"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { authError } from "@/lib/authError";
import { useQueryParam } from "@/lib/useQuery";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { PasswordInput } from "@/components/PasswordInput";

/** Установка нового пароля по ссылке из письма (/auth/reset?token=…). */
export default function ResetPage() {
  const { setSession } = useAuth();
  const router = useRouter();
  const token = useQueryParam("token");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>("/api/auth/password/reset", { body: { token, password } });
      setSession(r.token, r.user);
      router.replace("/dashboard");
    } catch (err) {
      setError(authError(err));
      setBusy(false);
    }
  }

  return (
    <Container as="main" className="flex flex-1 items-center justify-center py-12">
      <section className="card rise w-full max-w-md p-6 sm:p-10">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Icon name="lock" className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold">{t("auth.resetTitle")}</h1>
        {token === null ? (
          <p className="notice notice-error mt-6">
            {t("auth.linkInvalid")}{" "}
            <Link href="/login" className="link">
              {t("nav.login")}
            </Link>
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("auth.resetText")}</p>
            <form onSubmit={submit} className="mt-7 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-sm font-semibold">
                  {t("auth.passwordLabel")}
                </label>
                <PasswordInput
                  id="password"
                  value={password}
                  onChange={setPassword}
                  isNew
                  placeholder={t("auth.passwordNewPlaceholder")}
                />
              </div>
              {error && <p className="notice notice-error">{error}</p>}
              <button className="btn btn-primary btn-lg w-full" disabled={busy || !token}>
                {busy ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                ) : (
                  t("auth.resetBtn")
                )}
              </button>
            </form>
          </>
        )}
      </section>
    </Container>
  );
}
