import { useEffect, useState } from "react";
import { Button, Dialog, Input, Select } from "../../components/ui";
import { localToday } from "../../lib/dates";
import { createTask } from "./taskService";

/**
 * design/screens/06-habits-tasks-journal/CreateTask.html and CreateTaskM.html.
 * "Goal (optional)" joins when goals exist (Journeys step).
 */
const EMPTY = { title: "", description: "", due_date: "", journey_id: "" };

export default function CreateTaskDialog({ open, onClose, onCreated, journeys = [] }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ ...EMPTY, due_date: localToday() });
      setErrors({});
    }
  }, [open]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.title.trim().length < 2) {
      setErrors({ title: "Give your task a name." });
      document.getElementById("task-title")?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const task = await createTask({
        title: form.title,
        description: form.description || null,
        due_date: form.due_date || null,
        journey_id: form.journey_id || null,
      });
      onCreated?.(task);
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
      title="New task"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="create-task" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : "Save task"}
          </Button>
        </>
      }
    >
      <form id="create-task" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 pt-2">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="task-title" label="Task" placeholder="e.g. Finish the navbar" value={form.title} onChange={set("title")} error={errors.title} maxLength={120} />
        <Input id="task-description" label="Description (optional)" value={form.description} onChange={set("description")} maxLength={500} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input
            id="task-due"
            label="Due date"
            type="date"
            value={form.due_date}
            onChange={set("due_date")}
            hint={form.due_date ? undefined : "Tasks without a date won't show on Today."}
          />
          <Select id="task-journey" label="Journey" value={form.journey_id} onChange={set("journey_id")}>
            <option value="">None</option>
            {journeys.map((journey) => (
              <option key={journey.id} value={journey.id}>
                {journey.title}
              </option>
            ))}
          </Select>
        </div>
      </form>
    </Dialog>
  );
}
