"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";

/** Обёртка для страниц, где нужен логин (и, опционально, согласие на запись). */
export function RequireAuth({ children, consent = false }: { children: React.ReactNode; consent?: boolean }) {
  const { user, loading, error } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const here = window.location.pathname + window.location.search;
    if (!user && !error) router.replace(`/login?next=${encodeURIComponent(here)}`);
    else if (user && consent && !user.consent_recordings) router.replace(`/consent?next=${encodeURIComponent(here)}`);
  }, [user, loading, error, consent, router]);

  if (error === "tg_failed") return <p className="p-6 text-red-600">{t("auth.tgFailed")}</p>;
  if (loading || !user || (consent && !user.consent_recordings)) return <p className="p-6">{t("common.loading")}</p>;
  return <>{children}</>;
}
