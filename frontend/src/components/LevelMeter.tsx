/** Индикатор громкости: человек видит, что микрофон его слышит. */
export function LevelMeter({ level, speaking }: { level: number; speaking: boolean }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded bg-stone-200">
      <div
        className={`h-full transition-[width] duration-75 ${speaking ? "bg-emerald-500" : "bg-stone-400"}`}
        style={{ width: `${Math.round(level * 100)}%` }}
      />
    </div>
  );
}
