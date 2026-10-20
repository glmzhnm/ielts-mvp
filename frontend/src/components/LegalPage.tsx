import { t } from "@/i18n";
import { Icon } from "@/components/Icon";

/** Юридический текст: первая строка — заголовок, блоки через пустую строку; «1. Раздел» — подзаголовок. */
export function LegalPage({ text }: { text: string }) {
  const [title, ...blocks] = text.trim().split(/\n\s*\n/);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="notice notice-info rise mb-6 flex gap-2">
        <Icon name="alert" className="h-5 w-5 shrink-0" />
        {t("legal.draft")}
      </p>
      <article className="card rise prose-page p-6 text-[15px] leading-relaxed text-ink-2 sm:p-10">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{title}</h1>
        {blocks.map((b, i) => {
          const [first, ...lines] = b.split("\n");
          const isHeading = /^\d+\.\s+\S/.test(first) && !/^\d+\.\d/.test(first);
          return (
            <section key={i}>
              {isHeading ? <h2>{first}</h2> : <p>{first}</p>}
              {lines.map((l, j) => (
                <p key={j}>{l}</p>
              ))}
            </section>
          );
        })}
      </article>
    </main>
  );
}
