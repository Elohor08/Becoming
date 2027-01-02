import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, MoreHorizontal, Pencil, Repeat, Share2 } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, Skeleton, useToast } from "../../components/ui";
import { categoryLabel } from "../../lib/categories";
import { dayDate, longDate, shortDate } from "../../lib/dates";
import CreatePostDialog from "../community/CreatePostDialog";
import CreateHabitDialog from "./CreateHabitDialog";
import { CARD, PANEL } from "./HabitPanels";
import { canTick, categoryColour, mondayOf, monthName, ordinal, shiftMonth } from "./habitLook";
import { archiveHabit, deleteHabit, getHabitStats, listJourneys, pauseHabit, tickHabit, untickHabit } from "./habitService";

/**
 * One habit. Desktop: HabitDetails.html. Phone: HabitDetailsM.html.
 * Streaks follow the design and the PRD, worded gently: a missed day just
 * starts a new run, and the completion rate tells the real story.
 */
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

function frequencyLabel(habit) {
  if (habit.frequency === "days") {
    return habit.days.length === 1 ? DAY_NAMES[habit.days[0]] : habit.days.map((d) => WEEKDAYS[d]).join(", ");
  }
  if (habit.frequency === "weekly") return habit.times_per_week === 1 ? "Once a week" : `${habit.times_per_week} times a week`;
  if (habit.frequency === "interval") return `Every ${habit.every_days} days`;
  if (habit.frequency === "monthly") {
    if (habit.monthly_mode === "date") return `Monthly, on the ${ordinal(habit.month_day)}`;
    return habit.times_per_month > 1 ? `${habit.times_per_month} times a month` : "Once a month";
  }
  return "Every day";
}

function reminderLabel(value) {
  if (!value) return "None";
  const [hours, minutes] = value.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function encouragement(stats) {
  const { completion_rate: rate, streak } = stats;
  if (stats.paused) return "This habit is paused. It won't show on Today or count as missed until you resume it.";
  // Missed days this week, from the calendar (only when it shows this month).
  const monday = mondayOf(stats.today);
  const missed = stats.calendar.filter((day) => day.date >= monday && day.date < stats.today && day.state === "missed").length;
  if (missed > 0 && rate !== null) {
    const restarted = streak.current === 0 ? "Your streak restarted, but your" : "Your";
    return `Missed ${missed} ${missed === 1 ? "day" : "days"} this week. That's fine. ${restarted} ${rate}% completion rate is what tells the real story.`;
  }
  if (streak.current >= 3) return `${streak.current} ${streak.unit} in a row. Keep it gentle and keep showing up.`;
  return "Every tick counts. Missing a day doesn't undo the ones you've done.";
}

function StatCard({ label, value, detail }) {
  return (
    <div
      className={`${CARD} flex flex-1 basis-[calc(50%-6px)] flex-col gap-0.5 px-4 py-3.5 max-md:rounded-[16px] max-md:border-0 max-md:bg-sand max-md:py-3 max-md:shadow-none md:basis-0`}
    >
      <span className="text-xs text-ink-3">{label}</span>
      <span className="font-display text-2xl font-extrabold text-navy md:text-[26px]">{value}</span>
      <span className="text-xs text-ink-3 max-md:hidden">{detail}</span>
    </div>
  );
}

function Calendar({ stats, month, onMonth, busy, onToggle }) {
  const first = stats.calendar[0]?.date;
  const offset = first ? (new Date(`${first}T00:00:00`).getDay() + 6) % 7 : 0;
  const colour = "#E8553A";
  return (
    <section aria-labelledby="calendar-title" className={`${PANEL} flex flex-col gap-3 p-4`}>
      <div className="flex items-center justify-between">
        <h2 id="calendar-title" className="m-0 font-display text-base font-bold text-navy">
          {monthName(month).label}
        </h2>
        <span className="flex gap-1.5">
          <button type="button" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))} className="flex h-9 w-9 items-center justify-center rounded-full border border-field bg-white text-navy hover:bg-hover">
            <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))} className="flex h-9 w-9 items-center justify-center rounded-full border border-field bg-white text-navy hover:bg-hover">
            <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1.5 md:gap-2" role="grid" aria-label={`${monthName(month).label}: days done`}>
        {WEEKDAYS.map((day) => (
          <span key={day} role="columnheader" className="pb-1 text-center text-xs text-ink-3">
            {day}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`gap-${i}`} aria-hidden="true" />
        ))}
        {stats.calendar.map(({ date, state }) => {
          const day = Number(date.slice(8));
          const editable = canTick(date, stats.today) && state !== "future";
          const style =
            state === "done"
              ? { backgroundColor: colour, color: "#FFFFFF", border: 0 }
              : state === "off"
                ? { backgroundColor: "#FBEFE3", color: "#8E8A96", border: 0 }
                : state === "open"
                  ? { backgroundColor: "#FFFFFF", color: "#14213D", border: "1.5px dashed #E8553A" }
                  : state === "future"
                    ? { backgroundColor: "#FFFFFF", color: "#8E8A96", border: "1px solid #F2E8DD" }
                    : { backgroundColor: "#FFFFFF", color: "#14213D", border: "1px solid #E3D5C7" };
          const label = `${dayDate(date)}: ${state === "done" ? "done" : state === "off" ? "not scheduled" : state === "future" ? "still to come" : "not done"}`;
          const classes = "relative flex aspect-square items-start justify-end rounded-lg p-1 text-[11px] font-semibold md:aspect-[1.1] md:rounded-xl md:p-1.5";
          return editable ? (
            <button key={date} type="button" role="gridcell" aria-label={label} aria-pressed={state === "done"} disabled={busy} onClick={() => onToggle(date, state)} className={`${classes} hover:opacity-90`} style={style}>
              {day}
            </button>
          ) : (
            <span key={date} role="gridcell" aria-label={label} className={classes} style={style}>
              {day}
            </span>
          );
        })}
      </div>
    </section>
  );
}

function WeeklyBars({ weeks, target }) {
  const max = Math.max(target, ...weeks.map((w) => w.done), 1);
  return (
    <section aria-labelledby="weekly-title" className={`${PANEL} flex flex-col gap-3 p-4`}>
      <h2 id="weekly-title" className="m-0 font-display text-base font-bold text-navy">
        Weekly consistency <span className="font-sans text-xs font-normal text-ink-3">Last 12 weeks</span>
      </h2>
      <ul className="m-0 flex h-[120px] list-none items-end gap-1.5 p-0 md:gap-2.5">
        {weeks.map((week, index) => {
          const current = index === weeks.length - 1;
          return (
            <li key={week.start} className="flex flex-1 flex-col items-center justify-end gap-1" aria-label={`Week of ${shortDate(week.start)}: ${week.done} done`}>
              <span className="text-[11px] text-ink-3" aria-hidden="true">
                {week.done}
              </span>
              <span className={`w-full rounded-t ${current ? "bg-[#9CC9B3]" : "bg-coral"}`} style={{ height: `${Math.max(3, (week.done / max) * 90)}px` }} aria-hidden="true" />
            </li>
          );
        })}
      </ul>
      <div className="flex justify-between text-[11px] text-ink-3">
        <span>{shortDate(weeks[0]?.start)}</span>
        <span>This week</span>
      </div>
    </section>
  );
}

export default function HabitDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [month, setMonth] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // "edit" | "delete" | "share"
  const [menuOpen, setMenuOpen] = useState(false);
  const [journeys, setJourneys] = useState([]);

  const load = useCallback(async () => {
    try {
      const data = await getHabitStats(id, month);
      setStats(data);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id, month]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    listJourneys().then(setJourneys).catch(() => {});
  }, []);

  async function toggleDay(date, state) {
    setBusy(true);
    try {
      await (state === "done" ? untickHabit(id, date) : tickHabit(id, date));
      await load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function run(action, message, after) {
    setBusy(true);
    try {
      await action();
      toast.show(message);
      if (after) after();
      else await load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar title="Habit" fallback="/habits" />
        <div className="mx-auto flex max-w-[1128px] flex-col items-start gap-3 p-4 md:px-6 md:pt-10">
          <h1 className="m-0 font-display text-2xl font-extrabold text-navy">{error.status === 404 ? "We couldn't find that habit" : "We couldn't load this habit"}</h1>
          <p className="m-0 text-[15px] text-ink-2">{error.status === 404 ? "It may have been deleted, or the link is wrong." : error.message}</p>
          <Button to="/habits" size="sm">
            Back to habits
          </Button>
        </div>
      </>
    );
  }
  if (!stats) {
    return (
      <>
        <PhoneBackBar title="Habit" fallback="/habits" />
        <div className="mx-auto flex max-w-[1128px] flex-col gap-3 p-4 md:px-6 md:pt-6" aria-hidden="true">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-[90px] w-full" rounded="rounded-dialog" />
          <Skeleton className="h-[360px] w-full" rounded="rounded-dialog" />
        </div>
      </>
    );
  }

  const currentMonth = month ?? stats.month;
  const journey = journeys.find((j) => j.id === stats.journey_id);
  const { streak } = stats;
  const unitWord = (n) => {
    const unit = streak.unit === "weeks" ? "week" : streak.unit === "months" ? "month" : "day";
    return n === 1 ? unit : `${unit}s`;
  };
  const ended = Boolean(stats.run?.finished);
  const shareHabit = { id: stats.id ?? id, title: stats.title, streak: streak.current, unit: streak.unit, schedule: frequencyLabel(stats) };
  const todayButton = ended ? null : stats.done_today ? (
    <Button variant="secondary" size="sm" onClick={() => toggleDay(stats.today, "done")} disabled={busy}>
      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
      Done today
    </Button>
  ) : (
    <Button variant="accent" size="sm" onClick={() => toggleDay(stats.today, "open")} disabled={busy || stats.paused}>
      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
      Mark today done
    </Button>
  );

  const settings = [
    ["Frequency", frequencyLabel(stats)],
    ["Reminder", reminderLabel(stats.reminder)],
    ["Journey", journey ? <Link key="j" to={`/journeys/${journey.id}`} className="text-coral">{journey.title}</Link> : "None"],
    [
      "Category",
      stats.category ? (
        <span key="c" className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: categoryColour(stats.category) }} aria-hidden="true" />
          {categoryLabel(stats.category).split(" and ")[0]}
        </span>
      ) : (
        "None"
      ),
    ],
    ["Started", stats.start_date ? longDate(stats.start_date) : "—"],
    ["Ends", stats.end_date ? longDate(stats.end_date) : "No end date"],
  ];

  return (
    <>
      {/* Phone: Edit and Delete live in this menu (it was only on the error page before). */}
      <PhoneBackBar
        title="Habit"
        fallback="/habits"
        action={
          <div className="relative">
            <button
              type="button"
              aria-label="Habit options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
            >
              <MoreHorizontal size={20} strokeWidth={1.8} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div role="menu" className="absolute right-1 top-11 z-30 w-40 rounded-row border border-edge bg-white p-1 shadow-[0_12px_32px_rgba(20,33,61,.12)]">
                <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setDialog("edit"))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-navy hover:bg-hover">
                  Edit habit
                </button>
                <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setDialog("share"))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-navy hover:bg-hover">
                  Share progress
                </button>
                <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setDialog("delete"))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-danger hover:bg-hover">
                  Delete habit
                </button>
              </div>
            )}
          </div>
        }
      />
      <div className="mx-auto flex max-w-[1128px] flex-col gap-3 pb-8 md:px-6 md:pb-14 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/home" className="text-ink-3">Home</Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to="/habits" className="text-ink-3">Habits</Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">{stats.title}</span>
        </nav>

        <header className="flex flex-wrap items-end justify-between gap-3 px-4 pt-3 md:px-0 md:pt-0">
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-meta text-ink-3">
              <Repeat size={14} strokeWidth={1.7} aria-hidden="true" />
              Habit · {frequencyLabel(stats).toLowerCase()}
              {stats.paused && " · paused"}
              {stats.run && !stats.run.finished && stats.run.day > 0 && ` · day ${stats.run.day} of ${stats.run.days}`}
            </span>
            <h1 className="m-0 font-display text-2xl font-bold tracking-[-0.02em] text-navy md:text-[26px]">{stats.title}</h1>
            {stats.description && <p className="m-0 text-sm text-ink-2">{stats.description}</p>}
          </div>
          <div className="hidden gap-2 md:flex">
            <Button variant="secondary" size="sm" onClick={() => setDialog("share")}>
              <Share2 size={15} strokeWidth={2} aria-hidden="true" />
              Share progress
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setDialog("edit")}>
              Edit
            </Button>
            {todayButton}
          </div>
        </header>

        <div className="flex flex-wrap gap-3 px-4 md:px-0">
          <StatCard
            label="Current streak"
            value={`${streak.current} ${unitWord(streak.current)}`}
            detail={streak.current_since ? `Since ${dayDate(streak.current_since)}` : "Starts with your next tick"}
          />
          <StatCard label="Longest streak" value={`${streak.longest} ${unitWord(streak.longest)}`} detail={streak.longest_month ? monthName(streak.longest_month).label : "Not yet"} />
          <StatCard label="Completion rate" value={stats.completion_rate === null ? "–" : `${stats.completion_rate}%`} detail="Last 30 days" />
          <StatCard
            label={stats.this_week.period === "month" ? "This month" : "This week"}
            value={`${stats.this_week.done} / ${stats.this_week.scheduled}`}
            detail={stats.this_week.today_open ? "Today still open" : stats.done_today ? "Today done" : "Rest day today"}
          />
        </div>

        {stats.run?.finished && (
          <section aria-label="Habit finished" className="mx-4 flex flex-wrap items-center justify-between gap-3 rounded-dialog border border-[#CFE3D4] bg-[#EEF6F0] px-4 py-3.5 md:mx-0">
            <p className="m-0 text-[15px] text-navy">
              <strong>Finished on {longDate(stats.end_date)}.</strong> You did {stats.run.done} of {stats.run.due} {stats.run.due === 1 ? "time" : "times"}. Your ticks still count.
            </p>
            <span className="flex gap-2">
              <Button size="sm" onClick={() => setDialog("edit")}>
                Keep going
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => archiveHabit(id), "Habit archived. Its ticks still count.", () => navigate("/habits", { replace: true }))}>
                Archive
              </Button>
            </span>
          </section>
        )}

        <div className="flex gap-2 px-4 md:hidden">
          <Button variant="secondary" onClick={() => setDialog("edit")} className="flex-none px-5">
            <Pencil size={15} strokeWidth={2} aria-hidden="true" />
            Edit
          </Button>
          <Button variant="secondary" onClick={() => setDialog("share")} aria-label="Share progress" className="flex-none !px-3.5">
            <Share2 size={16} strokeWidth={2} aria-hidden="true" />
          </Button>
          {ended ? null : stats.done_today ? (
            <Button variant="secondary" onClick={() => toggleDay(stats.today, "done")} disabled={busy} className="w-full">
              <Check size={16} strokeWidth={2.2} aria-hidden="true" />
              Done today
            </Button>
          ) : (
            <Button variant="accent" onClick={() => toggleDay(stats.today, "open")} disabled={busy || stats.paused} className="w-full">
              <Check size={16} strokeWidth={2.2} aria-hidden="true" />
              Mark today done
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          <div className="flex min-w-0 flex-col gap-3 md:flex-[2_1_560px]">
            <Calendar stats={stats} month={currentMonth} onMonth={setMonth} busy={busy} onToggle={toggleDay} />
            <WeeklyBars weeks={stats.weeks} target={stats.frequency === "weekly" ? stats.times_per_week : stats.frequency === "interval" ? Math.ceil(7 / stats.every_days) : stats.frequency === "monthly" ? 1 : 7} />
          </div>
          <aside className="flex min-w-0 flex-col gap-3 md:flex-[1_1_280px]">
            <section aria-labelledby="settings-title" className={`${PANEL} flex flex-col px-4 py-3.5`}>
              <h2 id="settings-title" className="m-0 pb-1 text-meta font-semibold text-navy">
                Settings
              </h2>
              {settings.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-t border-[#F2E8DD] py-2 text-meta">
                  <span className="text-ink-3">{label}</span>
                  <span className="text-right text-navy">{value}</span>
                </div>
              ))}
            </section>
            <p className="m-0 mx-4 rounded-dialog bg-[#FBEFE3] px-4 py-3 text-meta text-ink-2 md:mx-0">{encouragement(stats)}</p>
            <div className="flex flex-wrap items-center gap-2 px-4 md:px-0">
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => pauseHabit(id, !stats.paused), stats.paused ? "Habit resumed." : "Habit paused.")}>
                {stats.paused ? "Resume" : "Pause"}
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => archiveHabit(id), "Habit archived. Its ticks still count.", () => navigate("/habits", { replace: true }))}>
                Archive
              </Button>
              <button type="button" onClick={() => setDialog("delete")} className="h-9 rounded-full px-3 text-meta font-semibold text-danger hover:underline">
                Delete
              </button>
            </div>
          </aside>
        </div>
      </div>

      <CreatePostDialog
        open={dialog === "share"}
        onClose={() => setDialog(null)}
        habit={shareHabit}
      />
      <CreateHabitDialog
        open={dialog === "edit"}
        habit={stats}
        journeys={journeys}
        onClose={() => setDialog(null)}
        onCreated={() => {
          setDialog(null);
          toast.show("Habit saved.");
          load();
        }}
      />
      <Dialog
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        size="sm"
        title="Delete this habit?"
        description="Its history goes too, for good. To keep the days you showed up, archive it instead."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialog(null)} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Keep it
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => run(() => deleteHabit(id), "Habit deleted.", () => navigate("/habits", { replace: true }))}
              className="!h-11 flex-1 md:!h-10 md:flex-none"
            >
              Delete habit
            </Button>
          </>
        }
      />
    </>
  );
}
