/** Мелкие элементы админки: плитка-показатель и пилюля статуса. */
import { t, type MessageKey } from "@/i18n";
import { Icon, type IconName } from "@/components/Icon";

export function Stat({ icon, label, value, tone = "bg-brand-soft text-brand" }: { icon: IconName; label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="card flex items-center gap-4 p-5">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
        <Icon name={icon} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-ink-3">{label}</p>
        <p className="font-display mt-0.5 truncate text-2xl font-extrabold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

const TONE: Record<string, string> = {
  scored: "bg-mint-soft text-mint",
  paid: "bg-mint-soft text-mint",
  in_progress: "bg-sun-soft text-[#a26b00]",
  created: "bg-sun-soft text-[#a26b00]",
  submitted: "bg-brand-soft text-brand",
  scoring: "bg-brand-soft text-brand",
  failed: "bg-coral-soft text-coral",
  cancelled: "bg-paper text-ink-3",
  refunded: "bg-violet-soft text-violet",
};

/** kind: dash — статусы моков, admin.order — статусы заказов. */
export function StatusPill({ status, kind }: { status: string; kind: "dash.status" | "admin.order" }) {
  return (
    <span className={`chip whitespace-nowrap ${TONE[status] ?? "bg-paper text-ink-2"}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {t(`${kind}.${status}` as MessageKey)}
    </span>
  );
}

export function PageTitle({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {hint && <p className="mt-1 max-w-2xl text-sm text-ink-3">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
