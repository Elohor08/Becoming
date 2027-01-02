import PhoneFloatingBar from "../../components/layout/PhoneFloatingBar";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronRight, Pencil, Plus, Share2 } from "lucide-react";
import { journeyStops } from "../../components/brand/Landscape";
import JourneyLandscape from "./JourneyLandscape";
import { Button, Skeleton, useToast } from "../../components/ui";
import { dueLabel, longDate, monthLabel, shortDate, timeUntil } from "../../lib/dates";
import CreateGoalDialog from "../goals/CreateGoalDialog";
import MilestoneDialog from "../goals/MilestoneDialog";
import MilestoneComplete from "../goals/MilestoneComplete";
import { getJourney, updateJourney } from "./journeyService";
import CompanionIcon from "../../components/brand/CompanionIcon";
import SuggestPanel from "../ai/SuggestPanel";
import CreatePostDialog from "../community/CreatePostDialog";

/**
 * Journey details. Desktop: JourneyDetails.html. Phone: JourneyDetailsM.html.
 * The Edit button and the Goals card are additions: the designs show neither,
 * but members need a way to change a journey and add goals after creating it.
 */
const GOAL_STATUS = {
  completed: { label: "Completed", classes: "bg-[#E3F0E6] text-[#2E5E4E]" },
  overdue: { label: "Overdue", classes: "bg-danger-tint text-danger" },
  in_progress: { label: "In progress", classes: "bg-progress-tint text-progress" },
  not_started: { label: "Not started", classes: "bg-sand text-ink-2" },
};

export function GoalStatusPill({ status }) {
  const style = GOAL_STATUS[status] ?? GOAL_STATUS.not_started;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-lg px-[7px] py-0.5 text-[11px] font-semibold ${style.classes}`}>
      {style.label}
    </span>
  );
}

function heroLine(journey) {
  if (journey.status === "completed") {
    return journey.completed_on ? `Summit reached ${longDate(journey.completed_on)}` : "Summit reached";
  }
  const reached = journey.stops_reached;
  const parts = [reached === 0 ? "At the trailhead" : `${reached} ${reached === 1 ? "stop" : "stops"} reached`];
  const left = journey.target_date ? timeUntil(journey.target_date) : null;
  if (left) parts.push(`${left} to the summit`);
  else if (journey.target_month && !journey.target_date) parts.push(`aiming for ${monthLabel(journey.target_month)}`);
  return parts.join(" · ");
}

function phoneHeroLine(journey) {
  if (journey.status === "completed") return "Summit reached";
  if (!journey.stops_total) return "No stops yet";
  if (!journey.current_stop) return "Every stop reached";
  return `Stop ${journey.current_stop} of ${journey.stops_total} · you are here`;
}

function stopSubtitle(stop, isCurrent) {
  if (stop.done) return `Reached ${shortDate(stop.completed_on)}`;
  if (isCurrent) return stop.due_date ? `You are here · due ${dueLabel(stop.due_date)}` : "You are here";
  return stop.due_date ? dueLabel(stop.due_date).replace(/^./, (c) => c.toUpperCase()) : stop.goal_title;
}

function StopNumber({ number, state }) {
  const classes = {
    done: "bg-coral text-white",
    current: "border-[3px] border-coral bg-white text-coral",
    next: "border-2 border-dashed border-[#D9D2CA] bg-white text-[#8E8A96]",
  }[state];
  return (
    <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-meta font-extrabold ${classes}`} aria-hidden="true">
      {number}
    </span>
  );
}

function PathCard({ journey, onAddGoal }) {
  const currentIndex = journey.stops.findIndex((stop) => !stop.done);
  return (
    <section aria-labelledby="path-title" className="rounded-[24px] bg-white px-[18px] py-4 md:rounded-card md:px-7 md:py-6">
      <h2 id="path-title" className="m-0 mb-1 font-display text-[22px] font-extrabold text-navy md:text-[26px]">
        The path
      </h2>
      {journey.stops.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-3">
          <p className="m-0 text-[15px] text-ink-2">Stops are the milestones inside your goals. Add a goal to lay out the path.</p>
          <Button size="sm" onClick={onAddGoal}>
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Add a goal
          </Button>
        </div>
      ) : (
        <ol className="m-0 list-none p-0">
          {journey.stops.map((stop, index) => {
            const state = stop.done ? "done" : index === currentIndex ? "current" : "next";
            return (
              <li key={stop.id} className={index > 0 ? "border-t border-[#EADFD3]" : ""}>
                <Link to={`/goals/${stop.goal_id}`} className="flex items-start gap-3.5 py-3.5 no-underline">
                  <StopNumber number={index + 1} state={state} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`text-base font-bold ${state === "next" ? "text-[#8E8A96]" : "text-navy"}`}>
                      <span className="sr-only">{state === "done" ? "Reached: " : state === "current" ? "You are here: " : "Ahead: "}</span>
                      {stop.title}
                    </span>
                    <span className="text-meta text-ink-3">{stopSubtitle(stop, state === "current")}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function NextStopCard({ journey, onReached, onAddGoal, onComplete }) {
  const next = journey.next_stop;
  const stop = next && journey.stops.find((item) => item.id === next.id);
  let title;
  let subtitle;
  let action;
  if (journey.status === "completed") {
    title = "You reached the summit";
    subtitle = "Look back at the path whenever you like.";
  } else if (stop) {
    title = stop.title;
    subtitle = [stop.goal_title, stop.due_date ? `due ${dueLabel(stop.due_date)}` : null].filter(Boolean).join(" · ");
    action = (
      <Button variant="accent" onClick={() => onReached(stop)} className="!h-12 w-full !px-[26px]">
        I reached this stop
      </Button>
    );
  } else if (journey.stops_total > 0) {
    title = "Every stop reached";
    subtitle = "Ready to call this summit reached?";
    action = (
      <Button variant="accent" onClick={onComplete} className="!h-12 w-full !px-[26px]">
        Mark journey complete
      </Button>
    );
  } else {
    title = "Plan your first stop";
    subtitle = "Add a goal with a few milestones, and they become stops on this path.";
    action = (
      <Button variant="accent" onClick={onAddGoal} className="!h-12 w-full !px-[26px]">
        Add a goal
      </Button>
    );
  }
  return (
    <section aria-labelledby="next-stop-title" className="flex flex-col gap-2.5 rounded-[24px] bg-navy p-5 text-cream md:gap-3 md:rounded-card md:p-6">
      <span className="text-xs font-bold text-amber md:text-meta">YOUR NEXT STOP</span>
      <h2 id="next-stop-title" className="m-0 font-display text-2xl font-extrabold leading-tight md:text-[28px]">
        {title}
      </h2>
      {subtitle && <p className="m-0 text-sm text-[#E9E2DA] md:text-[15px]">{subtitle}</p>}
      {action}
    </section>
  );
}

function HabitsCard({ habits }) {
  if (habits.length === 0) return null;
  return (
    <section aria-labelledby="habits-title" className="rounded-[24px] bg-white p-5 md:rounded-card md:p-6">
      <h2 id="habits-title" className="m-0 mb-2 font-display text-xl font-extrabold text-navy">
        Daily steps on this path
      </h2>
      <ul className="m-0 list-none p-0">
        {habits.map((habit, index) => (
          <li key={habit.id} className={`flex items-center justify-between gap-3 py-2.5 text-[15px] ${index > 0 ? "border-t border-[#EADFD3]" : ""}`}>
            <span className="font-semibold text-navy">{habit.title}</span>
            <span className="flex-none text-meta text-ink-3">
              {habit.schedule === "Daily" ? `${habit.done_last_7_days} of 7 days` : habit.schedule}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GoalsCard({ goals, onAddGoal }) {
  return (
    <section aria-labelledby="goals-title" className="rounded-[24px] bg-white p-5 md:rounded-card md:p-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id="goals-title" className="m-0 font-display text-xl font-extrabold text-navy">
          Goals
        </h2>
        <Button variant="secondary" size="sm" onClick={onAddGoal} className="!h-8 !px-3">
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          Add goal
        </Button>
      </div>
      {goals.length === 0 ? (
        <p className="m-0 py-2 text-sm text-ink-3">No goals yet.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {goals.map((goal, index) => (
            <li key={goal.id} className={index > 0 ? "border-t border-[#EADFD3]" : ""}>
              <Link to={`/goals/${goal.id}`} className="flex items-center gap-3 py-3 no-underline">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-[15px] font-semibold text-navy">{goal.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                    <GoalStatusPill status={goal.status} />
                    {goal.milestones_done} of {goal.milestones_total} milestones
                  </span>
                </span>
                <ChevronRight size={18} strokeWidth={1.7} className="flex-none text-ink-3" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function WhyCard({ why }) {
  if (!why) return null;
  return (
    <section aria-labelledby="why-title" className="rounded-[24px] bg-white p-5 md:rounded-card md:p-6">
      <h2 id="why-title" className="m-0 mb-2 font-display text-xl font-extrabold text-navy">
        Why this matters to me
      </h2>
      <p className="m-0 whitespace-pre-line text-[15px] text-ink-2">{why}</p>
    </section>
  );
}

function DetailsSkeleton() {
  return (
    <div className="mx-auto flex max-w-content flex-col gap-6 md:px-8 md:pt-6" aria-hidden="true">
      <Skeleton className="h-[330px] w-full md:h-[520px]" rounded="md:rounded-hero" />
      <div className="flex flex-col gap-4 px-4 md:flex-row md:px-0">
        <Skeleton className="h-[320px] md:flex-[3]" rounded="rounded-card" />
        <Skeleton className="h-[220px] md:flex-[2]" rounded="rounded-card" />
      </div>
    </div>
  );
}

export default function JourneyDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [journey, setJourney] = useState(null);
  const [error, setError] = useState(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [reaching, setReaching] = useState(null);
  const [celebrating, setCelebrating] = useState(null);
  const [asking, setAsking] = useState(false);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    try {
      setJourney(await getJourney(id));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function markComplete() {
    try {
      await updateJourney(journey.id, {
        title: journey.title,
        category: journey.category,
        description: journey.description,
        why: journey.why,
        aspiration: journey.aspiration,
        status: "completed",
        scene: journey.scene,
        start_date: journey.start_date,
        target_date: journey.target_date,
        target_month: journey.target_month,
        identity_id: journey.identity_id,
        visibility: journey.visibility,
      });
      toast.show("Summit reached. What a journey.");
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  if (error) {
    return (
      <div className="mx-auto flex max-w-content flex-col items-start gap-3 p-4 md:px-8 md:pt-10">
        <h1 className="m-0 font-display text-2xl font-extrabold text-navy">
          {error.status === 404 ? "We couldn't find that journey" : "We couldn't load this journey"}
        </h1>
        <p className="m-0 text-[15px] text-ink-2">
          {error.status === 404 ? "It may have been deleted, or the link is wrong." : error.message}
        </p>
        <Button to="/journeys" size="sm">
          Back to journeys
        </Button>
      </div>
    );
  }
  if (!journey) return <DetailsSkeleton />;

  const stops = journeyStops(journey.stops, { labels: true });
  const chip = journey.aspiration ? `From your vision: ${journey.aspiration}` : journey.identity?.title;

  return (
    <div className="mx-auto flex max-w-content flex-col md:px-8 md:pb-16 md:pt-6">
      <section aria-labelledby="journey-title" className="relative overflow-hidden md:rounded-hero">
        <JourneyLandscape coverId={journey.cover_id} variant={journey.scene} path stops={stops} className="h-[330px] md:h-[520px]" />

        <PhoneFloatingBar className="px-3 py-3">
          <button
            type="button"
            aria-label="Back"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/journeys"))}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy"
          >
            <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <span className="flex gap-2">
            <button
              type="button"
              aria-label="Share an update"
              onClick={() => setSharing(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy"
            >
              <Share2 size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Ask Becoming AI"
              onClick={() => setAsking(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-ai"
            >
              <CompanionIcon size={18} strokeWidth={2} />
            </button>
            <Link
              to={`/journeys/${journey.id}/edit`}
              aria-label="Edit journey"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy"
            >
              <Pencil size={18} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          </span>
        </PhoneFloatingBar>
        <div className="absolute right-8 top-8 hidden items-center gap-2 md:flex">
          <button
            type="button"
            onClick={() => setSharing(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white/90 px-4 text-[13px] font-bold text-navy hover:bg-white"
          >
            <Share2 size={15} strokeWidth={1.9} aria-hidden="true" />
            Share update
          </button>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-ai-border bg-ai-tint px-4 text-[13px] font-bold text-ai hover:bg-white"
          >
            <CompanionIcon size={15} strokeWidth={2} />
            Ask Becoming AI
          </button>
          <Link
            to={`/journeys/${journey.id}/edit`}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white/90 px-4 text-[13px] font-bold text-navy no-underline hover:bg-white"
          >
            <Pencil size={15} strokeWidth={1.9} aria-hidden="true" />
            Edit journey
          </Link>
        </div>

        <div className="absolute inset-x-5 top-[68px] flex flex-col gap-1 md:left-9 md:right-auto md:top-8 md:max-w-[520px] md:gap-2.5">
          {chip && (
            <span className="hidden self-start rounded-2xl bg-white/90 px-3 py-1.5 text-meta font-bold text-navy md:inline-block">{chip}</span>
          )}
          <h1
            id="journey-title"
            className={`m-0 font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] md:text-[56px] md:leading-[.98] md:tracking-[-0.035em] ${
              journey.scene === "night" || journey.cover_id ? "text-cream [text-shadow:0_1px_12px_rgba(0,0,0,.35)]" : "text-navy"
            }`}
          >
            {journey.title}
          </h1>
          <p className={`m-0 text-sm font-semibold md:text-[17px] md:font-normal ${journey.scene === "night" || journey.cover_id ? "text-cream/90 [text-shadow:0_1px_10px_rgba(0,0,0,.35)]" : "text-navy/80 md:text-navy/85"}`}>
            <span className="md:hidden">{phoneHeroLine(journey)}</span>
            <span className="max-md:hidden">{heroLine(journey)}</span>
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-3.5 px-4 py-[18px] md:flex-row md:flex-wrap md:items-start md:gap-7 md:px-0 md:pb-0 md:pt-7">
        <div className="contents md:flex md:flex-[3_1_520px] md:flex-col md:gap-5">
          <div className="order-2 md:order-none">
            <PathCard journey={journey} onAddGoal={() => setGoalOpen(true)} />
          </div>
          <div className="order-4 md:order-none">
            <GoalsCard goals={journey.goals} onAddGoal={() => setGoalOpen(true)} />
          </div>
        </div>
        <aside className="contents md:flex md:flex-[2_1_340px] md:flex-col md:gap-5">
          <div className="order-1 md:order-none">
            <NextStopCard journey={journey} onReached={setReaching} onAddGoal={() => setGoalOpen(true)} onComplete={markComplete} />
          </div>
          {journey.habits.length > 0 && (
            <div className="order-3 md:order-none">
              <HabitsCard habits={journey.habits} />
            </div>
          )}
          {journey.why && (
            <div className="order-5 md:order-none">
              <WhyCard why={journey.why} />
            </div>
          )}
        </aside>
      </div>

      <CreatePostDialog
        open={sharing}
        onClose={() => setSharing(false)}
        journey={{ id: journey.id, title: journey.title, visibility: journey.visibility }}
      />
      <CreateGoalDialog
        open={goalOpen}
        journey={journey}
        onClose={() => setGoalOpen(false)}
        onSaved={() => {
          setGoalOpen(false);
          toast.show("Goal added");
          load();
        }}
      />
      <MilestoneDialog
        open={Boolean(reaching)}
        milestone={reaching}
        goalTitle={reaching?.goal_title}
        onClose={() => setReaching(null)}
        onSaved={(result) => {
          const wasDone = reaching?.done;
          setReaching(null);
          if (result?.done && !wasDone) setCelebrating(result);
          else toast.show("Milestone saved.");
          load();
        }}
      />
      <MilestoneComplete milestone={celebrating} onClose={() => setCelebrating(null)} />
      <SuggestPanel open={asking} onClose={() => setAsking(false)} journey={journey} onSaved={load} />
    </div>
  );
}
