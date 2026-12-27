import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Avatar, Button, EmptyState, LoadError, Skeleton, useToast } from "../../../components/ui";
import { identityHeading } from "../../../lib/identity";
import { useAccount } from "../../auth/AccountContext";
import MessageButton from "../../messages/MessageButton";
import { CARD } from "../CommunityLayout";
import { FollowButton, PersonRow } from "../People";
import { getFollowers, getFollowing, suggestedPeople } from "../communityService";
import InvitePartnerDialog from "./InvitePartnerDialog";
import { acceptPartner, declinePartner, getPartners, getSuggestedPartners } from "./partnerService";

function ago(value) {
  if (!value) return null;
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
const SINCE = new Intl.DateTimeFormat("en", { month: "short" });

/** /community/connections — Connections.html, ConnectionsM.html. */
export default function ConnectionsPage() {
  const { user } = useAccount();
  const [tab, setTab] = useState("accountability");
  const [mine, setMine] = useState(null);
  const [error, setError] = useState(null);
  const [counts, setCounts] = useState({});

  const load = useCallback(() => {
    setError(null);
    return getPartners().then(setMine).catch(setError);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!user?.username) return;
    Promise.all([getFollowers(user.username), getFollowing(user.username)])
      .then(([a, b]) => setCounts({ followers: a.length, following: b.length }))
      .catch(() => {});
  }, [user?.username]);

  const tabs = [
    ["accountability", "Accountability"],
    ["followers", `Followers${counts.followers != null ? ` ${counts.followers}` : ""}`],
    ["following", `Following${counts.following != null ? ` ${counts.following}` : ""}`],
    ["suggested", "Suggested"],
  ];

  const side = (
    <div className="flex flex-col gap-3">
      <Requests mine={mine} error={error} onChange={load} />
      <YourPartners mine={mine} />
    </div>
  );

  return (
    <>
      <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_310px] md:gap-[18px]">
        <div className="flex min-w-0 flex-col gap-3">
          {/* On phone, requests come first (ConnectionsM.html). */}
          <div className="md:hidden">
            <Requests mine={mine} error={error} onChange={load} />
          </div>
          <div role="tablist" aria-label="Connections" className="flex gap-1 overflow-x-auto border-b border-line px-4 md:px-0">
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
          {tab === "accountability" && <Potential mine={mine} onInvited={load} />}
          {tab === "followers" && <PeopleTab load={() => getFollowers(user.username)} empty="No followers yet. Share an update or join a circle so people can find you." />}
          {tab === "following" && <PeopleTab load={() => getFollowing(user.username)} empty="You're not following anyone yet. Explore finds people on journeys like yours." />}
          {tab === "suggested" && <PeopleTab load={suggestedPeople} empty="No suggestions right now. Add interests to your profile to see more people." />}
          <div className="md:hidden">
            <YourPartners mine={mine} />
          </div>
        </div>
        <div className="hidden md:block">{side}</div>
      </div>
    </>
  );
}

function Requests({ mine, error, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  if (error) return <div className={`p-4 ${CARD}`}><LoadError what="your partner requests" onRetry={onChange} /></div>;
  const incoming = mine?.incoming ?? [];
  if (!incoming.length) return null;

  async function answer(item, yes) {
    setBusy(item.id);
    try {
      if (yes) {
        await acceptPartner(item.id);
        toast.show(`You and ${item.person.name.split(" ")[0]} are now accountability partners.`);
      } else {
        await declinePartner(item.id);
        toast.show("Invitation declined. They won't be told.");
      }
      onChange();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="partner-requests" className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="partner-requests" className="m-0 font-display text-[17px] font-semibold text-navy">
        Requests <span className="ml-1 font-sans text-xs font-normal text-ink-3">{incoming.length} new</span>
      </h2>
      {incoming.map((item) => (
        <div key={item.id} className="flex gap-3">
          <Avatar name={item.person.name} photoId={item.person.photo_id} tone="rose" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="m-0 text-sm text-navy">
              <Link to={`/u/${item.person.username}`} className="font-bold text-navy">
                {item.person.name}
              </Link>{" "}
              wants to be accountability partners{item.journey_title ? " for " : ""}
              {item.journey_title && <strong>{item.journey_title}</strong>}
            </p>
            {item.note && <p className="m-0 text-[13px] text-ink-2">“{item.note}”</p>}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => answer(item, true)} disabled={busy === item.id} className="flex-1 md:flex-none">
                Accept
              </Button>
              <Button size="sm" variant="secondary" onClick={() => answer(item, false)} disabled={busy === item.id} className="flex-1 md:flex-none">
                Decline
              </Button>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

function YourPartners({ mine }) {
  if (!mine) return <Skeleton className="h-24 w-full" rounded="rounded-card" />;
  const partners = mine.partners;
  const outgoing = mine.outgoing;
  return (
    <section aria-labelledby="your-partners" className={`flex flex-col gap-1 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="your-partners" className="m-0 mb-1 font-display text-[17px] font-semibold text-navy">
        Your partners {partners.length > 0 && <span className="ml-1 font-sans text-xs font-normal text-ink-3">{partners.length} active</span>}
      </h2>
      {partners.length === 0 && <p className="m-0 text-[13px] text-ink-3">No partners yet. Invite someone on a similar journey to keep each other going.</p>}
      {partners.map((p) => (
        <Link key={p.id} to={`/community/connections/partners/${p.id}`} className="-mx-2 flex items-center gap-3 rounded-row px-2 py-2 text-navy no-underline hover:bg-hover hover:no-underline">
          <Avatar name={p.person.name} photoId={p.person.photo_id} size="sm" tone="blue" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{p.person.name}</span>
            <span className="text-xs text-ink-3">
              Since {p.since ? SINCE.format(new Date(p.since)) : "recently"}
              {p.last_checkin_at ? ` · checked in ${ago(p.last_checkin_at)}` : " · no check-ins yet"}
            </span>
          </span>
          <ChevronRight size={16} className="text-ink-3" aria-hidden="true" />
        </Link>
      ))}
      {outgoing.length > 0 && (
        <p className="m-0 mt-2 border-t border-divider pt-2 text-xs text-ink-3">
          Waiting for {outgoing.map((o) => o.person.name.split(" ")[0]).join(", ")} to answer your {outgoing.length === 1 ? "invitation" : "invitations"}.
        </p>
      )}
    </section>
  );
}

function Potential({ mine, onInvited }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState(null);
  const [inviting, setInviting] = useState(null);
  const load = useCallback(() => {
    setError(null);
    return getSuggestedPartners().then(setPeople).catch(setError);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section aria-labelledby="potential-partners" className={`overflow-hidden ${CARD} rounded-none md:rounded-card`}>
      <h2 id="potential-partners" className="m-0 border-b border-divider px-4 py-3.5 font-display text-[17px] font-semibold text-navy">
        Potential <span className="hidden md:inline">accountability </span>partners <span className="ml-1 hidden font-sans text-xs font-normal text-ink-3 md:inline">Based on your journeys, circles and interests</span>
      </h2>
      {error ? (
        <LoadError what="suggestions" onRetry={load} />
      ) : !people ? (
        <div className="flex flex-col gap-3 p-4" aria-hidden="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : people.length === 0 ? (
        <EmptyState title="No suggestions yet" action={<Button to="/community/circles" size="sm" variant="secondary">Find a Growth Circle</Button>}>
          Public journeys, circles and interests help us suggest people. {mine?.partners.length >= mine?.max ? "You also have the most partners you can have at once." : ""}
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {people.map(({ person, reason }) => (
            <li key={person.id} className="flex flex-col gap-3 border-t border-divider px-4 py-4 first:border-t-0">
              <div className="flex gap-3">
              <Link to={`/u/${person.username}`} tabIndex={-1} aria-hidden="true">
                <Avatar name={person.name} photoId={person.photo_id} size="md" tone="amber" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link to={`/u/${person.username}`} className="text-[15px] font-semibold text-navy no-underline hover:underline">
                  {person.name}
                </Link>
                <span className="text-[13px] text-ink-2">{[person.headline ? identityHeading(person.headline) : null, person.location].filter(Boolean).join(" · ")}</span>
                <span className="text-xs text-coral">{reason}</span>
              </div>
              </div>
                <div className="flex flex-wrap gap-2 pl-[52px] md:pl-0">
                  <Button size="sm" onClick={() => setInviting(person)}>
                    Invite as partner
                  </Button>
                  <MessageButton username={person.username} name={person.name} />
                  <span className="hidden md:inline-flex">
                    <FollowButton username={person.username} following={person.following} quiet />
                  </span>
                </div>
            </li>
          ))}
        </ul>
      )}
      <InvitePartnerDialog
        person={inviting}
        onClose={() => setInviting(null)}
        onSent={() => {
          setPeople((list) => list?.filter((p) => p.person.id !== inviting?.id));
          onInvited();
        }}
      />
    </section>
  );
}

function PeopleTab({ load, empty }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => (setError(null), load().then(setPeople).catch(setError)), []);
  useEffect(() => {
    run();
  }, [run]);
  return (
    <section className={`px-4 ${CARD} rounded-none md:rounded-card`}>
      {error ? (
        <LoadError what="this list" onRetry={run} />
      ) : !people ? (
        <div className="flex flex-col gap-3 py-4" aria-hidden="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : people.length === 0 ? (
        <p className="m-0 py-8 text-center text-sm text-ink-3">{empty}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-divider p-0">
          {people.map((p) => (
            <PersonRow key={p.id} person={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
