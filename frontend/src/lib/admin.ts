// Запросы админки: отдельный токен (выдаётся по паролю), не смешивается с токеном пользователя.
import { intlLocale } from "@/i18n";
import { ApiError, api } from "./api";

const KEY = "ielts_admin_token";
// storage-событие приходит только из других вкладок — для своей шлём собственное
export const ADMIN_TOKEN_EVENT = "ielts-admin-token";

export const adminToken = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(KEY)),
  set: (t: string | null) => {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(ADMIN_TOKEN_EVENT));
  },
};

export async function adminApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  try {
    return await api<T>(path, { ...init, token: adminToken.get() ?? "" });
  } catch (e) {
    // Токен истёк (12 ч) — сбрасываем, layout покажет форму входа вместо пустых таблиц
    if (e instanceof ApiError && e.status === 401) adminToken.set(null);
    throw e;
  }
}

/** Войти в аккаунт пользователя в новой вкладке. Вкладку открываем сразу в клике — иначе её заблокирует браузер.
 *  Сессия пользователя (2 ч) заменит вашу собственную пользовательскую сессию в этом браузере; токен админки не трогается. */
export async function loginAsUser(userId: number) {
  const tab = window.open("about:blank", "_blank");
  try {
    const r = await adminApi<{ url: string }>(`/api/admin/users/${userId}/impersonate`, { method: "POST" });
    if (tab) tab.location.href = r.url;
    else window.location.href = r.url;
  } catch {
    tab?.close();
  }
}

export const fmtDate = (s: string) =>
  new Date(s).toLocaleString(intlLocale(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Компактная дата для таблиц: «20.10 13:00». */
export const fmtShort = (s: string) => {
  const d = new Date(s);
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
