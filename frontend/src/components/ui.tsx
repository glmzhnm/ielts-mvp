/** Общие визуальные элементы: волна голоса, радар критериев, график прогресса, спиннер, подписи бэндов. */
import { t } from "@/i18n";
import { Icon } from "@/components/Icon";
import { Container } from "@/components/Container";

/** Анимированная волна голоса (столбики). */
export function Wave({ bars = 18, className = "h-10", color = "currentColor", active = true }: { bars?: number; className?: string; color?: string; active?: boolean }) {
  // Высоты задаём детерминированно, чтобы серверный и клиентский рендер совпадали
  const heights = Array.from({ length: bars }, (_, i) => 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + 0.6)));
  return (
    <div className={`flex items-center gap-[3px] ${className}`} aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-full ${active ? "wave-bar" : ""}`}
          style={{ height: `${(h * 100).toFixed(2)}%`, background: color, animationDelay: `${(i % 7) * 0.12}s`, opacity: active ? 1 : 0.4 }}
        />
      ))}
    </div>
  );
}

export function Spinner({ className = "h-10 w-10" }: { className?: string }) {
  return <span className={`block animate-spin rounded-full border-4 border-brand-soft border-t-brand ${className}`} />;
}

/** Официальные названия уровней IELTS по целому баллу. */
export function bandLabel(band: number): string {
  const names = ["Did not attempt", "Non-user", "Intermittent user", "Extremely limited user", "Limited user", "Modest user", "Competent user", "Good user", "Very good user", "Expert user"];
  return names[Math.max(0, Math.min(9, Math.floor(band)))];
}

/** Тон бейджа по баллу: до 5.5 — тёплый, 6–6.5 — синий, от 7 — мятный. */
export function bandTone(band: number) {
  return band >= 7 ? "bg-mint-soft text-mint" : band >= 6 ? "bg-brand-soft text-brand" : "bg-sun-soft text-[#a26b00]";
}

type Axis = { label: string; value: number; color: string };

/** Радар 4 критериев (0–9). */
export function Radar({ axes, size = 240 }: { axes: Axis[]; size?: number }) {
  const c = size / 2;
  const r = size / 2 - 50;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [c + Math.cos(a) * r * (v / 9), c + Math.sin(a) * r * (v / 9)] as const;
  };
  const ring = (v: number) => axes.map((_, i) => pt(i, v).join(",")).join(" ");
  const shape = axes.map((a, i) => pt(i, a.value).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[280px]" role="img" aria-label={axes.map((a) => `${a.label} ${a.value}`).join(", ")}>
      {[3, 6, 9].map((v) => (
        <polygon key={v} points={ring(v)} fill="none" stroke="var(--line)" strokeWidth="1" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 9);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" />;
      })}
      <polygon points={shape} fill="rgb(54 81 212 / 0.16)" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, a.value);
        const [lx, ly] = pt(i, 11.6);
        return (
          <g key={a.label}>
            <circle cx={x} cy={y} r="5" fill={a.color} stroke="#fff" strokeWidth="2" />
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" className="fill-ink-2 text-[11px] font-semibold">
              {a.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** График общего балла по мокам (старые слева). */
export function Trend({ values }: { values: number[] }) {
  const w = 320;
  const h = 120;
  const pad = 14;
  if (values.length === 0) return null;
  const min = Math.max(0, Math.min(...values) - 1);
  const max = Math.min(9, Math.max(...values) + 1);
  const x = (i: number) => (values.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (values.length - 1));
  const y = (v: number) => h - pad - ((v - min) / (max - min || 1)) * (h - 2 * pad);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const area = `${line} L${x(values.length - 1)},${h} L${x(0)},${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label={values.join(", ")}>
      <defs>
        <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--brand)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#trendFill)" />
      <path d={line} fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="4" fill="#fff" stroke="var(--brand)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** Шапка страницы: надзаголовок, заголовок, подзаголовок. */
export function PageHeader({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="rise flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 leading-relaxed text-ink-2">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Initials({ name, className = "h-14 w-14 text-lg" }: { name: string; className?: string }) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "S";
  return (
    <span className={`font-display gradient-brand flex shrink-0 items-center justify-center rounded-2xl font-extrabold ${className}`}>
      {letters}
    </span>
  );
}

export const loadingLabel = () => t("common.loading");

/** Состояние страницы вместо контента: «не нашлось» или «не загрузилось» — с иконкой, текстом и кнопками. */
export function StateCard({ kind, onRetry, children }: { kind: "missing" | "error"; onRetry?: () => void; children?: React.ReactNode }) {
  return (
    <Container as="main" className="max-w-xl py-12 sm:py-16">
      <div className="card rise flex flex-col items-center gap-3 p-8 text-center">
        <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${kind === "missing" ? "bg-paper text-ink-3" : "bg-coral-soft text-coral"}`}>
          <Icon name={kind === "missing" ? "eyeOff" : "alert"} className="h-7 w-7" />
        </span>
        {kind === "missing" ? (
          <>
            <h1 className="mt-2 text-xl font-extrabold">{t("state.notFoundTitle")}</h1>
            <p className="text-sm leading-relaxed text-ink-2">{t("state.notFoundText")}</p>
          </>
        ) : (
          <p className="mt-2 leading-relaxed text-ink-2">{t("state.loadError")}</p>
        )}
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {onRetry && (
            <button onClick={onRetry} className="btn btn-primary">
              <Icon name="repeat" className="h-4 w-4" />
              {t("common.retry")}
            </button>
          )}
          {children}
        </div>
      </div>
    </Container>
  );
}
