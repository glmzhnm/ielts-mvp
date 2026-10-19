"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { useAuth, type User } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { useQueryParam } from "@/lib/useQuery";

/** Общая логика для /auth/magic и /auth/handoff: обменять одноразовый токен из ссылки на сессию. */
export function TokenExchange({ endpoint }: { endpoint: string }) {
  const { setSession } = useAuth();
  const router = useRouter();
  const token = useQueryParam("token");
  const next = useQueryParam("next");
  const [exchangeFailed, setExchangeFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // в dev React вызывает эффект дважды — токен обмениваем один раз
    api<{ token: string; user: User }>(endpoint, { body: { token } })
      .then((r) => {
        setSession(r.token, r.user);
        router.replace(safeNext(next));
      })
      .catch(() => setExchangeFailed(true));
  }, [endpoint, token, next, setSession, router]);

  const failed = token === null || exchangeFailed;
  return (
    <main className="mx-auto max-w-sm p-6">
      {failed ? (
        <p className="text-red-600">
          {t("auth.linkInvalid")}{" "}
          <a href="/login" className="underline">
            {t("nav.login")}
          </a>
        </p>
      ) : (
        <p>{t("auth.checking")}</p>
      )}
    </main>
  );
}
