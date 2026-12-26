import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useCreate } from "../../components/layout/CreateMenu";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, EmptyState, Skeleton, useToast } from "../../components/ui";
import { dayDate, daysFrom, localToday, parseDay, shortDate } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import { categoryColour } from "../habits/habitLook";
import { shortJourney } from "../journeys/journeyLabels";
import CreateTaskDialog from "./CreateTaskDialog";
import { createTask, deleteTask, listJourneys, listTasks, setTaskDone } from "./taskService";

/**
 * design/screens/06-habits-tasks-journal/Tasks.html and TasksM.html.
 * Pending shows open tasks, plus the ones finished today (crossed out) so a tick can be undone.
 */
const DATE_FILTERS = [
  { key: "all", label: "All dates" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "overdue", label: "Overdue" },
];

/** Days from today to this Sunday (0 on a Sunday). */
function daysToSunday(today) {
  return (7 - parseDay(today).getDay()) % 7;
}

function groupOf(task, today) {
  if (!task.due_date) return "none";
  const days = daysFrom(task.due_date, today);
  if (days < 0) return task.done ? "today" : "overdue";
  if (days === 0) return "today";
  if (days <= daysToSunday(today)) return "week";
  return "later";
}

const PENDING_GROUPS = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "none", label: "No date" },
];

function doneGroupOf(task, today) {
  const days = task.done_on ? daysFrom(task.done_on, today) : -999;
  if (days === 0) return "today";
  if (days >= -6) return "week";
  return "earlier";
}

const DONE_GROUPS = [
  { key: "today", label: "Done today" },
  { key: "week", label: "Last 7 days" },
  { key: "earlier", label: "Earlier" },
];


function TaskCheck({ task, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(task)}
      aria-label={task.done ? `Mark not done: ${task.title}` : `Mark done: ${task.title}`}
      aria-pressed={task.done}
      className="flex h-7 w-7 flex-none items-center justify-center rounded-full"
    >
      {task.done ? (
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-coral text-white">
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        </span>
      ) : (
        <span className="h-[18px] w-[18px] rounded-full border-[1.5px] border-[#C9BBAE] bg-white" />
      )}
    </button>
  );
}

function DueText({ task, today, desktop }) {
  if (task.done && task.done_on && !task.due_date) return null;
  if (!task.due_date) return null;
  const days = daysFrom(task.due_date, today);
  const label = days === 0 ? "Today" : desktop ? dayDate(task.due_date) : shortDate(task.due_date);
  const tone = task.done ? "font-normal text-ink-3" : days < 0 ? "font-semibold text-danger" : days === 0 ? "font-semibold text-[#9A3412]" : "font-normal text-ink-3";
  return <span className={`flex-none text-xs ${tone}`}>{label}</span>;
}

function RowMenu({ task, onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === "keydown" ? event.key === "Escape" : !ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const item = "flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-sm hover:bg-hover";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Task options: ${task.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-8 items-center justify-center rounded-row text-ink-3 hover:bg-hover"
      >
        <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-20 w-40 rounded-row border border-edge bg-white p-1 shadow-[0_12px_32px_rgba(20,33,61,.12)]">
          <button type="button" role="menuitem" className={`${item} text-navy`} onClick={() => (setOpen(false), onEdit(task))}>
            <Pencil size={15} strokeWidth={1.8} aria-hidden="true" />
            Edit
          </button>
          <button type="button" role="menuitem" className={`${item} text-danger`} onClick={() => (setOpen(false), onDelete(task))}>
            <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function TaskRow({ task, today, desktop, colourOf, onToggle, onEdit, onDelete }) {
  const journey = task.journey_title ? (
    <span className={`inline-flex items-center gap-[5px] ${desktop ? "rounded-[8px] bg-sand px-[7px] py-px text-ink-2" : ""}`}>
      <span className="inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: colourOf(task.journey_id) }} />
      {shortJourney(task.journey_title)}
    </span>
  ) : null;
  const meta = journey || (desktop && task.goal_title);
  return (
    <div className={desktop ? "border-t border-divider px-3 py-1.5" : "border-t border-divider py-3"}>
      <div className={`flex gap-3 ${desktop ? "items-center" : "items-start"}`}>
        <span className={desktop ? "" : "-mt-1"}>
          <TaskCheck task={task} onToggle={onToggle} />
        </span>
        <button
          type="button"
          onClick={() => onEdit(task)}
          className="flex min-w-0 flex-1 flex-col gap-[3px] bg-transparent p-0 text-left"
          aria-label={`Edit task: ${task.title}`}
        >
          <span className={`text-sm ${task.done ? "text-ink-3 line-through" : "font-medium text-navy"}`}>{task.title}</span>
          {meta && (
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
              {journey}
              {desktop && task.goal_title && <span>Goal: {task.goal_title}</span>}
            </span>
          )}
        </button>
        <DueText task={task} today={today} desktop={desktop} />
        {desktop && <RowMenu task={task} onEdit={onEdit} onDelete={onDelete} />}
      </div>
    </div>
  );
}

export default function TasksPage() {
  const desktop = useIsDesktop();
  const toast = useToast();
  const { openCreate, version } = useCreate();
  const [tasks, setTasks] = useState(null);
  const [journeys, setJourneys] = useState([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("pending");
  const [dateFilter, setDateFilter] = useState("all");
  const [journeyFilter, setJourneyFilter] = useState("");
  const [quick, setQuick] = useState("");
  const [adding, setAdding] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const today = localToday();

  const load = useCallback(async () => {
    try {
      const [taskList, journeyList] = await Promise.all([listTasks(), listJourneys()]);
      setTasks(taskList);
      setJourneys(journeyList);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  const colourOf = useMemo(() => {
    const byId = Object.fromEntries(journeys.map((j) => [j.id, j.category]));
    return (id) => categoryColour(byId[id]);
  }, [journeys]);

  const counts = useMemo(() => {
    const list = tasks || [];
    return { pending: list.filter((t) => !t.done).length, done: list.filter((t) => t.done).length };
  }, [tasks]);

  const groups = useMemo(() => {
    if (!tasks) return [];
    const words = query.trim().toLowerCase();
    let list = tasks.filter((t) => (status === "done" ? t.done : !t.done || t.done_on === today));
    if (journeyFilter) list = list.filter((t) => t.journey_id === journeyFilter);
    if (words) list = list.filter((t) => t.title.toLowerCase().includes(words));
    if (status === "done") {
      list = [...list].sort((a, b) => (b.done_on || "").localeCompare(a.done_on || ""));
      return DONE_GROUPS.map((g) => ({ ...g, tasks: list.filter((t) => doneGroupOf(t, today) === g.key) })).filter((g) => g.tasks.length);
    }
    if (dateFilter !== "all") list = list.filter((t) => groupOf(t, today) === dateFilter);
    list = [...list].sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999") || a.done - b.done);
    return PENDING_GROUPS.map((g) => ({ ...g, tasks: list.filter((t) => groupOf(t, today) === g.key) })).filter((g) => g.tasks.length);
  }, [tasks, status, dateFilter, journeyFilter, query, today]);

  async function toggle(task) {
    const done = !task.done;
    setTasks((list) => list.map((t) => (t.id === task.id ? { ...t, done, done_on: done ? today : null } : t)));
    try {
      await setTaskDone(task.id, done);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      load();
    }
  }

  async function quickAdd(event) {
    event.preventDefault();
    const title = quick.trim();
    if (title.length < 2 || adding) return;
    setAdding(true);
    try {
      await createTask({
        title,
        due_date: today,
        journey_id: journeyFilter || null,
      });
      setQuick("");
      if (status === "done") setStatus("pending");
      await load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setAdding(false);
    }
  }

  async function confirmDelete() {
    const task = removing;
    setRemoving(null);
    setTasks((list) => list.filter((t) => t.id !== task.id));
    try {
      await deleteTask(task.id);
      toast.show("Task deleted.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      load();
    }
  }

  const chip = (active) =>
    `min-h-8 whitespace-nowrap rounded-full border px-3 text-xs font-medium ${
      active ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2 hover:bg-hover"
    }`;

  const quickForm = (
    <form onSubmit={quickAdd} className="flex items-center gap-2.5">
      <Plus size={18} strokeWidth={1.8} className="flex-none text-ink-3" aria-hidden="true" />
      <input
        type="text"
        value={quick}
        onChange={(event) => setQuick(event.target.value)}
        placeholder={desktop ? "Add a task, e.g. Review this month's spending" : "Add a task"}
        aria-label="New task"
        maxLength={120}
        disabled={adding}
        className="h-10 flex-1 border-0 bg-transparent text-[15px] text-navy outline-none placeholder:text-ink-3 md:text-sm"
      />
      {quick.trim().length >= 2 && (
        <Button type="submit" size="sm" disabled={adding} className="!h-8">
          Add
        </Button>
      )}
    </form>
  );

  const rowProps = { today, desktop, colourOf, onToggle: toggle, onEdit: setEditing, onDelete: setRemoving };
  const filtered = status === "pending" && (dateFilter !== "all" || journeyFilter || query);

  const empty =
    tasks && groups.length === 0 ? (
      filtered ? (
        <p className="m-0 px-4 py-6 text-center text-sm text-ink-3">No tasks match these filters.</p>
      ) : status === "done" ? (
        <p className="m-0 px-4 py-6 text-center text-sm text-ink-3">Nothing finished yet. Ticked tasks land here.</p>
      ) : (
        <EmptyState title="Nothing to do" description="Add a task above, or link one to a journey so it shows up on Today." />
      )
    ) : null;

  const loading = !tasks && !error && (
    <div className="flex flex-col gap-2 p-4">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );

  const dialogs = (
    <>
      <CreateTaskDialog
        open={Boolean(editing)}
        task={editing}
        journeys={journeys}
        onClose={() => setEditing(null)}
        onDelete={(task) => (setEditing(null), setRemoving(task))}
        onCreated={() => {
          setEditing(null);
          toast.show("Task saved.");
          load();
        }}
      />
      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        title="Delete this task?"
        description={removing ? `"${removing.title}" will be gone for good.` : ""}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRemoving(null)} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Keep it
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Delete task
            </Button>
          </>
        }
      />
    </>
  );

  if (!desktop) {
    const phoneChips = [
      { key: "pending", label: `Pending ${counts.pending}`, active: status === "pending" && dateFilter === "all", go: () => (setStatus("pending"), setDateFilter("all")) },
      ...DATE_FILTERS.slice(1).map((f) => ({
        key: f.key,
        label: f.label,
        active: status === "pending" && dateFilter === f.key,
        go: () => (setStatus("pending"), setDateFilter(f.key)),
      })),
      { key: "done", label: "Completed", active: status === "done", go: () => setStatus("done") },
    ];
    return (
      <>
        <PhoneBackBar
          title="Tasks"
          fallback="/home"
          action={
            <button
              type="button"
              aria-label={searching ? "Close search" : "Search tasks"}
              onClick={() => (setSearching((v) => !v), setQuery(""))}
              className="flex h-11 w-11 items-center justify-center rounded-full text-ink-2 hover:bg-hover"
            >
              {searching ? <X size={20} strokeWidth={1.8} aria-hidden="true" /> : <Search size={20} strokeWidth={1.8} aria-hidden="true" />}
            </button>
          }
        />
        <div className="flex flex-col gap-2 pb-4 pt-2">
          {searching && (
            <div className="px-4">
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tasks"
                aria-label="Search tasks"
                className="h-11 w-full rounded-field border border-field bg-white px-3 text-[15px] text-navy outline-none focus:border-navy"
              />
            </div>
          )}
          <div className="flex gap-1.5 overflow-x-auto px-4 py-1" role="group" aria-label="Show">
            {phoneChips.map((c) => (
              <button key={c.key} type="button" aria-pressed={c.active} onClick={c.go} className={chip(c.active)}>
                {c.label}
              </button>
            ))}
          </div>
          <section className="border-y border-line bg-white px-4 py-1">{quickForm}</section>
          {error && (
            <p role="alert" className="mx-4 my-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          {loading}
          {empty && <div className="px-4">{empty}</div>}
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label} className="flex flex-col border-y border-line bg-white px-4 pt-3">
              <h2 className="m-0 pb-2 text-xs font-semibold text-ink-3">
                {g.label} · {g.tasks.length}
              </h2>
              <div>
                {g.tasks.map((task) => (
                  <TaskRow key={task.id} task={task} {...rowProps} />
                ))}
              </div>
            </section>
          ))}
        </div>
        {dialogs}
      </>
    );
  }

  return (
    <>
      <div className="mx-auto flex max-w-[960px] flex-col gap-3 px-6 pb-14 pt-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-meta text-ink-3">
          <Link to="/home" className="text-ink-3">
            Home
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Tasks
          </span>
        </nav>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3 py-1">
            <div>
              <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Tasks</h1>
              <p className="mb-0 mt-1 text-sm text-ink-2">One-off things to do, linked to your journeys and goals.</p>
            </div>
            <Button size="sm" onClick={() => openCreate("task")} className="!h-9">
              <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
              New task
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Status" className="inline-flex rounded-row bg-sand p-0.5">
              {[
                { key: "pending", label: `Pending ${counts.pending}` },
                { key: "done", label: `Completed ${counts.done}` },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={status === s.key}
                  onClick={() => setStatus(s.key)}
                  className={`h-[30px] rounded-[10px] px-3 text-xs font-semibold ${
                    status === s.key ? "bg-white text-navy shadow-[0_1px_2px_rgba(0,0,0,.08)]" : "text-ink-3"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {status === "pending" && (
              <div role="group" aria-label="Due" className="flex flex-wrap items-center gap-1.5">
                {DATE_FILTERS.map((f) => (
                  <button key={f.key} type="button" aria-pressed={dateFilter === f.key} onClick={() => setDateFilter(f.key)} className={chip(dateFilter === f.key)}>
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2 text-meta text-ink-3">
              Journey
              <select
                value={journeyFilter}
                onChange={(event) => setJourneyFilter(event.target.value)}
                className="h-9 max-w-[240px] rounded-field border border-field bg-white px-2.5 text-meta text-navy"
              >
                <option value="">All journeys</option>
                {journeys.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <section aria-label="Task list" className="overflow-hidden rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]">
            <div className="px-4 py-3">{quickForm}</div>
            {loading}
            {empty && <div className="border-t border-divider">{empty}</div>}
            {groups.map((g) => (
              <div key={g.key} role="group" aria-label={g.label}>
                <h2 className="m-0 border-t border-divider bg-cream px-4 pb-1.5 pt-3 text-xs font-semibold text-ink-3">
                  {g.label} · {g.tasks.length}
                </h2>
                {g.tasks.map((task) => (
                  <TaskRow key={task.id} task={task} {...rowProps} />
                ))}
              </div>
            ))}
          </section>
        </div>
      </div>
      {dialogs}
    </>
  );
}
