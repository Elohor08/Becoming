import { useEffect, useState } from "react";
import { Button, Dialog, Input } from "../../components/ui";
import { createMilestone } from "./goalService";

/** Add one milestone to a goal ("Add milestone" on GoalDetails.html). */
export default function AddMilestoneDialog({ open, onClose, onSaved, goal }) {
  const [form, setForm] = useState({ title: "", description: "", due_date: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ title: "", description: "", due_date: "" });
      setErrors({});
    }
  }, [open]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.title.trim().length < 2) {
      setErrors({ title: "Give your milestone a name." });
      document.getElementById("new-milestone-title")?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = await createMilestone({
        goal_id: goal.id,
        title: form.title,
        description: form.description || null,
        due_date: form.due_date || null,
      });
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
      size="sm"
      eyebrow={goal ? `Goal: ${goal.title}` : undefined}
      title="Add milestone"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="add-milestone" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : "Add milestone"}
          </Button>
        </>
      }
    >
      <form id="add-milestone" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 pt-2">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="new-milestone-title" label="Milestone" placeholder="e.g. Publish my site" value={form.title} onChange={set("title")} error={errors.title} maxLength={120} />
        <Input id="new-milestone-description" label="Note (optional)" value={form.description} onChange={set("description")} maxLength={500} />
        <Input id="new-milestone-due" label="Due date (optional)" type="date" value={form.due_date} onChange={set("due_date")} />
      </form>
    </Dialog>
  );
}
