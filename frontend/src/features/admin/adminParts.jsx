import { Lock } from "lucide-react";

export const CARD = "rounded-[22px] bg-white shadow-[0_10px_30px_rgba(20,33,61,.05)]";
export const H2 = "m-0 font-display text-[22px] font-extrabold tracking-[-0.02em] text-navy";

/** Colours for each engagement state (AdminOverview.html / AdminUsers.html). */
export const STATE_STYLE = {
  new: { chip: "bg-[#E3EAF8] text-[#24396F]", dot: "bg-[#24396F]", bar: "#DCE6F5" },
  onboarding_incomplete: { chip: "bg-[#FDF0D5] text-[#6E4210]", dot: "bg-[#B7791F]", bar: "#FBEBC8" },
  active: { chip: "bg-[#E3F0E6] text-[#17573D]", dot: "bg-[#2E7D58]", bar: "#DCEEE1" },
  consistent: { chip: "bg-[#FBDCCB] text-[#8A2F0A]", dot: "bg-[#8A2F0A]", bar: "#14213D" },
  needs_engagement: { chip: "bg-[#FBE3D3] text-[#9A3412]", dot: "bg-[#C2410C]", bar: "#FBD9C6" },
  inactive: { chip: "bg-[#EFE8E1] text-[#4A4656]", dot: "bg-[#6B6776]", bar: "#4A4656" },
  returning: { chip: "bg-[#EEE6F7] text-[#4B2A86]", dot: "bg-[#5B3A9C]", bar: "#E9E1F7" },
};

export const STATE_LABELS = {
  new: "Newly registered",
  onboarding_incomplete: "Onboarding incomplete",
  active: "Active",
  consistent: "Consistently active",
  needs_engagement: "Needs engagement",
  inactive: "Inactive",
  returning: "Returning",
};

export function StateChip({ state, small = false }) {
  if (!state) return <span className="text-xs text-ink-3">Not worked out yet</span>;
  const style = STATE_STYLE[state];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold ${small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"} ${style.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {STATE_LABELS[state]}
    </span>
  );
}

export function PageHeader({ title, intro, actions = null, crumb = null }) {
  return (
    <header className="mb-5 flex flex-col gap-3 md:mb-6 md:flex-row md:items-start md:justify-between">
      <div className="flex flex-col gap-1">
        {crumb}
        <h1 className="m-0 hidden font-display text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-navy md:block">{title}</h1>
        <h1 className="sr-only md:hidden">{title}</h1>
        {intro && <p className="m-0 max-w-[700px] text-sm text-ink-2 md:text-[15px]">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function PrivacyNote({ className = "" }) {
  return (
    <p className={`m-0 flex gap-3 rounded-[18px] border border-dashed border-[#E6D9CC] px-4 py-3.5 text-meta text-ink-2 ${className}`}>
      <Lock size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
      <span>
        Admins see activity counts and dates only. Journal entries, private vision boards, private journeys and conversations are never shown here, and no
        admin role can unlock them.
      </span>
    </p>
  );
}

const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
export const shortDate = (value) => (value ? SHORT.format(new Date(value)) : "—");

/** A number card (AdminOverview.html). */
export function Stat({ label, value, children, phone = true }) {
  return (
    <div className={`${CARD} ${phone ? "flex" : "hidden md:flex"} flex-col gap-1.5 p-4 md:p-5`}>
      <span className="text-meta text-ink-2">{label}</span>
      <span className="font-display text-[26px] font-extrabold leading-none tracking-[-0.02em] text-navy md:text-[30px]">{value}</span>
      <span className="text-xs">{children}</span>
    </div>
  );
}

/** A filter pill with a count (AdminUsers.html). */
export function Pill({ on, onClick, label, count }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-bold ${on ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:bg-hover"}`}
    >
      {label}
      {count !== undefined && <span className={on ? "text-white/75" : "text-ink-2"}>{count.toLocaleString()}</span>}
    </button>
  );
}

/**
 * Where a member got to (Step 51): the furthest step from signing up to a
 * first milestone, six small segments, and a dot when active this week.
 */
export function StageChip({ stage }) {
  if (!stage) return null;
  return (
    <span className="inline-flex flex-col gap-1">
      <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-navy">
        {stage.label}
        {stage.active && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6B4F]" title="Active this week">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2F6B4F]" aria-hidden="true" />
            <span className="sr-only">,</span> this week
          </span>
        )}
      </span>
      <span className="flex gap-0.5" aria-label={`Step ${stage.number} of ${stage.of}`} role="img">
        {Array.from({ length: stage.of }, (_, i) => (
          <span key={i} className={`h-1.5 w-4 rounded-full ${i < stage.number ? "bg-coral" : "bg-[#F0E3D6]"}`} />
        ))}
      </span>
    </span>
  );
}
