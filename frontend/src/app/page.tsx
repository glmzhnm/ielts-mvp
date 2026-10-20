"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { t, type MessageKey } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";
import { BandBar, BandRing, Icon, type IconName } from "@/components/Icon";

// Значения в карточке-примере — иллюстрация, не реальный результат (подписано «Пример отчёта»)
const SAMPLE: [MessageKey, number, string][] = [
  ["report.crit.fluency", 6.5, "var(--brand)"],
  ["report.crit.lexical", 6.0, "var(--sun)"],
  ["report.crit.grammar", 6.0, "var(--mint)"],
  ["report.crit.pronunciation", 7.0, "var(--violet)"],
];

export default function Landing() {
  const { user } = useAuth();
  const router = useRouter();

  // В Mini App лендинг не нужен — сразу в кабинет
  useEffect(() => {
    if (isTelegram()) router.replace("/dashboard");
  }, [router]);

  const cta = user ? "/dashboard" : "/login?next=/dashboard";
  const steps: [IconName, string, string, string][] = [
    ["headphones", t("landing.step1t"), t("landing.step1"), "bg-brand-soft text-brand"],
    ["chart", t("landing.step2t"), t("landing.step2"), "bg-sun-soft text-[#a26b00]"],
    ["book", t("landing.step3t"), t("landing.step3"), "bg-mint-soft text-mint"],
  ];
  const parts: [number, MessageKey, MessageKey][] = [
    [1, "landing.part1", "landing.part1time"],
    [2, "landing.part2", "landing.part2time"],
    [3, "landing.part3", "landing.part3time"],
  ];

  return (
    <main className="w-full overflow-x-clip">
      {/* Hero */}
      <section className="mx-auto grid w-full max-w-5xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 md:grid-cols-[1.15fr_1fr] md:pt-16">
        <div>
          <span className="chip bg-brand-soft text-brand">
            <Icon name="mic" className="h-3.5 w-3.5" strokeWidth={2.2} />
            {t("landing.badge")}
          </span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] sm:text-5xl">
            {t("landing.titleA")} <span className="marker">{t("landing.titleB")}</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">{t("landing.subtitle")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={cta} className="btn btn-primary btn-lg">
              {user ? t("landing.ctaLogged") : t("landing.cta")}
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <a href="#how" className="btn btn-secondary btn-lg">
              {t("landing.howLink")}
            </a>
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm text-ink-3">
            <Icon name="check" className="h-4 w-4 text-mint" strokeWidth={2.4} />
            {t("landing.free")}
          </p>
        </div>

        {/* Карточка-пример отчёта */}
        <div className="relative">
          <div className="absolute -inset-4 -z-10 rotate-2 rounded-[2rem] bg-sun-soft" />
          <div className="card p-6">
            <div className="flex items-center justify-between">
              <span className="eyebrow">{t("landing.sample")}</span>
              <span className="chip bg-mint-soft text-mint">Band 6.5</span>
            </div>
            <div className="mt-4 flex items-center gap-6">
              <BandRing band={6.5} size={112} stroke={10} />
              <div className="flex-1 space-y-3">
                {SAMPLE.map(([k, band, color]) => (
                  <div key={k}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="truncate pr-2 text-ink-2">{t(k).split(" ")[0]}</span>
                      <span className="font-semibold tabular-nums">{band.toFixed(1)}</span>
                    </div>
                    <BandBar band={band} color={color} />
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-5 flex gap-3 rounded-2xl bg-paper p-4 text-sm text-ink-2">
              <Icon name="sparkles" className="mt-0.5 h-5 w-5 shrink-0 text-sun" />
              <p>{t("landing.sampleTip")}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Как это работает */}
      <section id="how" className="border-y border-line/70 bg-surface-2 py-16">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          <h2 className="text-2xl font-extrabold sm:text-3xl">{t("landing.how")}</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {steps.map(([icon, title, text, tone]) => (
              <div key={title} className="card p-6">
                <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${tone}`}>
                  <Icon name={icon} />
                </span>
                <h3 className="mt-4 text-lg font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{text}</p>
              </div>
            ))}
          </div>

          <h3 className="mt-14 text-xl font-bold">{t("landing.partsTitle")}</h3>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {parts.map(([n, text, time]) => (
              <li key={n} className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
                <span className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-sm font-extrabold text-white">
                  {n}
                </span>
                <div>
                  <p className="text-sm font-semibold">
                    {t("exam.part", { n })} <span className="font-normal text-ink-3">· {t(time)}</span>
                  </p>
                  <p className="mt-1 text-sm text-ink-2">{t(text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Цена */}
      <section className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-[1.75rem] bg-brand p-8 text-white sm:flex-row sm:items-center sm:p-10">
          <div>
            <h2 className="text-2xl font-extrabold">{t("landing.priceTitle")}</h2>
            <p className="mt-2 max-w-lg text-white/80">{t("landing.priceText")}</p>
          </div>
          <Link href={cta} className="btn btn-lg shrink-0 bg-white text-brand hover:bg-brand-soft">
            {user ? t("landing.ctaLogged") : t("landing.cta")}
            <Icon name="arrow" className="h-5 w-5" />
          </Link>
        </div>
        <p className="mt-8 text-xs leading-relaxed text-ink-3">{t("landing.disclaimer")}</p>
      </section>
    </main>
  );
}
