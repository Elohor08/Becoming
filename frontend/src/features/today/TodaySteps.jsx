import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button, Skeleton, SkeletonGroup } from "../../components/ui";

/** Tile colours from Main.html: a soft square with a dot, by category. */
const TONES = {
  coral: ["bg-[#FBE3D3]", "bg-coral"],
  green: ["bg-[#E3F0E6]", "bg-[#8FB996]"],
  blue: ["bg-[#DCEAF7]", "bg-[#5B8DEF]"],
  amber: ["bg-[#FDF0D5]", "bg-amber"],
  rose: ["bg-[#F3E2EE]", "bg-[#B0578A]"],
};

const CATEGORY_TONE = {
  career: "coral",
  education: "blue",
  health: "green",
  finance: "amber",
  personal: "green",
  spiritual: "rose",
  relationships: "rose",
  lifestyle: "blue",
  creativity: "amber",
  leadership: "coral",
};

function toneFor(step) {
  if (step.kind === "journal") return TONES.rose;
  if (step.kind === "task") return TONES.blue;
  return TONES[CATEGORY_TONE[step.category]] ?? TONES.coral;
}

function StepRow({ step, busy, onToggle }) {
  const [tile, dot] = toneFor(step);
  const label = step.done ? `Done: ${step.title}. Select to undo` : `Mark done: ${step.title}`;
  const journalLabel = step.done ? `Edit today's journal line` : `Write one line about today`;

  return (
    <li className="flex items-center gap-3.5 rounded-[18px] bg-white px-4 py-3.5 shadow-[0_4px_14px_rgba(20,33,61,.05)]">
      <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-[14px] ${tile}`} aria-hidden="true">
        <span className={`h-4 w-4 rounded-full ${dot}`} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`text-base font-bold ${step.done ? "text-[#8E8A96] line-through" : "text-navy"}`}>{step.title}</span>
        <span className="truncate text-meta text-ink-3">
          {step.kind === "journal" && step.body ? `“${step.body}”` : step.subtitle}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onToggle(step)}
        disabled={busy}
        aria-label={step.kind === "journal" ? journalLabel : label}
        aria-pressed={step.kind === "journal" ? undefined : step.done}
        className="-m-1 flex h-11 w-11 flex-none items-center justify-center rounded-full disabled:opacity-60"
      >
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
            step.done ? "bg-coral text-white" : "border-[2.5px] border-[#D9D2CA] bg-white hover:border-coral"
          }`}
        >
          {step.done && <Check size={16} strokeWidth={2.4} aria-hidden="true" />}
        </span>
      </button>
    </li>
  );
}

export function StepsSkeleton() {
  return (
    <SkeletonGroup label="Loading today's steps" className="flex flex-col gap-3">
      {[0, 1, 2].map((key) => (
        <div key={key} className="flex items-center gap-3.5 rounded-[18px] bg-white px-4 py-3.5">
          <Skeleton className="h-11 w-11" rounded="rounded-[14px]" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </span>
          <Skeleton className="h-9 w-9" rounded="rounded-full" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

export default function TodaySteps({ steps, busyId, onToggle, onAdd }) {
  const done = steps.filter((step) => step.done).length;
  const planned = steps.some((step) => step.kind !== "journal");

  return (
    <section aria-labelledby="steps-title" className="flex flex-col gap-3.5 md:gap-3">
      <div className="flex items-baseline justify-between">
        <h2 id="steps-title" className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-navy md:text-[28px]">
          Today's steps
        </h2>
        <span className="text-sm font-bold text-coral" aria-label={`${done} of ${steps.length} done`}>
          {done} of {steps.length}
        </span>
      </div>

      {!planned && (
        <div className="flex flex-col gap-3 rounded-[18px] border border-dashed border-line bg-white/60 p-4">
          <p className="m-0 text-[15px] text-ink-2">
            Nothing planned for today yet. Add a habit you want to build, or a task to get done.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onAdd("habit")}>
              Add a habit
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onAdd("task")}>
              Add a task
            </Button>
          </div>
        </div>
      )}

      <ul className="m-0 flex list-none flex-col gap-3.5 p-0 md:gap-3">
        {steps.map((step) => (
          <StepRow key={`${step.kind}-${step.id}`} step={step} busy={busyId === `${step.kind}-${step.id}`} onToggle={onToggle} />
        ))}
      </ul>
      <nav aria-label="All your steps" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-3">
        <Link to="/habits" className="font-semibold text-navy hover:text-coral">All habits</Link>
        <span aria-hidden="true">·</span>
        <Link to="/tasks" className="font-semibold text-navy hover:text-coral">All tasks</Link>
        <span aria-hidden="true">·</span>
        <Link to="/journal" className="font-semibold text-navy hover:text-coral">Journal</Link>
      </nav>
    </section>
  );
}
