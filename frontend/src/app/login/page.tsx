"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { useQueryParam } from "@/lib/useQuery";
import { GoogleButton } from "@/components/GoogleButton";

export default function LoginPage() {
  const { user, setSession } = useAuth();
  const router = useRouter();
  const next = safeNext(useQueryParam("next"));
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const r = await api<{ sent: boolean; dev_link?: string }>("/api/auth/email/request", { body: { email, next } });
      setSent(true);
      setDevLink(r.dev_link ?? null);
    } catch (err) {
      const st = err instanceof ApiError ? err.status : 0;
      setError(st === 429 ? t("auth.tooMany") : st === 400 ? t("auth.invalidEmail") : t("common.error"));
    }
  }

  const onGoogle = useCallback(
    async (credential: string) => {
      try {
        const r = await api<{ token: string; user: User }>("/api/auth/google", { body: { credential } });
        setSession(r.token, r.user);
      } catch {
        setError(t("common.error"));
      }
    },
    [setSession],
  );

  return (
    <main className="mx-auto w-full max-w-sm p-6">
      <h1 className="text-2xl font-semibold">{t("auth.title")}</h1>
      <p className="mt-2 text-sm text-stone-600">{t("auth.subtitle")}</p>

      {sent ? (
        <div className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm">
          <p>{t("auth.linkSent", { email })}</p>
          {devLink && (
            <p className="mt-3">
              {t("auth.devLink")}:{" "}
              <a className="break-all text-blue-700 underline" href={devLink}>
                {devLink}
              </a>
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={sendLink} className="mt-6 space-y-3">
          <label className="block text-sm font-medium">{t("auth.emailLabel")}</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("auth.emailPlaceholder")}
            className="w-full rounded-md border border-stone-300 px-3 py-2"
          />
          <button className="w-full rounded-md bg-stone-900 px-4 py-2 text-white">{t("auth.sendLink")}</button>
        </form>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="my-6 text-center text-xs text-stone-400">{t("auth.or")}</div>
      <GoogleButton onCredential={onGoogle} />
      <p className="mt-6 text-xs text-stone-500">{t("auth.telegramHint")}</p>
    </main>
  );
}
