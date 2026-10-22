import { getRequestLocale, getT } from "@/i18n/server";
import { Icon } from "@/components/Icon";
import { Container } from "@/components/Container";

/** Юридический текст: первая строка — заголовок, блоки через пустую строку; «1. Раздел» — подзаголовок.
 *  На широких экранах справа — оглавление по разделам. */
export async function LegalPage({ text }: { text: string }) {
  const t = await getT();
  const locale = await getRequestLocale();
  const [title, ...blocks] = text.trim().split(/\n\s*\n/);
  const parsed = blocks.map((b, i) => {
    const [first, ...lines] = b.split("\n");
    const isHeading = /^\d+\.\s+\S/.test(first) && !/^\d+\.\d/.test(first);
    return { id: `s${i}`, first, lines, isHeading };
  });
  return (
    <Container as="main" className="py-10 sm:py-14">
      <p className="notice notice-info rise mb-6 flex gap-2">
        <Icon name="alert" className="h-5 w-5 shrink-0" />
        {t("legal.draft")}
      </p>
      {/* Юридические тексты пока только на русском */}
      {locale !== "ru" && <p className="notice notice-info rise mb-6">{t("legal.ruOnly")}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <article className="card rise prose-page min-w-0 p-6 text-[15px] leading-relaxed text-ink-2 sm:p-10">
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{title}</h1>
          <div className="max-w-3xl">
            {parsed.map((b) => (
              <section key={b.id} id={b.id} className="scroll-mt-20">
                {b.isHeading ? <h2>{b.first}</h2> : <p>{b.first}</p>}
                {b.lines.map((l, j) => (
                  <p key={j}>{l}</p>
                ))}
              </section>
            ))}
          </div>
        </article>
        <nav className="card sticky top-20 hidden p-5 text-sm lg:block">
          <p className="eyebrow mb-3">{t("legal.toc")}</p>
          <ul className="space-y-2">
            {parsed
              .filter((b) => b.isHeading)
              .map((b) => (
                <li key={b.id}>
                  <a href={`#${b.id}`} className="text-ink-2 hover:text-brand">
                    {b.first}
                  </a>
                </li>
              ))}
          </ul>
        </nav>
      </div>
    </Container>
  );
}
