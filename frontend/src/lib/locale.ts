// Выбор языка на клиенте: cookie `lang` (её читают и Next, и бэкенд) + синхронизация с аккаунтом.
import { getLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n";
import { api } from "./api";

export function hasLocaleCookie(): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${LOCALE_COOKIE}=`));
}

export function saveLocaleCookie(l: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/** Язык аккаунта нужен бэкенду для отчёта, писем и бота.
 *  Если язык на этом устройстве выбран явно — он главный, сохраняем его в аккаунт.
 *  Если нет (угадали по браузеру) — берём язык аккаунта и перерисовываем страницу. */
export function syncAccountLocale(accountLocale: string | undefined) {
  const current = getLocale();
  if (accountLocale === current) return;
  if (hasLocaleCookie() || !isLocale(accountLocale)) {
    api("/api/me/locale", { body: { locale: current } }).catch(() => {});
  } else {
    saveLocaleCookie(accountLocale);
    window.location.reload();
  }
}
