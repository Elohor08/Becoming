import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { PATH_POINTS } from "../../components/brand/Landscape";

export const WEEK_NAMES = ["Discover yourself", "Create your direction", "Take action", "Review your growth"];

/** The 30 dots: days gone in coral, today in navy, the rest light. */
export function Dots({ day, days = 30, light = false, className = "" }) {
  return (
    <span className={`flex gap-[3px] ${className}`} role="img" aria-label={`Day ${day} of ${days}`}>
      {Array.from({ length: days }, (_, index) => {
        const n = index + 1;
        const tone = n < day ? "bg-coral" : n === day ? "bg-navy" : light ? "bg-[#EFE6DC]" : "bg-white";
        return <span key={n} className={`h-[7px] flex-1 rounded-full ${tone}`} />;
      })}
    </span>
  );
}

/** Week 2–4 markers along the landscape path. */
export function weekStops(thisWeek, { labels = true } = {}) {
  return [2, 3, 4].map((week, index) => ({
    ...PATH_POINTS[index + 2],
    state: week < thisWeek ? "done" : week === thisWeek ? "current" : "next",
    label: labels ? `Week ${week}` : undefined,
  }));
}

/** One week's card with its four steps (ThirtyDays.html). */
export function WeekCard({ week, current, onManual, busy }) {
  const doneCount = week.steps.filter((s) => s.done).length;
  const frame = current ? "border-2 border-coral bg-white" : week.open ? "border-2 border-transparent bg-white" : "border-2 border-transparent bg-white/60";
  return (
    <section aria-labelledby={`week-${week.number}`} className={`flex flex-col gap-3 rounded-[24px] p-[18px] md:p-5 ${frame}`}>
      <div className="flex items-baseline justify-between">
        <span className={`text-xs font-bold uppercase tracking-[0.06em] ${current ? "text-coral" : "text-ink-2"}`}>
          Week {week.number}
          {current ? " · This week" : ""}
        </span>
        <span className="text-xs text-ink-3">
          {doneCount} of {week.steps.length}
        </span>
      </div>
      <h2 id={`week-${week.number}`} className={`m-0 font-display text-xl font-bold ${week.open ? "text-navy" : "text-navy/80"}`}>
        {week.title}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {week.steps.map((step) => (
          <li key={step.key}>
            <StepLine step={step} open={week.open} onManual={onManual} busy={busy} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tick({ done }) {
  return done ? (
    <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-coral text-white" aria-hidden="true">
      <Check size={13} strokeWidth={3} />
    </span>
  ) : (
    <span className="h-[22px] w-[22px] flex-none rounded-full border-2 border-line bg-white" aria-hidden="true" />
  );
}

function StepLine({ step, open, onManual, busy }) {
  const text = (
    <>
      <Tick done={step.done} />
      <span className={`text-sm ${step.done ? "text-ink-3 line-through" : "text-navy"}`}>{step.title}</span>
      <span className="sr-only">{step.done ? ", done" : ", not done yet"}</span>
    </>
  );
  const row = "flex w-full items-center gap-2.5 rounded-lg text-left no-underline";
  // Week 4: ticked by the member.
  if (!step.auto && open) {
    return (
      <button type="button" disabled={busy} onClick={() => onManual(step)} className={`${row} -mx-1 px-1 py-0.5 hover:bg-hover`}>
        {text}
      </button>
    );
  }
  if (!step.done && open && step.link) {
    return (
      <Link to={step.link} className={`${row} -mx-1 px-1 py-0.5 hover:bg-hover`}>
        {text}
      </Link>
    );
  }
  return <span className={row}>{text}</span>;
}
