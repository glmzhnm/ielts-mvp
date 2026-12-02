/** Набор простых линейных иконок (24×24, stroke), чтобы не тянуть библиотеку ради десятка значков. */
const PATHS = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M19 11a7 7 0 0 1-14 0 M12 18v3",
  headphones: "M4 15v-3a8 8 0 0 1 16 0v3 M4 15a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2v-3Z M20 15a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2v-3Z",
  chart: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z M4 19a2 2 0 0 1 2-2h13",
  sparkles: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21a8 8 0 0 1 16 0",
  cart: "M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2 M10 21h.01 M17 21h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2",
  message: "M21 12a8 8 0 0 1-11.8 7L4 20l1.2-4.4A8 8 0 1 1 21 12Z",
  repeat: "M4 12a8 8 0 0 1 13.7-5.6L20 8 M20 4v4h-4 M20 12a8 8 0 0 1-13.7 5.6L4 16 M4 20v-4h4",
  stop: "M7 7h10v10H7z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  play: "M8 5v14l11-7L8 5Z",
  share: "M12 3v12 M7 8l5-5 5 5 M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5",
  lock: "M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4",
  logout: "M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10",
  shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3Z M8.5 12l2.5 2.5 4.5-5",
  chevron: "M9 6l6 6-6 6",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4",
  wallet: "M4 7h15a1 1 0 0 1 1 1v11H5a1 1 0 0 1-1-1V7Z M4 7l11-3v3 M16 13h.01",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M2 21a7 7 0 0 1 14 0 M16 3.5a4 4 0 0 1 0 7.5 M18 14.5a7 7 0 0 1 4 6.5",
  alert: "M12 3l10 18H2L12 3Z M12 10v4 M12 17.5h.01",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7l1-8Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M3 12h18 M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z",
  pen: "M4 20h4L19 9l-4-4L4 16v4Z M13.5 6.5l4 4",
  trend: "M3 17l6-6 4 4 8-8 M15 7h6v6",
  home: "M4 11l8-7 8 7v9H4z M10 20v-6h4v6",
  trash: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  x: "M6 6l12 12 M18 6L6 18",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.9 3.8 M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
  mail: "M3 6h18v12H3z M3 7l9 6 9-6",
  cap: "M2 9l10-5 10 5-10 5L2 9Z M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5 M22 9v6",
  briefcase: "M3 8h18v12H3z M8 8V5h8v3 M3 13h18",
  monitor: "M3 4h18v12H3z M8 20h8 M12 16v4",
  leaf: "M5 19c0-8 5-14 15-15-1 10-7 15-15 15Z M5 19l7-7",
  plane: "M10.5 13.5L3 11l2-2 7 1 5-5a2 2 0 0 1 3 3l-5 5 1 7-2 2-2.5-7.5 M7 17l-3 1 1-3",
  heart: "M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20Z",
  film: "M4 4h16v16H4z M4 9h16 M4 15h16 M9 4v5 M15 4v5 M9 15v5 M15 15v5",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M8.5 14a4 4 0 0 0 7 0 M9 9.5h.01 M15 9.5h.01",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5", strokeWidth = 1.8 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name].split(" M").map((d, i) => (
        <path key={i} d={i === 0 ? d : `M${d}`} />
      ))}
    </svg>
  );
}

/** Логотип: синяя «реплика» с волной голоса. */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="var(--brand)" />
      <path d="M9 22.5 10.2 19A8 8 0 1 1 13 21.6Z" fill="#fff" opacity="0.18" />
      <path d="M11 13v6 M14.5 10.5v11 M18 12.5v7 M21.5 14.5v3" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="25" cy="7" r="3" fill="var(--sun)" />
    </svg>
  );
}

/** Кольцо балла: заполнение = балл / 9. */
export function BandRing({ band, size = 140, stroke = 12 }: { band: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, band / 9));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--brand-soft)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--brand)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          className="transition-[stroke-dasharray] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display font-extrabold tabular-nums text-ink" style={{ fontSize: size * 0.3 }}>
          {band.toFixed(1)}
        </span>
        <span className="text-xs font-medium text-ink-3">/ 9</span>
      </div>
    </div>
  );
}

/** Полоска балла по критерию. */
export function BandBar({ band, color = "var(--brand)" }: { band: number; color?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-paper">
      <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${(band / 9) * 100}%`, background: color }} />
    </div>
  );
}
