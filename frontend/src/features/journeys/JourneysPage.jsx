import PhoneFloatingBar from "../../components/layout/PhoneFloatingBar";
import { useEffect, useMemo, useState } from "react";
import { CalendarRange, Plus, Search } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import SunLogo from "../../components/brand/SunLogo";
import { Button, EmptyState, LoadError, Skeleton } from "../../components/ui";
import JourneyCard, { NewJourneyCard } from "./JourneyCard";
import JourneyDrafts from "./JourneyDrafts";
import { journeysShortSummary, journeysSummary } from "./journeyLabels";
import { listJourneys } from "./journeyService";
import { getPlanStatus } from "../plan/planService";

/**
 * Journeys list. Desktop: JourneysList.html. Phone: JourneysListM.html.
 * "My 2027 plan" and "Plan one with AI" wait for the year plan and Becoming AI.
 */
const FILTERS = [
  { key: "all", label: "All", match: (j) => j.status !== "archived" },
  { key: "active", label: "Underway", match: (j) => j.status === "active" },
  { key: "not_started", label: "Not started", match: (j) => j.status === "not_started" },
  { key: "paused", label: "Paused", match: (j) => j.status === "paused" },
  { key: "completed", label: "Completed", match: (j) => j.status === "completed" },
  { key: "archived", label: "Archived", match: (j) => j.status === "archived" },
];

function FilterChips({ journeys, filter, onChange }) {
  return (
    <div
      role="group"
      aria-label="Filter by status"
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:gap-2 md:overflow-visible md:px-0"
    >
      {FILTERS.map((item) => {
        const count = journeys.filter(item.match).length;
        // Phone shows fewer chips (JourneysListM.html): hide empty optional ones.
        const optional = item.key === "paused" || item.key === "archived";
        if (optional && count === 0 && filter !== item.key) {
          return item.key === "archived" ? null : (
            <FilterButton key={item.key} item={item} count={count} selected={false} onChange={onChange} className="max-md:hidden" />
          );
        }
        return <FilterButton key={item.key} item={item} count={count} selected={filter === item.key} onChange={onChange} />;
      })}
    </div>
  );
}

function FilterButton({ item, count, selected, onChange, className = "" }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onChange(item.key)}
      className={`h-10 flex-none whitespace-nowrap rounded-[20px] px-3.5 text-[13px] font-bold transition-colors md:px-4 md:text-sm ${
        selected ? "bg-navy text-cream" : "bg-white text-ink-3 hover:text-navy"
      } ${className}`}
    >
      {item.label} {count}
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[repeat(auto-fill,minmax(340px,1fr))] md:gap-6" aria-hidden="true">
      {[0, 1, 2].map((key) => (
        <div key={key} className="overflow-hidden rounded-[24px] bg-white">
          <Skeleton className="h-[170px] w-full" rounded="rounded-none" />
          <div className="flex flex-col gap-2 p-[18px]">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function JourneysPage() {
  const [journeys, setJourneys] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    getPlanStatus().then(setPlan).catch(() => {});
  }, []);
  const planLink = plan && plan.journeys > 0 ? { to: plan.state === "saved" ? "/plan" : "/plan/setup", label: plan.state === "saved" ? `My ${plan.year} plan` : `Plan your ${plan.year}` } : null;

  async function load() {
    try {
      setJourneys(await listJourneys());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const shown = useMemo(() => {
    const match = FILTERS.find((item) => item.key === filter).match;
    const words = query.trim().toLowerCase();
    return (journeys ?? []).filter((j) => match(j) && (!words || j.title.toLowerCase().includes(words)));
  }, [journeys, filter, query]);

  const all = journeys ?? [];
  const searchInput = (
    <div className="relative w-full md:w-[260px]">
      <Search size={18} strokeWidth={1.8} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
      <input
        type="search"
        aria-label="Search journeys"
        placeholder="Search journeys"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="h-11 w-full rounded-[22px] border-0 bg-white pl-10 pr-4 text-sm text-navy placeholder:text-ink-3 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
      />
    </div>
  );

  return (
    <div className="mx-auto flex max-w-content flex-col md:gap-6 md:px-8 md:pb-16 md:pt-6">
      {/* Hero */}
      <section aria-labelledby="journeys-title" className="relative overflow-hidden bg-navy md:rounded-hero">
        <Landscape variant="night" path className="h-[210px] md:h-[240px]" />
        <PhoneFloatingBar solid="bg-navy/95">
          <SunLogo to="/home" tone="light" markSize={26} textClassName="text-lg" />
          <span className="flex gap-1.5">
            <button
              type="button"
              aria-label="Search journeys"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((open) => !open)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-cream/15 text-cream"
            >
              <Search size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <Button to="/journeys/new" variant="accent" aria-label="New journey" className="!h-11 !w-11 !px-0">
              <Plus size={20} strokeWidth={2.2} aria-hidden="true" />
            </Button>
          </span>
        </PhoneFloatingBar>
        <div className="absolute inset-x-5 top-[76px] md:inset-x-9 md:top-9 md:flex md:items-start md:justify-between md:gap-6">
          <div className="md:flex md:flex-col md:gap-2">
          <h1 id="journeys-title" className="m-0 font-display text-4xl font-extrabold leading-none tracking-[-0.03em] text-cream md:text-[52px]">
            Your journeys
          </h1>
          <p className="m-0 text-sm text-[#E9E2DA] md:max-w-[560px] md:text-[17px]">
            <span className="md:hidden">{journeys ? journeysShortSummary(all) : " "}</span>
            <span className="max-md:hidden">{journeys ? journeysSummary(all) : " "}</span>
          </p>
          </div>
          <div className="hidden flex-none gap-3 md:flex">
            {planLink && (
              <Button to={planLink.to} variant="outline" className="!h-12 !px-[22px]">
                <CalendarRange size={18} strokeWidth={1.8} aria-hidden="true" />
                {planLink.label}
              </Button>
            )}
            <Button to="/journeys/new" variant="accent" className="!h-12 !px-[26px]">
              <Plus size={18} strokeWidth={2.2} aria-hidden="true" />
              New journey
            </Button>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-4 p-4 md:gap-6 md:p-0">
        {searchOpen && <div className="md:hidden">{searchInput}</div>}
        {planLink && (
          <Button to={planLink.to} variant="secondary" className="self-start md:hidden">
            <CalendarRange size={16} strokeWidth={1.8} aria-hidden="true" />
            {planLink.label}
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterChips journeys={all} filter={filter} onChange={setFilter} />
          <div className="hidden md:block">{searchInput}</div>
        </div>

        <JourneyDrafts />

        {error && !journeys ? (
          <LoadError what="your journeys" onRetry={load} />
        ) : !journeys ? (
          <ListSkeleton />
        ) : all.length === 0 && !query ? (
          <EmptyState
            title="No journeys yet"
            className="rounded-[24px] bg-white"
            action={
              <Button size="sm" to="/journeys/new">
                Create a journey
              </Button>
            }
          >
            Every meaningful change starts with a decision. Create your first journey.
          </EmptyState>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-[repeat(auto-fill,minmax(340px,1fr))] md:gap-6">
            {shown.map((journey) => (
              <li key={journey.id}>
                <JourneyCard journey={journey} />
              </li>
            ))}
            {shown.length === 0 && all.length > 0 && (
              <li className="flex items-center rounded-[24px] bg-white p-5 text-[15px] text-ink-2 md:col-span-full">
                {query ? `No journeys match "${query}".` : "No journeys here yet."}
              </li>
            )}
            {(filter === "all" || all.length === 0) && !query && (
              <li>
                <NewJourneyCard />
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
