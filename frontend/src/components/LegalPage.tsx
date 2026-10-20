import { t } from "@/i18n";

export function LegalPage({ text }: { text: string }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <p className="notice notice-info mb-6">{t("legal.draft")}</p>
      <div className="card whitespace-pre-line p-6 text-sm leading-relaxed text-ink-2 sm:p-8">{text}</div>
    </main>
  );
}
