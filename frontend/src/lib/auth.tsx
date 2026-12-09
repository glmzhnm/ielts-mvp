"use client";

// Контекст авторизации. В Telegram логинимся автоматически по initData, в вебе — токен из localStorage.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";
import { isTelegram, tgInitData, tgReady } from "./telegram";
import { syncAccountLocale } from "./locale";

export type User = {
  id: number;
  name: string | null;
  email: string | null;
  telegram_id: number | null;
  free_mocks_left: number;
  paid_mocks_left: number;
  paid_mocks_expire_at: string | null;
  consent_recordings: boolean;
  consent_at: string | null;
  locale: string;
  has_password: boolean;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  error: string | null;
  setSession: (token: string, user: User) => void;
  refresh: () => Promise<void>;
  logout: () => void;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!getToken()) return setUser(null);
    try {
      const u = await api<User>("/api/me");
      setUser(u);
      syncAccountLocale(u.locale);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      tgReady();
      if (isTelegram()) {
        // initData подписана Telegram — бэкенд проверяет подпись и выдаёт нашу сессию
        try {
          const r = await api<{ token: string; user: User }>("/api/auth/telegram", {
            body: { init_data: tgInitData() },
          });
          setToken(r.token);
          setUser(r.user);
          syncAccountLocale(r.user.locale);
        } catch {
          setError("tg_failed");
        }
      } else {
        await refresh();
      }
      setLoading(false);
    })();
  }, [refresh]);

  const setSession = useCallback((token: string, u: User) => {
    setToken(token);
    setUser(u);
    syncAccountLocale(u.locale);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, loading, error, setSession, refresh, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
