import { Check } from "lucide-react";
import { categoryColour } from "./habitLook";

const LABEL = {
  done: "done",
  missed: "not done",
  open: "not done yet",
  future: "still to come",
  off: "not scheduled",
  free: "not done (any day this week)",
};

/**
 * One day for one habit. `shape` is "square" (month grid, 20px) or
 * "circle" (week grid, 32px). Grey days aren't scheduled and never count as missed.
 */
export default function HabitCell({ habit, state, dateLabel, editable, busy, onToggle, shape = "square" }) {
  const colour = categoryColour(habit.category);
  const size = shape === "circle" ? "h-8 w-8 rounded-full" : "h-5 w-5 rounded-lg";
  let look;
  if (state === "done") look = { backgroundColor: colour, border: 0 };
  else if (state === "off") look = { backgroundColor: "#FBEFE3", border: 0 };
  else if (state === "future") look = { backgroundColor: "#FFFFFF", border: "1px solid #F2E8DD" };
  else if (state === "open") look = { backgroundColor: "#FFFFFF", border: "1.5px dashed #E8553A" };
  else look = { backgroundColor: "#FFFFFF", border: "1px solid #C9C8C4" };

  const label = `${habit.title}, ${dateLabel}: ${LABEL[state] ?? state}`;
  // Grey (not due) days in the past week can be ticked too: an extra day, or
  // a day before the start, which moves the start back (Step 59).
  const clickable = editable && state !== "future";
  if (!clickable) {
    return <span role="img" aria-label={label} className={`inline-flex flex-none ${size}`} style={look} />;
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={state === "done"}
      disabled={busy}
      onClick={onToggle}
      className={`inline-flex flex-none items-center justify-center p-0 transition-transform hover:scale-110 disabled:opacity-60 ${size}`}
      style={look}
    >
      {state === "done" && shape === "circle" && <Check size={14} strokeWidth={3} className="text-white" aria-hidden="true" />}
    </button>
  );
}
