import { t } from "@/i18n";

export function LegalPage({ text }: { text: string }) {
  return (
    <main className="mx-auto w-full max-w-2xl p-6">
      <p className="mb-6 rounded bg-amber-100 p-3 text-sm text-amber-900">{t("legal.draft")}</p>
      <div className="whitespace-pre-line text-sm leading-relaxed">{text}</div>
    </main>
  );
}
