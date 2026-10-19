import { kk } from "./kk";
import { ru, type MessageKey } from "./ru";

export type Locale = "ru" | "kk";
const dictionaries: Record<Locale, Partial<Record<MessageKey, string>>> = { ru, kk };

// Пока язык один; позже сюда можно подставить выбор пользователя.
let currentLocale: Locale = "ru";
export function setLocale(l: Locale) {
  currentLocale = l;
}

/** Перевод по ключу. Параметры подставляются в {name}-плейсхолдеры. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let s: string = dictionaries[currentLocale][key] ?? ru[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export type { MessageKey };
