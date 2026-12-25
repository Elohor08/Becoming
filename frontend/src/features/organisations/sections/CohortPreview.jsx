import CompanionIcon from "../../../components/brand/CompanionIcon";
import Avatar from "../../../components/ui/Avatar";

// Illustrative sample cohort for the marketing page (not real data).
const STATS = [
  { label: "Active members", short: "Members", value: "42", note: "2 joined this week" },
  { label: "On track", short: "On track", value: "81%", note: "up 6% from last month", accent: "text-coral" },
  { label: "Milestones this week", short: "Milestones this week", value: "37", note: "across 3 journeys" },
  { label: "May need support", short: "May need support", value: "6", note: "no check-in for 14 days", accent: "text-[#9A3412]" },
];

const MILESTONES = [
  { label: "Finish React foundations", short: "React foundations", done: 38 },
  { label: "Ship first project", short: "First project shipped", done: 26 },
  { label: "Portfolio published", short: "Portfolio published", done: 17 },
  { label: "Interview ready", short: "Interview ready", done: 5, desktopOnly: true },
];
const TOTAL = 42;

const SUPPORT = [
  { name: "Femi Ade", note: "No check-in for 16 days", tone: "amber" },
  { name: "Zainab Bello", note: "Milestone overdue by 9 days", tone: "blue" },
  { name: "Kunle Oyelaran", note: "Habit consistency fell to 32%", tone: "rose" },
];

function Bar({ done, thin }) {
  const percent = Math.round((done / TOTAL) * 100);
  const shape = thin ? "h-1.5 rounded-[3px]" : "h-2 rounded-lg";
  return (
    <span role="img" aria-label={`${done} of ${TOTAL}, ${percent}% complete`} className={`block flex-1 bg-[#F3E7DB] ${shape}`}>
      <span className={`block bg-coral ${shape}`} style={{ width: `${percent}%` }} />
    </span>
  );
}

export default function CohortPreview() {
  return (
    <div role="figure" aria-label="Example cohort dashboard" className="rounded-2xl bg-sand p-3.5 md:rounded-dialog md:p-7">
      {/* Phone: compact card */}
      <div className="flex flex-col gap-3 rounded-dialog border border-edge bg-white p-4 shadow-card md:hidden">
        <span className="text-[15px] font-semibold">Lagos Tech Fellowship · Cohort 4</span>
        <div className="grid grid-cols-2 gap-2">
          {STATS.map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-cream p-2.5">
              <span className="text-[11px] text-ink-3">{stat.short}</span>
              <div className="tabular text-[22px] font-bold">{stat.value}</div>
            </div>
          ))}
        </div>
        {MILESTONES.filter((m) => !m.desktopOnly).map((m) => (
          <div key={m.label} className="flex flex-col gap-1 text-[13px]">
            <span className="flex justify-between">
              <span>{m.short}</span>
              <span className="tabular text-ink-3">
                {m.done}/{TOTAL}
              </span>
            </span>
            <Bar done={m.done} thin />
          </div>
        ))}
      </div>

      {/* Desktop: full dashboard */}
      <div className="hidden overflow-hidden rounded-[14px] border border-edge bg-white shadow-[0_24px_60px_rgba(25,25,25,.10)] md:block">
        <div className="flex flex-wrap items-center gap-4 border-b border-divider px-5 py-3.5">
          <span className="text-meta text-ink-3">Organisation</span>
          <span className="text-base font-semibold">Lagos Tech Fellowship</span>
          <span className="ml-auto flex gap-1.5" aria-hidden="true">
            {["Cohort 4", "Cohort 3", "All"].map((label, index) => (
              <span
                key={label}
                className={`inline-flex min-h-8 items-center rounded-2xl border px-3 text-xs font-medium ${
                  index === 0 ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2"
                }`}
              >
                {label}
              </span>
            ))}
          </span>
        </div>
        <div className="flex flex-wrap">
          <div className="flex flex-[3_1_520px] flex-col gap-4 border-r border-divider p-5">
            <div className="grid grid-cols-4 gap-2.5">
              {STATS.map((stat) => (
                <div key={stat.label} className="rounded-row bg-cream p-3">
                  <span className="text-xs text-ink-3">{stat.label}</span>
                  <div className="tabular text-[26px] font-bold">{stat.value}</div>
                  <span className={`text-[11px] ${stat.accent ?? "text-ink-3"}`}>{stat.note}</span>
                </div>
              ))}
            </div>
            <span className="text-sm font-semibold">Programme milestones</span>
            {MILESTONES.map((m) => (
              <div key={m.label} className="flex items-center gap-3 text-[13px]">
                <span className="w-[220px]">{m.label}</span>
                <Bar done={m.done} />
                <span className="tabular w-[90px] text-right text-ink-3">
                  {m.done} of {TOTAL}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-[2_1_320px] flex-col gap-3 p-5">
            <span className="text-sm font-semibold">May need support</span>
            {SUPPORT.map((person) => (
              <div key={person.name} className="flex items-center gap-2.5 border-t border-divider py-2">
                <Avatar name={person.name} size="sm" tone={person.tone} className="!h-8 !w-8 !text-[11px]" />
                <span className="flex flex-1 flex-col">
                  <span className="text-[13px] font-semibold">{person.name}</span>
                  <span className="text-xs text-ink-3">{person.note}</span>
                </span>
                <span className="inline-flex h-8 items-center rounded-full border border-field px-3 text-[13px] font-semibold" aria-hidden="true">
                  Check in
                </span>
              </div>
            ))}
            <div className="mt-1.5 flex flex-col gap-1.5 rounded-row border-[1.5px] border-dashed border-[#C9B8EC] bg-ai-wash p-3">
              <span className="inline-flex items-center gap-[5px] self-start rounded-lg bg-ai-tint px-[7px] py-0.5 text-[11px] font-semibold text-ai">
                <CompanionIcon size={12} />
                Cohort insight
              </span>
              <span className="text-[13px] leading-normal">
                Members who joined a Saturday check-in were twice as likely to reach “Ship first project”.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
