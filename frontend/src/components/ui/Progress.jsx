/** One segment per milestone; `done` of them filled in coral. */
export function ProgressSegments({ done, total, className = "" }) {
  return (
    <div role="img" aria-label={`${done} of ${total} milestones done`} className={`flex gap-1 ${className}`}>
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={`h-2 flex-1 rounded-sm ${index < done ? "bg-coral" : "bg-line"}`} />
      ))}
    </div>
  );
}

/** Thin progress bar with an optional value label (e.g. "4/7"). */
export function ProgressBar({ value, max = 100, label, valueLabel, tone = "coral", className = "" }) {
  const percent = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  const fill = { coral: "bg-coral", amber: "bg-amber", blush: "bg-blush", navy: "bg-navy" }[tone] ?? "bg-coral";
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label ?? `${percent}% complete`}
        className="block h-1 flex-1 rounded-sm bg-[#F3E7DB]"
      >
        <span className={`block h-1 rounded-sm ${fill}`} style={{ width: `${percent}%` }} />
      </span>
      {valueLabel && <span className="tabular text-xs">{valueLabel}</span>}
    </div>
  );
}

const DAY_LABEL = {
  done: "done",
  missed: "missed",
  today: "today",
  off: "not scheduled",
};

/**
 * Habit day squares. `days`: [{ date, state }] where state is
 * "done" (filled), "missed" (hollow, never red), "today" (dashed) or "off" (grey).
 */
export function HabitDayGrid({ days, size = 16, className = "" }) {
  const style = { width: size, height: size };
  return (
    <ul className={`m-0 flex list-none flex-wrap gap-[3px] p-0 ${className}`} aria-label="Habit days">
      {days.map((day) => (
        <li key={day.date} style={style} title={`${day.date}: ${DAY_LABEL[day.state]}`}>
          <span className="sr-only">{`${day.date}: ${DAY_LABEL[day.state]}`}</span>
          <span
            aria-hidden="true"
            style={style}
            className={`block rounded-[3px] ${
              day.state === "done"
                ? "bg-coral"
                : day.state === "today"
                  ? "border-[1.5px] border-dashed border-coral bg-white"
                  : day.state === "missed"
                    ? "border border-[#C9C8C4] bg-white"
                    : "bg-divider"
            }`}
          />
        </li>
      ))}
    </ul>
  );
}
