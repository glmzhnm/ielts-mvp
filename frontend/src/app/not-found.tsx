import Link from "next/link";
import { getT } from "@/i18n/server";
import { Icon } from "@/components/Icon";
import { Wave } from "@/components/ui";
import { Container } from "@/components/Container";

export default async function NotFound() {
  const t = await getT();
  return (
    <Container as="main" className="flex flex-1 flex-col items-center justify-center py-20 text-center">
      <p className="font-display gradient-brand bg-clip-text text-8xl font-extrabold !text-transparent">404</p>
      <Wave className="mt-4 h-10 text-brand" bars={24} active={false} />
      <h1 className="mt-6 text-2xl font-extrabold">{t("notFound.title")}</h1>
      <p className="mt-2 text-ink-2">{t("notFound.text")}</p>
      <Link href="/" className="btn btn-primary mt-8">
        <Icon name="home" className="h-4 w-4" />
        {t("notFound.home")}
      </Link>
    </Container>
  );
}
