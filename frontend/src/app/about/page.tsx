import { getT } from "@/i18n/server";
import { Icon } from "@/components/Icon";
import { Container } from "@/components/Container";
import { PageHeader } from "@/components/ui";

export default async function AboutPage() {
  const t = await getT();
  return (
    <Container as="main" className="space-y-8 py-10 sm:py-14">
      <PageHeader eyebrow={t("about.eyebrow")} title={t("about.title")} />
      <div className="grid gap-5 lg:grid-cols-2">
        <article className="card rise p-6 leading-relaxed text-ink-2 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Icon name="chart" />
          </span>
          <p className="mt-4">{t("about.method")}</p>
        </article>
        <article className="card rise p-6 leading-relaxed text-ink-2 sm:p-8" style={{ animationDelay: "0.05s" }}>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-mint-soft text-mint">
            <Icon name="book" />
          </span>
          <p className="mt-4">{t("about.cefr")}</p>
        </article>
      </div>
    </Container>
  );
}
