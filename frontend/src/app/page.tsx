"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { t } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";

export default function Landing() {
  const { user } = useAuth();
  const router = useRouter();

  // В Mini App лендинг не нужен — сразу в кабинет
  useEffect(() => {
    if (isTelegram()) router.replace("/dashboard");
  }, [router]);

  const steps = [
    [t("landing.step1t"), t("landing.step1")],
    [t("landing.step2t"), t("landing.step2")],
    [t("landing.step3t"), t("landing.step3")],
  ];
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12">
      <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t("landing.title")}</h1>
      <p className="mt-4 text-lg text-stone-600">{t("landing.subtitle")}</p>
      <Link
        href={user ? "/dashboard" : "/login?next=/dashboard"}
        className="mt-8 inline-block rounded-md bg-stone-900 px-6 py-3 text-white"
      >
        {user ? t("landing.ctaLogged") : t("landing.cta")}
      </Link>
      <p className="mt-3 text-sm text-stone-500">{t("landing.free")}</p>

      <h2 className="mt-14 text-xl font-semibold">{t("landing.how")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {steps.map(([title, text], i) => (
          <div key={i} className="rounded-lg border border-stone-200 bg-white p-4">
            <p className="text-sm text-stone-400">{i + 1}</p>
            <p className="mt-1 font-medium">{title}</p>
            <p className="mt-2 text-sm text-stone-600">{text}</p>
          </div>
        ))}
      </div>
      <p className="mt-10 text-xs text-stone-400">{t("landing.disclaimer")}</p>
    </main>
  );
}
