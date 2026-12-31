import { useCallback, useEffect, useState } from "react";
import { Check, Download, Printer } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import SunLogo from "../../components/brand/SunLogo";
import { Button, Skeleton, useToast } from "../../components/ui";
import LoadError from "../../components/ui/LoadError";
import { longDate, shortDate } from "../../lib/dates";
import { downloadSpreadsheet, getReport } from "./settingsService";

/**
 * "My Becoming": your progress on one page you can print or save as a PDF
 * (Step 50). Progress only; journal entries and notes stay out.
 */

const CARD = "rounded-card border border-edge bg-white p-5 break-inside-avoid print:rounded-none print:border-0 print:border-b print:border-[#E5DCD2] print:px-0 md:p-6";

function Stat({ value, label }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl bg-[#FBF3EA] px-4 py-3 print:border print:border-[#E5DCD2] print:bg-white">
      <span className="font-display text-[26px] font-extrabold leading-none text-navy">{value}</span>
      <span className="text-xs text-ink-2">{label}</span>
    </div>
  );
}

function Milestone({ milestone }) {
  const done = Boolean(milestone.completed_on);
  return (
    <li className="flex items-start gap-2 py-1 text-sm">
      <span
        className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full ${done ? "bg-coral text-white" : "border-2 border-[#D9D2CA]"}`}
        aria-hidden="true"
      >
        {done && <Check size={10} strokeWidth={3} />}
      </span>
      <span className={`flex-1 ${done ? "text-ink-2" : "text-navy"}`}>
        <span className="sr-only">{done ? "Reached: " : "Ahead: "}</span>
        {milestone.title}
      </span>
      <span className="flex-none text-xs text-ink-3">
        {done ? `Reached ${shortDate(milestone.completed_on)}` : milestone.due_date ? `Due ${longDate(milestone.due_date)}` : ""}
      </span>
    </li>
  );
}

function Journey({ journey }) {
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="m-0 font-display text-xl font-extrabold text-navy">{journey.title}</h3>
        <span className="text-sm font-semibold text-coral">
          {journey.stops_reached} of {journey.stops_total} {journey.stops_total === 1 ? "stop" : "stops"} reached
        </span>
      </div>
      <p className="m-0 mt-1 text-sm text-ink-2">
        {[journey.category, journey.status, journey.completed_on ? `finished ${longDate(journey.completed_on)}` : `started ${longDate(journey.started)}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {journey.next_stop && journey.status !== "Completed" && (
        <p className="m-0 mt-2 text-sm text-navy">
          <span className="font-semibold">Next stop:</span> {journey.next_stop}
        </p>
      )}
      {journey.goals.length > 0 && (
        <div className="mt-4 flex flex-col gap-4">
          {journey.goals.map((goal) => (
            <div key={goal.title} className="break-inside-avoid">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h4 className="m-0 text-[15px] font-bold text-navy">{goal.title}</h4>
                <span className="text-xs text-ink-3">
                  {goal.status !== "Completed" && goal.milestones.length > 0 && goal.milestones.every((m) => m.completed_on) ? "All milestones reached" : goal.status}
                  {goal.completed_on ? ` · ${longDate(goal.completed_on)}` : goal.deadline ? ` · deadline ${longDate(goal.deadline)}` : ""}
                </span>
              </div>
              {goal.milestones.length > 0 && (
                <ul className="m-0 mt-1 list-none p-0">
                  {goal.milestones.map((milestone, index) => (
                    <Milestone key={`${milestone.title}-${index}`} milestone={milestone} />
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function streak(habit) {
  const unit = habit.unit === "weeks" ? "week" : "day";
  return `${habit.streak} ${habit.streak === 1 ? unit : `${unit}s`}`;
}

function Habits({ habits }) {
  return (
    <section className={CARD} aria-labelledby="report-habits">
      <h2 id="report-habits" className="m-0 font-display text-xl font-extrabold text-navy">
        Habits
      </h2>
      {/* Phone: one row per habit, so nothing runs off the side. */}
      <ul className="m-0 mt-2 list-none p-0 md:hidden print:hidden">
        {habits.map((habit, index) => (
          <li key={`${habit.title}-${index}`} className="flex flex-col gap-0.5 border-t border-[#F2E8DD] py-2.5 first:border-t-0">
            <span className="text-sm font-semibold text-navy">
              {habit.title}
              {habit.status !== "Active" && <span className="ml-1 text-xs font-normal text-ink-3">({habit.status.toLowerCase()})</span>}
            </span>
            <span className="text-xs text-ink-2">
              {habit.schedule} · streak {streak(habit)} · longest {habit.longest} · {habit.this_month} this month · {habit.all_time} in total
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 hidden md:block print:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="text-xs text-ink-3">
              <th scope="col" className="py-2 pr-3 font-semibold">Habit</th>
              <th scope="col" className="py-2 pr-3 font-semibold">How often</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Streak now</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Longest</th>
              <th scope="col" className="py-2 pr-3 font-semibold">This month</th>
              <th scope="col" className="py-2 font-semibold">All time</th>
            </tr>
          </thead>
          <tbody>
            {habits.map((habit, index) => (
              <tr key={`${habit.title}-${index}`} className="border-t border-[#F2E8DD] break-inside-avoid">
                <th scope="row" className="py-2 pr-3 font-medium text-navy">
                  {habit.title}
                  {habit.status !== "Active" && <span className="ml-1 text-xs font-normal text-ink-3">({habit.status.toLowerCase()})</span>}
                </th>
                <td className="py-2 pr-3 text-ink-2">{habit.schedule}</td>
                <td className="py-2 pr-3 text-ink-2">{streak(habit)}</td>
                <td className="py-2 pr-3 text-ink-2">{habit.longest}</td>
                <td className="py-2 pr-3 text-ink-2">{habit.this_month}</td>
                <td className="py-2 text-ink-2">{habit.all_time}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ReportPage() {
  const toast = useToast();
  const [report, setReport] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getReport()
      .then(setReport)
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  async function spreadsheet() {
    setBusy(true);
    try {
      await downloadSpreadsheet();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const t = report?.totals;
  return (
    <div className="[print-color-adjust:exact] print:bg-white">
      <PhoneBackBar title="My Becoming" fallback="/settings?section=data" />
      <div className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 pb-10 pt-4 md:gap-5 md:px-6 md:pt-8 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="m-0 max-w-[460px] text-sm text-ink-2">
            Your progress on one page. Print it, or choose <span className="font-semibold">Save as PDF</span> on the print screen. Journal entries and notes stay out.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={spreadsheet} disabled={busy}>
              <Download size={16} strokeWidth={1.7} aria-hidden="true" />
              {busy ? "Preparing…" : "Spreadsheet"}
            </Button>
            <Button size="sm" onClick={() => window.print()} disabled={!report}>
              <Printer size={16} strokeWidth={1.7} aria-hidden="true" />
              Print or save as PDF
            </Button>
          </div>
        </div>

        {error && <LoadError what="your report" onRetry={load} />}
        {!report && !error && <Skeleton className="h-[480px] rounded-card" />}

        {report && (
          <>
            <header className={`${CARD} flex flex-col gap-4`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-bold uppercase tracking-[.08em] text-coral">My Becoming</span>
                  <h1 className="m-0 font-display text-[30px] font-extrabold leading-tight tracking-[-0.02em] text-navy md:text-[36px]">{report.name}</h1>
                  <span className="text-sm text-ink-2">
                    {report.username ? `@${report.username} · ` : ""}
                    {report.joined ? `Member since ${longDate(report.joined)} · ` : ""}Report from {longDate(report.today)}
                  </span>
                </div>
                <SunLogo markSize={26} textClassName="text-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5 print:grid-cols-5">
                <Stat value={t.journeys} label={t.journeys_completed ? `Journeys · ${t.journeys_completed} completed` : "Journeys"} />
                <Stat value={`${t.milestones_reached}/${t.milestones}`} label="Stops reached" />
                <Stat value={`${t.goals_completed}/${t.goals}`} label="Goals completed" />
                <Stat value={t.check_ins} label="Habit check-ins" />
                <Stat value={t.tasks_done} label={`Tasks done · ${t.tasks_open} open`} />
              </div>
            </header>

            <h2 className="m-0 mt-2 font-display text-[22px] font-extrabold text-navy print:mt-4">Journeys</h2>
            {report.journeys.length === 0 && <p className="m-0 text-sm text-ink-2">No journeys yet.</p>}
            {report.journeys.map((journey, index) => (
              <Journey key={`${journey.title}-${index}`} journey={journey} />
            ))}

            {report.habits.length > 0 && <Habits habits={report.habits} />}

            <p className="m-0 text-center text-xs text-ink-3">Made with Becoming · becominghq.vercel.app</p>
          </>
        )}
      </div>
    </div>
  );
}
