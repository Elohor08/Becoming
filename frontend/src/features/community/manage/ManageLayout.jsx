import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router-dom";
import { ChevronRight, Settings, UserPlus } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Button, EmptyState, LoadError, Skeleton, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { getCircle } from "../communityService";
import { CircleTile } from "../circles/circleStyle";

export const RANK = { owner: 0, admin: 1, moderator: 2, member: 3 };
export const ROLE_LABELS = { owner: "Owner", admin: "Admin", moderator: "Moderator", member: "Member" };

/** Can someone with role `mine` act on someone with role `theirs`? */
export const outranks = (mine, theirs) => RANK[mine] < RANK[theirs];

/**
 * /community/circles/:id/manage/* — the header and tabs shared by Members,
 * Join requests and Moderation (CircleMembers.html, CircleJoinRoles.html,
 * Moderation.html). The admin console tabs (Overview, Analytics…) come later.
 */
export default function ManageLayout() {
  const { id } = useParams();
  const toast = useToast();
  const [circle, setCircle] = useState(null);
  const [error, setError] = useState(null);

  const reload = useCallback(() => {
    setError(null);
    return getCircle(id)
      .then(setCircle)
      .catch(setError);
  }, [id]);
  useEffect(() => {
    reload();
  }, [reload]);

  async function invite() {
    const url = `${window.location.origin}/community/circles/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copied. Send it to someone you'd like to invite.");
    } catch {
      toast.show(`Copy this link to invite someone: ${url}`);
    }
  }

  if (error || (circle && !circle.can_moderate)) {
    return (
      <>
        <PhoneBackBar title="Manage circle" fallback={`/community/circles/${id}`} />
        <div className={`m-4 md:mx-auto md:my-10 md:max-w-[640px] ${CARD}`}>
          {error && error.status !== 404 ? (
            <LoadError what="this circle" onRetry={reload} />
          ) : (
            <EmptyState title="You don't have access" action={<Button size="sm" to={error ? "/community/circles" : `/community/circles/${id}`}>{error ? "See Growth Circles" : "Back to the circle"}</Button>}>
              {error ? "We couldn't find that circle." : "Only the circle's owner, admins and moderators can manage it."}
            </EmptyState>
          )}
        </div>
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

  const tabs = [
    { to: "members", label: "Members", short: "Members", count: circle.member_count },
    { to: "requests", label: "Join requests", short: "Requests", count: circle.pending_requests || null },
    { to: "moderation", label: "Moderation", short: "Reports", count: circle.open_reports || null },
  ];

  return (
    <>
      <PhoneBackBar title="Manage circle" fallback={`/community/circles/${id}`} />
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

        <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 md:px-0 md:pt-0">
          <div className="flex items-center gap-3">
            <CircleTile name={circle.name} colour={circle.colour} filled />
            <div className="flex flex-col">
              <span className="text-xs text-ink-3">Circle {circle.can_manage ? "admin" : "moderator"}</span>
              <h1 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[22px]">{circle.name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {circle.can_manage && (
              <Button to={`/community/circles/${id}/edit`} variant="secondary" size="sm">
                <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                <span className="hidden md:inline">Settings and rules</span>
                <span className="md:hidden">Settings</span>
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={invite} className="hidden md:inline-flex">
              <UserPlus size={15} strokeWidth={1.8} aria-hidden="true" />
              Invite members
            </Button>
            <Button to={`/community/circles/${id}`} variant="ghost" size="sm" className="hidden md:inline-flex">
              View circle
            </Button>
          </div>
        </header>

        <nav aria-label="Manage circle" className="overflow-x-auto px-4 md:px-0">
          <ul className="m-0 flex list-none gap-2 p-0">
            {tabs.map((t) => (
              <li key={t.to} className="flex-none">
                <NavLink
                  to={t.to}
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

        <Outlet context={{ circle, reload }} />
      </div>
    </>
  );
}
