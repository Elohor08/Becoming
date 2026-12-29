import { useEffect, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { getPlanStatus } from "../plan/planService";
import { RefreshCw, Repeat, Route, Clock } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, EmptyState, LoadError, SegmentedControl, Skeleton } from "../../components/ui";
import { longDate } from "../../lib/dates";
import { AssistProblem, DISCLAIMER, Thinking, TurnOnNote } from "./assist";
import {
  Achievements,
  Attention,
  CategoryBars,
  CompareChart,
  HabitChart,
  MilestoneList,
  Priorities,
  Questions,
  Steps,
  Tiles,
  tilesFor,
  useReview,
  writtenOn,
} from "./insightParts";
import { AIBadge, CARD } from "./parts";

const VIEWS = [
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
];

function Chip({ to, icon: Icon, children }) {
  return (
    <Link to={to} className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-sand px-2 text-xs text-navy no-underline hover:bg-hover">
      <Icon size={13} aria-hidden="true" />
      {children}
    </Link>
  );
}

/** The summary card: the written review, or why there isn't one yet. */
function Summary({ data, writing, writeError, onWrite }) {
  const review = data.review;
  const journeys = data.stats.journeys_progressed.length;
  let body;
  if (writing) body = <Thinking label="Becoming AI is writing your review…" />;
  else if (writeError) body = <AssistProblem error={writeError} onRetry={() => onWrite(false)} />;
  else if (data.state === "off") body = <TurnOnNote what="growth reviews" />;
  else if (data.state === "no_permission")
    body = (
      <p className="m-0 text-sm text-ink-2">
        Becoming AI needs your journeys or habits to write a review.{" "}
        <Link to="/companion/settings" className="text-coral">
          Choose what it can use
        </Link>
      </p>
    );
  else if (review)
    body = <p className="m-0 text-[15px] leading-relaxed text-navy md:text-[17px] md:leading-[1.6]">{review.summary}</p>;
  else body = <Thinking label="Getting your review ready…" />;

  return (
    <section className="border-b border-line bg-white p-4 md:rounded-card md:border md:border-ai-border md:p-5" aria-label="Summary">
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        <AIBadge>{data.kind === "month" && data.first_look ? `${data.label.split(" ")[0]} so far` : "Summary"}</AIBadge>
        {data.kind === "week" && (
          <span className="hidden items-center gap-1.5 md:inline-flex">
            <Chip to="/habits" icon={Repeat}>
              Habit tracker
            </Chip>
            <Chip to="/journeys" icon={Route}>
              {journeys} {journeys === 1 ? "journey" : "journeys"}
            </Chip>
            <Chip to="/timeline" icon={Clock}>
              Timeline
            </Chip>
          </span>
        )}
        <span className="ml-auto text-xs text-ink-2 md:hidden">{data.kind === "week" ? data.label.replace(/ ([A-Z][a-z]{2})[a-z]+$/, " $1") : ""}</span>
      </div>
      {body}
      {review && !writing && (
        <p className="mb-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <button type="button" onClick={() => onWrite(true)} className="inline-flex min-h-8 items-center gap-1 text-ai hover:underline">
            <RefreshCw size={12} aria-hidden="true" />
            Write it again
          </button>
          <span>Uses 1 message</span>
        </p>
      )}
    </section>
  );
}

function subtitle(data) {
  if (data.kind === "week") return `${data.label}${data.review ? ` · ${writtenOn(data.review)}` : ""}`;
  if (data.review && !data.first_look) return `${data.label} · final review`;
  return `${data.label} · first look, final review on ${longDate(data.end).replace(/ \d{4}$/, "")}`;
}

/** Growth Insights: weekly and monthly growth reviews (AIInsights.html, AIInsightsMonthly.html). */
export default function InsightsPage() {
  const [params, setParams] = useSearchParams();
  const { reload } = useOutletContext() ?? {};
  const kind = params.get("view") === "month" ? "month" : "week";
  const start = params.get("start") || "";
  const { data, loadError, writing, writeError, load, write, setStep } = useReview(kind, start, { onUsed: reload });
  // Year plan with the weekly plan question on: offer it after the weekly review (Step 38).
  const [planWeek, setPlanWeek] = useState(false);
  useEffect(() => {
    getPlanStatus()
      .then((s) => setPlanWeek(Boolean(s.weekly_question)))
      .catch(() => setPlanWeek(false));
  }, []);

  const pick = (next) => setParams(next.start ? { view: next.view, start: next.start } : { view: next.view }, { replace: true });
  const title = kind === "week" ? "Your weekly growth review" : "Your monthly growth review";

  const switcher = (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl label="Review" options={VIEWS} value={kind} onChange={(view) => pick({ view })} />
      {data?.periods?.length > 1 && (
        <select
          aria-label={kind === "week" ? "Previous weeks" : "Previous months"}
          value={data.start}
          onChange={(event) => pick({ view: kind, start: event.target.value === data.periods[0].start ? "" : event.target.value })}
          className="h-[34px] max-w-[190px] rounded-field border border-line bg-white px-2.5 text-xs font-semibold text-navy"
        >
            {data.periods.map((p, index) => (
              <option key={p.start} value={p.start}>
                {index === 0 && kind === "month" ? "This month" : p.label}
              </option>
            ))}
        </select>
      )}
    </div>
  );

  let content;
  if (loadError) content = <LoadError what="your review" onRetry={load} className="m-4 md:m-0" />;
  else if (!data) content = <Skeleton className="m-4 h-[420px] rounded-card md:m-0" />;
  else if (data.state === "first" || data.state === "empty")
    content = (
      <div className={`m-4 md:m-0 ${CARD}`}>
        <EmptyState
          title={data.state === "first" ? `Your first review is on ${longDate(data.first_on).replace(/ \d{4}$/, "")}` : `Nothing to review for ${data.label}`}
          action={
            <Button to="/habits" variant="secondary">
              Go to habits
            </Button>
          }
        >
          Growth reviews need a week of activity. Keep ticking habits and completing tasks.
        </EmptyState>
      </div>
    );
  else {
    const week = kind === "week";
    content = (
      <div className="flex flex-col gap-2 md:gap-3.5">
        <Summary data={data} writing={writing} writeError={writeError} onWrite={write} />
        <Tiles tiles={tilesFor(data)} />
        <div className="flex flex-col gap-2 md:grid md:grid-cols-[minmax(0,1fr)_338px] md:items-start md:gap-3.5">
          <div className="flex flex-col gap-2 md:gap-3.5">
            {week ? (
              <>
                <div className="hidden md:block">
                  <HabitChart days={data.stats.habits.days} />
                </div>
                <div className="hidden md:block">
                  <MilestoneList milestones={data.stats.milestones} />
                </div>
                <div className="hidden md:block">
                  <CategoryBars categories={data.stats.categories} />
                </div>
              </>
            ) : (
              <>
                <CompareChart compare={data.compare} label={data.first_look ? `${data.label.split(" ")[0]} so far` : data.label.split(" ")[0]} className="bg-white md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]" />
                <div className="hidden md:block">
                  <Achievements stats={data.stats} />
                </div>
              </>
            )}
          </div>
          <div className="flex flex-col gap-2 md:gap-3.5">
            {week && data.review && <Attention text={data.review.attention} />}
            {!week && (
              <div className="hidden md:block">
                <Priorities shifts={data.compare.shifts} />
              </div>
            )}
            <Steps title={week ? "Suggested next steps" : `Suggested focus for ${data.next_label}`} review={data.review} onStep={setStep} />
            {week && planWeek && (
              <div className={`mx-4 flex flex-col gap-2 p-4 md:mx-0 md:p-5 ${CARD}`}>
                <span className="text-sm font-semibold text-navy">Now plan the week ahead</span>
                <span className="text-[13px] text-ink-2">Choose what would make it a win. Your answers go into your habit tracker.</span>
                <Button to="/plan/week" variant="secondary" size="sm" className="mt-1 self-start">
                  Plan my week
                </Button>
              </div>
            )}
            {week && data.review?.questions?.length > 0 && (
              <>
                <div className="hidden md:block">
                  <Questions questions={data.review.questions} />
                </div>
                <div className="px-4 pb-2 md:hidden">
                  <Button to={`/journal/new?prompt=${encodeURIComponent(data.review.questions[0])}`} variant="secondary" className="w-full">
                    Reflect in my journal
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
        <p className="m-0 px-4 pb-4 text-xs text-ink-3 md:px-0">{DISCLAIMER}</p>
      </div>
    );
  }

  return (
    <>
      <PhoneBackBar title="Growth Insights" fallback="/companion" />
      <div className="border-b border-line bg-sand px-4 py-3 md:hidden">{switcher}</div>
      <div className="hidden items-start justify-between gap-4 pb-4 md:flex">
        <div>
          <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">{title}</h1>
          <p className="mb-0 mt-1 text-[13px] text-ink-2">{data ? subtitle(data) : "\u00a0"}</p>
        </div>
        {switcher}
      </div>
      {content}
    </>
  );
}
