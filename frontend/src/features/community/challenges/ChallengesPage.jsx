import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button, EmptyState, LoadError, Skeleton, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { dotOf, getChallenges, joinChallenge, metaLine, tileOf } from "./challengeService";

/** /community/challenges — ChallengesList.html, ChallengesListM.html. */
export default function ChallengesPage() {
  const [tab, setTab] = useState("discover");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return getChallenges(tab).then(setData).catch(setError);
  }, [tab]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const counts = data?.counts ?? {};
  const tabs = [
    ["discover", "Discover"],
    ["joined", `Joined${counts.joined ? ` ${counts.joined}` : ""}`],
    ["completed", `Completed${counts.completed ? ` ${counts.completed}` : ""}`],
  ];

  function replace(updated) {
    setData((d) => ({
      ...d,
      challenges: d.challenges.map((c) => (c.id === updated.id ? updated : c)),
      counts: { ...d.counts, joined: (d.counts.joined ?? 0) + 1 },
    }));
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Challenges" className="flex gap-1 overflow-x-auto border-b border-line px-4 md:px-0">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] md:text-sm ${tab === key ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2 hover:text-navy"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <div className={CARD}>
          <LoadError what="challenges" onRetry={load} />
        </div>
      ) : !data ? (
        <div className="grid gap-3 px-4 md:grid-cols-2 md:px-0 lg:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-[220px] w-full" rounded="rounded-card" />
          ))}
        </div>
      ) : data.challenges.length === 0 ? (
        <div className={`${CARD} rounded-none md:rounded-card`}>
          <EmptyState
            title={tab === "completed" ? "No finished challenges yet" : "You haven't joined a challenge yet"}
            action={
              <Button size="sm" variant="secondary" onClick={() => setTab("discover")}>
                Discover challenges
              </Button>
            }
          >
            {tab === "completed" ? "Challenges you take part in show here when they end." : "Pick one to start. Missing a day never disqualifies you."}
          </EmptyState>
        </div>
      ) : (
        <>
          {/* Phone: a compact list (ChallengesListM.html). */}
          <ul className={`m-0 list-none p-0 md:hidden ${CARD} rounded-none`}>
            {data.challenges.map((c) => (
              <PhoneRow key={c.id} c={c} onJoined={replace} />
            ))}
          </ul>
          <div className="px-4 md:hidden">
            <Button to="/community/challenges/new" variant="secondary" size="sm" className="w-full">
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              Create a challenge
            </Button>
          </div>
          <ul className="m-0 hidden list-none gap-3.5 p-0 md:grid md:grid-cols-2 lg:grid-cols-3">
            {data.challenges.map((c) => (
              <ChallengeCard key={c.id} c={c} onJoined={replace} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function useJoin(c, onJoined) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function join() {
    setBusy(true);
    try {
      const updated = await joinChallenge(c.id);
      onJoined(updated);
      toast.show(updated.me?.status === "active" ? "You're in. Day 1 starts today." : "You're in. We'll see you on day 1.");
      navigate(`/community/challenges/${c.id}`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }
  return [join, busy];
}

function Badge({ c }) {
  const me = c.me;
  if (!me) return null;
  if (me.status === "ended") {
    return me.completed ? (
      <span className="inline-flex rounded-md bg-[#E5ECFA] px-1.5 py-0.5 text-[11px] font-semibold text-[#2F5FD0]">Completed</span>
    ) : (
      <span className="inline-flex rounded-md bg-sand px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">Finished</span>
    );
  }
  if (me.status === "upcoming") return <span className="inline-flex rounded-md bg-coral-tint px-1.5 py-0.5 text-[11px] font-semibold text-coral">Joined · starts soon</span>;
  return <span className="inline-flex rounded-md bg-coral-tint px-1.5 py-0.5 text-[11px] font-semibold text-coral">Joined · Day {me.day}</span>;
}

function ChallengeCard({ c, onJoined }) {
  const [join, busy] = useJoin(c, onJoined);
  const to = `/community/challenges/${c.id}`;
  return (
    <li className={`flex flex-col gap-1.5 p-2.5 ${CARD}`}>
      <Link to={to} className={`flex h-20 items-end rounded-[14px] px-3 pb-2.5 no-underline hover:no-underline ${tileOf(c.category)}`} tabIndex={-1} aria-hidden="true">
        <span className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] text-navy">{c.days} days</span>
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 px-0.5 pt-1">
        <Link to={to} className="text-[15px] font-semibold text-navy no-underline hover:underline">
          {c.title}
        </Link>
        <span className="flex items-center gap-1.5 text-[13px] text-navy">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: dotOf(c.category) }} aria-hidden="true" />
          {c.category_label}
        </span>
        <span className="text-xs text-ink-3">{metaLine(c)}</span>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          {c.me ? (
            <>
              <Badge c={c} />
              {c.me.status === "active" &&
                (c.me.checked_today ? (
                  <Button to={to} size="sm" variant="secondary">
                    Checked in
                  </Button>
                ) : (
                  <Button to={to} size="sm">
                    Check in
                  </Button>
                ))}
            </>
          ) : (
            <Button variant="secondary" size="sm" className="w-full" onClick={join} disabled={busy}>
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              {busy ? "Joining…" : "Join challenge"}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

function PhoneRow({ c, onJoined }) {
  const [join, busy] = useJoin(c, onJoined);
  const to = `/community/challenges/${c.id}`;
  const me = c.me;
  let line = metaLine(c);
  if (me?.status === "active") line = `Day ${me.day} · ${c.participants.toLocaleString()} taking part`;
  if (me?.status === "ended") line = `${me.completed ? "Completed" : "Did"} ${me.done} of ${c.days}`;
  return (
    <li className="flex items-center gap-3 border-t border-divider px-4 py-3 first:border-t-0">
      <Link to={to} className={`flex h-12 w-12 flex-none items-center justify-center rounded-[12px] font-display text-lg font-bold text-navy no-underline hover:no-underline ${tileOf(c.category)}`} aria-hidden="true" tabIndex={-1}>
        {c.days}
      </Link>
      <Link to={to} className="flex min-w-0 flex-1 flex-col text-navy no-underline hover:no-underline">
        <span className="truncate text-sm font-semibold">{c.title}</span>
        <span className="truncate text-xs text-ink-3">{line}</span>
      </Link>
      {!me ? (
        <Button size="sm" variant="secondary" onClick={join} disabled={busy}>
          Join
        </Button>
      ) : me.status === "active" ? (
        <Button to={to} size="sm" variant={me.checked_today ? "secondary" : "primary"}>
          {me.checked_today ? "Done" : "Check in"}
        </Button>
      ) : me.status === "ended" ? (
        <span className="text-xs font-semibold text-ink-3">Done</span>
      ) : (
        <span className="text-xs font-semibold text-coral">Joined</span>
      )}
    </li>
  );
}
