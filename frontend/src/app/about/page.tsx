import { t } from "@/i18n";

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 p-6 text-sm leading-relaxed">
      <h1 className="text-xl font-semibold">{t("about.title")}</h1>
      <p>{t("about.method")}</p>
      <p>{t("about.cefr")}</p>
    </main>
  );
}
