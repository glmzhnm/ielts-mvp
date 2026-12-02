import { intlLocale } from "@/i18n";
/** «21 окт., 18:30» — до какого момента действует личная акция */
export function formatUntil(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** «$1.99», «500 ₸». amount — в минимальных единицах: USD — центы, KZT (старые заказы) — тенге */
export function formatMoney(amount: number, currency: string): string {
  if (currency === "USD") return `$${(amount / 100).toFixed(2)}`;
  return `${amount.toLocaleString(intlLocale())} ${currency === "KZT" ? "₸" : currency}`;
}

/** «19.01.2027» — срок действия купленных моков */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(intlLocale());
}
