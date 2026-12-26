import { useEffect, useState } from "react";
import { Flag, X } from "lucide-react";
import { Button, Dialog, Input, Textarea } from "../../components/ui";
import { localToday } from "../../lib/dates";
import { createGoal, updateGoal } from "./goalService";

/**
 * New goal (CreateGoal.html / CreateGoalM.html). Pass `goal` to edit one;
 * milestones are then managed on the goal page instead.
 */
export default function CreateGoalDialog({ open, onClose, onSaved, journey, goal }) {
  const editing = Boolean(goal);
  const [form, setForm] = useState({ title: "", description: "", start_date: "", deadline: "" });
  const [milestones, setMilestones] = useState([""]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      title: goal?.title ?? "",
      description: goal?.description ?? "",
      start_date: goal?.start_date ?? localToday(),
      deadline: goal?.deadline ?? "",
    });
    setMilestones(["", ""]);
    setErrors({});
  }, [open, goal]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  function setMilestone(index, value) {
    setMilestones((current) => current.map((item, i) => (i === index ? value : item)));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = {};
    if (form.title.trim().length < 2) found.title = "Give your goal a name.";
    if (form.deadline && form.start_date && form.deadline < form.start_date) found.deadline = "The deadline can't be before the start date.";
    if (Object.keys(found).length) {
      setErrors(found);
      document.getElementById(found.title ? "goal-title" : "goal-deadline")?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    const fields = {
      title: form.title,
      description: form.description || null,
      start_date: form.start_date || null,
      deadline: form.deadline || null,
    };
    try {
      const saved = editing
        ? await updateGoal(goal.id, fields)
        : await createGoal({ ...fields, journey_id: journey.id, milestones: milestones.filter((m) => m.trim()) });
      onSaved?.(saved);
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      eyebrow={journey ? `Journey: ${journey.title}` : undefined}
      title={editing ? "Edit goal" : "New goal"}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="goal-form" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : editing ? "Save goal" : "Create goal"}
          </Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 pt-2">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="goal-title" label="Goal" placeholder="e.g. Ship my portfolio site" value={form.title} onChange={set("title")} error={errors.title} maxLength={120} />
        <Textarea id="goal-description" label="Description (optional)" rows={2} value={form.description} onChange={set("description")} maxLength={1000} />
        <div className="grid grid-cols-2 gap-3">
          <Input id="goal-start" label="Start" type="date" value={form.start_date} onChange={set("start_date")} />
          <Input id="goal-deadline" label="Deadline (optional)" type="date" value={form.deadline} onChange={set("deadline")} error={errors.deadline} />
        </div>
        {!editing && (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1.5 p-0 text-[13px] font-medium text-navy">Milestones</legend>
            {milestones.map((value, index) => (
              <div key={index} className="flex items-center gap-2">
                <Flag size={16} strokeWidth={1.7} className="flex-none text-coral" aria-hidden="true" />
                <input
                  aria-label={`Milestone ${index + 1}`}
                  placeholder={index === 0 ? "e.g. Design the site" : "Another milestone"}
                  value={value}
                  maxLength={120}
                  onChange={(event) => setMilestone(index, event.target.value)}
                  className="h-10 w-full rounded-field border border-field bg-white px-2.5 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
                />
                {milestones.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove milestone ${index + 1}`}
                    onClick={() => setMilestones((current) => current.filter((_, i) => i !== index))}
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-field text-ink-3 hover:bg-hover"
                  >
                    <X size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            {milestones.length < 20 && (
              <button
                type="button"
                onClick={() => setMilestones((current) => [...current, ""])}
                className="h-8 self-start rounded-field px-2 text-xs font-semibold text-coral hover:bg-hover"
              >
                + Add milestone
              </button>
            )}
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}
