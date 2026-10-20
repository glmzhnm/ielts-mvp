"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";

export function Footer() {
  const path = usePathname();
  // На экране экзамена ничего не отвлекает
  if (path.startsWith("/mock/") || path.startsWith("/admin")) return null;
  return (
    <footer className="mt-auto border-t border-line/70">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-5 text-xs text-ink-3 lg:px-10">
        <span>© {new Date().getFullYear()} {t("app.name")}</span>
        <nav className="flex flex-wrap gap-5">
          <Link href="/legal/offer" className="hover:text-ink">{t("footer.offer")}</Link>
          <Link href="/legal/privacy" className="hover:text-ink">{t("footer.privacy")}</Link>
          <Link href="/about" className="hover:text-ink">{t("footer.about")}</Link>
        </nav>
      </div>
    </footer>
  );
}
