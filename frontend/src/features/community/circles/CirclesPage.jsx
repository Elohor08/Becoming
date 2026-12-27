import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Search, X } from "lucide-react";
import { Button, EmptyState, LoadError, Skeleton } from "../../../components/ui";
import { CATEGORIES } from "../../../lib/categories";
import { CARD } from "../CommunityLayout";
import { getCircle, getCircles } from "../communityService";
import JoinButton from "./JoinCircle";
import { CategoryDot, CircleTile, VisibilityLabel, circleColour, memberLine } from "./circleStyle";

const TABS = [
  { id: "suggested", label: "Suggested" },
  { id: "mine", label: "My circles" },
  { id: "all", label: "All" },
];

function CircleCard({ circle, onChange }) {
  const colour = circleColour(circle.colour);
  return (
    <article className={`flex flex-col gap-2 px-2.5 pb-3.5 pt-2.5 ${CARD}`}>
      <div className={`h-14 rounded-[12px] ${colour.cover}`} aria-hidden="true" />
      <div className="-mt-[30px] px-1.5">
        <CircleTile name={circle.name} colour={circle.colour} />
      </div>
      <div className="flex flex-1 flex-col gap-2 px-1.5">
        <h3 className="m-0 text-[15px] font-semibold text-navy">
          <Link to={`/community/circles/${circle.id}`} className="text-navy no-underline hover:underline">
            {circle.name}
          </Link>
        </h3>
        <p className="m-0 text-[13px] leading-[1.45] text-ink-2">{circle.purpose}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2.5 text-[13px] text-navy">
          <CategoryDot category={circle.category} />
          <span className="text-xs">
            <VisibilityLabel visibility={circle.visibility} />
          </span>
        </div>
        <span className="text-xs text-ink-3">{memberLine(circle)}</span>
        <JoinButton circle={circle} onChange={onChange} load={getCircle} block />
      </div>
    </article>
  );
}

function CircleRow({ circle, onChange }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <CircleTile name={circle.name} colour={circle.colour} filled />
      <Link to={`/community/circles/${circle.id}`} className="flex min-w-0 flex-1 flex-col no-underline">
        <span className="text-[15px] font-semibold leading-snug text-navy">{circle.name}</span>
        <span className="text-xs text-ink-3">
          {circle.member_count.toLocaleString()} {circle.member_count === 1 ? "member" : "members"} · {circle.visibility === "private" ? "Private" : "Public"}
        </span>
      </Link>
      <JoinButton circle={circle} onChange={onChange} load={getCircle} short />
    </li>
  );
}

/** /community/circles — CirclesDirectory.html and CirclesDirectoryM.html. */
export default function CirclesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "suggested";
  const category = params.get("category") || "";
  const topic = params.get("topic") || "";
  const [query, setQuery] = useState(params.get("q") || "");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // A topic or category from Explore shows every matching circle.
  const shownTab = topic && tab === "suggested" ? "all" : tab;

  useEffect(() => {
    let live = true;
    setError(null);
    const q = query.trim();
    const timer = setTimeout(
      () => {
        getCircles({ tab: shownTab, q, category, topic })
          .then((result) => live && setData(result))
          .catch((err) => live && setError(err));
      },
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [shownTab, query, category, topic, attempt]);

  function go(next) {
    const merged = { tab: shownTab, category, topic, ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([key, value]) => value && !(key === "tab" && value === "suggested"))), { replace: true });
  }

  function changed(updated) {
    setData((current) => ({
      ...current,
      my_count: current.my_count + (updated.membership === "member" ? 1 : 0) - (current.circles.find((c) => c.id === updated.id)?.membership === "member" ? 1 : 0),
      circles: current.circles.map((c) => (c.id === updated.id ? { ...c, membership: updated.membership, member_count: updated.member_count } : c)),
    }));
  }

  const circles = data?.circles ?? [];
  const tabs = TABS.map((t) => ({ ...t, count: t.id === "mine" && data?.my_count ? data.my_count : null }));
  const filtered = query.trim() || category || topic;

  const empty =
    shownTab === "mine" && !filtered ? (
      <EmptyState
        title="You haven't joined a circle yet"
        action={
          <Button size="sm" onClick={() => go({ tab: "suggested" })}>
            See suggested circles
          </Button>
        }
      >
        Circles are small groups working on the same thing. Join one to share progress and get help.
      </EmptyState>
    ) : (
      <EmptyState
        title={filtered ? "No circles match" : "No circles yet"}
        action={
          <Button size="sm" to="/community/circles/new">
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            Create a circle
          </Button>
        }
      >
        {filtered ? "Try another search, or start the circle you were looking for." : "Be the first: start a circle for what you're working on."}
      </EmptyState>
    );

  return (
    <div className="flex flex-col md:gap-3.5">
      {/* Tabs, search and category */}
      <div className="hidden flex-wrap items-center justify-between gap-2 border-b border-divider md:flex">
        <div role="tablist" aria-label="Circles" className="flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={shownTab === t.id}
              onClick={() => go({ tab: t.id })}
              className={`-mb-px h-11 whitespace-nowrap border-b-2 px-3 text-[13px] ${
                shownTab === t.id ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2 hover:text-navy"
              }`}
            >
              {t.label}
              {t.count ? ` ${t.count}` : ""}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <label className="relative flex w-[220px] items-center">
            <span className="sr-only">Search circles</span>
            <Search size={16} strokeWidth={1.8} aria-hidden="true" className="absolute left-2.5 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search circles"
              maxLength={60}
              className="h-9 w-full rounded-[12px] border border-field bg-white pl-[34px] pr-3 text-[13px] text-navy placeholder:text-ink-3"
            />
          </label>
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => go({ category: e.target.value })}
            className="h-9 w-[150px] rounded-[12px] border border-field bg-white px-2 text-[13px] text-navy"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Phone: chips */}
      <div className="flex flex-col gap-2 border-b border-line bg-cream px-4 py-3 md:hidden">
        <div className="flex gap-2 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={shownTab === t.id}
              onClick={() => go({ tab: t.id })}
              className={`h-9 flex-none whitespace-nowrap rounded-full px-3.5 text-[13px] ${
                shownTab === t.id ? "bg-navy font-semibold text-white" : "border border-field bg-white text-navy"
              }`}
            >
              {t.label}
              {t.count ? ` ${t.count}` : ""}
            </button>
          ))}
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => go({ category: e.target.value })}
            className="h-9 max-w-[150px] flex-none rounded-full border border-field bg-white px-3 text-[13px] text-navy"
          >
            <option value="">Category</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <label className="relative flex items-center">
          <span className="sr-only">Search circles</span>
          <Search size={16} strokeWidth={1.8} aria-hidden="true" className="absolute left-3 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search circles"
            maxLength={60}
            className="h-10 w-full rounded-full border border-field bg-white pl-9 pr-3 text-sm text-navy placeholder:text-ink-3"
          />
        </label>
      </div>

      {topic && (
        <div className="flex items-center gap-2 px-4 pt-3 text-sm text-ink-2 md:px-0 md:pt-0">
          Journey topic: <span className="font-semibold text-navy">{data?.topic_label ?? "…"}</span>
          <button type="button" onClick={() => go({ topic: "" })} className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-ink-2 hover:bg-hover">
            <X size={13} strokeWidth={2} aria-hidden="true" />
            Clear
          </button>
        </div>
      )}

      {error ? (
        <div className={`m-4 md:m-0 ${CARD}`}>
          <LoadError what="circles" onRetry={() => setAttempt((n) => n + 1)} />
        </div>
      ) : !data ? (
        <div className="grid gap-3 p-4 md:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] md:p-0" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[72px] w-full md:h-[260px]" rounded="rounded-card" />
          ))}
        </div>
      ) : circles.length === 0 ? (
        <div className={`m-4 md:m-0 ${CARD}`}>{empty}</div>
      ) : (
        <>
          <div className="hidden grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 md:grid">
            {circles.map((circle) => (
              <CircleCard key={circle.id} circle={circle} onChange={changed} />
            ))}
          </div>
          <ul className="m-0 list-none divide-y divide-divider bg-white px-4 py-0 md:hidden">
            {circles.map((circle) => (
              <CircleRow key={circle.id} circle={circle} onChange={changed} />
            ))}
          </ul>
        </>
      )}

      <div className="px-4 py-3 md:hidden">
        <Button to="/community/circles/new" variant="secondary" className="w-full">
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          Create a circle
        </Button>
      </div>
    </div>
  );
}
