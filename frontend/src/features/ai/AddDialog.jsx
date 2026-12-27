import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Flag, Plus, X } from "lucide-react";
import { Button, Dialog, Input, Select, useToast } from "../../components/ui";
import { listJourneys } from "../journeys/journeyService";
import { createGoal } from "../goals/goalService";
import { createHabit } from "../habits/habitService";
import { createTask } from "../tasks/taskService";
import { markAdded } from "./aiService";
import { AIBadge } from "./parts";

const TITLES = { goal: "Goal", habit: "Habit", task: "Task" };
const VIEW = {
  goal: (id) => `/goals/${id}`,
  habit: (id) => `/habits/${id}`,
  task: () => "/tasks",
};

function initial(suggestion) {
  return {
    title: suggestion?.title ?? "",
    deadline: suggestion?.deadline ?? "",
    due_date: "",
    journey_id: suggestion?.journey_id ?? "",
    frequency: suggestion?.frequency === "weekly" ? "weekly" : "daily",
    times_per_week: "3",
    milestones:
      suggestion?.kind === "goal" ? [...(suggestion.milestones ?? []), "", "", ""].slice(0, Math.max(3, suggestion.milestones?.length ?? 0)) : [],
  };
}

/**
 * "Review before adding" (AICompanion.html, AIConfirmM.html). The member can
 * change anything; nothing is created until they confirm. The item is created
 * through the normal endpoints, then the suggestion is marked as added.
 */
export default function AddDialog({ suggestion, source, onClose, onAdded }) {
  const [form, setForm] = useState(() => initial(suggestion));
  const [journeys, setJourneys] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const busy = useRef(false); // blocks a double tap before React re-renders
  const toast = useToast();
  const navigate = useNavigate();
  const kind = suggestion?.kind;

  useEffect(() => {
    if (!suggestion) return;
    setForm(initial(suggestion));
    setErrors({});
    listJourneys()
      .then((list) => setJourneys(list.filter((j) => j.status !== "archived")))
      .catch(() => setJourneys([]));
  }, [suggestion]);

  if (!suggestion) return null;
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const noJourney = kind === "goal" && journeys && journeys.length === 0;

  async function confirm() {
    const problems = {};
    if (form.title.trim().length < 2) problems.title = `Give your ${kind} a name.`;
    if (kind === "goal" && !form.journey_id) problems.journey_id = "Choose the journey this goal belongs to.";
    setErrors(problems);
    if (Object.keys(problems).length || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      let created;
      if (kind === "goal") {
        created = await createGoal({
          title: form.title.trim(),
          deadline: form.deadline || null,
          journey_id: form.journey_id,
          milestones: form.milestones.map((m) => m.trim()).filter(Boolean),
        });
      } else if (kind === "habit") {
        created = await createHabit({
          title: form.title.trim(),
          journey_id: form.journey_id || null,
          frequency: form.frequency,
          times_per_week: form.frequency === "weekly" ? Number(form.times_per_week) : null,
        });
      } else {
        created = await createTask({
          title: form.title.trim(),
          due_date: form.due_date || null,
          journey_id: form.journey_id || null,
        });
      }
      const result = await markAdded({
        ...source,
        kind,
        object_id: created.id,
      }).catch(() => ({ id: created.id, kind }));
      const journey = journeys?.find((j) => j.id === form.journey_id);
      toast.show(`${TITLES[kind]} added${journey ? ` to ${journey.title}` : ""}`, {
        action: {
          label: "View",
          onClick: () => navigate(VIEW[kind](created.id)),
        },
      });
      onAdded?.({ ...result, id: created.id, kind });
    } catch (err) {
      toast.show(`Couldn't add the ${kind}. Nothing was changed. ${err.message}`, { tone: "error" });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Review before adding"
      size="lg"
      footer={
        <div className="flex w-full flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <p className="m-0 hidden text-xs text-ink-3 md:block">Nothing is added until you confirm.</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} className="flex-1 md:flex-none">
              Cancel
            </Button>
            <Button onClick={confirm} disabled={saving || noJourney || journeys === null} className="flex-[2] md:flex-none">
              <Check size={16} strokeWidth={2.2} aria-hidden="true" />
              Add {kind}
            </Button>
          </div>
        </div>
      }
    >
      <div className="mb-3">
        <AIBadge>Suggested</AIBadge>
      </div>
      {noJourney ? (
        <p className="m-0 rounded-[14px] bg-sand px-4 py-3 text-sm text-ink-2">
          Goals live inside a journey, and you don&rsquo;t have one yet.{" "}
          <Link to="/journeys/new" className="font-semibold text-coral">
            Create a journey first
          </Link>
          .
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <Input label={TITLES[kind]} value={form.title} onChange={set("title")} error={errors.title} maxLength={kind === "habit" ? 80 : 120} />
          {kind === "goal" && <Input label="Deadline" type="date" value={form.deadline} onChange={set("deadline")} />}
          {kind === "task" && <Input label="Due date" type="date" value={form.due_date} onChange={set("due_date")} />}
          {kind === "habit" && (
            <Select label="How often" value={form.frequency} onChange={set("frequency")}>
              <option value="daily">Every day</option>
              <option value="weekly">Some days each week</option>
            </Select>
          )}
          <Select
            label={kind === "goal" ? "Journey" : "Journey (optional)"}
            value={form.journey_id}
            onChange={set("journey_id")}
            error={errors.journey_id}
          >
            <option value="">{kind === "goal" ? "Choose a journey" : "No journey"}</option>
            {(journeys ?? []).map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
          {kind === "habit" && form.frequency === "weekly" && (
            <Select label="Times a week" value={form.times_per_week} onChange={set("times_per_week")}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={String(n)}>
                  {n} {n === 1 ? "time" : "times"}
                </option>
              ))}
            </Select>
          )}
          {kind === "goal" && (
            <div className="md:col-span-2">
              <p className="mb-2 mt-1 text-sm font-medium text-navy">Milestones</p>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {form.milestones.map((value, index) => (
                  <li key={index} className="flex items-center gap-2">
                    <Flag size={14} strokeWidth={1.7} className="flex-none text-ink-3" aria-hidden="true" />
                    <Input
                      aria-label={`Milestone ${index + 1}`}
                      value={value}
                      maxLength={120}
                      className="flex-1"
                      onChange={(e) =>
                        setForm((current) => ({
                          ...current,
                          milestones: current.milestones.map((m, i) => (i === index ? e.target.value : m)),
                        }))
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remove milestone ${index + 1}`}
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          milestones: current.milestones.filter((_, i) => i !== index),
                        }))
                      }
                      className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              {form.milestones.length < 8 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 !px-1"
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      milestones: [...current.milestones, ""],
                    }))
                  }
                >
                  <Plus size={14} aria-hidden="true" />
                  Add a milestone
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <p className="mb-0 mt-3 text-xs text-ink-3 md:hidden">Nothing is added until you confirm.</p>
    </Dialog>
  );
}
