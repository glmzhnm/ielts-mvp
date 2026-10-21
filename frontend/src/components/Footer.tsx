"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";
import { Container } from "@/components/Container";

export function Footer() {
  const path = usePathname();
  // На экране экзамена ничего не отвлекает
  if (path.startsWith("/mock/") || path.startsWith("/admin")) return null;
  return (
    <footer className="mt-auto border-t border-line/70">
      <Container className="flex flex-wrap items-center justify-between gap-3 py-5 text-xs text-ink-3">
        <span>© {new Date().getFullYear()} {t("app.name")}</span>
        <nav className="flex flex-wrap gap-5">
          <Link href="/legal/offer" className="hover:text-ink">{t("footer.offer")}</Link>
          <Link href="/legal/privacy" className="hover:text-ink">{t("footer.privacy")}</Link>
          <Link href="/about" className="hover:text-ink">{t("footer.about")}</Link>
        </nav>
      </Container>
    </footer>
  );
}
