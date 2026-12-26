import { useEffect, useState } from "react";
import { Lock, X } from "lucide-react";
import { Button, Checkbox, useToast } from "../../components/ui";
import { shortDate } from "../../lib/dates";
import {
  addWeeklyGoal,
  deleteWeeklyGoal,
  saveMonthNote,
  updateWeeklyGoal,
} from "./habitService";
import { percent, ringStyle, weeksOf } from "./habitLook";

export const CARD =
  "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";
// On phone the designs use full-width bands instead of floating cards.
export const PANEL =
  "border-y border-line bg-white md:rounded-dialog md:border md:border-edge md:shadow-[0_6px_22px_rgba(20,33,61,.05)]";

/** Done ÷ (done + missed): days still to come don't count against you. */
export function monthPercent(totals) {
  return percent(totals.done, totals.done + totals.missed);
}

export function Ring({
  value,
  label,
  size = 96,
  inner = 72,
  colour,
  children,
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className="flex flex-none items-center justify-center rounded-full"
      style={{ width: size, height: size, ...ringStyle(value, colour) }}
    >
      <span
        className="flex flex-col items-center justify-center rounded-full bg-white"
        style={{ width: inner, height: inner }}
      >
        {children}
      </span>
    </span>
  );
}

export function MonthOverview({ totals, className = "" }) {
  const pct = monthPercent(totals);
  const rows = [
    ["Done", totals.done, "bg-coral"],
    ["Missed", totals.missed, "border border-[#C9C8C4] bg-white"],
    ["Still to come", totals.left, "bg-[#F3E7DB]"],
  ];
  return (
    <section
      aria-labelledby="month-overview"
      className={`${CARD} flex items-center gap-5 p-4 ${className}`}
    >
      <Ring value={pct} label={`${pct}% of scheduled habits done so far`}>
        <span className="font-display text-2xl font-extrabold leading-none text-navy">
          {pct}%
        </span>
        <span className="text-[10px] text-ink-3">so far</span>
      </Ring>
      <div className="flex flex-1 flex-col gap-1.5">
        <h2
          id="month-overview"
          className="m-0 text-meta font-semibold text-navy"
        >
          Month overview
        </h2>
        {rows.map(([label, value, dot]) => (
          <span
            key={label}
            className="flex items-center justify-between gap-3 text-meta"
          >
            <span className="flex items-center gap-2 text-ink-2">
              <span
                className={`h-2 w-2 rounded-full ${dot}`}
                aria-hidden="true"
              />
              {label}
            </span>
            <span className="font-semibold text-navy">{value}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** Line chart of each day's % up to today (HabitsOverview.html, "Consistency"). */
export function Consistency({ grid, className = "" }) {
  const days = grid.days;
  const past = days.filter((d) => !d.future);
  const width = 640;
  const height = 150;
  const [x0, x1, y0, y1] = [36, width - 16, 130, 10];
  const x = (index) => x0 + (index * (x1 - x0)) / Math.max(1, days.length - 1);
  const y = (day) =>
    y0 - (day.scheduled ? day.done / day.scheduled : 0) * (y0 - y1);
  const points = past
    .map((day, index) => `${x(index).toFixed(1)},${y(day).toFixed(1)}`)
    .join(" ");
  const area = past.length
    ? `${x0},${y0} ${points} ${x(past.length - 1).toFixed(1)},${y0}`
    : "";
  const average = percent(
    past.reduce((sum, d) => sum + d.done, 0),
    past.reduce((sum, d) => sum + d.scheduled, 0),
  );
  return (
    <section
      aria-labelledby="consistency"
      className={`${PANEL} flex flex-col gap-2 px-4 py-3.5 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="consistency"
          className="m-0 font-display text-base font-bold text-navy"
        >
          Consistency
          {past.length > 0 && (
            <span className="ml-2 font-sans text-xs font-normal text-ink-3 md:hidden">
              {shortDate(past[0].date)}–{shortDate(past[past.length - 1].date)}
            </span>
          )}
        </h2>
        <span className="hidden text-xs text-ink-3 md:inline">
          % of the day's habits done
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height + 20}`}
        className="w-full"
        role="img"
        aria-label={`On average ${average}% of each day's habits done so far this month`}
      >
        {[0, 50, 100].map((level) => {
          const ly = y0 - (level / 100) * (y0 - y1);
          return (
            <g key={level}>
              <line x1={x0} x2={x1} y1={ly} y2={ly} stroke="#F2E8DD" />
              <text x={0} y={ly + 4} fontSize="11" fill="#8E8A96">
                {level}%
              </text>
            </g>
          );
        })}
        {area && <polygon points={area} fill="#FCE4DA" />}
        {points && (
          <polyline
            points={points}
            fill="none"
            stroke="#E8553A"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        )}
        {days.length > 0 && (
          <>
            <text x={x0} y={height + 14} fontSize="11" fill="#8E8A96">
              {shortDate(days[0].date)}
            </text>
            <text
              x={x1}
              y={height + 14}
              fontSize="11"
              fill="#8E8A96"
              textAnchor="end"
            >
              {shortDate(days[days.length - 1].date)}
            </text>
          </>
        )}
      </svg>
    </section>
  );
}

/** A ring per week (HabitsOverview.html, "Weekly progress"). */
export function WeeklyProgress({ grid, className = "" }) {
  const weeks = weeksOf(grid.days).map((week) => {
    const days = week.indexes.map((i) => grid.days[i]);
    const started = !days[0].future;
    const done = days.reduce((sum, d) => sum + d.done, 0);
    const total = days.reduce((sum, d) => sum + d.scheduled, 0);
    return {
      ...week,
      started,
      done,
      total,
      pct: percent(done, total),
      first: days[0].date,
    };
  });
  return (
    <section
      aria-labelledby="weekly-progress"
      className={`${PANEL} flex flex-col gap-3 px-4 py-3.5 ${className}`}
    >
      <h2
        id="weekly-progress"
        className="m-0 font-display text-base font-bold text-navy"
      >
        Weekly progress
      </h2>
      <ul className="m-0 flex list-none flex-wrap justify-between gap-3 p-0 md:justify-start md:gap-5">
        {weeks.map((week) => (
          <li key={week.week} className="flex flex-col items-center gap-1">
            <Ring
              value={week.started ? week.pct : 0}
              colour={week.colour.fg}
              size={60}
              inner={44}
              label={`Week ${week.week}: ${week.started ? `${week.pct}% done` : "not started"}`}
            >
              <span className="text-xs font-bold text-navy">
                {week.started ? `${week.pct}%` : "–"}
              </span>
            </Ring>
            <span className="text-[11px] font-semibold text-ink-2">
              <span className="md:hidden">W{week.week}</span>
              <span className="max-md:hidden">Week {week.week}</span>
            </span>
            <span className="hidden text-[11px] text-ink-3 md:block">
              {week.started
                ? `${week.done} of ${week.total} done`
                : `Starts ${shortDate(week.first)}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WeekGoalColumn({ week, goals, onChange, compact = false }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const done = goals.filter((g) => g.done).length;

  async function add(event) {
    event.preventDefault();
    if (title.trim().length < 2) return;
    try {
      const goal = await addWeeklyGoal(week.monday, title);
      onChange((current) => [...current, goal]);
      setTitle("");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function toggle(goal) {
    onChange((current) =>
      current.map((g) => (g.id === goal.id ? { ...g, done: !g.done } : g)),
    );
    try {
      await updateWeeklyGoal(goal.id, { done: !goal.done });
    } catch (err) {
      onChange((current) => current.map((g) => (g.id === goal.id ? goal : g)));
      toast.show(err.message, { tone: "error" });
    }
  }

  async function remove(goal) {
    onChange((current) => current.filter((g) => g.id !== goal.id));
    try {
      await deleteWeeklyGoal(goal.id);
    } catch (err) {
      onChange((current) => [...current, goal]);
      toast.show(err.message, { tone: "error" });
    }
  }

  return (
    <div
      className={
        compact
          ? ""
          : "flex min-w-[200px] flex-1 flex-col overflow-hidden rounded-2xl border border-edge"
      }
    >
      {!compact && (
        <div
          className="flex items-center justify-between px-3 py-2 text-meta font-semibold"
          style={{ background: week.colour.bg, color: week.colour.fg }}
        >
          <span>Week {week.week}</span>
          <span>
            {done} of {goals.length}
          </span>
        </div>
      )}
      <ul
        className={`m-0 flex list-none flex-col p-0 ${compact ? "" : "px-3 py-2"}`}
      >
        {goals.map((goal) => (
          <li key={goal.id} className="group flex items-center gap-1">
            <Checkbox
              checked={goal.done}
              onChange={() => toggle(goal)}
              className="min-w-0 flex-1"
            >
              <span className={goal.done ? "text-ink-3 line-through" : ""}>
                {goal.title}
              </span>
            </Checkbox>
            <button
              type="button"
              aria-label={`Remove "${goal.title}"`}
              onClick={() => remove(goal)}
              className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-ink-3 opacity-60 hover:bg-hover hover:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
            >
              <X size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className={compact ? "pt-1" : "px-3 pb-3"}>
        {adding ? (
          <form onSubmit={add} className="flex gap-1.5">
            <input
              aria-label={`New goal for week ${week.week}`}
              placeholder="e.g. Call family"
              value={title}
              maxLength={80}
              autoFocus
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setAdding(false)}
              className="h-9 min-w-0 flex-1 rounded-field border border-field bg-white px-2 text-meta text-navy focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
            />
            <Button type="submit" size="sm" className="!h-9 !px-3">
              Add
            </Button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="h-8 rounded-full text-xs font-semibold text-coral hover:underline"
          >
            + Add
          </button>
        )}
      </div>
    </div>
  );
}

/** Desktop: a column per week. Phone: just the chosen week. */
export function WeeklyGoals({
  grid,
  goals,
  setGoals,
  phoneWeek,
  desktop = true,
}) {
  const weeks = weeksOf(grid.days);
  const chosen = weeks.find((w) => w.week === phoneWeek) ?? weeks[0];
  const forWeek = (week) => goals.filter((g) => g.week_start === week.monday);
  const chosenGoals = forWeek(chosen);
  if (desktop) {
    return (
      <section
        aria-labelledby="weekly-goals"
        className={`${CARD} flex flex-col gap-3 p-4`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="weekly-goals"
            className="m-0 font-display text-base font-bold text-navy"
          >
            Weekly goals
          </h2>
          <span className="text-xs text-ink-3">
            One-off things for each week, alongside your daily habits
          </span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1">
          {weeks.map((week) => (
            <WeekGoalColumn
              key={week.week}
              week={week}
              goals={forWeek(week)}
              onChange={setGoals}
            />
          ))}
        </div>
      </section>
    );
  }
  return (
    <section
      aria-labelledby="week-goals-phone"
      className={`${PANEL} flex flex-col gap-1 px-4 py-3.5`}
    >
      <h2
        id="week-goals-phone"
        className="m-0 font-display text-base font-bold text-navy"
      >
        Week {chosen.week} goals{" "}
        <span className="font-sans text-xs font-normal text-ink-3">
          {chosenGoals.filter((g) => g.done).length} of {chosenGoals.length}
        </span>
      </h2>
      <WeekGoalColumn
        compact
        week={chosen}
        goals={chosenGoals}
        onChange={setGoals}
      />
    </section>
  );
}

function useAutosave(month, note, setNote) {
  const toast = useToast();
  return async (changes) => {
    const next = { ...note, ...changes };
    setNote(next);
    try {
      await saveMonthNote(month, {
        theme: next.theme,
        note: next.note,
        review: next.review,
      });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  };
}

export function ThemeInput({ month, note, setNote, className = "" }) {
  const save = useAutosave(month, note, setNote);
  const [value, setValue] = useState(note.theme ?? "");
  useEffect(() => setValue(note.theme ?? ""), [note.theme, month]);
  return (
    <label
      className={`flex min-w-0 items-center gap-2 text-sm text-ink-2 ${className}`}
    >
      <span className="flex-none">Theme of the month</span>
      <input
        value={value}
        maxLength={60}
        placeholder="One word or phrase"
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => value !== (note.theme ?? "") && save({ theme: value })}
        className="h-8 w-40 min-w-0 max-md:w-auto max-md:flex-1 border-0 border-b border-dashed border-[#C9BBAE] bg-transparent text-[15px] font-semibold text-navy placeholder:font-normal placeholder:text-ink-3/70 focus:border-coral focus:outline-none"
      />
    </label>
  );
}

export function NoteToSelf({ month, note, setNote, className = "" }) {
  const save = useAutosave(month, note, setNote);
  const [value, setValue] = useState(note.note ?? "");
  useEffect(() => setValue(note.note ?? ""), [note.note, month]);
  return (
    <section
      aria-labelledby="note-to-self"
      className={`${PANEL} flex flex-col gap-2 px-4 py-3.5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="note-to-self" className="m-0 text-meta font-semibold text-navy">
          <label htmlFor="note-to-self-text">Note to self</label>
        </h2>
        <span className="inline-flex items-center gap-1 text-xs text-ink-3">
          <Lock size={12} strokeWidth={1.8} aria-hidden="true" />
          Only you
        </span>
      </div>
      <textarea
        id="note-to-self-text"
        rows={3}
        value={value}
        maxLength={2000}
        placeholder="What do you want to remember this month?"
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => value !== (note.note ?? "") && save({ note: value })}
        className="w-full flex-1 resize-none border-0 bg-transparent p-0 text-sm leading-relaxed text-ink-2 placeholder:text-ink-3/70 focus:outline-none"
      />
    </section>
  );
}

export function MonthEndNotes({
  month,
  note,
  setNote,
  opensOn,
  isOpen,
  monthLabel,
  nextMonthName,
}) {
  const toast = useToast();
  const [value, setValue] = useState(note.review ?? "");
  const [toJournal, setToJournal] = useState(Boolean(note.journal_entry_id));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setValue(note.review ?? "");
    setToJournal(Boolean(note.journal_entry_id));
  }, [note.review, note.journal_entry_id, month]);

  async function save() {
    setSaving(true);
    try {
      const saved = await saveMonthNote(month, {
        theme: note.theme,
        note: note.note,
        review: value,
        save_to_journal: toJournal,
      });
      setNote(saved);
      toast.show(
        toJournal && value.trim()
          ? "Notes saved, and added to your journal."
          : "Notes saved.",
      );
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="month-end"
      className={`${PANEL} flex flex-col gap-3 px-4 py-3.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="month-end"
          className="m-0 font-display text-base font-bold text-navy"
        >
          <label htmlFor="month-end-text">Month-end notes</label>
        </h2>
        <span className="inline-flex items-center gap-1 text-xs text-ink-3">
          <Lock size={12} strokeWidth={1.8} aria-hidden="true" />
          Only you{isOpen ? "" : ` · opens on ${opensOn}`}
        </span>
      </div>
      <textarea
        id="month-end-text"
        rows={3}
        value={value}
        maxLength={5000}
        disabled={!isOpen}
        placeholder={`What did ${monthLabel} teach you? What are you proud of? What will you carry into ${nextMonthName}?`}
        onChange={(event) => setValue(event.target.value)}
        className="w-full rounded-field border border-field bg-white px-2.5 py-2 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral disabled:bg-[#FBF7F2]"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Checkbox
          checked={toJournal}
          disabled={!isOpen}
          onChange={(event) => setToJournal(event.target.checked)}
        >
          Also save to my journal
        </Checkbox>
        <Button
          variant="secondary"
          size="sm"
          onClick={save}
          disabled={!isOpen || saving}
        >
          {saving ? "Saving…" : "Save notes"}
        </Button>
      </div>
    </section>
  );
}
