"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { ApiError, api } from "@/lib/api";
import { adminToken } from "@/lib/admin";
import { Icon, Logo, type IconName } from "@/components/Icon";

// Токен читаем из localStorage как внешний источник (на сервере его нет)
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, adminToken.get, () => null);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const current = token === undefined ? stored : token;
  const path = usePathname();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ token: string }>("/api/admin/login", { body: { password: pw } });
      adminToken.set(r.token);
      setToken(r.token);
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 401 ? t("admin.wrongPassword") : t("common.error"));
    }
  }

  if (!current)
    return (
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <form onSubmit={login} className="card rise w-full max-w-sm space-y-4 p-8">
          <Logo className="h-12 w-12" />
          <div>
            <h1 className="text-2xl font-extrabold">{t("admin.title")}</h1>
            <p className="mt-1 text-sm text-ink-3">Speakmo</p>
          </div>
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder={t("admin.password")}
            className="input"
            autoFocus
          />
          {err && <p className="notice notice-error">{err}</p>}
          <button className="btn btn-primary w-full">
            <Icon name="lock" className="h-4 w-4" />
            {t("admin.login")}
          </button>
        </form>
      </main>
    );

  const nav: [string, string, IconName][] = [
    ["/admin", t("admin.nav.mocks"), "headphones"],
    ["/admin/metrics", t("admin.nav.metrics"), "target"],
    ["/admin/costs", t("admin.nav.costs"), "wallet"],
    ["/admin/orders", t("admin.nav.orders"), "cart"],
  ];
  const active = (href: string) => (href === "/admin" ? path === "/admin" || path.startsWith("/admin/mocks") : path.startsWith(href));
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 lg:flex-row lg:p-6">
      <aside className="lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:w-60 lg:shrink-0">
        <div className="card flex h-full flex-col p-3">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <Logo className="h-8 w-8" />
            <div>
              <p className="font-display text-base font-extrabold leading-tight">Speakmo</p>
              <p className="text-xs text-ink-3">{t("admin.title")}</p>
            </div>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto lg:flex-col">
            {nav.map(([href, label, icon]) => (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  active(href) ? "bg-brand text-white shadow-sm" : "text-ink-2 hover:bg-paper"
                }`}
              >
                <Icon name={icon} className="h-4.5 w-4.5" />
                {label}
              </Link>
            ))}
          </nav>
          <button
            className="mt-3 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-3 hover:bg-paper lg:mt-auto"
            onClick={() => {
              adminToken.set(null);
              setToken(null);
            }}
          >
            <Icon name="logout" className="h-4.5 w-4.5" />
            {t("admin.logout")}
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
