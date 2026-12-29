import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronRight, Flag, Lock, Plus, Settings, Shield, UserPlus } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Avatar, Button, Chip, Dialog, EmptyState, LoadError, Skeleton, useToast } from "../../../components/ui";
import { identityHeading } from "../../../lib/identity";
import { useAccount } from "../../auth/AccountContext";
import { CARD } from "../CommunityLayout";
import CreatePostDialog from "../CreatePostDialog";
import PostCard from "../PostCard";
import ReportDialog from "../../safety/ReportDialog";
import {
  decideJoinRequest,
  getCheckin,
  getCircle,
  getCircleMembers,
  getCirclePosts,
  getJoinRequests,
  leaveCircle,
} from "../communityService";
import { POST_TYPES } from "../postTypes";
import JoinButton from "./JoinCircle";
import CircleEvents from "./CircleEvents";
import { CategoryDot, CircleTile, VisibilityLabel, memberLine } from "./circleStyle";

const ROLE_LABELS = { owner: "Owner", admin: "Admin", moderator: "Moderator" };

function dayLabel(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

function dayName(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long" });
}

function PostsSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {[0, 1].map((i) => (
        <div key={i} className={`flex flex-col gap-3 p-4 ${CARD}`}>
          <div className="flex gap-3">
            <Skeleton className="h-10 w-10" rounded="rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}

/* Header */

function Header({ circle, onJoinChange, onLeave }) {
  const toast = useToast();
  const isMember = circle.membership === "member";

  async function invite() {
    const url = `${window.location.origin}/community/circles/${circle.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copied. Send it to someone you'd like to invite.");
    } catch {
      toast.show(`Copy this link to invite someone: ${url}`);
    }
  }

  const meta = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
      <VisibilityLabel visibility={circle.visibility} suffix=" circle" />
      <span className="hidden md:inline">
        <CategoryDot category={circle.category} long />
      </span>
      {circle.topic && <span className="hidden md:inline">Journey topic: {circle.topic}</span>}
      <span className="md:hidden">{memberLine(circle)}</span>
    </div>
  );

  return (
    <div className="bg-white md:rounded-t-card">
      <div className="h-[72px] bg-[#23395E] md:h-24 md:rounded-t-card" aria-hidden="true" />
      <div className="px-4 pb-4 md:px-6 md:pb-4">
        <CircleTile name={circle.name} colour={circle.colour} size="lg" filled className="-mt-9 border-4 border-white md:-mt-9" />
        <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy md:text-[26px]">{circle.name}</h1>
            <p className="m-0 max-w-[680px] text-sm leading-relaxed text-ink-2 md:text-[15px]">{circle.purpose}</p>
            {meta}
          </div>
          <div className="flex flex-col gap-2.5 md:items-end">
            <div className="hidden items-center gap-2 text-xs text-ink-2 md:flex">
              {circle.member_preview.length > 0 && (
                <span className="flex">
                  {circle.member_preview.map((p, i) => (
                    <Avatar key={p.id} name={p.name} photoId={p.photo_id} size="sm" tone="blue" ring className={`!h-7 !w-7 !text-[10px] ${i ? "-ml-2" : ""}`} />
                  ))}
                </span>
              )}
              {memberLine(circle)}
            </div>
            <div className="flex gap-2">
              {isMember ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onLeave}
                  className="flex-1 !border-coral !text-coral md:flex-none"
                  aria-label={circle.role === "owner" ? "Joined. You own this circle" : `Joined. Leave ${circle.name}`}
                >
                  <Check size={15} strokeWidth={2} aria-hidden="true" />
                  Joined
                </Button>
              ) : (
                <div className="flex-1 md:flex-none [&>*]:w-full">
                  <JoinButton circle={circle} onChange={onJoinChange} />
                </div>
              )}
              {(circle.visibility === "public" || circle.can_moderate) && (
                <Button variant="secondary" size="sm" onClick={invite} className="flex-1 md:flex-none">
                  <UserPlus size={15} strokeWidth={1.8} aria-hidden="true" />
                  Invite
                </Button>
              )}
              {circle.can_moderate && (
                <Button to={`/community/circles/${circle.id}/manage/members`} size="sm" className="md:flex-none" aria-label="Manage circle">
                  <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span className="hidden md:inline">Manage circle</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Right-hand cards */

function CheckinCard({ circle, summary, onPrepare }) {
  if (!summary?.enabled) return null;
  const share = summary.active_last_week ? Math.round((summary.checked_in_last_week / summary.active_last_week) * 100) : 0;
  return (
    <section aria-labelledby="checkin-title" className={`flex flex-col gap-2.5 p-4 ${CARD}`}>
      <span className="text-xs text-ink-3">Weekly check-in · {dayLabel(summary.saturday)}</span>
      <h2 id="checkin-title" className="m-0 text-[15px] font-semibold text-navy">
        {summary.prompt || "What did you ship this week?"}
      </h2>
      <div className="h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden="true">
        <div className="h-full rounded-full bg-coral" style={{ width: `${share}%` }} />
      </div>
      <span className="text-xs text-ink-3">
        {summary.active_last_week
          ? `${summary.checked_in_last_week} of ${summary.active_last_week} active ${summary.active_last_week === 1 ? "member" : "members"} checked in last week`
          : "No check-ins last week yet. Be the first this week."}
      </span>
      {circle.membership === "member" && canAdd(circle) && (
        <Button size="sm" onClick={onPrepare} className="w-full" variant={summary.done_this_week ? "secondary" : "primary"}>
          {summary.done_this_week ? "Add to this week's check-in" : "Prepare my check-in"}
        </Button>
      )}
      {summary.done_this_week && <span className="text-xs text-progress">You've checked in this week.</span>}
    </section>
  );
}

function RulesCard({ circle }) {
  const [reporting, setReporting] = useState(false);
  const mods = circle.moderators;
  const canReport = circle.membership === "member" && !circle.can_moderate;
  if (!circle.rules.length && !mods.length && !canReport) return null;
  const others = mods.length - 1;
  return (
    <section aria-labelledby="rules-title" className={`flex flex-col gap-3 p-4 ${CARD}`}>
      {circle.rules.length > 0 && (
        <>
          <h2 id="rules-title" className="m-0 text-[15px] font-semibold text-navy">
            Circle rules
          </h2>
          <ol className="m-0 flex flex-col gap-1.5 list-decimal pl-5 text-sm text-navy">
            {circle.rules.map((rule, i) => (
              <li key={i}>{rule}</li>
            ))}
          </ol>
        </>
      )}
      {mods.length > 0 && (
        <p className={`m-0 flex items-center gap-2 text-xs text-ink-3 ${circle.rules.length ? "border-t border-divider pt-3" : ""}`}>
          <Shield size={14} strokeWidth={1.8} aria-hidden="true" />
          Moderated by {mods[0]}
          {others > 0 ? ` and ${others} ${others === 1 ? "other" : "others"}` : ""}
        </p>
      )}
      {canReport && (
        <button type="button" onClick={() => setReporting(true)} className="flex items-center gap-2 self-start text-xs font-semibold text-coral hover:underline">
          <Flag size={14} strokeWidth={1.8} aria-hidden="true" />
          Report this circle
        </button>
      )}
      <ReportDialog onClose={() => setReporting(false)} target={reporting ? { type: "circle", id: circle.id, circleId: circle.id, name: circle.name } : null} />
    </section>
  );
}

function RequestsCard({ circle, onDecided }) {
  const toast = useToast();
  const [requests, setRequests] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!circle.can_moderate || !circle.pending_requests) return;
    getJoinRequests(circle.id)
      .then(setRequests)
      .catch(() => setRequests([]));
  }, [circle.id, circle.can_moderate, circle.pending_requests]);

  if (!circle.can_moderate || !requests?.length) return null;

  async function decide(request, decision) {
    setBusy(request.id);
    try {
      const result = await decideJoinRequest(circle.id, request.id, decision);
      setRequests((list) => list.filter((r) => r.id !== request.id));
      toast.show(decision === "approve" ? `${request.person.name} can now see inside the circle.` : "Request declined.");
      onDecided(result.member_count);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="requests-title" className={`flex flex-col gap-1 p-4 ${CARD}`}>
      <h2 id="requests-title" className="m-0 text-[15px] font-semibold text-navy">
        Requests to join <span className="text-sm font-normal text-ink-3">{requests.length}</span>
      </h2>
      <ul className="m-0 list-none divide-y divide-divider p-0">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 py-3">
            <div className="flex items-center gap-2.5">
              <Avatar name={r.person.name} photoId={r.person.photo_id} size="sm" tone="amber" />
              <Link to={`/u/${r.person.username}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-navy no-underline hover:underline">
                {r.person.name}
              </Link>
            </div>
            {r.answer && <p className="m-0 rounded-[12px] bg-cream px-3 py-2 text-[13px] text-navy">{r.answer}</p>}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => decide(r, "approve")} disabled={busy === r.id} className="flex-1">
                Approve
              </Button>
              <Button size="sm" variant="secondary" onClick={() => decide(r, "decline")} disabled={busy === r.id} className="flex-1">
                Decline
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Posting, replying and check-ins are open: not muted, not suspended or archived. */
const canAdd = (circle) => !circle.muted && (!circle.state || circle.state === "open");

const UNTIL = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });

/** A suspended or archived circle can be read but not added to. */
function StateNotice({ circle }) {
  if (!circle.state || circle.state === "open") return null;
  const suspended = circle.state === "suspended";
  return (
    <p role="status" className="m-0 mx-4 flex gap-3 rounded-2xl border border-[#F3C9C2] bg-[#FDF1EE] px-4 py-3 text-sm text-navy md:mx-0">
      <Lock size={16} strokeWidth={1.8} className="mt-0.5 flex-none text-danger" aria-hidden="true" />
      <span>
        {suspended ? (
          <>
            <strong>This circle is suspended by the Becoming team{circle.state_until ? ` until ${UNTIL.format(new Date(circle.state_until))}` : ""}.</strong> You can still read it, but posting,
            replies and joining are paused.{circle.state_reason ? ` Reason: ${circle.state_reason}.` : ""}
          </>
        ) : (
          <>
            <strong>This circle has been archived.</strong> You can still read it, but nothing new can be added.
          </>
        )}
      </span>
    </p>
  );
}

/* Tabs */

function Composer({ circle, onOpen }) {
  const { user } = useAccount();
  if (circle.state && circle.state !== "open") return null; // The notice at the top explains.
  if (circle.muted) {
    return <p className={`m-0 px-4 py-3 text-sm text-ink-2 ${CARD}`}>You're muted in this circle for now. You can still read and encourage.</p>;
  }
  return (
    <section aria-label={`Share with ${circle.name}`} className={`p-4 ${CARD}`}>
      <div className="flex items-center gap-3">
        <Avatar name={user?.name} photoId={user?.photo_id} tone="forest" className="!h-11 !w-11 !text-sm" />
        <button
          type="button"
          onClick={() => onOpen("progress")}
          className="h-11 min-w-0 flex-1 truncate rounded-full border border-field px-4 text-left text-sm text-ink-3 hover:bg-hover"
        >
          Share with {circle.name}…
        </button>
      </div>
      <div className="mt-3 hidden flex-wrap items-center gap-1.5 md:flex">
        <span className="mr-1 text-xs text-ink-3">Post as</span>
        {POST_TYPES.filter((t) => t.key !== "new_journey").map((t) => (
          <Chip key={t.key} onClick={() => onOpen(t.key)}>
            {t.key === "resource" ? "Resource" : t.label}
          </Chip>
        ))}
      </div>
    </section>
  );
}

function PostList({ circle, tab, version, onOpen, onReplyCount }) {
  const [sort, setSort] = useState("helpful");
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setPosts(null);
    setError(null);
    getCirclePosts(circle.id, { tab, sort: tab === "discussions" ? sort : "newest" })
      .then((list) => live && setPosts(list))
      .catch((err) => live && setError(err));
    return () => {
      live = false;
    };
  }, [circle.id, tab, sort, version, attempt]);

  const empty = {
    discussions: ["No discussions yet", "Start one: share where you are, a lesson, or a question for the circle."],
    checkins: ["No check-ins yet", "Check-ins are short weekly updates: what you shipped and what's next."],
    resources: ["No resources yet", "Share a link, a guide or a tool that helped you."],
  }[tab];

  return (
    <div className="flex flex-col gap-3">
      {tab === "discussions" && (
        <div className="flex items-center gap-3 px-4 md:px-0">
          <span className="h-px flex-1 bg-line" aria-hidden="true" />
          <label className="flex items-center gap-1 text-xs text-ink-3">
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="border-0 bg-transparent py-1 text-xs font-semibold text-navy">
              <option value="helpful">Most helpful</option>
              <option value="newest">Newest</option>
            </select>
          </label>
        </div>
      )}
      {error ? (
        <div className={CARD}>
          <LoadError what="posts" onRetry={() => setAttempt((n) => n + 1)} />
        </div>
      ) : !posts ? (
        <PostsSkeleton />
      ) : posts.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            title={empty[0]}
            action={
              canAdd(circle) && (
                <Button size="sm" onClick={() => onOpen(tab === "resources" ? "resource" : "progress", tab === "checkins")}>
                  <Plus size={15} strokeWidth={2} aria-hidden="true" />
                  {tab === "checkins" ? "Check in" : "Write a post"}
                </Button>
              )
            }
          >
            {empty[1]}
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-2 md:gap-3">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} showCircle={false} canModerate={circle.can_moderate} onRemoved={(id) => (setPosts((list) => list.filter((p) => p.id !== id)), onReplyCount?.())} />
          ))}
        </div>
      )}
    </div>
  );
}

function MembersTab({ circle }) {
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setError(null);
    getCircleMembers(circle.id)
      .then(setMembers)
      .catch(setError);
  }, [circle.id, circle.member_count, attempt]);

  return (
    <section aria-label="Members" className={`px-4 py-1 ${CARD}`}>
      {error ? (
        <LoadError what="members" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !members ? (
        <div className="flex flex-col gap-3 py-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <ul className="m-0 list-none divide-y divide-divider p-0">
          {members.map(({ person, role }) => (
            <li key={person.id} className="flex items-center gap-3 py-3">
              <Avatar name={person.name} photoId={person.photo_id} tone="amber" />
              <span className="flex min-w-0 flex-1 flex-col">
                {person.username ? (
                  <Link to={`/u/${person.username}`} className="truncate text-sm font-semibold text-navy no-underline hover:underline">
                    {person.name}
                  </Link>
                ) : (
                  <span className="truncate text-sm font-semibold text-navy">{person.name}</span>
                )}
                {person.headline && <span className="truncate text-xs text-ink-3">{identityHeading(person.headline)}</span>}
              </span>
              {ROLE_LABELS[role] && <span className="rounded-lg bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-2">{ROLE_LABELS[role]}</span>}
              {person.is_me && <span className="text-xs text-ink-3">You</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AboutTab({ circle }) {
  const created = new Date(circle.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return (
    <section aria-label="About" className={`flex flex-col gap-4 p-4 md:p-5 ${CARD}`}>
      <div>
        <h2 className="m-0 text-[15px] font-semibold text-navy">Purpose</h2>
        <p className="mb-0 mt-1.5 text-sm leading-relaxed text-navy">{circle.purpose}</p>
      </div>
      <dl className="m-0 grid gap-3 text-sm md:grid-cols-2">
        <div>
          <dt className="text-xs text-ink-3">Category</dt>
          <dd className="m-0 mt-0.5 text-navy">
            <CategoryDot category={circle.category} long />
          </dd>
        </div>
        {circle.topic && (
          <div>
            <dt className="text-xs text-ink-3">Journey topic</dt>
            <dd className="m-0 mt-0.5 text-navy">{circle.topic}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-ink-3">Who can join</dt>
          <dd className="m-0 mt-0.5 text-navy">{circle.visibility === "private" ? "People ask to join; a moderator approves" : "Anyone can join"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Started</dt>
          <dd className="m-0 mt-0.5 text-navy">{created}</dd>
        </div>
        {circle.weekly_checkins && (
          <div>
            <dt className="text-xs text-ink-3">Check-ins</dt>
            <dd className="m-0 mt-0.5 text-navy">Every Saturday</dd>
          </div>
        )}
      </dl>
      {circle.rules.length > 0 && (
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-navy">Rules</h2>
          <ol className="mb-0 mt-1.5 flex flex-col gap-1.5 list-decimal pl-5 text-sm text-navy">
            {circle.rules.map((rule, i) => (
              <li key={i}>{rule}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function Locked({ circle }) {
  return (
    <div className={CARD}>
      <EmptyState title={circle.visibility === "private" ? "This circle is private" : "Join to see the discussions"}>
        {circle.visibility === "private"
          ? circle.membership === "pending"
            ? "Your request has been sent. You'll see inside once a moderator approves it."
            : "Only approved members can see what's shared here. Ask to join and a moderator will look at your request."
          : "Posts in a circle are for its members. Join to read along, ask questions and share your progress."}
      </EmptyState>
    </div>
  );
}

/** /community/circles/:id — CircleDetails.html and CircleDetailsM.html. */
export default function CircleDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [circle, setCircle] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("discussions");
  const [checkin, setCheckin] = useState(null);
  const [composer, setComposer] = useState(null);
  const [version, setVersion] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getCircle(id)
      .then(setCircle)
      .catch(setError);
  }, [id]);
  useEffect(() => {
    setCircle(null);
    load();
  }, [load]);

  const isMember = circle?.membership === "member";
  useEffect(() => {
    if (!isMember || !circle?.weekly_checkins) return setCheckin(null);
    getCheckin(id)
      .then(setCheckin)
      .catch(() => setCheckin(null));
  }, [id, isMember, circle?.weekly_checkins, version]);

  async function leave() {
    setBusy(true);
    try {
      const updated = await leaveCircle(id);
      setLeaving(false);
      setCircle(updated);
      toast.show(`You left ${circle.name}.`);
      if (updated.visibility === "private") navigate("/community/circles", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar title="Growth Circle" fallback="/community/circles" />
        <div className={`m-4 md:mx-auto md:my-10 md:max-w-[640px] ${CARD}`}>
          {error.status === 404 ? (
            <EmptyState title="We couldn't find that circle" action={<Button size="sm" to="/community/circles">See Growth Circles</Button>}>
              It may have been deleted, or the link is wrong.
            </EmptyState>
          ) : (
            <LoadError what="this circle" onRetry={load} />
          )}
        </div>
      </>
    );
  }
  if (!circle) {
    return (
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 md:px-6 md:pt-8" aria-hidden="true">
        <Skeleton className="h-[260px] w-full" rounded="md:rounded-card" />
        <PostsSkeleton />
      </div>
    );
  }

  const canSeeOverview = circle.visibility === "public" || isMember;
  const tabs = isMember
    ? [
        { id: "discussions", label: "Discussions" },
        ...(circle.weekly_checkins ? [{ id: "checkins", label: "Check-ins" }] : []),
        { id: "resources", label: "Resources", count: circle.resource_count || null },
        { id: "members", label: "Members", count: circle.member_count },
        { id: "about", label: "About" },
      ]
    : [{ id: "about", label: "About" }, ...(canSeeOverview ? [{ id: "members", label: "Members", count: circle.member_count }] : [])];
  // Outside the circle only About and Members exist; fall back to the first tab.
  const current = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  const open = (type = "progress", asCheckin = false) => setComposer({ type, checkin: asCheckin });
  const onJoinChange = (updated) => {
    setCircle(updated);
    if (updated.membership === "member") setTab("discussions");
  };

  const side = (
    <>
      <RequestsCard circle={circle} onDecided={(count) => setCircle((c) => ({ ...c, member_count: count, pending_requests: Math.max(0, c.pending_requests - 1) }))} />
      {isMember && <CheckinCard circle={circle} summary={checkin} onPrepare={() => open("progress", true)} />}
      {isMember && <CircleEvents circleId={circle.id} />}
      {canSeeOverview && <RulesCard circle={circle} />}
    </>
  );

  return (
    <>
      <PhoneBackBar title="Growth Circle" fallback="/community/circles" />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 pb-24 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community/circles" className="text-ink-3">
            Growth Circles
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            {circle.name}
          </span>
        </nav>

        <StateNotice circle={circle} />
        <div className="md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]">
          <Header circle={circle} onJoinChange={onJoinChange} onLeave={() => (circle.role === "owner" ? toast.show("You own this circle. Delete it from Manage circle, or hand it to another admin first.") : setLeaving(true))} />
          <div className="border-t border-divider bg-white px-2 md:rounded-b-card md:px-4">
            <div role="tablist" aria-label="Circle sections" className="flex gap-1 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={current === t.id}
                  onClick={() => setTab(t.id)}
                  className={`-mb-px min-h-12 whitespace-nowrap border-b-2 px-3 text-[13px] md:text-sm ${
                    current === t.id ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2 hover:text-navy"
                  }`}
                >
                  {t.label}
                  {t.count ? ` ${t.count.toLocaleString()}` : ""}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Phone: the check-in strip sits above the posts */}
        {isMember && checkin?.enabled && current === "discussions" && canAdd(circle) && (
          <div className="flex items-center gap-3 border-y border-line bg-cream px-4 py-3 md:hidden">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold text-navy">{dayName(checkin.day ?? checkin.saturday)} check-in</span>
              <span className="text-xs text-ink-2">
                {checkin.done_this_week
                  ? "You've checked in this week"
                  : checkin.active_last_week
                    ? `${checkin.checked_in_last_week} of ${checkin.active_last_week} checked in last week`
                    : "Be the first to check in this week"}
              </span>
            </div>
            <Button size="sm" onClick={() => open("progress", true)}>
              {checkin.done_this_week ? "Add more" : "Prepare"}
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_390px] md:items-start md:gap-[14px]">
          <div className="flex min-w-0 flex-col gap-3">
            {current === "about" && (canSeeOverview ? <AboutTab circle={circle} /> : null)}
            {!isMember && <Locked circle={circle} />}
            {isMember && current === "discussions" && (
              <div className="hidden md:block">
                <Composer circle={circle} onOpen={open} />
              </div>
            )}
            {isMember && current === "discussions" && (
              <div className="px-4 md:hidden">
                <CircleEvents circleId={circle.id} />
              </div>
            )}
            {isMember && ["discussions", "checkins", "resources"].includes(current) && (
              <PostList circle={circle} tab={current} version={version} onOpen={open} onReplyCount={load} />
            )}
            {current === "members" && canSeeOverview && <MembersTab circle={circle} />}
          </div>
          <aside className="hidden flex-col gap-3 md:flex" aria-label="About this circle">
            {side}
          </aside>
          {!isMember && <div className="flex flex-col gap-3 px-4 md:hidden">{side}</div>}
        </div>
      </div>

      {isMember && canAdd(circle) && (
        <button
          type="button"
          onClick={() => open("progress")}
          aria-label={`Post to ${circle.name}`}
          className="fixed bottom-[88px] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-[18px] bg-navy text-white shadow-[0_10px_24px_rgba(20,33,61,.25)] md:hidden"
        >
          <Plus size={22} strokeWidth={2} aria-hidden="true" />
        </button>
      )}

      <CreatePostDialog
        open={Boolean(composer)}
        onClose={() => setComposer(null)}
        onPosted={() => {
          setVersion((v) => v + 1);
          if (composer?.checkin) setTab(circle.weekly_checkins ? "checkins" : "discussions");
        }}
        initialType={composer?.type ?? "progress"}
        circle={{ id: circle.id, name: circle.name, weekly_checkins: circle.weekly_checkins }}
        checkin={Boolean(composer?.checkin)}
      />

      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        size="sm"
        title={`Leave ${circle.name}?`}
        description={
          circle.visibility === "private"
            ? "You'll stop seeing what's shared here. To come back you'll need to ask again."
            : "You'll stop seeing its discussions. You can join again any time."
        }
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setLeaving(false)}>
              Stay
            </Button>
            <Button variant="danger" size="sm" onClick={leave} disabled={busy}>
              {busy ? "Leaving…" : "Leave circle"}
            </Button>
          </div>
        }
      >
        {circle.visibility === "private" && (
          <p className="m-0 flex items-center gap-2 text-sm text-ink-2">
            <Lock size={14} strokeWidth={1.8} aria-hidden="true" />
            Private circle
          </p>
        )}
      </Dialog>
    </>
  );
}
