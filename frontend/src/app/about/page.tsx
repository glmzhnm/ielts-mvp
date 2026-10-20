import { t } from "@/i18n";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader eyebrow={t("about.eyebrow")} title={t("about.title")} />
      <article className="card rise space-y-5 p-6 leading-relaxed text-ink-2 sm:p-10">
        <div className="flex gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Icon name="chart" />
          </span>
          <p>{t("about.method")}</p>
        </div>
        <div className="flex gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-mint">
            <Icon name="book" />
          </span>
          <p>{t("about.cefr")}</p>
        </div>
      </article>
    </main>
  );
}
