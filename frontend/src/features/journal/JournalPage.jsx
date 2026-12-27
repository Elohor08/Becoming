import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, ChevronRight, Lock, Plus, Route, Search, X } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, LoadError, Skeleton } from "../../components/ui";
import { localToday, parseDay } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import { listEntries } from "./journalService";
import { shortJourney } from "../journeys/journeyLabels";
import { PROMPTS, promptIndexFor } from "./journalText";

/** design/screens/06-habits-tasks-journal/JournalList.html and JournalListM.html. */
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";

function monthHeading(day) {
  return parseDay(day).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function entryTitle(entry) {
  if (entry.title) return entry.title;
  return entry.kind === "line" ? "A line about today" : "Untitled entry";
}

function EntryRow({ entry, desktop }) {
  const date = parseDay(entry.date);
  return (
    <Link
      to={`/journal/${entry.id}`}
      className={`flex gap-4 border-t border-divider text-navy no-underline hover:bg-cream ${desktop ? "px-4 py-4" : "px-4 py-3"}`}
    >
      <span className="flex w-[38px] flex-none flex-col items-center pt-0.5">
        <span className="font-display text-lg font-bold leading-tight">{date.getDate()}</span>
        <span className="text-[11px] uppercase tracking-wide text-ink-3">{SHORT_MONTHS[date.getMonth()]}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[15px] font-semibold">{entryTitle(entry)}</span>
        {entry.prompt && <span className="text-xs text-ink-3">Prompt: {entry.prompt}</span>}
        {entry.excerpt && (
          <span className={`text-sm leading-relaxed text-ink-2 ${desktop ? "line-clamp-2" : "truncate"}`}>{entry.excerpt}</span>
        )}
        {(entry.tags.length > 0 || (desktop && entry.journey_title)) && (
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
            {entry.tags.map((tag) => (
              <span key={tag} className="rounded-[8px] bg-sand px-[7px] py-0.5 text-ink-2">
                #{tag}
              </span>
            ))}
            {desktop && entry.journey_title && (
              <span className="inline-flex items-center gap-1">
                <Route size={12} strokeWidth={1.8} aria-hidden="true" />
                {shortJourney(entry.journey_title)}
              </span>
            )}
          </span>
        )}
      </span>
    </Link>
  );
}

function Groups({ entries, desktop }) {
  const groups = [];
  for (const entry of entries) {
    const label = monthHeading(entry.date);
    if (groups.at(-1)?.label !== label) groups.push({ label, entries: [] });
    groups.at(-1).entries.push(entry);
  }
  return groups.map((group) => (
    <div key={group.label} role="group" aria-label={group.label}>
      {(desktop || groups.length > 1) && (
        <h2 className="m-0 border-t border-divider bg-cream px-4 py-2.5 text-xs font-semibold text-ink-2">{group.label}</h2>
      )}
      {group.entries.map((entry) => (
        <EntryRow key={entry.id} entry={entry} desktop={desktop} />
      ))}
    </div>
  ));
}

export default function JournalPage() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const today = localToday();
  const [all, setAll] = useState(null);
  const [shown, setShown] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [searching, setSearching] = useState(false);
  const [promptIndex, setPromptIndex] = useState(() => promptIndexFor(today));

  const load = () => {
    setError("");
    listEntries()
      .then((entries) => {
        setAll(entries);
        setError("");
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  // Searching asks the server, which reads whole entries, not just excerpts.
  useEffect(() => {
    if (!query.trim() && !tag) {
      setShown(null);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(() => {
      listEntries({ q: query, tag })
        .then((entries) => current && setShown(entries))
        .catch((err) => current && setError(err.message));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, tag]);

  const tags = useMemo(() => {
    const counts = {};
    (all || []).forEach((entry) => entry.tags.forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([t]) => t);
  }, [all]);

  const month = useMemo(() => {
    const prefix = today.slice(0, 7);
    const list = (all || []).filter((entry) => entry.date.startsWith(prefix));
    return { entries: list.length, linked: list.filter((entry) => entry.journey_id).length };
  }, [all, today]);

  const prompt = PROMPTS[promptIndex];
  const startWriting = () => navigate(`/journal/new?prompt=${encodeURIComponent(prompt)}`);
  const entries = shown ?? all;
  const filtering = Boolean(query.trim() || tag);

  const list = !entries ? (
    !error && (
      <div className="flex flex-col gap-3 border-t border-divider p-4">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  ) : entries.length === 0 ? (
    <div className="border-t border-divider px-6 py-10 text-center">
      {filtering ? (
        <p className="m-0 text-sm text-ink-3">No entries match. Try another word or tag.</p>
      ) : (
        <>
          <p className="m-0 font-display text-lg font-bold text-navy">No journal entries yet</p>
          <p className="mx-auto mb-0 mt-1 max-w-sm text-sm text-ink-2">
            Your thoughts, lessons, and experiences are part of your journey. Start documenting them. Only you will ever read them.
          </p>
          <Button size="sm" to="/journal/new" className="mt-4">
            Write your first entry
          </Button>
        </>
      )}
    </div>
  ) : (
    <Groups entries={entries} desktop={desktop} />
  );

  const errorNote =
    error &&
    (all ? (
      <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
        {error}
      </p>
    ) : (
      <LoadError what="your journal" onRetry={load} />
    ));

  if (!desktop) {
    return (
      <>
        <PhoneBackBar
          title="Journal"
          fallback="/home"
          action={
            <div className="flex">
              <button
                type="button"
                aria-label={searching ? "Close search" : "Search your entries"}
                onClick={() => (setSearching((v) => !v), setQuery(""))}
                className="flex h-11 w-11 items-center justify-center rounded-full text-ink-2 hover:bg-hover"
              >
                {searching ? <X size={20} strokeWidth={1.8} aria-hidden="true" /> : <Search size={20} strokeWidth={1.8} aria-hidden="true" />}
              </button>
              <Link to="/journal/new" aria-label="New entry" className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover">
                <Plus size={22} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            </div>
          }
        />
        {searching && (
          <div className="px-4 pt-3">
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your entries"
              aria-label="Search your entries"
              className="h-11 w-full rounded-field border border-field bg-white px-3 text-[15px] text-navy outline-none focus:border-navy"
            />
          </div>
        )}
        {!filtering && (
          <section aria-labelledby="prompt-title" className="mt-2 flex flex-col gap-2 border-y border-line bg-white px-4 py-4">
            <span id="prompt-title" className="text-meta font-semibold text-ink-3">
              Tonight&rsquo;s prompt
            </span>
            <p className="m-0 text-[17px] leading-snug text-navy">{prompt}</p>
            <Button onClick={startWriting} className="mt-2 w-full">
              <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
              Start writing
            </Button>
            <button type="button" onClick={() => setPromptIndex((i) => (i + 1) % PROMPTS.length)} className="self-start py-1 text-meta text-ink-3 hover:text-navy">
              Try another prompt
            </button>
          </section>
        )}
        <p className="m-0 flex items-center gap-2 bg-sand px-4 py-3 text-xs text-ink-3">
          <Lock size={12} strokeWidth={1.8} aria-hidden="true" />
          Private. Never shown on your profile or in the community.
        </p>
        {errorNote && <div className="px-4 py-2">{errorNote}</div>}
        <section aria-label="Entries" className="border-b border-line bg-white [&>div:first-child>a:first-of-type]:border-t-0">
          {list}
        </section>
      </>
    );
  }

  const chip = (active) =>
    `h-8 whitespace-nowrap rounded-full border px-3 text-xs font-medium ${
      active ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2 hover:bg-hover"
    }`;

  return (
    <div className="mx-auto flex max-w-[1128px] flex-col gap-4 px-6 pb-14 pt-5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-meta text-ink-3">
        <Link to="/home" className="text-ink-3">
          Home
        </Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
        <span className="text-navy" aria-current="page">
          Journal
        </span>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Journal</h1>
          <p className="mb-0 mt-1 text-sm text-ink-2">Thoughts, lessons and honest reflection. Just for you.</p>
        </div>
        <Button size="sm" onClick={() => navigate("/journal/new")} className="!h-9">
          <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
          New entry
        </Button>
      </div>
      {errorNote}
      <div className="grid grid-cols-[minmax(0,1fr)_370px] items-start gap-3.5">
        <section aria-label="Entries" className={`overflow-hidden ${CARD}`}>
          <div className="flex flex-wrap items-center gap-2 p-4">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search</span>
              <Search size={15} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your entries"
                className="h-9 w-full rounded-row border border-field bg-white pl-[34px] pr-3 text-meta text-navy outline-none focus:border-navy"
              />
            </label>
            <button type="button" aria-pressed={!tag} onClick={() => setTag("")} className={chip(!tag)}>
              All
            </button>
            {tags.map((t) => (
              <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? "" : t)} className={chip(tag === t)}>
                #{t}
              </button>
            ))}
          </div>
          {list}
        </section>

        <aside className="flex flex-col gap-3.5">
          <section aria-labelledby="prompt-title-d" className={`flex flex-col gap-3 p-4 ${CARD}`}>
            <span id="prompt-title-d" className="text-meta font-semibold text-navy">
              Tonight&rsquo;s prompt
            </span>
            <p className="m-0 text-[17px] leading-snug text-navy">{prompt}</p>
            <Button size="sm" onClick={startWriting} className="w-full !h-9">
              <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
              Start writing
            </Button>
            <button type="button" onClick={() => setPromptIndex((i) => (i + 1) % PROMPTS.length)} className="self-start text-meta text-ink-3 hover:text-navy">
              Try another prompt
            </button>
          </section>
          <section aria-labelledby="private-title" className={`flex flex-col gap-2 p-4 ${CARD}`}>
            <span id="private-title" className="flex items-center gap-2 text-meta font-semibold text-navy">
              <Lock size={14} strokeWidth={1.8} aria-hidden="true" />
              Your journal is private
            </span>
            <p className="m-0 text-meta leading-relaxed text-ink-2">Entries never appear on your profile or in the community.</p>
          </section>
          <section aria-labelledby="month-title" className={`flex flex-col gap-2 p-4 ${CARD}`}>
            <span id="month-title" className="text-meta font-semibold text-navy">
              This month
            </span>
            <div className="flex gap-6">
              <span className="flex flex-col">
                <strong className="font-display text-xl text-navy">{month.entries}</strong>
                <span className="text-xs text-ink-3">{month.entries === 1 ? "entry" : "entries"}</span>
              </span>
              <span className="flex flex-col">
                <strong className="font-display text-xl text-navy">{month.linked}</strong>
                <span className="text-xs text-ink-3">linked to journeys</span>
              </span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
