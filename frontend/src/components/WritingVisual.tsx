/** График или таблица к Academic Task 1: данные из задания, рисуем сами (SVG), без библиотек. */
import { t } from "@/i18n";
import type { Visual } from "@/lib/writing";

const COLORS = ["var(--brand)", "var(--sun)", "var(--mint)", "var(--violet)"];

function Legend({ v }: { v: Visual }) {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink-2">
      {v.series.map((s, i) => (
        <li key={s.name} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

/** Шаг сетки по оси Y: 1, 2, 5 × 10ⁿ, чтобы было 4–6 линий. */
function niceStep(max: number): number {
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

function Chart({ v }: { v: Visual }) {
  const w = 560;
  const h = 300;
  const left = 40;
  const bottom = 28;
  const top = 10;
  const max = Math.max(...v.series.flatMap((s) => s.values));
  const step = niceStep(max);
  const yMax = Math.ceil(max / step) * step;
  const y = (val: number) => top + (h - top - bottom) * (1 - val / yMax);
  const slot = (w - left) / v.categories.length;
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={v.title}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={left} x2={w} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
          <text x={left - 6} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-ink-3 text-[11px]">
            {tick}
          </text>
        </g>
      ))}
      {v.categories.map((c, i) => (
        <text key={c} x={left + slot * (i + 0.5)} y={h - 8} textAnchor="middle" className="fill-ink-2 text-[11px] font-semibold">
          {c}
        </text>
      ))}
      {v.type === "bar"
        ? v.categories.map((_, i) => {
            const bw = Math.min(34, (slot * 0.7) / v.series.length);
            const x0 = left + slot * (i + 0.5) - (bw * v.series.length) / 2;
            return v.series.map((s, k) => (
              <g key={`${i}-${k}`}>
                <rect x={x0 + k * bw} y={y(s.values[i])} width={bw - 3} height={y(0) - y(s.values[i])} rx="3" fill={COLORS[k % COLORS.length]} />
                <text x={x0 + k * bw + (bw - 3) / 2} y={y(s.values[i]) - 4} textAnchor="middle" className="fill-ink-2 text-[10px]">
                  {s.values[i]}
                </text>
              </g>
            ));
          })
        : v.series.map((s, k) => {
            const pts = s.values.map((val, i) => [left + slot * (i + 0.5), y(val)] as const);
            return (
              <g key={s.name}>
                <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={COLORS[k % COLORS.length]} strokeWidth="2.5" strokeLinejoin="round" />
                {pts.map(([px, py], i) => (
                  <circle key={i} cx={px} cy={py} r="4" fill="var(--surface)" stroke={COLORS[k % COLORS.length]} strokeWidth="2.5" />
                ))}
              </g>
            );
          })}
    </svg>
  );
}

function Table({ v }: { v: Visual }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[22rem] border-collapse text-sm">
        <thead>
          <tr>
            <th className="border-b border-line p-2 text-left" />
            {v.categories.map((c) => (
              <th key={c} className="border-b border-line p-2 text-right font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {v.series.map((s) => (
            <tr key={s.name}>
              <th className="border-b border-line p-2 text-left font-semibold">{s.name}</th>
              {s.values.map((val, i) => (
                <td key={i} className="border-b border-line p-2 text-right tabular-nums">
                  {val}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WritingVisual({ v }: { v: Visual }) {
  return (
    <figure className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <figcaption className="text-center text-sm font-bold">{v.title}</figcaption>
      {v.type === "table" ? <Table v={v} /> : <Chart v={v} />}
      {v.type !== "table" && <Legend v={v} />}
      <p className="text-center text-[11px] text-ink-3">{t("writing.fakeData")}</p>
    </figure>
  );
}
