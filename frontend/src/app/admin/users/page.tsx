"use client";

import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { adminApi, fmtShort, loginAsUser } from "@/lib/admin";
import { Icon } from "@/components/Icon";
import { PageTitle } from "@/components/AdminUi";

type U = {
  id: number;
  label: string;
  name: string | null;
  created_at: string;
  mocks: number;
  free_mocks_left: number;
  paid_mocks_left: number;
};

export default function AdminUsers() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<U[] | null>(null);

  // Поиск с небольшой задержкой, чтобы не дёргать API на каждую букву
  useEffect(() => {
    const tm = setTimeout(() => {
      adminApi<U[]>(`/api/admin/users${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
        .then(setRows)
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(tm);
  }, [q]);

  return (
    <div className="rise">
      <PageTitle title={t("admin.nav.users")}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.search")} className="input w-72 max-w-full" />
      </PageTitle>
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="table-clean">
            <thead>
              <tr>
                {["user", "created", "mocks", "balance"].map((c) => (
                  <th key={c}>{t(`admin.col.${c}` as MessageKey)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows === null &&
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={5}>
                      <div className="skeleton h-6" />
                    </td>
                  </tr>
                ))}
              {rows?.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-ink-3">
                    {t("admin.empty")}
                  </td>
                </tr>
              )}
              {rows?.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="block max-w-[16rem] truncate font-semibold" title={u.label}>
                      {u.label}
                    </span>
                    <span className="block text-xs text-ink-3">
                      #{u.id}
                      {u.name ? ` · ${u.name}` : ""}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-ink-2">{fmtShort(u.created_at)}</td>
                  <td className="tabular-nums">{u.mocks}</td>
                  <td className="tabular-nums">
                    {u.free_mocks_left} / {u.paid_mocks_left}
                  </td>
                  <td>
                    <div className="flex justify-end">
                      <button onClick={() => loginAsUser(u.id)} className="btn btn-secondary btn-sm whitespace-nowrap" title={t("admin.loginAs")}>
                        <Icon name="user" className="h-4 w-4" />
                        {t("admin.loginAsShort")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
