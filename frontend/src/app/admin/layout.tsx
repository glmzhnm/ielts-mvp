"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { ApiError, api } from "@/lib/api";
import { adminToken } from "@/lib/admin";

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
      <form onSubmit={login} className="mx-auto mt-16 w-full max-w-xs space-y-3 p-6">
        <h1 className="text-xl font-semibold">{t("admin.title")}</h1>
        <input
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder={t("admin.password")}
          className="w-full rounded-md border border-stone-300 px-3 py-2"
        />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button className="w-full rounded-md bg-stone-900 px-4 py-2 text-white">{t("admin.login")}</button>
      </form>
    );

  const nav = [
    ["/admin", t("admin.nav.mocks")],
    ["/admin/metrics", t("admin.nav.metrics")],
    ["/admin/costs", t("admin.nav.costs")],
    ["/admin/orders", t("admin.nav.orders")],
  ];
  return (
    <div className="mx-auto w-full max-w-6xl p-4">
      <nav className="mb-4 flex flex-wrap items-center gap-4 border-b border-stone-200 pb-3 text-sm">
        <span className="font-semibold">{t("admin.title")}</span>
        {nav.map(([href, label]) => (
          <Link key={href} href={href} className={path === href ? "font-medium underline" : "text-stone-600"}>
            {label}
          </Link>
        ))}
        <button
          className="ml-auto text-stone-500"
          onClick={() => {
            adminToken.set(null);
            setToken(null);
          }}
        >
          {t("admin.logout")}
        </button>
      </nav>
      {children}
    </div>
  );
}
