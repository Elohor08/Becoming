import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, CalendarCheck, ChevronRight, Download, Flag, Flame, Lock, Paperclip, Route, SlidersHorizontal, Target, Trophy } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Checkbox, Dialog, EmptyState, LoadError, Select, Skeleton } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { longDate, monthLabel, shortDate } from "../../lib/dates";
import { downloadFile } from "../../lib/download";
import useIsDesktop from "../../lib/useIsDesktop";
import { EvidenceChips } from "../goals/Evidence";
import { getTimeline } from "./timelineService";
import CompanionIcon from "../../components/brand/CompanionIcon";
import MonthSummary from "../ai/MonthSummary";

/**
 * design/screens/07-timeline-profile-settings/Timeline.html, TimelineM.html,
 * TimelineDetail.html and TimelineDetailM.html. Milestone evidence opens from
 * the detail view. Public updates come with Community.
 */
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";

const TYPES = {
  milestone: { label: "Milestone", icon: Flag, dot: "bg-progress-tint text-progress", link: "Open milestone" },
  goal_completed: { label: "Goal completed", icon: Target, dot: "bg-coral-tint text-coral", link: "Open goal" },
  habit_streak: { label: "Habit streak", icon: Flame, dot: "bg-[#FBEDE6] text-[#C2410C]", link: "Open habit" },
  journey_started: { label: "Journey started", icon: Route, dot: "bg-sand text-ink-2", link: "Open journey" },
  journey_completed: { label: "Journey completed", icon: Trophy, dot: "bg-coral text-white", link: "Open journey" },
  journal_highlight: { label: "Journal highlight", icon: BookOpen, dot: "bg-[#F6EBD5] text-[#A16207]", link: "Open entry" },
  plan_checkin: { label: "Monthly check-in", icon: CalendarCheck, dot: "bg-[#FDF0D5] text-[#6E4210]", link: "Open check-in" },
};
const ALL_TYPES = Object.keys(TYPES);
const TYPE_FILTERS = [
  { label: "Milestones", types: ["milestone"] },
  { label: "Goals completed", types: ["goal_completed"] },
  { label: "Habit streaks", types: ["habit_streak"] },
  { label: "Journeys started and completed", types: ["journey_started", "journey_completed"] },
  { label: "Journal highlights", types: ["journal_highlight"], hint: "Visible only to you" },
  { label: "Monthly check-ins", types: ["plan_checkin"], hint: "Visible only to you" },
];
const CHIPS = [
  { label: "All", types: ALL_TYPES },
  { label: "Milestones", types: ["milestone"] },
  { label: "Goals", types: ["goal_completed"] },
  { label: "Journeys", types: ["journey_started", "journey_completed"] },
  { label: "Habits", types: ["habit_streak"] },
  { label: "Journal", types: ["journal_highlight"] },
];
const RANGES = [
  { value: "all", label: "All time" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "year", label: "This year" },
];
const fullDate = (value) => `${Number(value.slice(8, 10))} ${monthLabel(value.slice(0, 7))}`;
const sameTypes = (a, b) => a.length === b.length && a.every((t) => b.includes(t));

function itemLink(item) {
  if (item.type === "milestone" || item.type === "goal_completed") return item.goal_id && `/goals/${item.goal_id}`;
  if (item.type === "habit_streak") return `/habits/${item.habit_id}`;
  if (item.type === "journal_highlight") return `/journal/${item.entry_id}`;
  if (item.type === "plan_checkin") return `/plan/checkin?month=${item.month}`;
  return item.journey_id && `/journeys/${item.journey_id}`;
}

function OnlyYou() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-ink-3">
      <Lock size={11} strokeWidth={2} aria-hidden="true" />
      Only you
    </span>
  );
}

function Filters({ filters, setFilters, journeys }) {
  const toggle = (types) => {
    const on = types.every((t) => filters.types.includes(t));
    const next = on ? filters.types.filter((t) => !types.includes(t)) : [...new Set([...filters.types, ...types])];
    setFilters({ ...filters, types: next });
  };
  return (
    <div className="flex flex-col gap-4">
      <Select id="timeline-category" label="Category" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
        <option value="">All categories</option>
        {CATEGORIES.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </Select>
      <Select id="timeline-journey" label="Journey" value={filters.journey} onChange={(e) => setFilters({ ...filters, journey: e.target.value })}>
        <option value="">All journeys</option>
        {journeys.map((j) => (
          <option key={j.id} value={j.id}>
            {j.title}
          </option>
        ))}
      </Select>
      <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2 text-meta font-medium text-navy">Activity type</legend>
        {TYPE_FILTERS.map((option) => (
          <Checkbox key={option.label} checked={option.types.every((t) => filters.types.includes(t))} onChange={() => toggle(option.types)}>
            <span className="flex flex-col">
              <span>{option.label}</span>
              {option.hint && <span className="text-xs text-ink-3">{option.hint}</span>}
            </span>
          </Checkbox>
        ))}
      </fieldset>
      <Select id="timeline-range" label="Date range" value={filters.range} onChange={(e) => setFilters({ ...filters, range: e.target.value })}>
        {RANGES.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

function TimelineRow({ item, last, onOpen, desktop }) {
  const look = TYPES[item.type];
  const Icon = look.icon;
  return (
    <li className="flex gap-3 md:gap-4">
      {desktop && <span className="w-14 flex-none pt-2 text-right text-xs text-ink-3">{shortDate(item.date)}</span>}
      <span className="flex flex-none flex-col items-center">
        <span className={`flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white shadow-[0_0_0_1px_#EADFD3] ${look.dot}`}>
          <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
        </span>
        {!last && <span className="mt-1 w-0.5 flex-1 bg-line" />}
      </span>
      <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 rounded-row pb-6 pt-1.5 text-left hover:bg-hover/60 md:pb-7">
        <span className="flex flex-wrap items-center gap-x-1 text-xs text-ink-3">
          {!desktop && <span>{shortDate(item.date)} ·</span>}
          <span>{look.label}</span>
          {desktop && item.journey_title && <span>· {item.journey_title}</span>}
          {item.private && (
            <>
              <span>·</span>
              <OnlyYou />
            </>
          )}
        </span>
        <h3 className="mb-0 mt-0.5 text-[15px] font-semibold leading-snug text-navy">{item.title}</h3>
        {item.detail && <p className="mb-0 mt-0.5 line-clamp-2 text-meta leading-normal text-ink-2">{item.detail}</p>}
        {item.evidence?.length > 0 && (
          <span className="mt-1 inline-flex items-center gap-1 text-xs text-ink-3">
            <Paperclip size={12} strokeWidth={1.8} aria-hidden="true" />
            {item.evidence.length === 1 ? "1 piece of evidence" : `${item.evidence.length} pieces of evidence`}
          </span>
        )}
      </button>
    </li>
  );
}

function toCsv(items) {
  const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const rows = items.map((i) => [i.date, TYPES[i.type]?.label, i.title, i.detail, i.journey_title, i.private ? "Only you" : "Public"]);
  return [["Date", "Type", "Title", "Details", "Journey", "Visibility"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

function SummariseButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-ai-border bg-ai-tint px-3.5 text-[13px] font-semibold text-ai hover:bg-ai-wash"
    >
      <CompanionIcon size={15} strokeWidth={1.8} />
      Summarise my month
    </button>
  );
}

export default function TimelinePage() {
  const desktop = useIsDesktop();
  const [filters, setFilters] = useState({ category: "", journey: "", types: ALL_TYPES, range: "all" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [summarising, setSummarising] = useState(false);

  useEffect(() => {
    let live = true;
    const types = sameTypes(filters.types, ALL_TYPES) ? [] : filters.types;
    if (filters.types.length === 0) {
      setData((d) => (d ? { ...d, items: [] } : d));
      return undefined;
    }
    getTimeline({ ...filters, types })
      .then((result) => live && (setData(result), setError("")))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [filters]);

  const months = useMemo(() => {
    const groups = [];
    for (const item of data?.items ?? []) {
      const key = item.date.slice(0, 7);
      if (groups.at(-1)?.key !== key) groups.push({ key, items: [] });
      groups.at(-1).items.push(item);
    }
    return groups;
  }, [data]);

  const filtered = filters.category || filters.journey || filters.range !== "all" || !sameTypes(filters.types, ALL_TYPES);
  const stats = data
    ? [
        { label: "Days since you started", short: "days", value: data.counts.days },
        { label: "Milestones", short: "milestones", value: data.counts.milestones },
        { label: "Journeys completed", short: "completed", value: data.counts.journeys_completed },
        { label: "Pieces of evidence", short: "evidence", value: data.counts.evidence },
      ]
    : [];

  const exportTimeline = () => downloadFile("becoming-timeline.csv", toCsv(data?.items ?? []), "text/csv");
  const openLink = open && itemLink(open);

  return (
    <>
      <PhoneBackBar
        title="Becoming Timeline"
        fallback="/profile"
        action={
          <button type="button" aria-label="Export timeline" onClick={exportTimeline} disabled={!data} className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover">
            <Download size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        }
      />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 px-4 pb-10 pt-2 md:gap-4 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/home" className="text-ink-3">
            Home
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Timeline
          </span>
        </nav>
        {desktop && (
          <div className="flex flex-wrap items-end justify-between gap-3 py-1">
            <div>
              <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Becoming Timeline</h1>
              <p className="mb-0 mt-1 text-sm text-ink-2">
                How far you&rsquo;ve come, in order.{data?.started_on && ` Started ${fullDate(data.started_on)}.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <SummariseButton onClick={() => setSummarising(true)} />
              <Button variant="secondary" size="sm" onClick={exportTimeline} disabled={!data}>
                <Download size={16} strokeWidth={1.7} aria-hidden="true" />
                Export timeline
              </Button>
            </div>
          </div>
        )}
        {!desktop && (
          <div>
            <SummariseButton onClick={() => setSummarising(true)} />
          </div>
        )}
        <MonthSummary open={summarising} onClose={() => setSummarising(false)} />

        {!desktop && (
          <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
            {CHIPS.map((chip) => {
              const on = sameTypes(filters.types, chip.types);
              return (
                <button
                  key={chip.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilters({ ...filters, types: chip.types })}
                  className={`h-9 flex-none whitespace-nowrap rounded-full border px-3.5 text-meta font-semibold ${on ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2"}`}
                >
                  {chip.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="ml-auto flex h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-field bg-white px-3.5 text-meta font-semibold text-navy"
            >
              <SlidersHorizontal size={14} strokeWidth={1.8} aria-hidden="true" />
              Filters
            </button>
          </div>
        )}

        {error && <LoadError what="your timeline" onRetry={() => setFilters((current) => ({ ...current }))} />}

        {data ? (
          desktop ? (
            <div className="flex flex-wrap items-stretch gap-3">
              {stats.map((stat) => (
                <div key={stat.label} className={`flex-[1_1_140px] px-4 py-3.5 ${CARD}`}>
                  <span className="text-xs text-ink-3">{stat.label}</span>
                  <div className="text-[22px] font-bold text-navy">{stat.value}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="-mx-4 grid grid-cols-4 border-y border-line bg-white py-3">
              {stats.map((stat) => (
                <div key={stat.label} className="flex flex-col items-center px-1 text-center">
                  <span className="text-lg font-bold leading-tight text-navy">{stat.value}</span>
                  <span className="text-[11px] text-ink-3">{stat.short}</span>
                </div>
              ))}
            </div>
          )
        ) : (
          !error && <Skeleton className="h-[76px] w-full" rounded="rounded-dialog" />
        )}

        <div className="flex flex-col items-start gap-3 md:flex-row">
          <section aria-label="Timeline" className="-mx-4 w-[calc(100%+2rem)] min-w-0 border-y border-line bg-white px-4 pt-4 md:mx-0 md:w-full md:flex-[3_1_600px] md:rounded-dialog md:border md:border-edge md:pb-0 md:pl-2 md:pr-6 md:shadow-[0_6px_22px_rgba(20,33,61,.05)]">
            {!data && !error && (
              <div className="flex flex-col gap-4 pb-4">
                {[0, 1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            )}
            {data && months.length === 0 && (
              <div className="pb-4">
                <EmptyState title={filtered ? "Nothing matches these filters" : "Your timeline starts here"}>
                  {filtered
                    ? "Try a different category, journey or date range."
                    : "Reach a milestone, finish a goal or keep a habit going, and it shows up here in order."}
                </EmptyState>
              </div>
            )}
            {months.length > 0 && (
              <ol className="m-0 p-0 pt-2">
                {months.map((month, monthIndex) => (
                  <li key={month.key} className="list-none">
                    <span className="block pb-4 pt-1 text-meta font-bold text-navy md:pl-[72px]">{monthLabel(month.key)}</span>
                    <ol className="m-0 p-0">
                      {month.items.map((item, i) => (
                        <TimelineRow
                          key={item.id}
                          item={item}
                          desktop={desktop}
                          onOpen={setOpen}
                          last={monthIndex === months.length - 1 && i === month.items.length - 1}
                        />
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            )}
          </section>
          {desktop && (
            <aside className="min-w-0 flex-[1_1_260px]">
              <section className={`p-5 ${CARD}`}>
                <span className="mb-3 block text-[15px] font-semibold text-navy">Filter</span>
                <Filters filters={filters} setFilters={setFilters} journeys={data?.journeys ?? []} />
              </section>
            </aside>
          )}
        </div>
      </div>

      <Dialog open={!desktop && filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" footer={<Button className="w-full" onClick={() => setFiltersOpen(false)}>Show results</Button>}>
        <Filters filters={filters} setFilters={setFilters} journeys={data?.journeys ?? []} />
      </Dialog>

      <Dialog
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        eyebrow={desktop ? "Timeline activity" : undefined}
        title={open ? (desktop ? open.title : TYPES[open.type].label) : ""}
        footer={
          openLink && (
            <div className="flex w-full justify-end">
              <Button to={openLink} className="w-full md:w-auto">
                {TYPES[open.type].link}
              </Button>
            </div>
          )
        }
      >
        {open && (
          <div className="flex flex-col gap-3">
            {!desktop && <h3 className="m-0 font-display text-lg font-bold text-navy">{open.title}</h3>}
            <div className="flex items-center gap-3">
              <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-full ${TYPES[open.type].dot}`}>
                {(() => {
                  const Icon = TYPES[open.type].icon;
                  return <Icon size={15} strokeWidth={1.8} aria-hidden="true" />;
                })()}
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-navy">{TYPES[open.type].label}</span>
                <span className="text-xs text-ink-3">{[longDate(open.date), open.journey_title].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
            {open.detail && <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-ink-2">{open.detail}</p>}
            {open.evidence?.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-ink-2">Evidence</span>
                <EvidenceChips files={open.evidence} />
              </div>
            )}
            <span className="text-xs text-ink-3">{open.private ? <OnlyYou /> : "Part of a public journey"}</span>
          </div>
        )}
      </Dialog>
    </>
  );
}
