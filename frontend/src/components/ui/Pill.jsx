import { CheckCircle2, Circle, Clock, Globe, Lock, AlertCircle, Loader } from "lucide-react";

const STATUS = {
  active: { label: "Active", icon: Circle, classes: "bg-coral-tint text-coral" },
  "in-progress": { label: "In progress", icon: Loader, classes: "bg-progress-tint text-progress" },
  "not-started": { label: "Not started", icon: Clock, classes: "bg-sand text-ink-2" },
  completed: { label: "Completed", icon: CheckCircle2, classes: "bg-coral-tint text-coral" },
  overdue: { label: "Overdue", icon: AlertCircle, classes: "bg-danger-tint text-danger" },
};

/** Status pill: always an icon plus words, never colour alone. */
export function StatusPill({ status = "active", children, className = "" }) {
  const config = STATUS[status] ?? STATUS.active;
  const Icon = config.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-[7px] py-0.5 text-[11px] font-semibold ${config.classes} ${className}`}
    >
      <Icon size={11} strokeWidth={2.2} aria-hidden="true" />
      {children ?? config.label}
    </span>
  );
}

/** Visibility label: globe + "Public" or lock + "Only you". */
export function VisibilityPill({ visibility = "private", label, className = "" }) {
  const isPublic = visibility === "public";
  const Icon = isPublic ? Globe : Lock;
  return (
    <span className={`inline-flex items-center gap-1 text-xs text-ink-3 ${className}`}>
      <Icon size={13} strokeWidth={1.7} aria-hidden="true" />
      {label ?? (isPublic ? "Public" : "Only you")}
    </span>
  );
}

/** Small neutral tag, e.g. "#lessons". */
export function Tag({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center rounded-lg bg-sand px-[7px] py-px text-xs text-ink-2 ${className}`}>
      {children}
    </span>
  );
}

/** Selectable chip (filters, choices). */
export function Chip({ selected = false, className = "", children, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`min-h-8 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${
        selected ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2 hover:bg-hover"
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
