import { useEffect, useState } from "react";
import { Button, Dialog, Input } from "../../components/ui";
import { createMilestone, deleteMilestone, updateMilestone } from "./goalService";

/**
 * Add one milestone to a goal ("Add milestone" on GoalDetails.html), or edit
 * one when `milestone` is given: its name, note and due date (Step 49).
 */
export default function AddMilestoneDialog({ open, onClose, onSaved, onDeleted, goal, milestone }) {
  const editing = Boolean(milestone);
  const [confirming, setConfirming] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", due_date: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        title: milestone?.title ?? "",
        description: milestone?.description ?? "",
        due_date: milestone?.due_date ?? "",
      });
      setErrors({});
      setConfirming(false);
    }
  }, [open, milestone]);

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
      const fields = { title: form.title, description: form.description || null, due_date: form.due_date || null };
      const saved = editing ? await updateMilestone(milestone.id, fields) : await createMilestone({ goal_id: goal.id, ...fields });
      onSaved?.(saved);
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    try {
      await deleteMilestone(milestone.id);
      onDeleted?.();
    } catch (error) {
      setErrors({ form: error.message });
      setConfirming(false);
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
      title={editing ? "Edit milestone" : "Add milestone"}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="add-milestone" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : editing ? "Save" : "Add milestone"}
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
        {editing &&
          (confirming ? (
            <div role="group" aria-label="Delete this milestone?" className="flex flex-wrap items-center gap-2 rounded-field bg-[#FDECEA] px-3 py-2">
              <span className="flex-1 text-sm text-danger">Delete this milestone{milestone.done ? " and its evidence" : ""}?</span>
              <Button variant="secondary" size="sm" onClick={() => setConfirming(false)} className="!h-9">
                Keep it
              </Button>
              <Button variant="danger" size="sm" onClick={remove} disabled={saving} className="!h-9">
                Delete
              </Button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="self-start rounded-full px-1 py-1 text-sm font-semibold text-danger hover:underline">
              Delete milestone
            </button>
          ))}
      </form>
    </Dialog>
  );
}
