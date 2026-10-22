"use client";

import { getLocale, LOCALE_NAMES, LOCALE_SHORT, LOCALES, t, type Locale } from "@/i18n";
import { saveLocaleCookie } from "@/lib/locale";
import { Icon } from "@/components/Icon";

/** Выбор языка интерфейса. Сохраняем в cookie на год и перезагружаем страницу:
 *  t() читает язык при рендере, а полная перезагрузка гарантированно перерисует и серверные страницы. */
export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const current = getLocale();
  const change = (l: Locale) => {
    if (l === current) return;
    saveLocaleCookie(l); // в аккаунт язык уйдёт после перезагрузки (AuthProvider → syncAccountLocale)
    window.location.reload();
  };
  return (
    <label className={`btn btn-sm relative gap-1.5 text-ink-2 hover:bg-surface ${className}`} title={t("nav.language")}>
      <Icon name="globe" className="h-4 w-4" />
      <span>{LOCALE_SHORT[current]}</span>
      {/* Нативный select поверх подписи: удобный системный список на телефоне */}
      <select
        value={current}
        onChange={(e) => change(e.target.value as Locale)}
        aria-label={t("nav.language")}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
