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

  if (error === "tg_failed") return <p className="notice notice-error m-6">{t("auth.tgFailed")}</p>;
  if (loading || !user || (consent && !user.consent_recordings)) return (
      <div className="flex flex-1 items-center justify-center py-20" aria-label={t("common.loading")}>
        <span className="h-10 w-10 animate-spin rounded-full border-4 border-brand-soft border-t-brand" />
      </div>
    );
  return <>{children}</>;
}
