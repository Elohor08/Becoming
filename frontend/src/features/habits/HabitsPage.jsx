import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { useCreate } from "../../components/layout/CreateMenu";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import SuggestPanel from "../ai/SuggestPanel";
import { listJourneys } from "../journeys/journeyService";
import { localToday, parseDay } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import { markTicked } from "../../lib/install";
import { isOffline, queueTick, settledTick, SYNCED_EVENT } from "../../lib/offline";
import { HabitList, MonthGrid, WeekGrid } from "./HabitGrids";
import { RearrangeDialog, useDragOrder } from "./HabitOrder";
import { saveHabitOrder } from "./habitService";
import {
  CARD,
  Consistency,
  MonthEndNotes,
  MonthOverview,
  NoteToSelf,
  PANEL,
  Ring,
  ThemeInput,
  WeeklyGoals,
  WeeklyProgress,
  monthPercent,
} from "./HabitPanels";
import {
  currentMonth,
  monthName,
  monthRange,
  shiftMonth,
  weeksOf,
} from "./habitLook";
import {
  getHabitGrid,
  getMonthNote,
  listWeeklyGoals,
  tickHabit,
  untickHabit,
} from "./habitService";

/**
 * Habits. Desktop: HabitsOverview.html. Phone: HabitsOverviewM.html.
 * "Suggest habits" waits for Becoming AI.
 */
const VIEWS = ["Month", "Week", "List"];

function MonthNav({ month, onChange, className = "" }) {
  const { label } = monthName(month);
  return (
    <div className={`flex items-center gap-3 md:gap-5 ${className}`}>
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => onChange(shiftMonth(month, -1))}
        className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover md:h-9 md:w-9 md:border md:border-field md:bg-white"
      >
        <ChevronLeft size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <h2
        className="m-0 flex-1 text-center font-display text-lg font-bold text-navy md:flex-none md:text-[28px] md:font-extrabold"
        aria-live="polite"
      >
        {label}
      </h2>
      <button
        type="button"
        aria-label="Next month"
        onClick={() => onChange(shiftMonth(month, 1))}
        className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover md:h-9 md:w-9 md:border md:border-field md:bg-white"
      >
        <ChevronRight size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 md:px-0" aria-hidden="true">
      <Skeleton className="h-[120px] w-full" rounded="rounded-dialog" />
      <Skeleton className="h-[320px] w-full" rounded="rounded-dialog" />
    </div>
  );
}

export default function HabitsPage() {
  const toast = useToast();
  const { openCreate, version } = useCreate();
  const [month, setMonth] = useState(currentMonth());
  const [grid, setGrid] = useState(null);
  const [goals, setGoals] = useState([]);
  const [note, setNote] = useState({ theme: null, note: null, review: null });
  const [error, setError] = useState("");
  const [view, setView] = useState("Month");
  const [week, setWeek] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const [journeys, setJourneys] = useState(null);
  const desktop = useIsDesktop();
  const [params, setParams] = useSearchParams();

  const load = useCallback(async () => {
    const { start, end } = monthRange(month);
    try {
      const [gridData, goalData, noteData] = await Promise.all([
        getHabitGrid(start, end),
        listWeeklyGoals(start, end),
        getMonthNote(month),
      ]);
      setGrid(gridData);
      setGoals(goalData);
      setNote(noteData);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, version]);

  // Ticks from while offline went through: show the server's counts.
  useEffect(() => {
    window.addEventListener(SYNCED_EVENT, load);
    return () => window.removeEventListener(SYNCED_EVENT, load);
  }, [load]);

  const weeks = useMemo(() => (grid ? weeksOf(grid.days) : []), [grid]);
  // Default to the week with today in it, or the first week of the month.
  useEffect(() => {
    if (!grid) return;
    const todayIndex = grid.days.findIndex((d) => d.date === grid.today);
    const containing = weeks.find((w) => w.indexes.includes(todayIndex));
    setWeek((current) =>
      weeks.some((w) => w.week === current)
        ? current
        : ((containing ?? weeks[0])?.week ?? null),
    );
  }, [grid, weeks]);

  // Offline: show the tick straight away; lib/offline sends it later.
  function tickHere(habit, date, done) {
    setGrid((current) => {
      const index = current.days.findIndex((d) => d.date === date);
      if (index < 0) return current;
      return {
        ...current,
        habits: current.habits.map((h) => {
          if (h.id !== habit.id) return h;
          const before = h.cells[index];
          const after = done ? "done" : date === current.today ? "open" : "missed";
          const cells = h.cells.map((c, i) => (i === index ? after : c));
          const counts = { done: h.done, missed: h.missed, left: h.left };
          if (before === "done") counts.done -= 1;
          if (before === "missed") counts.missed -= 1;
          if (before === "open") counts.left -= 1;
          if (after === "done") counts.done += 1;
          if (after === "missed") counts.missed += 1;
          if (after === "open") counts.left += 1;
          return { ...h, cells, ...counts };
        }),
      };
    });
  }

  async function toggle(habit, date, state) {
    const key = `${habit.id}-${date}`;
    const done = state !== "done";
    const change = { kind: "habit", id: habit.id, date, done, was: state === "done" };
    setBusyKey(key);
    try {
      if (navigator.onLine === false) throw new TypeError("offline");
      await (done ? tickHabit(habit.id, date) : untickHabit(habit.id, date));
      settledTick(change);
      await load();
    } catch (err) {
      if (isOffline(err)) {
        queueTick(change);
        tickHere(habit, date, done);
        if (done) markTicked();
      } else {
        toast.show(err.message || "That didn't save. Please try again.", {
          tone: "error",
        });
      }
    } finally {
      setBusyKey(null);
    }
  }

  const { name, label } = monthName(month);
  const { end } = monthRange(month);
  const today = localToday();
  const monthEndOpen = today >= end;
  const nextMonth = monthName(shiftMonth(month, 1)).name;
  const chosenWeek = weeks.find((w) => w.week === week) ?? weeks[0];
  const empty = grid && grid.habits.length === 0;

  // From 30 Days of Becoming: /habits?new=1 opens "Add a habit", ?suggest=1 the AI suggestions.
  useEffect(() => {
    if (params.get("new")) openCreate("habit");
    else if (params.get("suggest")) openSuggest();
    else return;
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openSuggest() {
    setSuggesting(true);
    if (!journeys) {
      try {
        setJourneys((await listJourneys()).filter((j) => j.status !== "archived" && j.status !== "completed"));
      } catch {
        setJourneys([]);
      }
    }
  }

  // Step 57: drag the ⋮⋮ grip to rearrange; a tap on it opens the arrows list.
  const [rearranging, setRearranging] = useState(false);
  function showOrder(ids) {
    setGrid((current) => {
      const byId = Object.fromEntries(current.habits.map((h) => [h.id, h]));
      return { ...current, habits: ids.map((id) => byId[id]).filter(Boolean) };
    });
  }
  async function keepOrder(ids) {
    try {
      await saveHabitOrder(ids);
    } catch (err) {
      toast.show(err.message || "The new order didn't save. Please try again.", { tone: "error" });
      load();
    }
  }
  const order = useDragOrder({
    group: "habit-table",
    ids: grid?.habits.map((h) => h.id) ?? [],
    onMove: showOrder,
    onDrop: keepOrder,
    onTap: () => setRearranging(true),
  });
  const canRearrange = grid && grid.habits.length > 1;

  const newHabit = (
    <Button size="sm" onClick={() => openCreate("habit")} className="!h-9">
      <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
      New habit
    </Button>
  );

  return (
    <>
      <PhoneBackBar
        title="Habits"
        fallback="/home"
        action={
          <span className="flex">
            {canRearrange && (
              <button
                type="button"
                aria-label="Rearrange habits"
                onClick={() => setRearranging(true)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
              >
                <ArrowUpDown size={19} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="Suggest habits with Becoming AI"
              onClick={openSuggest}
              className="flex h-11 w-11 items-center justify-center rounded-full text-ai hover:bg-hover"
            >
              <CompanionIcon size={19} strokeWidth={2} />
            </button>
            <button
              type="button"
              aria-label="New habit"
              onClick={() => openCreate("habit")}
              className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
            >
              <Plus size={22} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </span>
        }
      />
      <div className="mx-auto flex max-w-content flex-col gap-0 md:gap-4 md:px-8 md:pb-16 md:pt-5">
        <nav
          aria-label="Breadcrumb"
          className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex"
        >
          <Link to="/home" className="text-ink-3">
            Home
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Habits
          </span>
        </nav>

        <section
          aria-labelledby="habits-title"
          className="relative overflow-hidden md:rounded-hero"
        >
          <Landscape
            variant="day"
            path
            stops={[]}
            className="h-[150px] md:h-[220px]"
          />
          <div className="absolute inset-x-[18px] top-4 md:left-9 md:right-auto md:top-9 md:max-w-[600px]">
            <span className="hidden text-meta font-semibold text-[#17573D] md:block">
              Habits · {name}
            </span>
            <h1
              id="habits-title"
              className="m-0 max-w-[220px] font-display text-[30px] font-extrabold leading-none tracking-[-0.03em] text-navy md:mt-2 md:max-w-none md:text-[44px]"
            >
              Small steps, every day.
            </h1>
            {/* On a soft light band: it sat on the dark wave and couldn't be read. */}
            <p className="m-0 mt-3 hidden w-fit rounded-xl bg-white/80 px-3 py-1.5 text-[15px] font-medium text-navy backdrop-blur-sm md:block">
              Each habit is a step on one of your paths. Miss a day and the path
              is still there tomorrow.
            </p>
          </div>
        </section>

        {/* Month navigation and controls */}
        <div className="flex flex-col gap-1 border-b border-line bg-cream py-2 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-3 md:border-0 md:bg-transparent md:py-0">
          <div className="flex flex-col gap-1 px-3 md:px-0">
            <MonthNav month={month} onChange={setMonth} />
            {desktop && (
              <ThemeInput
                month={month}
                note={note}
                setNote={setNote}
                className="ml-12"
              />
            )}
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <div
              role="group"
              aria-label="View"
              className="inline-flex rounded-2xl bg-[#FBEFE3] p-[3px]"
            >
              {VIEWS.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={view === item}
                  onClick={() => setView(item)}
                  className={`h-[34px] rounded-xl px-3.5 text-meta font-semibold ${view === item ? "bg-white text-navy shadow-[0_1px_2px_rgba(0,0,0,.08)]" : "text-ink-2"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <Button variant="secondary" size="sm" onClick={openSuggest} className="!h-9 !border-ai-border !bg-ai-tint !text-ai">
              <CompanionIcon size={14} strokeWidth={2} />
              Suggest habits
            </Button>
            {canRearrange && (
              <Button variant="secondary" size="sm" onClick={() => setRearranging(true)} className="!h-9">
                <ArrowUpDown size={14} strokeWidth={2.2} aria-hidden="true" />
                Rearrange
              </Button>
            )}
            {newHabit}
          </div>
        </div>

        {error && !grid ? (
          <LoadError what="your habits" onRetry={load} className="mx-4 my-4 md:mx-0" />
        ) : !grid ? (
          <PageSkeleton />
        ) : empty ? (
          <div
            className={`${CARD} mx-4 my-4 flex flex-col items-start gap-3 p-5 md:mx-0`}
          >
            <h2 className="m-0 font-display text-xl font-bold text-navy">
              No habits yet
            </h2>
            <p className="m-0 text-[15px] text-ink-2">
              Small actions can lead to meaningful change. Create your first
              habit.
            </p>
            <Button size="sm" onClick={() => openCreate("habit")}>
              Create a habit
            </Button>
          </div>
        ) : (
          <>
            {/* Phone */}
            {!desktop && (
              <div className="flex flex-col gap-2">
                <section
                  aria-label={`${name} so far`}
                  className={`${PANEL} flex items-center gap-4 px-4 py-4`}
                >
                  <Ring
                    value={monthPercent(grid.totals)}
                    label={`${monthPercent(grid.totals)}% of scheduled habits done so far`}
                    size={88}
                    inner={64}
                  >
                    <span className="font-display text-xl font-extrabold text-navy">
                      {monthPercent(grid.totals)}%
                    </span>
                  </Ring>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-base font-semibold text-navy">
                      {name} so far
                    </span>
                    <span className="text-meta text-ink-3">
                      {grid.totals.done} done · {grid.totals.missed} missed ·{" "}
                      {grid.totals.left} to come
                    </span>
                    <ThemeInput
                      month={month}
                      note={note}
                      setNote={setNote}
                      className="text-xs"
                    />
                  </div>
                </section>
                <div
                  role="group"
                  aria-label="Week"
                  className="flex gap-2 overflow-x-auto bg-cream px-4 py-2"
                >
                  {weeks.map((item) => (
                    <button
                      key={item.week}
                      type="button"
                      aria-pressed={item.week === chosenWeek?.week}
                      onClick={() => setWeek(item.week)}
                      className="h-10 flex-none rounded-[20px] border px-4 text-meta font-semibold"
                      style={
                        item.week === chosenWeek?.week
                          ? {
                              background: item.colour.bg,
                              color: item.colour.fg,
                              borderColor: item.colour.bg,
                            }
                          : {
                              background: "#FFFFFF",
                              color: "#14213D",
                              borderColor: "#E3D5C7",
                            }
                      }
                    >
                      Week {item.week}
                    </button>
                  ))}
                </div>
                {chosenWeek && (
                  <WeekGrid
                    grid={grid}
                    indexes={chosenWeek.indexes}
                    weekNumber={chosenWeek.week}
                    busyKey={busyKey}
                    onToggle={toggle}
                    order={canRearrange ? order : null}
                    className={`${PANEL} pb-1`}
                  />
                )}
                <WeeklyProgress grid={grid} />
                <Consistency grid={grid} />
                <WeeklyGoals
                  grid={grid}
                  goals={goals}
                  setGoals={setGoals}
                  phoneWeek={chosenWeek?.week}
                  desktop={false}
                />
                <NoteToSelf month={month} note={note} setNote={setNote} />
                <MonthEndNotes
                  month={month}
                  note={note}
                  setNote={setNote}
                  isOpen={monthEndOpen}
                  opensOn={`${parseDay(end).getDate()} ${name}`}
                  monthLabel={name}
                  nextMonthName={nextMonth}
                />
              </div>
            )}

            {/* Desktop */}
            {desktop && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-4">
                  <NoteToSelf
                    month={month}
                    note={note}
                    setNote={setNote}
                    className="min-h-[128px] flex-[3_1_480px]"
                  />
                  <MonthOverview
                    totals={grid.totals}
                    className="flex-[2_1_340px]"
                  />
                </div>
                {view === "Month" && (
                  <MonthGrid grid={grid} busyKey={busyKey} onToggle={toggle} order={canRearrange ? order : null} />
                )}
                {view === "Week" && chosenWeek && (
                  <div className={`${CARD} flex flex-col gap-2 pb-2`}>
                    <div
                      role="group"
                      aria-label="Week"
                      className="flex gap-2 px-4 pt-4"
                    >
                      {weeks.map((item) => (
                        <button
                          key={item.week}
                          type="button"
                          aria-pressed={item.week === chosenWeek.week}
                          onClick={() => setWeek(item.week)}
                          className="h-9 rounded-[18px] border px-3.5 text-meta font-semibold"
                          style={
                            item.week === chosenWeek.week
                              ? {
                                  background: item.colour.bg,
                                  color: item.colour.fg,
                                  borderColor: item.colour.bg,
                                }
                              : {
                                  background: "#FFFFFF",
                                  color: "#14213D",
                                  borderColor: "#E3D5C7",
                                }
                          }
                        >
                          Week {item.week}
                        </button>
                      ))}
                    </div>
                    <WeekGrid
                      grid={grid}
                      indexes={chosenWeek.indexes}
                      weekNumber={chosenWeek.week}
                      busyKey={busyKey}
                      onToggle={toggle}
                      order={canRearrange ? order : null}
                    />
                  </div>
                )}
                {view === "List" && <HabitList grid={grid} />}
                <div className="flex flex-wrap gap-4">
                  <Consistency grid={grid} className="flex-[3_1_480px]" />
                  <WeeklyProgress grid={grid} className="flex-[2_1_340px]" />
                </div>
                <WeeklyGoals
                  grid={grid}
                  goals={goals}
                  setGoals={setGoals}
                  phoneWeek={chosenWeek?.week}
                />
                <MonthEndNotes
                  month={month}
                  note={note}
                  setNote={setNote}
                  isOpen={monthEndOpen}
                  opensOn={`${parseDay(end).getDate()} ${name}`}
                  monthLabel={label.split(" ")[0]}
                  nextMonthName={nextMonth}
                />
              </div>
            )}
          </>
        )}
      </div>
      <RearrangeDialog open={rearranging} onClose={() => setRearranging(false)} habits={grid?.habits ?? []} onSaved={showOrder} />
      <SuggestPanel open={suggesting} onClose={() => setSuggesting(false)} journeys={journeys ?? []} only="habits" onSaved={load} />
    </>
  );
}
