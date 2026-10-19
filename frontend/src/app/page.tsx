"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";

export default function Home() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => setOk(r.ok))
      .catch(() => setOk(false));
  }, []);
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">{t("app.name")}</h1>
      <p className="mt-4 text-sm text-stone-500">
        {ok === null ? t("common.loading") : ok ? t("common.backendOk") : t("common.backendDown")}
      </p>
    </main>
  );
}
