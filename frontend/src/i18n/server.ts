import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, translate, type Locale, type MessageKey, LOCALE_COOKIE } from "./index";

/** Язык запроса: выбранный пользователем (cookie), иначе по Accept-Language. */
export async function getRequestLocale(): Promise<Locale> {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
}

/** Переводчик для серверных компонентов: они рендерятся параллельно, поэтому язык передаём явно, а не через setLocale. */
export async function getT() {
  const locale = await getRequestLocale();
  return (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params);
}
