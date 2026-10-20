/** Индикатор громкости: человек видит, что микрофон его слышит. */
export function LevelMeter({ level, speaking }: { level: number; speaking: boolean }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-line">
      <div
        className={`h-full rounded-full transition-[width] duration-75 ${speaking ? "bg-mint" : "bg-ink-3"}`}
        style={{ width: `${Math.round(level * 100)}%` }}
      />
    </div>
  );
}
