"use client";

import Link from "next/link";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";

function Dashboard() {
  const { user } = useAuth();
  if (!user) return null;
  const total = user.free_mocks_left + user.paid_mocks_left;
  return (
    <main className="mx-auto w-full max-w-md space-y-6 p-6">
      <h1 className="text-xl font-semibold">{user.name ? t("dash.hello", { name: user.name }) : t("dash.helloAnon")}</h1>
      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <p className="font-medium">{t("dash.mocksLeft", { n: total })}</p>
        <p className="text-sm text-stone-500">
          {t("dash.freeLeft", { n: user.free_mocks_left })} · {t("dash.paidLeft", { n: user.paid_mocks_left })}
        </p>
      </div>
      <Link href="/mic-test" className="block text-sm text-blue-700 underline">
        {t("dash.micTest")}
      </Link>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <Dashboard />
    </RequireAuth>
  );
}
