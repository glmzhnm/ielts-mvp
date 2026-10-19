"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type MessageKey } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";

type MockRow = { id: string; status: string; started_at: string; overall: number | null };

function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [mocks, setMocks] = useState<MockRow[] | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api<MockRow[]>("/api/mocks").then(setMocks).catch(() => setMocks([]));
  }, []);

  if (!user) return null;
  const total = user.free_mocks_left + user.paid_mocks_left;
  const unfinished = mocks?.find((m) => m.status === "in_progress");

  async function startMock() {
    setError("");
    setStarting(true);
    try {
      const r = await api<{ session_id: string }>("/api/mocks", { method: "POST" });
      router.push(`/mock/${r.session_id}`);
    } catch (e) {
      setStarting(false);
      if (e instanceof ApiError && e.status === 403) router.push("/consent?next=/dashboard");
      else if (e instanceof ApiError && e.status === 402) setError(t("exam.noMocks"));
      else setError(t("exam.startFailed"));
    }
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-6 p-6">
      <h1 className="text-xl font-semibold">{user.name ? t("dash.hello", { name: user.name }) : t("dash.helloAnon")}</h1>

      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <p className="font-medium">{t("dash.mocksLeft", { n: total })}</p>
        <p className="text-sm text-stone-500">
          {t("dash.freeLeft", { n: user.free_mocks_left })} · {t("dash.paidLeft", { n: user.paid_mocks_left })}
        </p>
      </div>

      {unfinished || total > 0 ? (
        <button
          onClick={startMock}
          disabled={starting}
          className="w-full rounded-md bg-stone-900 px-4 py-3 text-white disabled:opacity-50"
        >
          {unfinished ? t("exam.continue") : t("dash.start")}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-sm">{t("dash.noMocks")}</p>
          <Link href="/buy" className="block w-full rounded-md bg-stone-900 px-4 py-3 text-center text-white">
            {t("dash.buy")}
          </Link>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href="/mic-test" className="text-blue-700 underline">
          {t("dash.micTest")}
        </Link>
        <Link href="/profile" className="text-blue-700 underline">
          {t("dash.profile")}
        </Link>
        <Link href="/buy" className="text-blue-700 underline">
          {t("dash.buy")}
        </Link>
      </div>

      <section>
        <h2 className="mb-2 font-medium">{t("dash.history")}</h2>
        {mocks?.length === 0 && <p className="text-sm text-stone-500">{t("dash.historyEmpty")}</p>}
        <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {mocks?.map((m) => (
            <li key={m.id} className="flex items-center justify-between p-3 text-sm">
              <span>{new Date(m.started_at).toLocaleDateString("ru-RU")}</span>
              <span className="text-stone-500">
                {m.overall != null ? t("dash.band", { band: m.overall }) : t(`dash.status.${m.status}` as MessageKey)}
              </span>
              {m.status === "in_progress" ? (
                <Link className="text-blue-700" href={`/mock/${m.id}`}>
                  {t("dash.continue")}
                </Link>
              ) : (
                <Link className="text-blue-700" href={`/report/${m.id}`}>
                  {t("dash.open")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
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
