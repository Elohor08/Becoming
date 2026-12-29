import { ChevronDown } from "lucide-react";
import { Button } from "../../../components/ui";
import { CARD } from "../CommunityLayout";

export { CARD };

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
export const shortDay = (value) => DAY.format(new Date(value));
export const n = (v) => (v ?? 0).toLocaleString();

/** A number tile (CommOverview.html): label, big number, and a small line. */
export function Tile({ label, value, up = null, unit = "", note = null, className = "" }) {
  const change = up !== null && up !== 0;
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 p-4 md:p-5 ${CARD} ${className}`}>
      <span className="text-[13px] text-ink-2">{label}</span>
      <span className="font-display text-[26px] font-bold leading-none tracking-[-0.02em] text-navy tabular md:text-[30px]">{value}</span>
      {(change || note) && (
        <span className="text-xs text-ink-2">
          {change && (
            <b className={`mr-1 font-semibold ${up > 0 ? "text-[#1F7A4D]" : "text-danger"}`}>
              {up > 0 ? "▲" : "▼"} {Math.abs(up)}
              {unit}
            </b>
          )}
          {note}
        </span>
      )}
    </div>
  );
}

/** "Section title" with an optional link or button on the right. */
export function CardHead({ title, intro, action }) {
  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[22px]">{title}</h2>
        {intro && <p className="m-0 text-[13px] text-ink-2">{intro}</p>}
      </div>
      {action}
    </div>
  );
}

const ROLE_CHIPS = {
  owner: ["Community admin", "bg-[#FBE3D6] text-[#9A3A19]"],
  admin: ["Community admin", "bg-[#FBE3D6] text-[#9A3A19]"],
  moderator: ["Moderator", "bg-[#ECE6FA] text-[#4E3A91]"],
  team: ["Becoming team", "bg-navy text-white"],
};

export function RoleChip({ role }) {
  const [label, tone] = ROLE_CHIPS[role] ?? ROLE_CHIPS.moderator;
  return <span className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{label}</span>;
}

/** A pill-shaped select, as in the design's filter row. */
export function PillSelect({ label, value, onChange, icon = null, children, className = "" }) {
  return (
    <label className={`relative inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white pl-3.5 pr-9 text-[13px] font-semibold text-navy ${className}`}>
      {icon}
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="appearance-none bg-transparent font-semibold text-navy outline-none">
        {children}
      </select>
      <ChevronDown size={15} strokeWidth={1.8} className="pointer-events-none absolute right-3" aria-hidden="true" />
    </label>
  );
}

/** Access states (RoleExperiences.html): no access, role ended, suspended. */
export function AccessCard({ icon: Icon, tone, title, children, action, to, variant = "primary" }) {
  return (
    <div className={`mx-4 my-6 flex flex-col items-center gap-3 px-6 py-8 text-center md:mx-auto md:my-12 md:max-w-[480px] ${CARD}`}>
      <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${tone}`} aria-hidden="true">
        <Icon size={22} strokeWidth={1.8} />
      </span>
      <h1 className="m-0 font-display text-2xl font-bold tracking-[-0.02em] text-navy">{title}</h1>
      <p className="m-0 max-w-[380px] text-sm leading-relaxed text-ink-2">{children}</p>
      <Button to={to} variant={variant} className="mt-1">
        {action}
      </Button>
    </div>
  );
}
