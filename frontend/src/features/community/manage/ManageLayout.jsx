import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router-dom";
import { ChevronRight, Flag, Lock, Settings, Shield, UserPlus } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Button, LoadError, Skeleton, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { getCircle } from "../communityService";
import { getManaging } from "../../safety/safetyService";
import { CircleTile } from "../circles/circleStyle";
import CircleSwitcher from "./CircleSwitcher";
import { AccessCard, shortDay } from "./manageParts";
import { PageLoading } from "../../../lib/lazyPage";

export const RANK = { owner: 0, admin: 1, moderator: 2, member: 3 };
export const ROLE_LABELS = { owner: "Owner", admin: "Admin", moderator: "Moderator", member: "Member" };

/** Can someone with role `mine` act on someone with role `theirs`? */
export const outranks = (mine, theirs) => RANK[mine] < RANK[theirs];

const names = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

/**
 * /community/circles/:id/manage/* — the header, community switcher and tabs
 * for people who run a circle (CommOverview.html, CommSwitcher.html,
 * CircleMembers.html, Moderation.html). Admins and owners get the full
 * console; moderators get their own dashboard (ModeratorHome.html). Anyone
 * else sees why they can't manage it (RoleExperiences.html).
 */
export default function ManageLayout() {
  const { id } = useParams();
  const toast = useToast();
  const [circle, setCircle] = useState(null);
  const [error, setError] = useState(null);
  const [managing, setManaging] = useState(null);

  const reload = useCallback(() => {
    setError(null);
    return getCircle(id)
      .then(setCircle)
      .catch(setError);
  }, [id]);
  useEffect(() => {
    setCircle(null);
    reload();
  }, [reload]);
  useEffect(() => {
    getManaging()
      .then(setManaging)
      .catch(() => setManaging([]));
  }, [id, circle?.pending_requests, circle?.open_reports]);

  async function invite() {
    const url = `${window.location.origin}/community/circles/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copied. Send it to someone you'd like to invite.");
    } catch {
      toast.show(`Copy this link to invite someone: ${url}`);
    }
  }

  if (error && error.status !== 404) {
    return (
      <>
        <PhoneBackBar title="Manage community" fallback={`/community/circles/${id}`} />
        <div className={`m-4 md:mx-auto md:my-10 md:max-w-[640px] ${CARD}`}>
          <LoadError what="this circle" onRetry={reload} />
        </div>
      </>
    );
  }
  if (circle?.state === "suspended") {
    return (
      <>
        <PhoneBackBar title="Access" fallback={`/community/circles/${id}`} />
        <AccessCard icon={Flag} tone="bg-[#FCE4E1] text-danger" title="This community is suspended" action="Read the guidelines" to={`/community/circles/${id}`} variant="secondary">
          The Becoming team paused {circle.name}
          {circle.state_since ? ` on ${shortDay(circle.state_since)}` : ""}
          {circle.state_reason ? ` for ${circle.state_reason.toLowerCase()}` : ""}. You can read past posts but not post or join. Your own journeys aren't affected.
        </AccessCard>
      </>
    );
  }
  if (circle?.role_ended && !circle.can_moderate) {
    const ended = circle.role_ended;
    return (
      <>
        <PhoneBackBar title="Access" fallback={`/community/circles/${id}`} />
        <AccessCard icon={Shield} tone="bg-[#FDEBC8] text-[#8A5A00]" title={`Your ${ended.role === "admin" ? "admin" : "moderator"} role has ended`} action="Go to the community" to={`/community/circles/${id}`}>
          {ended.by ?? "The circle's admin"} changed the {ended.role === "admin" ? "admins" : "moderators"} of {circle.name} on {shortDay(ended.at)}. You're still a member, and everything you posted stays.
        </AccessCard>
      </>
    );
  }
  if (error || (circle && !circle.can_moderate)) {
    const mine = (managing ?? []).map((c) => c.name);
    return (
      <>
        <PhoneBackBar title="Access" fallback="/community/circles" />
        <AccessCard icon={Lock} tone="bg-cream text-navy" title="You don't have access to this community" action={mine.length ? "Back to your communities" : "See Growth Circles"} to={mine.length ? `/community/circles/${managing[0].id}/manage` : "/community/circles"}>
          {mine.length ? `You manage ${names(mine)}. ` : ""}
          {circle ? `If you need to help with ${circle.name}, ask its admin or the Becoming team.` : "We couldn't find that community."}
        </AccessCard>
      </>
    );
  }
  if (!circle) {
    return (
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 p-4 md:px-6 md:pt-8" aria-hidden="true">
        <Skeleton className="h-14 w-80" />
        <Skeleton className="h-10 w-full max-w-lg" rounded="rounded-full" />
        <Skeleton className="h-[420px] w-full" rounded="rounded-card" />
      </div>
    );
  }

  const admin = circle.can_manage;
  const roleName = admin ? "Community admin" : "Moderator";
  const tabs = [
    { to: ".", end: true, label: admin ? "Overview" : "Dashboard", short: admin ? "Overview" : "Dashboard" },
    { to: "members", label: "Members", short: "Members", count: circle.member_count },
    { to: "requests", label: "Join requests", short: "Requests", count: circle.pending_requests || null },
    { to: "moderation", label: "Moderation", short: "Moderation", count: circle.open_reports || null },
    ...(admin || circle.can_announce ? [{ to: "activities", label: admin ? "Activities and events" : "Announcements", short: admin ? "Activities" : "Announcements" }] : []),
    ...(admin
      ? [
          { to: "analytics", label: "Analytics", short: "Analytics" },
          { to: "log", label: "Activity log", short: "Log" },
        ]
      : []),
  ];

  return (
    <>
      <PhoneBackBar title="Manage community" subtitle={`${circle.name} · ${roleName}`} fallback={`/community/circles/${id}`} />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 pb-10 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to={`/community/circles/${id}`} className="text-ink-3">
            {circle.name}
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Manage
          </span>
        </nav>

        <header className="hidden flex-wrap items-center justify-between gap-3 md:flex">
          <div className="flex items-center gap-4">
            <CircleTile name={circle.name} colour={circle.colour} size="lg" filled className="!h-14 !w-14 !text-lg" />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-coral">{roleName}</span>
                <CircleSwitcher circles={managing} currentId={circle.id} />
              </div>
              <h1 className="m-0 font-display text-[30px] font-bold leading-tight tracking-[-0.02em] text-navy">{circle.name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {admin && (
              <Button to={`/community/circles/${id}/edit`} variant="ghost" size="sm">
                <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                Settings and rules
              </Button>
            )}
            <Button variant="accent" onClick={invite}>
              <UserPlus size={15} strokeWidth={1.8} aria-hidden="true" />
              Invite members
            </Button>
            <Button to={`/community/circles/${id}`} variant="secondary">
              View community
            </Button>
          </div>
        </header>
        {(admin || (managing?.length ?? 0) > 1) && (
          <div className="flex items-center gap-2 px-4 pt-3 md:hidden">
            <CircleSwitcher circles={managing} currentId={circle.id} />
            {admin && (
              <Button to={`/community/circles/${id}/edit`} variant="secondary" size="sm">
                <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                Settings
              </Button>
            )}
          </div>
        )}

        <nav aria-label="Manage circle" className="overflow-x-auto px-4 md:px-0">
          <ul className="m-0 flex list-none gap-2 p-0">
            {tabs.map((t) => (
              <li key={t.to} className="flex-none">
                <NavLink
                  to={t.to}
                  end={t.end}
                  className={({ isActive }) =>
                    `flex h-9 items-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold no-underline md:h-10 md:px-4 md:text-sm ${
                      isActive ? "bg-navy text-white" : "bg-white text-navy hover:bg-hover"
                    }`
                  }
                >
                  <span className="md:hidden">{t.short}</span>
                  <span className="hidden md:inline">{t.label}</span>
                  {t.count ? <span className="ml-1.5 tabular">{t.count.toLocaleString()}</span> : null}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <Suspense fallback={<PageLoading />}><Outlet context={{ circle, reload }} /></Suspense>
      </div>
    </>
  );
}
