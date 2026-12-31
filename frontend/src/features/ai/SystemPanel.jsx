import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, Dialog, Select, useToast } from "../../components/ui";
import { updateGoal, updateMilestone } from "../goals/goalService";
import { createHabit } from "../habits/habitService";
import { createTask } from "../tasks/taskService";
import { buildSystem, habitBody } from "./aiService";
import { AssistProblem, DISCLAIMER, Proposal, SectionLabel, Thinking, TurnOnNote, shortDate, useAIOn } from "./assist";
import { AIBadge } from "./parts";

const TIMES = [
  ["15", "About 15 minutes"],
  ["30", "About 30 minutes"],
  ["60", "About an hour"],
  ["90", "An hour and a half or more"],
];

/**
 * "Build my system" on a goal (Step 52): Becoming AI suggests habits with
 * reminder times, a few tasks, dates for milestones without one, and a plan
 * for missed days. Only what the member accepts is saved, on Save.
 */
export default function SystemPanel({ open, onClose, goal, onSaved }) {
  const aiOn = useAIOn();
  const toast = useToast();
  const [text, setText] = useState("");
  const [time, setTime] = useState("30");
  const [result, setResult] = useState(null);
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setItems([]);
    setError(null);
    setText("");
  }, [open, goal?.id]);

  const accepted = items.filter((i) => i.state === "accepted");

  async function ask() {
    if (!goal || asking) return;
    setAsking(true);
    setError(null);
    try {
      const data = await buildSystem(goal.id, { text: text.trim() || null, time });
      setResult(data);
      setItems([
        ...data.habits.map((x) => ({ ...x, kind: "habit" })),
        ...data.tasks.map((x) => ({ ...x, kind: "task" })),
        ...data.dates.map((x) => ({ ...x, kind: "date" })),
        ...(data.plan ? [{ id: "plan", kind: "plan", title: data.plan }] : []),
      ]);
    } catch (err) {
      setError(err);
    } finally {
      setAsking(false);
    }
  }

  async function save() {
    if (!accepted.length || busy.current) return;
    busy.current = true;
    setSaving(true);
    let done = 0;
    try {
      for (const item of accepted) {
        if (item.kind === "habit") {
          await createHabit(habitBody(item, { journey_id: goal.journey?.id ?? null, category: result?.goal?.category ?? null, reminder: item.reminder || null }));
        } else if (item.kind === "task") {
          await createTask({ title: item.title, due_date: item.due_date || null, goal_id: goal.id, journey_id: goal.journey?.id ?? null });
        } else if (item.kind === "date") {
          await updateMilestone(item.milestone_id, { title: item.title, description: item.description ?? null, due_date: item.due_date });
        } else if (item.kind === "plan") {
          const note = item.title.trim();
          const description = [goal.description?.trim(), note].filter(Boolean).join("\n\n").slice(0, 1000);
          await updateGoal(goal.id, { title: goal.title, description, start_date: goal.start_date ?? null, deadline: goal.deadline ?? null });
        }
        done += 1;
        setItems((current) => current.map((i) => (i.id === item.id ? { ...i, state: "saved" } : i)));
      }
      toast.show(`Added ${done} to "${goal.title}"`);
      onSaved?.();
      onClose();
    } catch (err) {
      toast.show(done ? `Added ${done}. ${err.message}` : err.message, { tone: "error" });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const change = (next) => setItems((current) => current.map((i) => (i.id === next.id ? next : i)));
  const left = (kind) => items.filter((i) => i.kind === kind && i.state !== "saved");

  const footer = result && (
    <div className="flex w-full flex-col gap-2">
      <p className="m-0 hidden text-xs text-ink-2 md:block">
        {accepted.length ? `${accepted.length} selected. You can change them any time after saving.` : "Accept the ones you want, then save."}
      </p>
      <div className="flex gap-2">
        <Button onClick={save} disabled={!accepted.length || saving} className="flex-1">
          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
          {saving ? "Saving…" : accepted.length ? `Save ${accepted.length} to this goal` : "Save to this goal"}
        </Button>
        <Button variant="secondary" onClick={ask} disabled={asking || saving} className="!border-ai-border !bg-ai-tint !text-ai">
          <CompanionIcon size={14} strokeWidth={2} />
          Try again
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onClose={onClose} title="Build my system" size="lg" footer={footer}>
      <div className="flex flex-col gap-3">
        <span className="self-start">
          <AIBadge>Becoming AI</AIBadge>
        </span>
        {aiOn === false ? (
          <TurnOnNote what="a system for this goal" />
        ) : (
          <>
            {!result && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  ask();
                }}
              >
                <p className="m-0 text-[15px] leading-relaxed text-navy">
                  A system is the small things you repeat that make a goal happen, even on days you don&apos;t feel like it. Becoming AI suggests habits with reminder times, a few
                  next steps, dates for your milestones and a plan for missed days. You choose what to keep.
                </p>
                <Select id="system-time" label="Time you can give this on a normal day" value={time} onChange={(event) => setTime(event.target.value)}>
                  {TIMES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="system-text" className="text-sm font-medium text-navy">
                    Anything about your days? <span className="font-normal text-ink-3">(optional)</span>
                  </label>
                  <textarea
                    id="system-text"
                    rows={2}
                    maxLength={500}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    placeholder="e.g. I work 9 to 5 and I'm freshest early in the morning"
                    className="rounded-field border border-field bg-white px-3 py-2 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
                  />
                </div>
                <p className="m-0 text-xs text-ink-3">Shares this goal, its milestones and its journey&apos;s habits with Becoming AI for this request.</p>
                <Button type="submit" disabled={!goal || asking || aiOn === null} className="self-start">
                  <CompanionIcon size={14} strokeWidth={2} />
                  Build my system
                </Button>
              </form>
            )}
            {asking && <Thinking />}
            <AssistProblem error={error} onRetry={ask} />
            {result && (
              <>
                {result.intro && <p className="m-0 text-[15px] leading-relaxed text-navy">{result.intro}</p>}
                {left("habit").length > 0 && <SectionLabel>Daily habits</SectionLabel>}
                {left("habit").map((item) => (
                  <Proposal key={item.id} item={item} onChange={change} meta={item.detail || (item.reminder ? "Reminder set for this time" : undefined)} />
                ))}
                {left("task").length > 0 && <SectionLabel>Next steps</SectionLabel>}
                {left("task").map((item) => (
                  <Proposal key={item.id} item={{ ...item, label: item.due_date ? `By ${shortDate(item.due_date)}` : undefined }} onChange={change} />
                ))}
                {left("date").length > 0 && <SectionLabel>Dates for your milestones</SectionLabel>}
                {left("date").map((item) => (
                  <Proposal key={item.id} item={{ ...item, label: `Due ${shortDate(item.due_date)}` }} onChange={change} meta="Sets this milestone's due date." />
                ))}
                {left("plan").length > 0 && <SectionLabel>When you miss a day</SectionLabel>}
                {left("plan").map((item) => (
                  <Proposal key={item.id} item={item} onChange={change} meta="Saved in this goal's description, so you see it here." />
                ))}
                <p className="m-0 text-[11px] text-ink-3">{DISCLAIMER}</p>
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
