import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckSquare, MessageSquarePlus, NotebookPen, Repeat, Route } from "lucide-react";
import CreatePostDialog from "../../features/community/CreatePostDialog";
import CreateHabitDialog from "../../features/habits/CreateHabitDialog";
import { listJourneys } from "../../features/habits/habitService";
import JournalLineDialog from "../../features/journal/JournalLineDialog";
import CreateTaskDialog from "../../features/tasks/CreateTaskDialog";
import { Dialog, useToast } from "../ui";

/**
 * The "Create" button (top bar on desktop, coral square on phone) opens this
 * menu. Pages that show created things read `version` and reload when it changes.
 */
const CreateContext = createContext(null);

export function useCreate() {
  const context = useContext(CreateContext);
  if (!context) throw new Error("useCreate must be used inside <CreateProvider>");
  return context;
}

const OPTIONS = [
  { kind: "journey", label: "Journey", hint: "Who you want to become, with stops along the way", icon: Route, to: "/journeys/new" },
  { kind: "habit", label: "Habit", hint: "Something you'll do regularly", icon: Repeat },
  { kind: "task", label: "Task", hint: "A one-off step, with a due date", icon: CheckSquare },
  { kind: "journal", label: "Journal line", hint: "One private line about today", icon: NotebookPen },
  { kind: "post", label: "Community post", hint: "Share progress, a lesson or a question", icon: MessageSquarePlus },
];

export function CreateProvider({ children }) {
  const toast = useToast();
  const [open, setOpen] = useState(null); // null | "menu" | "habit" | "task" | "journal"
  const [journeys, setJourneys] = useState([]);
  const [journalInitial, setJournalInitial] = useState("");
  const [taskDefaults, setTaskDefaults] = useState({});
  const [version, setVersion] = useState(0);

  const openCreate = useCallback((kind = "menu", options = {}) => {
    if (kind === "habit" || kind === "task") {
      listJourneys().then(setJourneys).catch(() => setJourneys([]));
    }
    setJournalInitial(options.body ?? "");
    setTaskDefaults({ journey_id: options.journey_id ?? "", goal_id: options.goal_id ?? "" });
    setOpen(kind);
  }, []);

  const close = useCallback(() => setOpen(null), []);

  const created = useCallback(
    (message) => {
      setOpen(null);
      setVersion((current) => current + 1);
      toast.show(message);
    },
    [toast]
  );

  const value = useMemo(() => ({ openCreate, version }), [openCreate, version]);

  return (
    <CreateContext.Provider value={value}>
      {children}

      <Dialog open={open === "menu"} onClose={close} title="Create" size="sm">
        <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-1">
          {OPTIONS.map(({ kind, label, hint, icon: Icon, to }) => {
            const content = (
              <>
                <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-blush text-coral">
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <span className="flex flex-col text-left">
                  <span className="text-[15px] font-bold text-navy">{label}</span>
                  <span className="text-meta text-ink-3">{hint}</span>
                </span>
              </>
            );
            const classes = "flex w-full items-center gap-3 rounded-row p-2.5 no-underline hover:bg-hover";
            return (
              <li key={kind}>
                {to ? (
                  <Link to={to} onClick={close} className={classes}>
                    {content}
                  </Link>
                ) : (
                  <button type="button" onClick={() => openCreate(kind)} className={classes}>
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Dialog>

      <CreateHabitDialog open={open === "habit"} onClose={close} journeys={journeys} onCreated={() => created("Habit added. It's on your Today list.")} />
      <CreateTaskDialog open={open === "task"} onClose={close} journeys={journeys} defaults={taskDefaults} onCreated={() => created("Task saved.")} />
      <CreatePostDialog open={open === "post"} onClose={close} onPosted={() => (setOpen(null), setVersion((current) => current + 1))} />
      <JournalLineDialog open={open === "journal"} onClose={close} initial={journalInitial} onSaved={() => created("Saved to your journal.")} />
    </CreateContext.Provider>
  );
}
