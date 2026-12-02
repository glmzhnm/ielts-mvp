import { getLocale, intlLocale } from "@/i18n";

// В части браузеров и WebView нет данных казахской локали — Intl тогда выдаёт «M12 2, Wed». Собираем дату сами.
const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const KK_DAYS = ["жексенбі", "дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі"];

function kkFallback(): boolean {
  if (getLocale() !== "kk") return false;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([intlLocale()]).length === 0;
  } catch {
    return true;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** «2 декабря», с опциями — «среда, 2 декабря» / «2 декабря 2026 г.» */
export function formatDayMonth(d: Date | string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const date = typeof d === "string" ? new Date(d) : d;
  if (kkFallback()) {
    let s = `${date.getDate()} ${KK_MONTHS[date.getMonth()]}`;
    if (opts.year) s += ` ${date.getFullYear()} ж.`;
    return opts.weekday ? `${s}, ${KK_DAYS[date.getDay()]}` : s;
  }
  return date.toLocaleDateString(intlLocale(), {
    day: "numeric",
    month: "long",
    ...(opts.year ? { year: "numeric" } : {}),
    ...(opts.weekday ? { weekday: "long" } : {}),
  });
}

/** «21 окт., 18:30» — до какого момента действует личная акция */
export function formatUntil(iso: string): string {
  const d = new Date(iso);
  if (kkFallback()) return `${formatDayMonth(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toLocaleString(intlLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** «$1.99», «500 ₸». amount — в минимальных единицах: USD — центы, KZT (старые заказы) — тенге */
export function formatMoney(amount: number, currency: string): string {
  if (currency === "USD") return `$${(amount / 100).toFixed(2)}`;
  return `${amount.toLocaleString(intlLocale())} ${currency === "KZT" ? "₸" : currency}`;
}

/** «19.01.2027» — срок действия купленных моков */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (kkFallback()) return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return d.toLocaleDateString(intlLocale());
}
