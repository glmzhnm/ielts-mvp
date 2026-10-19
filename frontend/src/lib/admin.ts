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
