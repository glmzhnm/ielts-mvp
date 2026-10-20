"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { useQueryParam } from "@/lib/useQuery";
import { GoogleButton } from "@/components/GoogleButton";
import { Icon, Logo } from "@/components/Icon";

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
    <main className="mx-auto w-full max-w-md px-4 py-10 sm:py-16">
      <div className="card p-6 sm:p-8">
        <Logo className="h-12 w-12" />
        <h1 className="mt-5 text-2xl font-extrabold">{t("auth.title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("auth.subtitle")}</p>

        {sent ? (
          <div className="notice notice-ok mt-6">
            <p className="flex gap-2">
              <Icon name="check" className="h-5 w-5 shrink-0" strokeWidth={2.4} />
              {t("auth.linkSent", { email })}
            </p>
            {devLink && (
              <p className="mt-3">
                {t("auth.devLink")}:{" "}
                <a className="link break-all" href={devLink}>
                  {devLink}
                </a>
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={sendLink} className="mt-6 space-y-3">
            <label className="block text-sm font-semibold">{t("auth.emailLabel")}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPlaceholder")}
              className="input"
            />
            <button className="btn btn-primary w-full">{t("auth.sendLink")}</button>
          </form>
        )}

        {error && <p className="notice notice-error mt-3">{error}</p>}

        <div className="my-6 flex items-center gap-3 text-xs text-ink-3">
          <span className="h-px flex-1 bg-line" />
          {t("auth.or")}
          <span className="h-px flex-1 bg-line" />
        </div>
        <GoogleButton onCredential={onGoogle} />
        <p className="mt-6 text-xs leading-relaxed text-ink-3">{t("auth.telegramHint")}</p>
      </div>
    </main>
  );
}
