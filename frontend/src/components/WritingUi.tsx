// Общее для страниц Writing: карточка лимита проверок.
import Link from "next/link";
import { t } from "@/i18n";
import { formatDate } from "@/lib/format";
import type { Quota } from "@/lib/writing";
import { Icon } from "@/components/Icon";

export function QuotaCard({ q }: { q: Quota }) {
  return (
    <div className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${q.left > 0 ? "bg-mint-soft text-mint" : "bg-sun-soft text-[#a26b00]"}`}>
        <Icon name={q.left > 0 ? "pen" : "clock"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-bold">{q.left > 0 ? t("writing.quota", { left: q.left, limit: q.limit }) : t("writing.quotaOut")}</p>
        <p className="text-sm text-ink-3">
          {q.left === 0 && q.next_at ? t("writing.quotaNext", { date: formatDate(q.next_at) }) : t("writing.quotaHint")}
        </p>
      </div>
      {!q.paying && (
        <Link href="/buy" className="btn btn-secondary btn-sm">
          {t("writing.quotaMore", { n: q.paid_limit })}
        </Link>
      )}
    </div>
  );
}
