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
import { Wave } from "@/components/ui";
import { Container } from "@/components/Container";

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

  const perks = [t("login.perk1"), t("login.perk2"), t("login.perk3")];

  return (
    <Container as="main" className="grid flex-1 items-stretch gap-6 py-8 md:grid-cols-2 md:py-12">
      {/* Левая панель с ценностью — только на широких экранах */}
      <section className="gradient-brand rise relative hidden overflow-hidden rounded-[2rem] p-10 md:flex md:flex-col">
        <span className="glass flex h-14 w-14 items-center justify-center rounded-2xl">
          <Logo className="h-10 w-10" />
        </span>
        <h2 className="mt-8 text-3xl font-extrabold leading-tight">{t("login.panelTitle")}</h2>
        <ul className="mt-8 space-y-4">
          {perks.map((x) => (
            <li key={x} className="flex gap-3 text-white/90">
              <span className="glass flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />
              </span>
              {x}
            </li>
          ))}
        </ul>
        <Wave className="mt-auto h-16" bars={40} color="rgb(255 255 255 / 0.6)" />
      </section>

      <section className="card rise flex flex-col justify-center p-6 sm:p-10" style={{ animationDelay: "0.1s" }}>
        <Logo className="h-12 w-12 md:hidden" />
        <h1 className="mt-5 text-3xl font-extrabold md:mt-0">{t("auth.welcome")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("auth.subtitle")}</p>

        {sent ? (
          <div className="notice notice-ok mt-8">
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
          <form onSubmit={sendLink} className="mt-8 space-y-3">
            <label className="block text-sm font-semibold">{t("auth.emailLabel")}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPlaceholder")}
              className="input"
              autoComplete="email"
            />
            <button className="btn btn-primary w-full">
              {t("auth.sendLink")}
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          </form>
        )}

        {error && <p className="notice notice-error mt-3">{error}</p>}

        <div className="my-7 flex items-center gap-3 text-xs text-ink-3">
          <span className="h-px flex-1 bg-line" />
          {t("auth.or")}
          <span className="h-px flex-1 bg-line" />
        </div>
        <GoogleButton onCredential={onGoogle} />
        <p className="mt-7 flex gap-2 rounded-xl bg-paper p-3 text-xs leading-relaxed text-ink-2">
          <Icon name="message" className="h-4 w-4 shrink-0 text-brand" />
          {t("auth.telegramHint")}
        </p>
      </section>
    </Container>
  );
}
