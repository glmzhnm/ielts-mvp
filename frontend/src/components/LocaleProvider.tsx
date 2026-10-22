"use client";

import { setLocale, type Locale } from "@/i18n";

/** Выставляет язык до рендера дочерних компонентов — и при SSR, и на клиенте,
 *  чтобы серверная разметка совпала с гидрацией. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  setLocale(locale);
  return children;
}
