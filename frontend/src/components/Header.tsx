"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";
import { Icon, Logo } from "@/components/Icon";
import { Container } from "@/components/Container";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export function Header() {
  const { user, logout } = useAuth();
  const path = usePathname();
  if (path.startsWith("/admin")) return null; // у админки своя навигация
  const inExam = path.startsWith("/mock/");
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur">
      <Container className="flex h-14 items-center justify-between">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          {/* На телефоне у вошедшего пользователя место нужно ссылкам — остаётся только значок */}
          <span className={`font-display text-lg font-extrabold tracking-tight ${user ? "hidden sm:inline" : ""}`}>{t("app.name")}</span>
        </Link>
        {/* На экране экзамена навигация не отвлекает */}
        {!inExam && (
          <div className="flex items-center gap-1">
            <LanguageSwitcher />
            {user ? (
            <div className="flex items-center gap-1 text-sm">
              {path !== "/practice" && (
                <Link href="/practice" className="btn btn-sm text-ink-2 hover:bg-surface">
                  {t("nav.practice")}
                </Link>
              )}
              {path !== "/dashboard" && (
                <Link href="/dashboard" className="btn btn-sm text-ink-2 hover:bg-surface">
                  {t("nav.dashboard")}
                </Link>
              )}
              {/* В Telegram выход не нужен: аккаунт = телеграм-аккаунт */}
              {!isTelegram() && (
                <button onClick={logout} className="btn btn-sm text-ink-3 hover:bg-surface" aria-label={t("nav.logout")}>
                  <Icon name="logout" className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("nav.logout")}</span>
                </button>
              )}
            </div>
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
