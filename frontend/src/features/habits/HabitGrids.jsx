import { Link } from "react-router-dom";
import { shortDate } from "../../lib/dates";
import HabitCell from "./HabitCells";
import { DragHandle } from "./HabitOrder";
import { WEEKDAY_LETTERS, canTick, categoryColour, ordinal, percent, weeksOf } from "./habitLook";

const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";

/** wrap: the whole name over as many lines as it needs (phone week view, Step 49). */
function HabitName({ habit, wrap = false }) {
  return (
    <Link
      to={`/habits/${habit.id}`}
      className={`flex min-w-0 gap-2 text-meta font-medium text-navy no-underline hover:underline ${wrap ? "items-start leading-snug" : "items-center"}`}
    >
      <span className={`h-2 w-2 flex-none rounded-full ${wrap ? "mt-[6px]" : ""}`} style={{ background: categoryColour(habit.category) }} aria-hidden="true" />
      <span className={wrap ? "break-words" : "truncate"}>{habit.title}</span>
    </Link>
  );
}

/** The ⋮⋮ grip before a habit's name, when the table can be rearranged (Step 57). */
function Grip({ order, habit, className = "" }) {
  if (!order) return null;
  return <DragHandle title={habit.title} className={className} {...order.handleProps(habit.id)} />;
}

const dragging = (order, habit) => (order?.draggingId === habit.id ? "bg-[#FFF3EA]" : "");

/** Desktop month grid (HabitsOverview.html, "Daily habits"). */
export function MonthGrid({ grid, busyKey, onToggle, order }) {
  const weeks = weeksOf(grid.days);
  const weekOfDay = {};
  weeks.forEach((week) => week.indexes.forEach((index) => (weekOfDay[index] = week)));
  const cellWidth = "w-[22px] min-w-[22px]";

  return (
    <section aria-labelledby="daily-habits" className={`${CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-3 pt-4">
        <h2 id="daily-habits" className="m-0 font-display text-base font-bold text-navy">
          Daily habits
        </h2>
        <span className="text-xs text-ink-3">Tap a square to tick it off. Grey squares aren't scheduled and never count as missed.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 min-w-[150px] border-y border-[#F2E8DD] bg-[#FFF7EE] px-4 py-2 text-left font-medium text-ink-3">
                Habit
              </th>
              {weeks.map((week) => (
                <th
                  key={week.week}
                  scope="colgroup"
                  colSpan={week.indexes.length}
                  className="border-y border-[#F2E8DD] px-1 py-2 text-center font-semibold"
                  style={{ background: week.colour.bg, color: week.colour.fg }}
                >
                  Week {week.week}
                </th>
              ))}
              <th scope="col" className="border-y border-[#F2E8DD] bg-[#FFF7EE] px-2 py-2 font-medium text-ink-3">
                Done
              </th>
              <th scope="col" className="border-y border-[#F2E8DD] bg-[#FFF7EE] px-2 py-2 font-medium text-ink-3">
                Missed
              </th>
              <th scope="col" className="min-w-[96px] border-y border-[#F2E8DD] bg-[#FFF7EE] px-3 py-2 text-left font-medium text-ink-3">
                Progress
              </th>
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 border-b border-[#F2E8DD] bg-white px-4 py-1.5 text-left font-medium text-ink-3">
                Day
              </th>
              {grid.days.map((day, index) => {
                const isToday = day.date === grid.today;
                const colour = weekOfDay[index].colour;
                return (
                  <th key={day.date} scope="col" className={`border-b border-[#F2E8DD] px-px py-1.5 ${cellWidth}`}>
                    <span
                      className="mx-auto flex w-6 flex-col items-center py-[3px] text-[11px] leading-tight"
                      style={{ background: isToday ? "#14213D" : colour.bg, color: isToday ? "#FFFFFF" : colour.fg, fontWeight: isToday ? 700 : 500 }}
                    >
                      {day.day}
                      <span className="text-[9px] opacity-80">{WEEKDAY_LETTERS[day.weekday]}</span>
                    </span>
                  </th>
                );
              })}
              <th colSpan={3} className="border-b border-[#F2E8DD]" aria-hidden="true" />
            </tr>
          </thead>
          <tbody data-order-group="habit-table">
            {grid.habits.map((habit) => {
              const pct = percent(habit.done, habit.done + habit.missed + habit.left);
              return (
                <tr key={habit.id} data-order-id={habit.id} className={dragging(order, habit)}>
                  <th scope="row" className={`sticky left-0 z-10 border-b border-[#F2E8DD] py-2.5 pr-4 text-left font-normal ${order ? "pl-1" : "pl-4"} ${dragging(order, habit) || "bg-white"}`}>
                    <span className="flex min-w-0 items-center gap-0.5">
                      <Grip order={order} habit={habit} className="h-7 w-6" />
                      <HabitName habit={habit} />
                    </span>
                  </th>
                  {habit.cells.map((state, index) => {
                    const day = grid.days[index];
                    const key = `${habit.id}-${day.date}`;
                    return (
                      <td key={day.date} className="border-b border-[#F2E8DD] px-px py-2.5 text-center">
                        <HabitCell
                          habit={habit}
                          state={state}
                          dateLabel={shortDate(day.date)}
                          editable={canTick(day.date, grid.today)}
                          busy={busyKey === key}
                          onToggle={() => onToggle(habit, day.date, state)}
                        />
                      </td>
                    );
                  })}
                  <td className="border-b border-[#F2E8DD] px-2 text-center font-semibold text-navy">{habit.done}</td>
                  <td className="border-b border-[#F2E8DD] px-2 text-center text-ink-3">{habit.missed}</td>
                  <td className="border-b border-[#F2E8DD] px-3">
                    <span className="flex items-center gap-2">
                      <span className="block h-1.5 flex-1 rounded-sm bg-[#F3E7DB]">
                        <span className="block h-1.5 rounded-sm bg-coral" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="w-8 text-right text-ink-3">{pct}%</span>
                    </span>
                  </td>
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="sticky left-0 z-10 border-b border-[#F2E8DD] bg-white px-4 py-2 text-left font-semibold text-navy">
                Done each day
              </th>
              {grid.days.map((day) => (
                <td key={day.date} className="border-b border-[#F2E8DD] px-px pb-1 pt-3 align-bottom">
                  <span className="flex flex-col items-center gap-1">
                    {!day.future && <span className="w-3.5 rounded-t-sm bg-[#9CC9B3]" style={{ height: Math.max(2, day.done * 4) }} />}
                    <span className="text-[10px] text-ink-3">{day.future ? "" : day.done}</span>
                  </span>
                </td>
              ))}
              <td colSpan={3} className="border-b border-[#F2E8DD] px-3 text-ink-3">
                habits done
              </td>
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2 text-left font-semibold text-navy">
                %
              </th>
              {grid.days.map((day) => (
                <td key={day.date} className="px-px py-2 text-center text-[10px] text-ink-3">
                  {day.future || !day.scheduled ? "" : percent(day.done, day.scheduled)}
                </td>
              ))}
              <td colSpan={3} />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** One week as circles (HabitsOverviewM.html; also the desktop "Week" view). */
export function WeekGrid({ grid, indexes, weekNumber, busyKey, onToggle, order, className = "" }) {
  const days = indexes.map((index) => grid.days[index]);
  const range = `${shortDate(days[0].date)}–${shortDate(days[days.length - 1].date)}`;
  return (
    <section aria-labelledby="week-grid" className={className}>
      <div className="flex items-baseline gap-2 px-3 pb-2 pt-1 md:px-4 md:pt-4">
        <h2 id="week-grid" className="m-0 font-display text-base font-bold text-navy">
          Week {weekNumber}
        </h2>
        <span className="text-xs text-ink-3">{range} · tap to tick</span>
      </div>
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th scope="col" className="p-0">
              <span className="sr-only">Habit</span>
            </th>
            {days.map((day) => {
              const isToday = day.date === grid.today;
              return (
                <th key={day.date} scope="col" className="w-[34px] px-px pb-1.5 md:w-12">
                  <span
                    className={`mx-auto flex w-8 flex-col items-center rounded-lg py-0.5 text-[11px] leading-tight ${
                      isToday ? "bg-navy font-bold text-white" : "font-medium text-ink-3"
                    }`}
                  >
                    {WEEKDAY_LETTERS[day.weekday]}
                    <span className="text-[13px]">{day.day}</span>
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody data-order-group="habit-table">
          {grid.habits.map((habit) => (
            <tr key={habit.id} data-order-id={habit.id} className={dragging(order, habit)}>
              <th scope="row" className={`border-t border-[#F2E8DD] py-2.5 pr-1 text-left font-normal ${order ? "pl-0.5 md:pl-1.5" : "pl-3 md:pl-4"}`}>
                {/* The name takes the room the days leave, and wraps instead of being cut off. */}
                <span className="flex min-w-0 items-start">
                  <Grip order={order} habit={habit} className="-my-1 h-8 w-6" />
                  <HabitName habit={habit} wrap />
                </span>
              </th>
              {indexes.map((index) => {
                const day = grid.days[index];
                const key = `${habit.id}-${day.date}`;
                return (
                  <td key={day.date} className="border-t border-[#F2E8DD] px-px py-2 text-center">
                    <HabitCell
                      shape="circle"
                      habit={habit}
                      state={habit.cells[index]}
                      dateLabel={shortDate(day.date)}
                      editable={canTick(day.date, grid.today)}
                      busy={busyKey === key}
                      onToggle={() => onToggle(habit, day.date, habit.cells[index])}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** "List" view: one card per habit with this month's counts. */
export function HabitList({ grid }) {
  const SCHEDULE = { daily: "Every day", weekly: "Times a week", days: "Some days" };
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 lg:grid-cols-3">
      {grid.habits.map((habit) => (
        <li key={habit.id}>
          <Link to={`/habits/${habit.id}`} className={`${CARD} flex flex-col gap-2 p-4 no-underline hover:-translate-y-0.5`}>
            <span className="flex items-center gap-2 text-[15px] font-semibold text-navy">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: categoryColour(habit.category) }} aria-hidden="true" />
              {habit.title}
            </span>
            <span className="text-xs text-ink-3">
              {habit.frequency === "weekly"
                ? `${habit.times_per_week} times a week`
                : habit.frequency === "interval"
                  ? `Every ${habit.every_days} days`
                  : habit.frequency === "monthly"
                    ? habit.monthly_mode === "date"
                      ? `Monthly, on the ${ordinal(habit.month_day)}`
                      : habit.times_per_month > 1
                        ? `${habit.times_per_month} times a month`
                        : "Once a month"
                    : SCHEDULE[habit.frequency]}
              {habit.end_date ? ` · Ends ${shortDate(habit.end_date)}` : ""}
              {habit.paused ? " · Paused" : ""}
            </span>
            <span className="text-meta text-ink-2">
              {habit.done} done · {habit.missed} missed · {habit.left} to come
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
