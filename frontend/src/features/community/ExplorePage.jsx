import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Search, X } from "lucide-react";
import { EmptyState, LoadError, Select, Skeleton } from "../../components/ui";
import { CATEGORIES, categoryLabel } from "../../lib/categories";
import { CARD } from "./CommunityLayout";
import { PersonRow } from "./People";
import { getExplore, searchPeople } from "./communityService";
import InviteCard from "../invites/InviteCard";

const TABS = [
  { id: "interest", label: "By interest" },
  { id: "journey", label: "By journey" },
  { id: "people", label: "People" },
];

// Shorter names for the interest tiles, as in the design.
const SHORT = {
  career: "Career growth",
  education: "Learning",
  health: "Fitness and health",
  finance: "Financial growth",
  personal: "Personal development",
  spiritual: "Spiritual growth",
  relationships: "Relationships",
  lifestyle: "Lifestyle",
  creativity: "Creativity and skills",
  leadership: "Leadership",
};

const colour = (key) => CATEGORIES.find((c) => c.key === key)?.color ?? "#5B6478";
const people = (n) => `${n.toLocaleString()} ${n === 1 ? "person" : "people"}`;
const circleCount = (n) => (n ? ` · ${n.toLocaleString()} ${n === 1 ? "circle" : "circles"}` : "");

function Dot({ category }) {
  return <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: colour(category) }} aria-hidden="true" />;
}

function PeopleResults({ q, interest, topic, topicLabel, onClear }) {
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFound(null);
    setError(null);
    const timer = setTimeout(() => {
      searchPeople({ q, interest, topic })
        .then((list) => live && setFound(list))
        .catch((err) => live && setError(err));
    }, q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, interest, topic, attempt]);

  const filter = interest ? categoryLabel(interest) : topic ? topicLabel : null;
  const heading = q ? `People matching “${q}”` : filter ? filter : "People on journeys like yours";

  return (
    <section aria-label="People" className={`px-4 py-3 md:px-5 md:py-4 ${CARD}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 font-display text-base font-bold text-navy">{heading}</h2>
        {filter && (
          <button type="button" onClick={onClear} className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-ink-2 hover:bg-hover">
            <X size={13} strokeWidth={2} aria-hidden="true" />
            Clear
          </button>
        )}
      </div>
      {error ? (
        <LoadError what="people" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !found ? (
        <div className="flex flex-col gap-3 py-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : found.length === 0 ? (
        <p className="mb-1 mt-3 text-sm text-ink-2">
          {q || filter ? "No one matches yet. Only people with public profiles who allow discovery show here." : "No suggestions yet. Add interests to your profile and we'll find people like you."}
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-divider p-0">
          {found.map((person) => (
            <PersonRow key={person.id} person={person} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** /community/explore — Explore.html and ExploreM.html. */
export default function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "interest";
  const interest = params.get("interest") || "";
  const topic = params.get("topic") || "";
  const [query, setQuery] = useState(params.get("q") || "");
  const [category, setCategory] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  function load() {
    setError(null);
    getExplore(category)
      .then(setData)
      .catch(setError);
  }
  useEffect(load, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(next) {
    const merged = { tab, interest, topic, q: query.trim(), ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([key, value]) => value && !(key === "tab" && value === "interest"))), { replace: true });
  }

  function onSearch(value) {
    setQuery(value);
    const q = value.trim();
    setParams(q ? { tab: "people", q } : tab === "people" ? { tab } : {}, { replace: true });
  }

  const topicLabel = data?.topics.find((t) => t.key === topic)?.label;
  const showPeople = tab === "people" || query.trim();

  return (
    <div className="flex flex-col gap-4 pb-6 md:gap-5 md:pb-0">
      <div className="flex flex-col gap-3 bg-cream px-4 pt-3 md:bg-transparent md:p-0">
        <div className="flex flex-col gap-2 md:flex-row">
          <label className="relative block flex-1">
            <span className="sr-only">Search people by name or username</span>
            <Search size={15} strokeWidth={1.8} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Search people by name or username"
              className="h-11 w-full rounded-full border border-field bg-white pl-10 pr-4 text-sm text-navy placeholder:text-ink-3 focus:border-navy focus:outline-none"
            />
          </label>
          {!showPeople && (
            <Select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)} className="hidden md:block md:w-[240px]">
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div role="tablist" aria-label="Explore by" className="flex gap-1 md:gap-2 md:border-b md:border-line">
          {TABS.map(({ id, label }) => {
            const selected = id === "people" ? Boolean(showPeople) : !showPeople && tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => (setQuery(""), setParams(id === "interest" ? {} : { tab: id }, { replace: true }))}
                className={`h-9 rounded-[10px] px-3 text-[13px] md:-mb-px md:h-11 md:rounded-none md:border-b-2 ${
                  selected ? "bg-white font-semibold text-navy shadow-[0_1px_3px_rgba(20,33,61,.1)] md:border-navy md:bg-transparent md:shadow-none" : "text-ink-2 hover:text-navy md:border-transparent"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 md:px-0">
        {showPeople ? (
          <PeopleResults q={query.trim()} interest={interest} topic={topic} topicLabel={topicLabel} onClear={() => go({ interest: "", topic: "" })} />
        ) : error ? (
          <LoadError what="Explore" onRetry={load} />
        ) : !data ? (
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[70px]" rounded="rounded-card" />
            ))}
          </div>
        ) : tab === "journey" ? (
          <section aria-labelledby="topics-title" className={`overflow-hidden ${CARD}`}>
            <div className="flex flex-wrap items-baseline gap-x-2 px-4 py-4 md:px-5">
              <h2 id="topics-title" className="m-0 font-display text-base font-bold text-navy md:text-lg">
                Specific journeys
              </h2>
              <span className="text-xs text-ink-3">People working on exactly what you are</span>
            </div>
            {data.topics.length === 0 ? (
              <p className="m-0 px-5 pb-5 text-sm text-ink-2">No journey topics in this category yet.</p>
            ) : (
              <ul className="m-0 list-none border-t border-divider p-0">
                {data.topics.map((t) => (
                  <li key={t.key} className="flex items-center border-b border-divider last:border-b-0 hover:bg-hover">
                    <button
                      type="button"
                      onClick={() => go({ tab: "people", topic: t.key, interest: "", q: "" })}
                      className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 text-left md:px-5"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-2 text-sm font-semibold text-navy">
                          <Dot category={t.category} />
                          {t.label}
                        </span>
                        {t.yours && <span className="pl-4 text-xs text-coral">You: {t.yours}</span>}
                        <span className="pl-4 text-xs text-ink-3 md:hidden">
                          {people(t.people)}
                          {circleCount(t.circles)}
                        </span>
                      </span>
                      <span className="hidden w-56 text-[13px] text-ink-2 md:block">
                        {t.people.toLocaleString()} on this journey{circleCount(t.circles)}
                      </span>
                      <span className="hidden h-9 items-center rounded-full border border-field px-3.5 text-[13px] font-semibold text-navy md:inline-flex">View people</span>
                      <ChevronRight size={18} strokeWidth={1.8} aria-hidden="true" className="text-ink-3 md:hidden" />
                    </button>
                    {t.circles > 0 && (
                      <Link
                        to={`/community/circles?topic=${t.key}`}
                        className="mr-5 hidden h-9 items-center whitespace-nowrap rounded-full border border-field bg-white px-3.5 text-[13px] font-semibold text-navy no-underline hover:bg-hover md:inline-flex"
                      >
                        View circles
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section aria-labelledby="interests-title">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 id="interests-title" className="m-0 font-display text-base font-bold text-navy md:text-lg">
                Broad interests
              </h2>
              <span className="hidden text-xs text-ink-3 md:inline">Pick a lane, then narrow down</span>
            </div>
            <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-2.5 p-0 md:grid-cols-4 md:gap-3">
              {data.interests.map((i) => (
                <li key={i.key}>
                  <button
                    type="button"
                    onClick={() => go({ tab: "people", interest: i.key, topic: "", q: "" })}
                    className="flex h-full w-full flex-col items-start gap-1 rounded-card border border-edge bg-white px-3.5 py-3 text-left hover:shadow-[0_8px_24px_rgba(20,33,61,.08)]"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold text-navy md:text-[15px]">
                      <Dot category={i.key} />
                      {SHORT[i.key]}
                    </span>
                    <span className="text-xs text-ink-3">
                      {people(i.people)}
                      {circleCount(i.circles)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {data.interests.every((i) => i.people === 0) && (
              <div className={`mt-4 ${CARD}`}>
                <EmptyState title="The community is just getting started">
                  As people add interests to their profiles, you&rsquo;ll find them here.
                </EmptyState>
              </div>
            )}
          </section>
        )}
        {!showPeople && <InviteCard className={`mt-4 md:mt-6 md:max-w-[520px] ${CARD}`} />}
      </div>
    </div>
  );
}
