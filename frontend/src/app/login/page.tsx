"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { authError } from "@/lib/authError";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { useQueryParam } from "@/lib/useQuery";
import { Icon, Logo } from "@/components/Icon";
import { PasswordInput } from "@/components/PasswordInput";
import { Wave } from "@/components/ui";
import { Container } from "@/components/Container";

type Mode = "login" | "register" | "forgot";

export default function LoginPage() {
  const { user, setSession } = useAuth();
  const router = useRouter();
  const next = safeNext(useQueryParam("next"));
  const modeParam = useQueryParam("mode");
  const [chosenMode, setChosenMode] = useState<Mode | null>(null);
  const mode: Mode = chosenMode ?? (modeParam === "register" ? "register" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  function switchMode(m: Mode) {
    setChosenMode(m);
    setError("");
    setSent(false);
    setDevLink(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const r = await api<{ sent: boolean; dev_link?: string }>("/api/auth/password/forgot", { body: { email } });
        setSent(true);
        setDevLink(r.dev_link ?? null);
      } else {
        const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
        const body = mode === "register" ? { email, password, name } : { email, password };
        const r = await api<{ token: string; user: User }>(path, { body });
        setSession(r.token, r.user); // редирект на next — в эффекте выше
      }
    } catch (err) {
      setError(authError(err));
    } finally {
      setBusy(false);
    }
  }

  const perks = [t("login.perk1"), t("login.perk2"), t("login.perk3")];
  const title = { login: t("auth.welcome"), register: t("auth.registerTitle"), forgot: t("auth.forgotTitle") }[mode];
  const subtitle = { login: t("auth.subtitle"), register: t("auth.registerSubtitle"), forgot: t("auth.forgotText") }[mode];
  const cta = { login: t("auth.loginBtn"), register: t("auth.registerBtn"), forgot: t("auth.sendResetLink") }[mode];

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

        {mode !== "forgot" && (
          <div role="tablist" className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-paper p-1 md:mt-0">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={`rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                  mode === m ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"
                }`}
              >
                {m === "login" ? t("auth.tabLogin") : t("auth.tabRegister")}
              </button>
            ))}
          </div>
        )}

        <h1 className="mt-6 text-3xl font-extrabold">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{subtitle}</p>

        {mode === "forgot" && sent ? (
          <div className="notice notice-ok mt-8">
            <p className="flex gap-2">
              <Icon name="mail" className="h-5 w-5 shrink-0" />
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
          <form onSubmit={submit} className="mt-7 space-y-4">
            {mode === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="name" className="block text-sm font-semibold">
                  {t("auth.nameLabel")}
                </label>
                <input
                  id="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("auth.namePlaceholder")}
                  className="input"
                  autoComplete="name"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-semibold">
                {t("auth.emailLabel")}
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("auth.emailPlaceholder")}
                className="input"
                autoComplete={mode === "register" ? "email" : "username"}
              />
            </div>
            {mode !== "forgot" && (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="password" className="block text-sm font-semibold">
                    {t("auth.passwordLabel")}
                  </label>
                  {mode === "login" && (
                    <button type="button" onClick={() => switchMode("forgot")} className="link text-sm">
                      {t("auth.forgot")}
                    </button>
                  )}
                </div>
                <PasswordInput
                  id="password"
                  value={password}
                  onChange={setPassword}
                  isNew={mode === "register"}
                  placeholder={mode === "register" ? t("auth.passwordNewPlaceholder") : t("auth.passwordPlaceholder")}
                />
              </div>
            )}

            {error && <p className="notice notice-error">{error}</p>}

            <button className="btn btn-primary btn-lg w-full" disabled={busy}>
              {busy ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <>
                  {cta}
                  <Icon name="arrow" className="h-4 w-4" />
                </>
              )}
            </button>

            {mode === "register" && (
              <p className="text-center text-xs leading-relaxed text-ink-3">
                {t("auth.terms")}{" "}
                <Link href="/legal/offer" className="link">
                  {t("auth.offer")}
                </Link>
                {" · "}
                <Link href="/legal/privacy" className="link">
                  {t("auth.privacy")}
                </Link>
              </p>
            )}
          </form>
        )}

        <p className="mt-6 text-center text-sm text-ink-2">
          {mode === "login" && (
            <>
              {t("auth.noAccount")}{" "}
              <button type="button" onClick={() => switchMode("register")} className="link">
                {t("auth.tabRegister")}
              </button>
            </>
          )}
          {mode === "register" && (
            <>
              {t("auth.haveAccount")}{" "}
              <button type="button" onClick={() => switchMode("login")} className="link">
                {t("auth.tabLogin")}
              </button>
            </>
          )}
          {mode === "forgot" && (
            <button type="button" onClick={() => switchMode("login")} className="link">
              ← {t("auth.backToLogin")}
            </button>
          )}
        </p>

        <p className="mt-6 flex gap-2 rounded-xl bg-paper p-3 text-xs leading-relaxed text-ink-2">
          <Icon name="message" className="h-4 w-4 shrink-0 text-brand" />
          {t("auth.telegramHint")}
        </p>
      </section>
    </Container>
  );
}
