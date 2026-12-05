"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { t, type MessageKey } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { isTelegram } from "@/lib/telegram";
import { BandRing, Icon, type IconName } from "@/components/Icon";
import { Radar, Wave } from "@/components/ui";

// Значения в превью — иллюстрация (подписано «Пример отчёта»), не реальные результаты
const SAMPLE = [
  { label: "Fluency", value: 6.5, color: "var(--brand)" },
  { label: "Lexical", value: 6, color: "var(--sun)" },
  { label: "Grammar", value: 6, color: "var(--mint)" },
  { label: "Pronunc.", value: 7, color: "var(--violet)" },
];

export default function Landing() {
  const { user } = useAuth();
  const router = useRouter();

  // В Mini App лендинг не нужен — сразу в кабинет
  useEffect(() => {
    if (isTelegram()) router.replace("/dashboard");
  }, [router]);

  const cta = user ? "/dashboard" : "/login?mode=register&next=/dashboard";
  const ctaText = user ? t("landing.ctaLogged") : t("landing.cta");
  const facts: [IconName, MessageKey][] = [
    ["clock", "landing.fact1"],
    ["chart", "landing.fact2"],
    ["bolt", "landing.fact3"],
    ["headphones", "landing.fact4"],
  ];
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
  const practiceHref = user ? "/practice" : "/login?mode=register&next=/practice";
  const more: [IconName, string, string, string][] = [
    ["book", "Reading", t("landing.moreReading"), "bg-violet-soft text-violet"],
    ["headphones", "Listening", t("landing.moreListening"), "bg-mint-soft text-mint"],
    ["pen", "Writing", t("landing.moreWriting"), "bg-sun-soft text-[#a26b00]"],
    ["message", t("nav.vocab"), t("landing.moreVocab"), "bg-brand-soft text-brand"],
  ];
  const faq: [MessageKey, MessageKey][] = [
    ["landing.q1", "landing.a1"],
    ["landing.q2", "landing.a2"],
    ["landing.q3", "landing.a3"],
    ["landing.q4", "landing.a4"],
    ["landing.q5", "landing.a5"],
  ];

  return (
    <main className="w-full overflow-x-clip">
      {/* ---------- Hero ---------- */}
      <section className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-14 px-6 pb-20 pt-10 lg:px-10 md:pt-16 lg:grid-cols-[1.05fr_1fr]">
        <div className="rise">
          <span className="chip border border-brand/15 bg-surface text-brand shadow-sm">
            <span className="h-2 w-2 rounded-full bg-mint" />
            {t("landing.badge")}
          </span>
          <h1 className="mt-6 text-[2.3rem] font-extrabold leading-[1.08] sm:text-6xl">
            {t("landing.titleA")} <span className="marker break-words sm:whitespace-nowrap">{t("landing.titleB")}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">{t("landing.subtitle")}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link href={cta} className="btn btn-primary btn-lg">
              {ctaText}
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <a href="#how" className="btn btn-secondary btn-lg">
              {t("landing.howLink")}
            </a>
          </div>
          <p className="mt-5 flex items-center gap-2 text-sm text-ink-3">
            <Icon name="check" className="h-4 w-4 text-mint" strokeWidth={2.4} />
            {t("landing.free")}
          </p>
        </div>

        {/* Композиция: экран экзамена + карточка отчёта */}
        <div className="rise relative mx-auto w-full max-w-md lg:max-w-none" style={{ animationDelay: "0.15s" }}>
          <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-[radial-gradient(closest-side,rgb(244_183_64/0.35),transparent)]" />
          <div className="gradient-brand relative overflow-hidden rounded-[2rem] p-6 shadow-[0_30px_60px_-30px_rgb(54_81_212/0.7)] sm:p-7">
            <div className="flex items-center justify-between text-xs font-semibold text-white/80">
              <span className="glass rounded-full px-3 py-1">Part 2 · Cue card</span>
              <span className="tabular-nums">1:42</span>
            </div>
            <div className="mt-6 flex items-center gap-4">
              <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                <span className="ripple absolute inset-0 rounded-full bg-white/40" />
                <Icon name="headphones" className="relative h-6 w-6" />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-white/75">{t("exam.examinerSpeaking")}</p>
                <p className="font-display mt-0.5 text-lg font-bold leading-snug">Describe a place you like to visit.</p>
              </div>
            </div>
            <Wave className="mt-6 h-12" bars={34} color="rgb(255 255 255 / 0.85)" />
            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full w-[62%] rounded-full bg-sun" />
            </div>
          </div>

          <div className="card float relative -mt-10 ml-auto mr-2 w-[88%] p-5 sm:mr-[-1.5rem]">
            <div className="flex items-center justify-between">
              <span className="eyebrow">{t("landing.sample")}</span>
              <span className="chip bg-mint-soft text-mint">
                <Icon name="trend" className="h-3.5 w-3.5" strokeWidth={2.2} />
                Competent user
              </span>
            </div>
            <div className="mt-3 flex items-center gap-5">
              <BandRing band={6.5} size={92} stroke={9} />
              <div className="flex flex-1 flex-wrap gap-1.5">
                {SAMPLE.map((a) => (
                  <span key={a.label} className="chip bg-paper text-ink-2">
                    <span className="h-2 w-2 rounded-full" style={{ background: a.color }} />
                    {a.label} <b className="tabular-nums text-ink">{a.value.toFixed(1)}</b>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Факты ---------- */}
      <section className="mx-auto w-full max-w-7xl px-6 lg:px-10">
        <div className="card grid grid-cols-2 divide-line p-2 md:grid-cols-4 md:divide-x">
          {facts.map(([icon, key]) => (
            <div key={key} className="flex items-center gap-3 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper text-ink-2">
                <Icon name={icon} />
              </span>
              <p className="text-sm font-semibold leading-snug">{t(key)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Как это работает ---------- */}
      <section id="how" className="mx-auto w-full max-w-7xl scroll-mt-20 px-6 py-24 lg:px-10">
        <p className="eyebrow">{t("landing.howEyebrow")}</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-extrabold sm:text-4xl">{t("landing.how")}</h2>
        <div className="relative mt-10 grid gap-5 md:grid-cols-3">
          <div className="absolute left-[16%] right-[16%] top-11 hidden border-t-2 border-dashed border-line md:block" />
          {steps.map(([icon, title, text, tone], i) => (
            <div key={title} className="card card-hover relative p-6">
              <div className="flex items-center justify-between">
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tone}`}>
                  <Icon name={icon} className="h-6 w-6" />
                </span>
                <span className="font-display text-4xl font-extrabold text-line">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-lg font-bold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Отчёт изнутри (bento) ---------- */}
      <section className="border-y border-line/70 bg-surface-2/70 py-24">
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-10">
          <p className="eyebrow">{t("landing.reportEyebrow")}</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold sm:text-4xl">{t("landing.reportTitle")}</h2>
          <p className="mt-3 max-w-2xl text-ink-2">{t("landing.reportText")}</p>

          <div className="mt-10 grid gap-5 md:grid-cols-6">
            <div className="card flex flex-col items-center p-6 md:col-span-2">
              <p className="eyebrow self-start">{t("landing.bentoRadar")}</p>
              <div className="mt-2 w-full">
                <Radar axes={SAMPLE} />
              </div>
            </div>

            <div className="card p-6 md:col-span-4">
              <p className="eyebrow">{t("landing.bentoTranscript")}</p>
              <p className="mt-4 text-[17px] leading-9">
                I think the most <span className="rounded bg-sun-soft px-1 ring-1 ring-sun/60">um</span> important thing is{" "}
                <span className="mx-0.5 rounded-md bg-line px-1.5 py-0.5 text-xs text-ink-2">1.4s</span> that people{" "}
                <span className="underline decoration-coral decoration-2 underline-offset-4">has</span> more free time, and the{" "}
                <span className="text-violet underline decoration-violet/60 decoration-dotted">environment</span> in big cities…
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="chip bg-coral-soft text-coral">has → have</span>
                <span className="chip bg-sun-soft text-[#a26b00]">{t("report.legend.filler")}</span>
                <span className="chip bg-violet-soft text-violet">{t("report.legend.pron")}</span>
              </div>
            </div>

            <div className="card p-6 md:col-span-3">
              <p className="eyebrow">{t("landing.bentoPriority")}</p>
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-xl bg-coral-soft p-3">
                  <p className="eyebrow !text-coral">{t("report.youSaid")}</p>
                  <p className="mt-1 italic">“and then I went home and then I slept”</p>
                </div>
                <div className="rounded-xl bg-mint-soft p-3">
                  <p className="eyebrow !text-mint">{t("report.better")}</p>
                  <p className="mt-1">“after that I headed home and eventually fell asleep”</p>
                </div>
              </div>
            </div>

            <div className="card grid grid-cols-3 gap-3 p-6 md:col-span-3">
              <p className="eyebrow col-span-3">{t("landing.bentoMetrics")}</p>
              {(
                [
                  ["128", "report.m.wpm"],
                  ["0.9", "report.m.pauseMean"],
                  ["6", "report.m.fillers"],
                ] as [string, MessageKey][]
              ).map(([v, k]) => (
                <div key={k} className="rounded-xl bg-paper p-3 text-center">
                  <p className="font-display text-2xl font-extrabold tabular-nums">{v}</p>
                  <p className="mt-0.5 text-[11px] leading-tight text-ink-3">{t(k)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Три части ---------- */}
      <section className="mx-auto w-full max-w-7xl px-6 py-24 lg:px-10">
        <p className="eyebrow">{t("landing.partsEyebrow")}</p>
        <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">{t("landing.partsTitle")}</h2>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {parts.map(([n, text, time]) => (
            <li key={n} className="card card-hover p-6">
              <div className="flex items-center gap-3">
                <span className="font-display flex h-11 w-11 items-center justify-center rounded-2xl bg-ink text-base font-extrabold text-white">{n}</span>
                <div>
                  <p className="font-display text-lg font-bold">{t("exam.part", { n })}</p>
                  <p className="text-xs font-semibold text-ink-3">{t(time)}</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-ink-2">{t(text)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- Бесплатная практика: Reading, Listening, словарь ---------- */}
      <section className="border-y border-line/70 bg-surface/60 py-24">
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">{t("landing.moreEyebrow")}</p>
              <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">{t("landing.moreTitle")}</h2>
              <p className="mt-3 text-ink-2">{t("landing.moreText")}</p>
            </div>
            <Link href={practiceHref} className="btn btn-secondary">
              {t("landing.moreCta")}
              <Icon name="arrow" className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {more.map(([icon, title, text, tone]) => (
              <Link key={title} href={practiceHref} className="card card-hover flex flex-col p-6">
                <div className="flex items-center justify-between">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tone}`}>
                    <Icon name={icon} />
                  </span>
                  <span className="chip bg-mint-soft text-mint">{t("landing.freeBadge")}</span>
                </div>
                <p className="font-display mt-5 text-lg font-bold">{title}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{text}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="mx-auto grid w-full max-w-7xl gap-8 px-6 pb-24 lg:grid-cols-[1fr_2fr] lg:px-10">
        <h2 className="text-3xl font-extrabold sm:text-4xl">{t("landing.faqTitle")}</h2>
        <div className="space-y-3">
          {faq.map(([q, a]) => (
            <details key={q} className="card group p-0 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-semibold">
                {t(q)}
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-ink-2 transition group-open:rotate-90">
                  <Icon name="chevron" className="h-4 w-4" />
                </span>
              </summary>
              <p className="px-5 pb-5 text-sm leading-relaxed text-ink-2">{t(a)}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ---------- Финальный CTA ---------- */}
      <section className="mx-auto w-full max-w-7xl px-6 pb-16 lg:px-10">
        <div className="gradient-brand relative overflow-hidden rounded-[2rem] px-6 py-12 text-center sm:px-12 sm:py-16">
          <Wave className="pointer-events-none absolute inset-x-0 bottom-0 h-24 justify-center opacity-20" bars={60} color="#fff" />
          <h2 className="relative text-3xl font-extrabold sm:text-4xl">{t("landing.priceTitle")}</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-white/80">{t("landing.priceText")}</p>
          <Link href={cta} className="btn btn-lg relative mt-8 bg-white text-brand hover:bg-brand-soft">
            {ctaText}
            <Icon name="arrow" className="h-5 w-5" />
          </Link>
        </div>
        <p className="mt-8 text-center text-xs leading-relaxed text-ink-3">{t("landing.disclaimer")}</p>
      </section>
    </main>
  );
}
