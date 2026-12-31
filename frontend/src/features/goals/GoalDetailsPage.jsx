import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronRight, Globe, Lock, Pencil, Plus, Target } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { useCreate } from "../../components/layout/CreateMenu";
import { Button, Dialog, ProgressSegments, Skeleton, useToast } from "../../components/ui";
import { dayDate, daysFrom, longDate, shortDate } from "../../lib/dates";
import { GoalStatusPill } from "../journeys/JourneyDetailsPage";
import AddMilestoneDialog from "./AddMilestoneDialog";
import CreateGoalDialog from "./CreateGoalDialog";
import MilestoneDialog from "./MilestoneDialog";
import MilestoneComplete from "./MilestoneComplete";
import SystemPanel from "../ai/SystemPanel";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { EvidenceChips } from "./Evidence";
import { completeGoal, deleteGoal, getGoal, setTaskDone } from "./goalService";

/**
 * Goal details. Desktop: GoalDetails.html. Phone: GoalDetailsM.html.
 * "Ask Becoming AI" waits for Becoming AI.
 * "Add task" and "Delete goal" are small additions so the page is complete.
 */
const CARD = "border-y border-line bg-white md:rounded-dialog md:border md:border-edge md:shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const DUE = "font-semibold text-[#9A3412]";

const DOT = {
  milestone_completed: "bg-coral",
  goal_completed: "bg-coral",
  deadline_moved: "bg-progress",
  milestone_added: "bg-amber",
};

function Circle({ done }) {
  return done ? (
    <span className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-coral text-white">
      <Check size={11} strokeWidth={3} aria-hidden="true" />
    </span>
  ) : (
    <span className="h-[18px] w-[18px] flex-none rounded-full border-[1.5px] border-[#C9BBAE] bg-white" />
  );
}

function SectionTitle({ title, aside, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="m-0 font-display text-[15px] font-semibold tracking-[-0.02em] text-navy md:text-base">{title}</h2>
        {aside && <span className="text-xs text-ink-3">{aside}</span>}
      </div>
      {action}
    </div>
  );
}

function milestoneDate(milestone) {
  if (milestone.done) return <span>Done {shortDate(milestone.completed_on)}</span>;
  if (milestone.due_date) {
    const late = daysFrom(milestone.due_date) < 7;
    return <span className={late ? DUE : ""}>Due {dayDate(milestone.due_date)}</span>;
  }
  return null;
}

function taskDate(task) {
  if (task.done) return <span>Done {shortDate(task.done_on)}</span>;
  if (!task.due_date) return null;
  const days = daysFrom(task.due_date);
  if (days === 0) return <span className={DUE}>Today</span>;
  if (days < 0) return <span className={DUE}>{shortDate(task.due_date)}</span>;
  return <span>{shortDate(task.due_date)}</span>;
}

function GoalSkeleton() {
  return (
    <div className="mx-auto flex max-w-[1176px] flex-col gap-3 p-4 md:px-6 md:pt-5" aria-hidden="true">
      <Skeleton className="h-4 w-60" />
      <Skeleton className="h-8 w-80" />
      <div className="flex flex-col gap-3 md:flex-row">
        <Skeleton className="h-[260px] md:flex-[2]" rounded="rounded-dialog" />
        <Skeleton className="h-[200px] md:flex-1" rounded="rounded-dialog" />
      </div>
    </div>
  );
}

export default function GoalDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { openCreate, version } = useCreate();
  const [goal, setGoal] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null); // "edit" | "add" | "delete" | milestone object
  const [editing, setEditing] = useState(null); // milestone whose name, note or date is being changed
  const [building, setBuilding] = useState(false); // "Build my system" with Becoming AI (Step 52)
  const [busy, setBusy] = useState(false);
  const [celebrating, setCelebrating] = useState(null);

  const load = useCallback(async () => {
    try {
      setGoal(await getGoal(id));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, version]);

  const close = () => setDialog(null);
  const saved = (message) => {
    setDialog(null);
    toast.show(message);
    load();
  };

  async function toggleComplete() {
    setBusy(true);
    try {
      const completed = goal.status !== "completed";
      await completeGoal(goal.id, completed);
      toast.show(completed ? "Goal complete. Well done." : "Goal reopened.");
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function toggleTask(task) {
    setGoal((current) => ({ ...current, tasks: current.tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)) }));
    try {
      await setTaskDone(task.id, !task.done);
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      load();
    }
  }

  async function removeGoal() {
    setBusy(true);
    try {
      await deleteGoal(goal.id);
      toast.show("Goal deleted.");
      navigate(`/journeys/${goal.journey.id}`, { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar />
        <div className="mx-auto flex max-w-[1176px] flex-col items-start gap-3 p-4 md:px-6 md:pt-10">
          <h1 className="m-0 font-display text-2xl font-extrabold text-navy">
            {error.status === 404 ? "We couldn't find that goal" : "We couldn't load this goal"}
          </h1>
          <p className="m-0 text-[15px] text-ink-2">{error.status === 404 ? "It may have been deleted, or the link is wrong." : error.message}</p>
          <Button to="/journeys" size="sm">
            Back to journeys
          </Button>
        </div>
      </>
    );
  }
  if (!goal) {
    return (
      <>
        <PhoneBackBar />
        <GoalSkeleton />
      </>
    );
  }

  const done = goal.milestones.filter((m) => m.done).length;
  const total = goal.milestones.length;
  const openTasks = goal.tasks.filter((t) => !t.done).length;
  const completed = goal.status === "completed";
  const VisibilityIcon = goal.journey.visibility === "public" ? Globe : Lock;

  const completeButton = (
    <Button variant={completed ? "secondary" : "accent"} size="sm" onClick={toggleComplete} disabled={busy}>
      {!completed && <Check size={15} strokeWidth={2.2} aria-hidden="true" />}
      {completed ? "Reopen goal" : "Mark goal complete"}
    </Button>
  );

  return (
    <>
      <PhoneBackBar title="Goal" fallback={`/journeys/${goal.journey.id}`} />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 pb-6 md:px-6 md:pb-14 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/journeys" className="text-ink-3">
            Journeys
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to={`/journeys/${goal.journey.id}`} className="text-ink-3">
            {goal.journey.title}
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            {goal.title}
          </span>
        </nav>

        {/* Header */}
        <header className="flex flex-col gap-2 border-y border-line bg-white px-4 py-3.5 md:gap-0 md:border-0 md:bg-transparent md:p-0">
          <span className="flex items-center gap-1.5 text-xs text-ink-3 md:text-meta">
            <Target size={15} strokeWidth={1.7} aria-hidden="true" />
            Goal<span className="md:hidden"> · {goal.journey.title}</span>
          </span>
          <div className="flex flex-wrap items-end justify-between gap-3 md:py-1">
            <div className="flex flex-col gap-2 md:gap-1">
              <h1 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy md:text-[26px]">{goal.title}</h1>
              {goal.description && <p className="m-0 whitespace-pre-line text-sm text-ink-2">{goal.description}</p>}
            </div>
            <div className="hidden gap-2 md:flex">
              <Button variant="secondary" size="sm" onClick={() => setDialog("edit")}>
                Edit
              </Button>
              {completeButton}
            </div>
          </div>
          <div className="flex flex-col gap-2 md:hidden">
            <span className="flex flex-wrap items-center gap-2">
              <GoalStatusPill status={goal.status} />
              {goal.deadline && !completed && <span className={`text-xs ${DUE}`}>Due {dayDate(goal.deadline)}</span>}
            </span>
            {total > 0 && <ProgressSegments done={done} total={total} />}
            <span className="flex items-center justify-between text-xs text-ink-3">
              {total > 0 ? `${done} of ${total} milestones` : "No milestones yet"}
              <button type="button" onClick={() => setDialog("edit")} className="h-8 rounded-full px-2 text-xs font-semibold text-coral">
                Edit goal
              </button>
            </span>
          </div>
        </header>

        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start">
          <div className="flex min-w-0 flex-col gap-3 md:flex-[2_1_540px]">
            {!completed && (
              <section aria-label="Build my system" className="mx-4 flex flex-col gap-2.5 rounded-[18px] border border-ai-border bg-ai-tint p-4 md:mx-0 md:flex-row md:items-center md:justify-between md:gap-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-white text-ai" aria-hidden="true">
                    <CompanionIcon size={18} strokeWidth={2} />
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-bold text-navy">Build a system for this goal</span>
                    <span className="text-meta text-ink-2">Becoming AI suggests daily habits with reminders, next steps and milestone dates. You choose what to keep.</span>
                  </span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setBuilding(true)} className="flex-none self-start !border-ai-border !text-ai md:self-center">
                  <CompanionIcon size={14} strokeWidth={2} />
                  Build my system
                </Button>
              </section>
            )}
            {/* Milestones */}
            <section aria-label="Milestones" className={CARD}>
              <div className="flex flex-col gap-3 px-4 pb-3.5 pt-4">
                <SectionTitle
                  title="Milestones"
                  aside={total > 0 ? `${done} of ${total} complete` : undefined}
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setDialog("add")} className="!h-8 !px-3">
                      <Plus size={14} strokeWidth={2} aria-hidden="true" />
                      Add milestone
                    </Button>
                  }
                />
                {total > 0 && <ProgressSegments done={done} total={total} className="max-md:hidden" />}
              </div>
              {total === 0 && <p className="m-0 border-t border-[#F2E8DD] px-4 py-3 text-sm text-ink-3">Milestones are the stops on your journey's path.</p>}
              <ul className="m-0 list-none p-0">
                {goal.milestones.map((milestone) => (
                  <li key={milestone.id} className="border-t border-[#F2E8DD] px-4 py-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => setDialog(milestone)}
                        aria-label={milestone.done ? `Edit "${milestone.title}" (done)` : `Complete "${milestone.title}"`}
                        className="-ml-[5px] -mt-1 flex h-7 w-7 flex-none items-center justify-center"
                      >
                        <Circle done={milestone.done} />
                      </button>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={`text-sm ${milestone.done ? "text-ink-3" : "font-medium text-navy"}`}>{milestone.title}</span>
                        {milestone.description && <span className="text-xs text-ink-3">{milestone.description}</span>}
                        <EvidenceChips files={milestone.evidence} className="mt-1" />
                      </div>
                      <span className="flex-none text-xs text-ink-3">{milestoneDate(milestone)}</span>
                      <button
                        type="button"
                        onClick={() => setEditing(milestone)}
                        aria-label={`Edit "${milestone.title}"`}
                        className="-mr-1.5 -mt-1.5 flex h-8 w-8 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover hover:text-navy"
                      >
                        <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {/* Tasks */}
            <section aria-label="Tasks for this goal" className={`${CARD} flex flex-col gap-2.5 px-4 py-3.5`}>
              <SectionTitle
                title="Tasks for this goal"
                aside={goal.tasks.length ? `${openTasks} open` : undefined}
                action={
                  <button
                    type="button"
                    onClick={() => openCreate("task", { journey_id: goal.journey.id, goal_id: goal.id })}
                    className="h-8 rounded-full px-2 text-meta font-semibold text-coral hover:bg-hover"
                  >
                    + Add task
                  </button>
                }
              />
              {goal.tasks.length === 0 && <p className="m-0 text-sm text-ink-3">No tasks yet. Small steps toward this goal go here.</p>}
              {goal.tasks.map((task, index) => (
                <div key={task.id} className={`flex items-center gap-2.5 text-sm ${index > 0 ? "border-t border-[#F2E8DD] pt-2.5" : ""}`}>
                  <button
                    type="button"
                    onClick={() => toggleTask(task)}
                    aria-label={task.done ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
                    className="-m-[5px] flex h-7 w-7 flex-none items-center justify-center"
                  >
                    <Circle done={task.done} />
                  </button>
                  <span className={`flex-1 ${task.done ? "text-ink-3" : "font-medium text-navy"}`}>{task.title}</span>
                  <span className="flex-none text-xs text-ink-3">{taskDate(task)}</span>
                </div>
              ))}
            </section>

            {/* Activity */}
            {goal.activity.length > 0 && (
              <section aria-label="Activity" className={`${CARD} flex flex-col gap-2.5 px-4 py-3.5`}>
                <SectionTitle title="Activity" />
                {goal.activity.map((event, index) => (
                  <div key={`${event.type}-${event.created_at}-${index}`} className={`flex gap-2.5 text-meta ${index > 0 ? "border-t border-[#F2E8DD] pt-2.5" : ""}`}>
                    <span className={`mt-1.5 inline-block h-2 w-2 flex-none rounded-full ${DOT[event.type] ?? "bg-ink-3"}`} aria-hidden="true" />
                    <span className="flex-1 text-navy">{event.text}</span>
                    <span className="flex-none text-xs text-ink-3">{shortDate(event.date)}</span>
                  </div>
                ))}
              </section>
            )}
          </div>

          {/* Details */}
          <div className="flex min-w-0 flex-col gap-3 md:flex-[1_1_300px]">
            <section aria-label="Details" className={`${CARD} flex flex-col px-4 py-3.5`}>
              <span className="pb-1 text-meta font-semibold text-navy">Details</span>
              {[
                ["Status", <GoalStatusPill key="s" status={goal.status} />],
                ["Journey", <Link key="j" to={`/journeys/${goal.journey.id}`} className="text-coral">{goal.journey.title}</Link>],
                ["Started", goal.start_date ? longDate(goal.start_date) : "—"],
                ["Deadline", goal.deadline ? longDate(goal.deadline) : "None"],
                completed ? ["Completed", longDate(goal.completed_on)] : null,
                [
                  "Visibility",
                  <span key="v" className="inline-flex items-center gap-1 text-xs text-ink-3">
                    <VisibilityIcon size={13} strokeWidth={1.7} aria-hidden="true" />
                    {goal.journey.visibility === "public" ? "Public" : "Only you"}
                  </span>,
                ],
              ]
                .filter(Boolean)
                .map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 border-t border-[#F2E8DD] py-2 text-meta">
                    <span className="text-ink-3">{label}</span>
                    <span className="text-right text-navy">{value}</span>
                  </div>
                ))}
              <button
                type="button"
                onClick={() => setDialog("delete")}
                className="mt-1 h-9 self-start rounded-full px-0 text-meta font-semibold text-danger hover:underline"
              >
                Delete goal
              </button>
            </section>
          </div>
        </div>

        <div className="px-4 md:hidden">
          <Button variant={completed ? "secondary" : "accent"} fullWidth onClick={toggleComplete} disabled={busy} className="!h-12">
            {!completed && <Check size={16} strokeWidth={2.2} aria-hidden="true" />}
            {completed ? "Reopen goal" : "Mark goal complete"}
          </Button>
        </div>
      </div>

      <CreateGoalDialog open={dialog === "edit"} goal={goal} journey={goal.journey} onClose={close} onSaved={() => saved("Goal saved.")} />
      <AddMilestoneDialog open={dialog === "add"} goal={goal} onClose={close} onSaved={() => saved("Milestone added.")} />
      <AddMilestoneDialog
        open={editing !== null}
        goal={goal}
        milestone={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          saved("Milestone saved.");
        }}
        onDeleted={() => {
          setEditing(null);
          saved("Milestone deleted.");
        }}
      />
      <MilestoneDialog
        open={typeof dialog === "object" && dialog !== null}
        milestone={typeof dialog === "object" ? dialog : null}
        goalTitle={goal.title}
        onClose={close}
        onSaved={(result) => {
          const wasDone = typeof dialog === "object" && dialog?.done;
          if (result?.done && !wasDone) {
            setDialog(null);
            setCelebrating(result);
            load();
          } else saved("Milestone saved.");
        }}
      />
      <MilestoneComplete milestone={celebrating} onClose={() => setCelebrating(null)} />
      <SystemPanel open={building} goal={goal} onClose={() => setBuilding(false)} onSaved={load} />
      <Dialog
        open={dialog === "delete"}
        onClose={close}
        size="sm"
        title="Delete this goal?"
        description="Its milestones go too. Tasks stay, just no longer linked to it."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={close} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Keep it
            </Button>
            <Button variant="danger" size="sm" onClick={removeGoal} disabled={busy} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Delete goal
            </Button>
          </>
        }
      />
    </>
  );
}
