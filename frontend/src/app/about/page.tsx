import { t } from "@/i18n";

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-10 text-sm leading-relaxed text-ink-2 sm:px-6">
      <h1 className="text-3xl font-extrabold text-ink">{t("about.title")}</h1>
      <p>{t("about.method")}</p>
      <p>{t("about.cefr")}</p>
    </main>
  );
}
