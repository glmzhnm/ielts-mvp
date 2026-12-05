"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";
import { Icon, Logo, type IconName } from "@/components/Icon";
import { Container } from "@/components/Container";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Initials } from "@/components/ui";

/** Разделы кабинета: в шапке на компьютере и в нижней панели на телефоне. */
const SECTIONS: [string, IconName, "nav.dashboard" | "nav.practice" | "nav.vocab" | "nav.buy" | "nav.profile"][] = [
  ["/dashboard", "home", "nav.dashboard"],
  ["/practice", "headphones", "nav.practice"],
  ["/vocab", "book", "nav.vocab"],
  ["/buy", "cart", "nav.buy"],
  ["/profile", "user", "nav.profile"],
];

const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Экраны, где навигация отвлекает: экзамен, тест с таймером, ответ Writing, карточки повторения. */
function focusMode(path: string) {
  if (path.startsWith("/practice/writing/") && !path.startsWith("/practice/writing/check/")) return true;
  return /^\/(mock|practice\/(reading|listening))\//.test(path) || path === "/vocab/review";
}

export function Header() {
  const { user, logout } = useAuth();
  const path = usePathname();
  if (path.startsWith("/admin")) return null; // у админки своя навигация
  const inExam = path.startsWith("/mock/");
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur">
      <Container className="flex h-14 items-center justify-between gap-3">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <span className="font-display text-lg font-extrabold tracking-tight">{t("app.name")}</span>
        </Link>

        {/* Разделы — только на широких экранах; на телефоне их заменяет нижняя панель */}
        {user && !inExam && (
          <nav aria-label={t("nav.menu")} className="hidden items-center gap-1 rounded-2xl border border-line/80 bg-surface/70 p-1 md:flex">
            {SECTIONS.slice(0, 4).map(([href, , key]) => {
              const active = isActive(path, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold transition ${
                    active ? "bg-ink text-white shadow-sm" : "text-ink-2 hover:bg-paper hover:text-ink"
                  }`}
                >
                  {t(key)}
                </Link>
              );
            })}
          </nav>
        )}

        {/* На экране экзамена навигация не отвлекает */}
        {!inExam && (
          <div className="flex items-center gap-1">
            <LanguageSwitcher />
            {user ? (
              <>
                <Link
                  href="/profile"
                  title={t("nav.profile")}
                  className={`hidden rounded-xl p-1 transition hover:bg-surface md:block ${isActive(path, "/profile") ? "ring-2 ring-brand/40" : ""}`}
                >
                  <Initials name={user.name || user.email || "?"} className="h-8 w-8 text-sm" />
                </Link>
                {/* В Telegram выход не нужен: аккаунт = телеграм-аккаунт */}
                {!isTelegram() && (
                  <button onClick={logout} className="btn btn-sm text-ink-3 hover:bg-surface" aria-label={t("nav.logout")} title={t("nav.logout")}>
                    <Icon name="logout" className="h-4 w-4" />
                  </button>
                )}
              </>
            ) : (
              path !== "/login" && (
                <Link href="/login" className="btn btn-secondary btn-sm">
                  {t("nav.login")}
                </Link>
              )
            )}
          </div>
        )}
      </Container>
    </header>
  );
}

/** Нижняя панель разделов на телефоне (и в Telegram Mini App) — только для вошедших и не в режиме теста. */
export function BottomNav() {
  const { user } = useAuth();
  const path = usePathname();
  if (!user || path.startsWith("/admin") || focusMode(path)) return null;
  return (
    <>
      {/* Место под панелью, чтобы она не закрывала подвал */}
      <div className="h-20 md:hidden" aria-hidden="true" />
      <nav
        aria-label={t("nav.menu")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {SECTIONS.map(([href, icon, key]) => {
            const active = isActive(path, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-semibold transition ${active ? "text-brand" : "text-ink-3"}`}
                >
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full transition ${active ? "bg-brand-soft" : ""}`}>
                    <Icon name={icon} className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                  </span>
                  {t(key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
