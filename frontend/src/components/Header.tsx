"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";

export function Header() {
  const { user, logout } = useAuth();
  const path = usePathname();
  if (path.startsWith("/admin")) return null; // у админки своя навигация
  return (
    <header className="flex items-center justify-between border-b border-stone-200 px-4 py-3 text-sm">
      <Link href={user ? "/dashboard" : "/"} className="font-semibold">
        {t("app.name")}
      </Link>
      {user ? (
        // В Telegram выход не нужен: аккаунт = телеграм-аккаунт
        !isTelegram() && (
          <button onClick={logout} className="text-stone-500">
            {t("nav.logout")}
          </button>
        )
      ) : (
        <Link href="/login" className="text-stone-700">
          {t("nav.login")}
        </Link>
      )}
    </header>
  );
}
