import { intlLocale } from "@/i18n";
/** «21 окт., 18:30» — до какого момента действует личная акция */
export function formatUntil(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** «19.01.2027» — срок действия купленных моков */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(intlLocale());
}
