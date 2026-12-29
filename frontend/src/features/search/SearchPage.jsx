import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckSquare, Image, NotebookPen, Repeat, Route, Search, Trophy } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { LoadError, Skeleton } from "../../components/ui";
import { apiRequest } from "../../services/api";
import { PersonRow } from "../community/People";
import { CircleTile } from "../community/circles/circleStyle";

/**
 * Search (Step 39), from the search box at the top of every page. No screen
 * was designed for it, so it uses the card and row styles of Explore and the
 * circle directory. Your own things come first; only you can see them.
 */
const CARD = "rounded-card bg-white p-4 shadow-[0_10px_30px_rgba(20,33,61,.06)] md:p-5";
const KIND_ICON = { journey: Route, habit: Repeat, task: CheckSquare, journal: NotebookPen, vision: Image };

const searchAll = (q) => apiRequest(`/api/search?q=${encodeURIComponent(q)}`);

function Section({ title, more, children }) {
  return (
    <section className={CARD} aria-label={title}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">{title}</h2>
        {more}
      </div>
      {children}
    </section>
  );
}

function MoreLink({ to, children }) {
  return (
    <Link to={to} className="flex-none text-[13px] font-semibold text-coral no-underline hover:underline">
      {children}
    </Link>
  );
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const [text, setText] = useState(q);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  // The box at the top can change the search while this page is open.
  useEffect(() => setText(q), [q]);

  // Typing updates the address (and so the results) after a short pause.
  useEffect(() => {
    const value = text.trim();
    if (value === q) return undefined;
    const timer = setTimeout(() => setParams(value ? { q: value } : {}, { replace: true }), 350);
    return () => clearTimeout(timer);
  }, [text, q, setParams]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setData(null);
      setLoading(false);
      return;
    }
    const ticket = ++latest.current;
    setLoading(true);
    setError(null);
    searchAll(q)
      .then((d) => ticket === latest.current && setData(d))
      .catch((err) => ticket === latest.current && setError(err))
      .finally(() => ticket === latest.current && setLoading(false));
  }, [q]);

  const empty = data && !data.people.length && !data.circles.length && !data.challenges.length && !data.yours.length;
  const encoded = encodeURIComponent(q);

  return (
    <div className="mx-auto flex max-w-content flex-col gap-4 pb-16 md:px-8 md:pt-6">
      <PhoneBackBar title="Search" fallback="/home" />
      <header className="flex flex-col gap-3 px-4 pt-3 md:p-0">
        <h1 className="m-0 hidden font-display text-[40px] font-extrabold tracking-[-0.03em] text-navy md:block">Search</h1>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setParams(text.trim() ? { q: text.trim() } : {}, { replace: true });
          }}
          className="relative flex items-center md:max-w-[560px]"
        >
          <label htmlFor="search-page" className="sr-only">
            Search Becoming
          </label>
          <Search size={18} strokeWidth={1.7} className="pointer-events-none absolute left-4 text-ink-3" aria-hidden="true" />
          <input
            id="search-page"
            type="search"
            autoFocus={!q}
            value={text}
            maxLength={80}
            onChange={(e) => setText(e.target.value)}
            placeholder="People, circles, challenges, your journeys…"
            className="h-12 w-full rounded-full border border-field bg-white pl-11 pr-4 text-[15px] text-navy placeholder:text-ink-3"
          />
        </form>
      </header>

      <div className="flex flex-col gap-4 px-4 md:p-0" aria-live="polite" aria-busy={loading}>
        {q.trim().length < 2 ? (
          <p className="m-0 text-sm text-ink-2">
            Find people and Growth Circles to grow with, challenges to join, and your own journeys, habits, tasks, journal entries and vision boards.
          </p>
        ) : error ? (
          <LoadError what="search results" onRetry={() => setParams({ q }, { replace: true })} />
        ) : !data || (loading && !data) ? (
          <Skeleton className="h-[260px]" rounded="rounded-card" />
        ) : empty ? (
          <div className={`${CARD} flex flex-col gap-1`}>
            <p className="m-0 text-[15px] font-semibold text-navy">Nothing matches &ldquo;{data.q}&rdquo;</p>
            <p className="m-0 text-sm text-ink-2">Try a shorter word, or a person&rsquo;s name or username.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 md:items-start">
            {data.yours.length > 0 && (
              <Section title="Yours">
                <p className="m-0 mt-0.5 text-xs text-ink-3">Only you can see these.</p>
                <ul className="m-0 mt-2 flex list-none flex-col p-0">
                  {data.yours.map((item) => {
                    const Icon = KIND_ICON[item.kind] ?? Route;
                    return (
                      <li key={`${item.kind}-${item.id}`} className="border-b border-divider last:border-b-0">
                        <Link to={item.link} className="flex items-center gap-3 py-3 no-underline">
                          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-cream text-navy">
                            <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-sm font-semibold text-navy">{item.title}</span>
                            <span className="text-xs text-ink-3">{item.detail}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}
            {data.people.length > 0 && (
              <Section title="People" more={data.more_people && <MoreLink to={`/community/explore?q=${encoded}`}>See more people</MoreLink>}>
                <ul className="m-0 mt-1 flex list-none flex-col divide-y divide-divider p-0">
                  {data.people.map((person) => (
                    <PersonRow key={person.username} person={person} compact />
                  ))}
                </ul>
              </Section>
            )}
            {data.circles.length > 0 && (
              <Section title="Growth Circles" more={<MoreLink to={`/community/circles?tab=all&q=${encoded}`}>See all</MoreLink>}>
                <ul className="m-0 mt-2 flex list-none flex-col p-0">
                  {data.circles.map((c) => (
                    <li key={c.id} className="border-b border-divider last:border-b-0">
                      <Link to={`/community/circles/${c.id}`} className="flex items-center gap-3 py-3 no-underline">
                        <CircleTile name={c.name} colour={c.colour} />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold text-navy">{c.name}</span>
                          <span className="text-xs text-ink-3">
                            {c.member_count} {c.member_count === 1 ? "member" : "members"}
                            {c.visibility === "private" ? " · Private" : ""}
                            {c.membership === "member" ? " · You're in" : ""}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {data.challenges.length > 0 && (
              <Section title="Challenges">
                <ul className="m-0 mt-2 flex list-none flex-col p-0">
                  {data.challenges.map((c) => (
                    <li key={c.id} className="border-b border-divider last:border-b-0">
                      <Link to={`/community/challenges/${c.id}`} className="flex items-center gap-3 py-3 no-underline">
                        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#FBEFE3] text-[#B4541E]">
                          <Trophy size={16} strokeWidth={1.8} aria-hidden="true" />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold text-navy">{c.title}</span>
                          <span className="text-xs text-ink-3">
                            {c.days} days · {c.participants} {c.participants === 1 ? "person" : "people"}
                            {c.joined ? " · Joined" : ""}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
