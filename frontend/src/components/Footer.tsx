"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@/i18n";

export function Footer() {
  const path = usePathname();
  // На экране экзамена ничего не отвлекает
  if (path.startsWith("/mock/") || path.startsWith("/admin")) return null;
  return (
    <footer className="mt-auto flex flex-wrap justify-center gap-4 border-t border-stone-200 px-4 py-4 text-xs text-stone-500">
      <Link href="/legal/offer">{t("footer.offer")}</Link>
      <Link href="/legal/privacy">{t("footer.privacy")}</Link>
      <Link href="/about">{t("footer.about")}</Link>
    </footer>
  );
}
