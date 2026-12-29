import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { Bell, Lock, MoreHorizontal, Search, Shield, UserMinus, Volume2, X } from "lucide-react";
import { Avatar, Button, Dialog, EmptyState, LoadError, Select, Skeleton, useToast } from "../../../components/ui";
import { identityHeading } from "../../../lib/identity";
import { CARD } from "../CommunityLayout";
import { changeRole, getManageMembers } from "../../safety/safetyService";
import MessageButton from "../../messages/MessageButton";
import MemberActionDialog, { ACTIONS, actionsFor } from "./MemberActionDialog";
import { ROLE_LABELS, outranks } from "./ManageLayout";

const MONTH = new Intl.DateTimeFormat("en", { month: "short", year: "numeric" });
const ICONS = { warn: Bell, mute: Lock, unmute: Volume2, remove: UserMinus, ban: Shield, unban: Shield };
const ROLE_TAG = {
  owner: "bg-[#F8ECD5] text-[#7A5410]",
  admin: "bg-[#E3EAF6] text-[#2C4A7C]",
  moderator: "bg-[#ECE6F6] text-[#5A3E8C]",
  member: "bg-sand text-ink-2",
};

function lastSeen(value) {
  if (!value) return "No posts yet";
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days < 1) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return MONTH.format(new Date(value));
}

function daysLeft(until) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 86400000));
}

/** The status chip from CircleMembers.html. */
export function StatusChip({ row, wide = false }) {
  let label = "Active";
  let tone = "bg-coral-tint text-[#B0412C]";
  if (row.status === "banned") {
    label = "Banned";
    tone = "bg-[#F6E1DE] text-danger";
  } else if (row.status === "muted") {
    const left = row.muted_until ? daysLeft(row.muted_until) : null;
    label = left ? `Muted · ${left} ${left === 1 ? "day" : "days"} left` : "Muted";
    tone = "bg-[#FBE9E4] text-[#9C3B26]";
  } else if (row.warnings) {
    label = row.warnings === 1 ? "Warned once" : `Warned ${row.warnings} times`;
    tone = "bg-[#F8ECD5] text-[#7A5410]";
  } else if (row.is_new) {
    label = "New this week";
    tone = "bg-[#E3EAF6] text-[#2C4A7C]";
  } else if (wide === "quiet") {
    return null;
  }
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${tone} ${wide === true ? "self-stretch" : ""}`}>{label}</span>;
}

function personLine(person) {
  return person.headline ? identityHeading(person.headline) : "No public journeys";
}

/** Role choices the viewer may give this member, or null when it can't be changed. */
function roleChoices(circle, row) {
  if (!circle.can_manage || row.person.is_me || row.status === "banned" || !outranks(circle.role, row.role)) return null;
  return circle.role === "owner" ? ["admin", "moderator", "member"] : ["moderator", "member"];
}

/**
 * /community/circles/:id/manage/members — CircleMembers.html (desktop table
 * with a detail panel) and CircleMembersM.html (list with a ⋯ sheet).
 */
export default function MembersPage() {
  const { circle, reload } = useOutletContext();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [sheetId, setSheetId] = useState(null);
  const [acting, setActing] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return getManageMembers(circle.id, { q: q.trim(), role, status })
      .then((d) => {
        setData(d);
        setSelectedId((current) => (d.members.some((m) => m.person.id === current) ? current : d.members[0]?.person.id ?? null));
      })
      .catch(setError);
  }, [circle.id, q, role, status]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const rows = data?.members ?? [];
  const selected = rows.find((m) => m.person.id === selectedId);
  const sheetRow = rows.find((m) => m.person.id === sheetId);
  const canAct = (row) => !row.person.is_me && outranks(circle.role, row.role);

  async function saveRole(row, next) {
    try {
      await changeRole(circle.id, row.person.id, next);
      toast.show(`${row.person.name.split(" ")[0]} is now ${next === "admin" ? "an admin" : `a ${next}`}.`);
      load();
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  function startAction(row, action) {
    setSheetId(null);
    setActing({ row, action });
  }

  function finished() {
    setActing(null);
    load();
    reload();
  }

  const filters = (
    <>
      <label className="relative flex w-full min-w-0 items-center md:w-auto md:max-w-[240px] md:flex-1">
        <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3.5 text-ink-3" aria-hidden="true" />
        <span className="sr-only">Search members</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search members"
          className="h-10 w-full rounded-field border border-edge bg-white pl-10 pr-3 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
        />
      </label>
      <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" className="h-10 flex-1 rounded-field border border-edge bg-white px-3 text-sm text-navy md:flex-none">
        <option value="">All roles</option>
        <option value="owner">Owner</option>
        <option value="admin">Admins</option>
        <option value="moderator">Moderators</option>
        <option value="member">Members</option>
      </select>
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="h-10 flex-1 rounded-field border border-edge bg-white px-3 text-sm text-navy md:flex-none">
        <option value="">Any status</option>
        <option value="active">Active</option>
        <option value="new">New this week</option>
        <option value="warned">Warned</option>
        <option value="muted">Muted</option>
        <option value="banned">Banned</option>
      </select>
    </>
  );

  let body;
  if (error) body = <LoadError what="the members" onRetry={load} />;
  else if (!data)
    body = (
      <div className="flex flex-col gap-3 p-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  else if (!rows.length)
    body = (
      <EmptyState title={q || role || status ? "No one matches" : "No members yet"}>
        {q || role || status ? "Try another name or clear the filters." : "Invite people to get the circle started."}
      </EmptyState>
    );
  else
    body = (
      <>
        {/* Desktop table */}
        <table className="hidden w-full border-collapse text-left md:table">
          <thead>
            <tr className="bg-cream text-xs font-medium text-ink-3">
              <th className="py-2.5 pl-4 font-medium">Member</th>
              <th className="py-2.5 font-medium">Role</th>
              <th className="py-2.5 font-medium">Joined</th>
              <th className="py-2.5 font-medium">Last active</th>
              <th className="py-2.5 font-medium">Status</th>
              <th className="w-12 py-2.5">
                <span className="sr-only">Options</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const choices = roleChoices(circle, row);
              const active = row.person.id === selectedId;
              return (
                <tr
                  key={row.person.id}
                  onClick={() => setSelectedId(row.person.id)}
                  className={`cursor-pointer border-t border-divider align-middle ${active ? "bg-[#F4F7FB]" : "hover:bg-cream/60"}`}
                >
                  <td className="py-3 pl-4 pr-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={row.person.name} photoId={row.person.photo_id} size="sm" />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold text-navy">
                          {row.person.name}
                          {row.person.is_me && <span className="font-normal text-ink-3"> (you)</span>}
                        </span>
                        <span className="max-w-[180px] text-xs text-ink-3">{personLine(row.person)}</span>
                      </span>
                    </div>
                  </td>
                  <td className="py-3 pr-3" onClick={(e) => e.stopPropagation()}>
                    {choices ? (
                      <select
                        value={row.role}
                        onChange={(e) => saveRole(row, e.target.value)}
                        aria-label={`Role for ${row.person.name}`}
                        className="h-9 rounded-[10px] border border-edge bg-white px-2.5 text-[13px] text-navy"
                      >
                        {choices.map((c) => (
                          <option key={c} value={c}>
                            {ROLE_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${ROLE_TAG[row.role]}`}>{ROLE_LABELS[row.role]}</span>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-[13px] text-ink-2">{MONTH.format(new Date(row.joined_at))}</td>
                  <td className="py-3 pr-3 text-[13px] text-ink-2">
                    {lastSeen(row.last_active)}
                    {row.post_count > 0 && ` · ${row.post_count} ${row.post_count === 1 ? "post" : "posts"}`}
                  </td>
                  <td className="py-3 pr-3">
                    <StatusChip row={row} />
                  </td>
                  <td className="py-3 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {canAct(row) && (
                      <button
                        type="button"
                        onClick={() => setSheetId(row.person.id)}
                        aria-label={`Options for ${row.person.name}`}
                        className="grid h-8 w-8 place-items-center rounded-full text-ink-2 hover:bg-hover"
                      >
                        <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Phone list */}
        <ul className="m-0 list-none p-0 md:hidden">
          {rows.map((row) => (
            <li key={row.person.id} className="flex items-center gap-3 border-t border-divider px-4 py-3 first:border-t-0">
              <Avatar name={row.person.name} photoId={row.person.photo_id} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <Link to={row.person.username ? `/u/${row.person.username}` : "#"} className="text-[15px] font-semibold text-navy no-underline">
                    {row.person.name}
                  </Link>
                  {row.role !== "member" && <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${ROLE_TAG[row.role]}`}>{ROLE_LABELS[row.role]}</span>}
                </span>
                <span className="truncate text-xs text-ink-3">{personLine(row.person)}</span>
                <span className="mt-0.5 flex">
                  <StatusChip row={row} wide="quiet" />
                </span>
              </div>
              {canAct(row) && (
                <button
                  type="button"
                  onClick={() => setSheetId(row.person.id)}
                  aria-label={`Options for ${row.person.name}`}
                  className="grid h-9 w-9 flex-none place-items-center rounded-full text-ink-2 hover:bg-hover"
                >
                  <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_356px]">
      <section className={`overflow-hidden ${CARD} rounded-none border-x-0 md:rounded-card md:border-x`} aria-label="Members">
        <div className="flex flex-wrap items-center gap-2 p-4">
          {filters}
          {data && (
            <span className="hidden text-xs text-ink-3 md:ml-auto md:inline">
              {data.total.toLocaleString()} {data.total === 1 ? "member" : "members"} · {circle.active_this_week} active this week
            </span>
          )}
        </div>
        {body}
      </section>

      {selected && (
        <aside className={`sticky top-24 hidden flex-col gap-4 p-4 md:flex ${CARD}`} aria-label={`About ${selected.person.name}`}>
          <MemberPanel circle={circle} row={selected} canAct={canAct(selected)} onRole={saveRole} onAction={startAction} />
        </aside>
      )}

      <Dialog open={Boolean(sheetRow)} onClose={() => setSheetId(null)} size="sm" title={sheetRow?.person.name ?? ""} description={sheetRow ? `${ROLE_LABELS[sheetRow.role]} · joined ${MONTH.format(new Date(sheetRow.joined_at))}` : undefined}>
        {sheetRow && <MemberPanel circle={circle} row={sheetRow} canAct={canAct(sheetRow)} onRole={saveRole} onAction={startAction} compact />}
      </Dialog>

      <MemberActionDialog circle={circle} row={acting?.row} initial={acting?.action} onClose={() => setActing(null)} onDone={finished} />
    </div>
  );
}

function MemberPanel({ circle, row, canAct, onRole, onAction, compact = false }) {
  const choices = roleChoices(circle, row);
  const first = row.person.name.split(" ")[0];
  const history = [
    row.open_reports ? `${row.open_reports} open ${row.open_reports === 1 ? "report" : "reports"}` : null,
    row.warnings ? `Warned ${row.warnings === 1 ? "once" : `${row.warnings} times`}` : null,
    row.status === "muted" && row.muted_until ? `Muted for ${daysLeft(row.muted_until)} more ${daysLeft(row.muted_until) === 1 ? "day" : "days"}` : null,
    row.status === "banned" ? "Banned from this circle" : null,
  ].filter(Boolean);

  return (
    <>
      {!compact && (
        <>
          <div className="flex items-center gap-3">
            <Avatar name={row.person.name} photoId={row.person.photo_id} size="lg" tone="rose" />
            <span className="flex flex-col">
              <span className="text-[17px] font-semibold text-navy">{row.person.name}</span>
              <span className="text-xs text-ink-3">
                Member since {MONTH.format(new Date(row.joined_at))} · {row.post_count} {row.post_count === 1 ? "post" : "posts"}
              </span>
            </span>
          </div>
          {row.person.username && (
            <div className="flex gap-2">
              <Button to={`/u/${row.person.username}`} variant="secondary" size="sm">
                View profile
              </Button>
              {!row.person.is_me && <MessageButton key={row.person.username} username={row.person.username} name={row.person.name} />}
            </div>
          )}
        </>
      )}
      {history.length > 0 && (
        <div className="flex flex-col gap-1 rounded-[14px] border border-[#F0DDB4] bg-[#FDF6E7] p-3.5">
          <span className="text-[13px] font-semibold text-navy">Moderation history</span>
          <span className="text-xs text-ink-2">{history.join(" · ")}</span>
          {row.open_reports > 0 && (
            <Link to="../moderation" className="text-xs font-semibold text-coral">
              See reports
            </Link>
          )}
        </div>
      )}
      {choices && (
        <div className="flex flex-col gap-1.5">
          <Select label="Role" value={row.role} onChange={(e) => onRole(row, e.target.value)}>
            {choices.map((c) => (
              <option key={c} value={c}>
                {ROLE_LABELS[c]}
              </option>
            ))}
          </Select>
          <p className="m-0 text-xs text-ink-3">Moderators can remove posts and mute members. Admins can also change roles and settings.</p>
        </div>
      )}
      {canAct ? (
        <ul className="m-0 flex list-none flex-col border-t border-divider p-0 pt-2">
          {actionsFor(row, circle.can_manage).map((key) => {
            const Icon = ICONS[key];
            return (
              <li key={key}>
                <button type="button" onClick={() => onAction(row, key)} className="flex w-full items-start gap-3 rounded-row px-2 py-2.5 text-left hover:bg-hover">
                  <Icon size={18} strokeWidth={1.7} className={ACTIONS[key].danger ? "mt-0.5 text-danger" : "mt-0.5 text-navy"} aria-hidden="true" />
                  <span className="flex flex-col">
                    <span className={`text-sm font-medium ${ACTIONS[key].danger ? "text-danger" : "text-navy"}`}>{ACTIONS[key].label}</span>
                    <span className="text-xs text-ink-3">{key === "mute" ? "Can read but not post or reply, for 1, 7 or 30 days" : ACTIONS[key].description}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 flex items-center gap-2 text-xs text-ink-3">
          <X size={14} aria-hidden="true" />
          {row.person.is_me ? "This is you." : `You can't take action on ${first}: they have the same role as you or a higher one.`}
        </p>
      )}
      <p className="m-0 text-xs text-ink-3">Members are told what action was taken, never who reported them.</p>
    </>
  );
}
