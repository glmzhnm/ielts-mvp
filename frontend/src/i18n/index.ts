import { en } from "./en";
import { kk } from "./kk";
import { ru, type MessageKey } from "./ru";

export const LOCALES = ["ru", "kk", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ru";
/** Cookie с выбранным языком: её читает сервер (layout) и клиент. */
export const LOCALE_COOKIE = "lang";
/** Подписи в переключателе — всегда на самом языке. */
export const LOCALE_NAMES: Record<Locale, string> = { ru: "Русский", kk: "Қазақша", en: "English" };
export const LOCALE_SHORT: Record<Locale, string> = { ru: "RU", kk: "KZ", en: "EN" };
/** Локаль для toLocaleString / Intl. */
const INTL: Record<Locale, string> = { ru: "ru-RU", kk: "kk-KZ", en: "en-GB" };

const dictionaries: Record<Locale, Partial<Record<MessageKey, string>>> = { ru, kk, en };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Язык по заголовку Accept-Language (или language_code из Telegram), если пользователь ещё не выбирал. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  for (const part of (header ?? "").split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().slice(0, 2);
    if (code === "kk" || code === "kz") return "kk";
    if (code === "ru") return "ru";
    if (code === "en") return "en";
  }
  return DEFAULT_LOCALE;
}

// Язык выставляет LocaleProvider в начале рендера (из cookie, прочитанной в layout).
// Модульная переменная, а не контекст: так t() работает и в обработчиках событий, и в хелперах вне компонентов.
let currentLocale: Locale = DEFAULT_LOCALE;
export function setLocale(l: Locale) {
  currentLocale = l;
}
export function getLocale(): Locale {
  return currentLocale;
}
export function intlLocale(l: Locale = currentLocale): string {
  return INTL[l];
}

/** Перевод на заданный язык. Отсутствующие ключи берутся из ru.ts. */
export function translate(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  let s: string = dictionaries[locale][key] ?? ru[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Перевод по ключу на текущий язык. Параметры подставляются в {name}-плейсхолдеры. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return translate(currentLocale, key, params);
}

export type { MessageKey };
