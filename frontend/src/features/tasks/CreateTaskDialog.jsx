import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Dialog, Input, Select } from "../../components/ui";
import { localToday } from "../../lib/dates";
import { getJourney } from "../journeys/journeyService";
import { createTask, updateTask } from "./taskService";

/**
 * design/screens/06-habits-tasks-journal/CreateTask.html and CreateTaskM.html.
 * "Goal (optional)" lists the goals of the chosen journey. Pass `task` to edit one.
 */
const EMPTY = { title: "", description: "", due_date: "", journey_id: "", goal_id: "" };

export default function CreateTaskDialog({ open, onClose, onCreated, journeys = [], defaults = {}, task = null, onDelete = null }) {
  const [form, setForm] = useState(EMPTY);
  const [goals, setGoals] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(
        task
          ? {
              title: task.title,
              description: task.description || "",
              due_date: task.due_date || "",
              journey_id: task.journey_id || "",
              goal_id: task.goal_id || "",
            }
          : { ...EMPTY, due_date: localToday(), journey_id: defaults.journey_id || "", goal_id: defaults.goal_id || "" },
      );
      setErrors({});
    }
    // Defaults are read once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !form.journey_id) {
      setGoals([]);
      return undefined;
    }
    let current = true;
    getJourney(form.journey_id)
      .then((journey) => current && setGoals(journey.goals.filter((goal) => goal.status !== "completed" || goal.id === form.goal_id)))
      .catch(() => current && setGoals([]));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.journey_id]);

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
      const body = {
        title: form.title,
        description: form.description || null,
        due_date: form.due_date || null,
        journey_id: form.journey_id || null,
        goal_id: form.goal_id || null,
      };
      const saved = task ? await updateTask(task.id, body) : await createTask(body);
      onCreated?.(saved);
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
      title={task ? "Edit task" : "New task"}
      footer={
        <>
          {task && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(task)}
              className="mr-auto hidden h-10 px-1 text-sm font-semibold text-danger hover:underline md:block"
            >
              Delete task
            </button>
          )}
          {task && onDelete && (
            <Button variant="secondary" size="sm" onClick={() => onDelete(task)} aria-label="Delete task" className="!h-11 !px-3 !text-danger md:hidden">
              <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
            </Button>
          )}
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
          <Select
            id="task-journey"
            label="Journey"
            value={form.journey_id}
            onChange={(event) => setForm((current) => ({ ...current, journey_id: event.target.value, goal_id: "" }))}
          >
            <option value="">None</option>
            {journeys.map((journey) => (
              <option key={journey.id} value={journey.id}>
                {journey.title}
              </option>
            ))}
          </Select>
        </div>
        {goals.length > 0 && (
          <Select id="task-goal" label="Goal (optional)" value={form.goal_id} onChange={set("goal_id")}>
            <option value="">None</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        )}
      </form>
    </Dialog>
  );
}
