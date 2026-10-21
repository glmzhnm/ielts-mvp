// Запросы админки: отдельный токен (выдаётся по паролю), не смешивается с токеном пользователя.
import { api } from "./api";

const KEY = "ielts_admin_token";

export const adminToken = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(KEY)),
  set: (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY)),
};

export function adminApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  return api<T>(path, { ...init, token: adminToken.get() ?? "" });
}

export const fmtDate = (s: string) =>
  new Date(s).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Компактная дата для таблиц: «20.10 13:00». */
export const fmtShort = (s: string) => {
  const d = new Date(s);
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
