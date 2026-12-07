import type { Metadata } from "next";
import { headers } from "next/headers";
import { getT } from "@/i18n/server";
import type { MessageKey } from "@/i18n/ru";

/** Адрес сайта для абсолютных ссылок (og:image, sitemap): из заголовков прокси, как его видит пользователь.
 *  Так не нужен отдельный NEXT_PUBLIC_*-адрес, который пришлось бы вшивать в сборку. */
export async function siteUrl(): Promise<URL> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return new URL(`${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`);
}

/** generateMetadata для layout раздела: заголовок вкладки «<раздел> · Speakmo».
 *  title — ключ перевода или готовая строка (названия разделов IELTS на всех языках одинаковые).
 *  noindex — личные страницы (кабинет, отчёты, экзамен): поисковикам там нечего показывать. */
export function sectionMetadata(title: MessageKey | { text: string }, opts: { noindex?: boolean } = {}) {
  return async (): Promise<Metadata> => {
    const t = await getT();
    // Шаблон повторяем в каждом разделе: строковый title обрывает наследование шаблона от корня,
    // и вложенный раздел (/practice/writing) остался бы без «· Speakmo».
    return {
      title: { default: typeof title === "string" ? t(title) : title.text, template: `%s · ${t("app.name")}` },
      ...(opts.noindex ? { robots: { index: false, follow: false } } : {}),
    };
  };
}
