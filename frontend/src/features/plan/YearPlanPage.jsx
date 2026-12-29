import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Check } from "lucide-react";
import { Button, LoadError, Skeleton } from "../../components/ui";
import { getPlan } from "./planService";
import { CARD, Dot, MilestoneChip, PlanHero, QUARTERS, QuarterTabs, VisionChips, dayMonth, ink, longDate } from "./planParts";

const NUMBER = ["no", "one", "two", "three", "four", "five", "six"];

function intro(plan) {
  const n = plan.journeys.length;
  const head = `${plan.count_word} ${n === 1 ? "journey" : "journeys"}, one quarter at a time.`;
  if (!plan.started) return `${head} Your year starts on ${dayMonth(`${plan.year}-01-01`)}.`;
  const weeks = plan.weeks_in === 0 ? `You're in the first week of Q${plan.quarter}` : `You're ${plan.weeks_in} ${plan.weeks_in === 1 ? "week" : "weeks"} into Q${plan.quarter}`;
  const done = plan.quarter_done;
  if (!done) return `${head} ${weeks}.`;
  return `${head} ${weeks} and ${NUMBER[done] ?? done} Q${plan.quarter} ${done === 1 ? "milestone is" : "milestones are"} already done.`;
}

export default function YearPlanPage() {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(null);

  function load() {
    setError(null);
    getPlan()
      .then((p) => {
        setPlan(p);
        setTab(p.quarter ?? 1);
      })
      .catch(setError);
  }
  useEffect(load, []);

  if (error) return <LoadError what="your plan" onRetry={load} />;
  if (!plan) return <Skeleton className="m-4 h-[420px] md:mx-auto md:mt-6 md:max-w-content" rounded="rounded-card" />;
  if (!plan.saved) return <Navigate to="/plan/setup" replace />;

  const eyebrow = plan.started ? `Week ${plan.week_number} of 52 · ${longDate(plan.today)}` : `Starts ${longDate(`${plan.year}-01-01`)}`;
  const look = (m) => (m.done ? "done" : m.quarter === plan.quarter ? "current" : "plain");

  return (
    <div className="mx-auto flex max-w-content flex-col gap-4 px-4 pb-24 pt-4 md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <PlanHero tone="sunrise" labels={false} className="rounded-[24px] md:rounded-card">
        <div className="flex min-h-[170px] flex-col gap-2 p-4 md:min-h-[280px] md:px-9 md:pb-24 md:pt-9">
          <div className="flex items-start justify-between gap-3">
            <span className="text-xs font-semibold text-navy md:text-sm">
              <span className="md:hidden">{plan.started ? `Week ${plan.week_number} of 52` : eyebrow}</span>
              <span className="max-md:hidden">{eyebrow}</span>
            </span>
            <Button to="/plan/setup?step=1" variant="light" size="sm" className="max-md:hidden">
              Edit plan
            </Button>
          </div>
          <h1 className="m-0 font-display text-[30px] font-extrabold leading-none tracking-[-0.03em] text-navy md:text-[52px]">My {plan.year} plan</h1>
          <p className="m-0 hidden max-w-[640px] text-[17px] text-navy/85 md:block">{intro(plan)}</p>
        </div>
      </PlanHero>
      <p className="m-0 text-sm text-ink-2 md:hidden">
        {intro(plan)}{" "}
        <Link to="/plan/setup?step=1" className="font-semibold">
          Edit plan
        </Link>
      </p>

      {plan.quarter_ready && (
        <Link to={`/plan/quarter?q=${plan.quarter_ready}`} className="flex items-center justify-between gap-3 rounded-[18px] bg-[#FDF0D5] px-4 py-3.5 text-navy no-underline hover:no-underline md:px-5">
          <span className="flex flex-col">
            <span className="text-[15px] font-semibold">Quarter {plan.quarter_ready} is done.</span>
            <span className="text-[13px] text-ink-2">See what you reached and carry anything open into Q{plan.quarter_ready + 1}.</span>
          </span>
          <span className="flex-none text-sm font-semibold">Look back</span>
        </Link>
      )}

      <div className="hidden md:block">
        <VisionChips year={plan.year} vision={plan.vision} />
      </div>

      {/* The year, by quarter */}
      <section className={`hidden p-5 md:block ${CARD}`} aria-labelledby="year-title">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="year-title" className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">
            The year, by quarter
          </h2>
          <span className="text-[13px] text-ink-2">
            {plan.started
              ? `Q${plan.quarter} ends ${dayMonth(plan.quarter_end, false)} · ${plan.weeks_left} ${plan.weeks_left === 1 ? "week" : "weeks"} left`
              : `Q1 starts ${dayMonth(`${plan.year}-01-01`, false)}`}
          </span>
        </div>
        <div className="grid grid-cols-[210px_repeat(4,minmax(0,1fr))] gap-x-2.5">
          <span />
          {QUARTERS.map(({ q, label }) => (
            <span key={q} className={`pb-3 text-center text-[13px] font-semibold ${q === plan.quarter ? "text-navy" : "text-navy/80"}`}>
              {label}
            </span>
          ))}
          {plan.journeys.map((j) => (
            <div key={j.id} className="contents">
              <span className="flex items-center gap-2.5 border-t border-divider py-3 pr-2 text-sm font-semibold text-navy">
                <Dot scene={j.scene} />
                {j.title}
              </span>
              {QUARTERS.map(({ q }) => {
                const ms = j.milestones.filter((m) => m.quarter === q);
                return (
                  <div key={q} className="flex min-h-[64px] flex-col justify-center gap-1.5 border-t border-divider py-3">
                    {ms.length ? (
                      ms.map((m) => <MilestoneChip key={m.id} as={Link} to={`/journeys/${j.id}`} title={m.title} scene={j.scene} look={look(m)} className="no-underline hover:no-underline" />)
                    ) : (
                      <span className="text-center text-xs text-ink-3">–</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Phone: one quarter at a time */}
      <div className="flex flex-col gap-3 md:hidden">
        <QuarterTabs value={tab} onChange={setTab} />
        {plan.journeys.map((j) => {
          const ms = j.milestones.filter((m) => m.quarter === tab);
          return (
            <section key={j.id} className={`flex flex-col gap-2.5 p-4 ${CARD}`}>
              <h2 className="m-0 flex items-center gap-2.5 text-sm font-semibold text-navy">
                <Dot scene={j.scene} />
                {j.title}
              </h2>
              {ms.length ? (
                ms.map((m) => <MilestoneChip key={m.id} as={Link} to={`/journeys/${j.id}`} title={m.title} scene={j.scene} look={look(m)} className="no-underline hover:no-underline" />)
              ) : (
                <span className="text-[13px] text-ink-2">No milestone this quarter.</span>
              )}
            </section>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_426px] md:items-start md:gap-5">
        <ThisWeek week={plan.week} />
        <aside className="flex flex-col gap-4 md:gap-5">
          {plan.weekly_question && (
            <section className={`flex flex-col gap-2 p-5 ${CARD}`}>
              <span className="text-xs font-bold uppercase tracking-[0.06em] text-coral">Weekly plan</span>
              <p className="m-0 text-sm text-ink-2">Five minutes on Sunday: look back on your week and choose what would make the next one a win.</p>
              <Button to="/plan/week" variant="secondary" size="sm" className="mt-1 self-start">
                {new Date().getDay() === 1 ? "Plan this week" : "Plan next week"}
              </Button>
            </section>
          )}
          <section className="flex flex-col gap-2 rounded-card bg-navy p-5">
            <span className="text-xs font-bold uppercase tracking-[0.06em] text-[#F2A93B]">Monthly check-in</span>
            {plan.monthly_checkin ? (
              <>
                <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-cream">Next: {dayMonth(plan.next_checkin)}</h2>
                <p className="m-0 text-sm text-[#E9E2DA]">15 minutes to look back at {plan.checkin_month} and adjust.</p>
                {plan.checkin_ready && (
                  <Button to={`/plan/checkin?month=${plan.checkin_ready}`} variant="light" size="sm" className="mt-1 self-start">
                    {plan.checkin_done ? "See your check-in" : Number(plan.today.slice(8)) <= 7 ? "Open check-in" : "Start early"}
                  </Button>
                )}
              </>
            ) : (
              <p className="m-0 text-sm text-[#E9E2DA]">Monthly check-ins are off. Turn them on in Edit plan.</p>
            )}
          </section>
          {plan.later.length > 0 && (
            <section className={`flex flex-col gap-2.5 p-5 ${CARD}`}>
              <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">Later this year</h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {plan.later.map((j) => (
                  <li key={j.id}>
                    <Link to={`/journeys/${j.id}`} className="flex items-center gap-2.5 text-sm text-navy">
                      <span className="h-2.5 w-2.5 flex-none rounded-full bg-ink-3" aria-hidden="true" />
                      {j.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-xs text-ink-2">You can bring {plan.later.length === 1 ? "it" : "them"} in at any monthly check-in.</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function ThisWeek({ week }) {
  const empty = week.groups.every((g) => !g.habits.length);
  return (
    <section className={`flex flex-col p-4 md:p-5 ${CARD}`} aria-labelledby="week-title">
      <div className="flex items-center justify-between gap-3 border-b border-divider pb-3">
        <h2 id="week-title" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy md:text-[26px]">
          This week
        </h2>
        {week.total > 0 && (
          <span className="text-sm font-semibold text-coral">
            {week.done} of {week.total} done
          </span>
        )}
      </div>
      {empty ? (
        <p className="m-0 py-4 text-sm text-ink-2">
          No weekly actions yet. <Link to="/plan/setup?step=3">Plan your weeks</Link> to see them here.
        </p>
      ) : (
        week.groups
          .filter((g) => g.habits.length)
          .map((g) => (
            <div key={g.journey_id} className="flex flex-col border-b border-divider py-3 last:border-b-0">
              <h3 className="m-0 flex items-center gap-2.5 py-1 text-[13px] font-bold uppercase tracking-[0.04em] text-ink-2">
                <Dot scene={g.scene} />
                {g.title}
              </h3>
              {g.habits.map((hb) => (
                <div key={hb.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[15px] font-semibold text-navy">{hb.title}</span>
                    <span className="text-xs text-ink-2">
                      {hb.count} of {hb.target} this week
                    </span>
                  </div>
                  <div className="flex flex-none gap-1 md:gap-1.5" aria-label={`${hb.title}: ${hb.count} of ${hb.target} this week`}>
                    {hb.days.map((d) => (
                      <span
                        key={d.date}
                        className={`flex h-[22px] w-[22px] items-center justify-center rounded-[7px] md:h-[26px] md:w-[26px] ${d.done ? "text-white" : d.due ? "border-2 border-line bg-white" : "bg-[#F4EBE1]"}`}
                        style={d.done ? { background: ink(g.scene) } : undefined}
                        aria-hidden="true"
                      >
                        {d.done && <Check size={13} strokeWidth={2.6} />}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))
      )}
      <p className="m-0 pt-3 text-xs text-ink-2">Ticks come from your habit tracker. Nothing to log twice.</p>
    </section>
  );
}
