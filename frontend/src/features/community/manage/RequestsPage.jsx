import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Check, Minus } from "lucide-react";
import { Avatar, Button, EmptyState, LoadError, Skeleton, useToast } from "../../../components/ui";
import { identityHeading } from "../../../lib/identity";
import { CARD } from "../CommunityLayout";
import { decideJoinRequest, getJoinRequests } from "../communityService";
import { approveAll } from "../../safety/safetyService";

function ago(value) {
  const mins = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  const days = Math.floor(mins / 1440);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

// Owner, admin, moderator, member — matches what the server allows.
const PERMISSIONS = [
  ["Post and reply", [1, 1, 1, 1]],
  ["Remove posts and replies", [1, 1, 1, 0]],
  ["Warn and mute members", [1, 1, 1, 0]],
  ["Approve join requests", [1, 1, 1, 0]],
  ["Remove or ban members", [1, 1, 0, 0]],
  ["Change roles", [1, 1, 0, 0]],
  ["Edit rules and settings", [1, 1, 0, 0]],
  ["Delete the circle", [1, 0, 0, 0]],
];

/** /community/circles/:id/manage/requests — CircleJoinRoles.html. */
export default function RequestsPage() {
  const { circle, reload } = useOutletContext();
  const toast = useToast();
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return getJoinRequests(circle.id).then(setRequests).catch(setError);
  }, [circle.id]);
  useEffect(() => {
    load();
  }, [load]);

  async function decide(request, decision) {
    setBusy(request.id);
    try {
      await decideJoinRequest(circle.id, request.id, decision);
      setRequests((list) => list.filter((r) => r.id !== request.id));
      toast.show(decision === "approve" ? `${request.person.name} joined the circle.` : "Request declined.");
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      load();
    } finally {
      setBusy(null);
    }
  }

  async function everyone() {
    setBusy("all");
    try {
      const result = await approveAll(circle.id);
      toast.show(`${result.approved} ${result.approved === 1 ? "person" : "people"} joined the circle.`);
      load();
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  let list;
  if (error) list = <LoadError what="join requests" onRetry={load} />;
  else if (!requests)
    list = (
      <div className="flex flex-col gap-3 p-4" aria-hidden="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  else if (!requests.length)
    list = (
      <EmptyState title="No one is waiting">
        {circle.visibility === "private" ? "New requests to join will show up here." : "Anyone can join this circle, so there's nothing to approve."}
      </EmptyState>
    );
  else
    list = (
      <ul className="m-0 list-none p-0">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 border-t border-divider p-4 first:border-t-0">
            <div className="flex flex-wrap items-start gap-3">
              <Avatar name={r.person.name} photoId={r.person.photo_id} />
              <div className="flex min-w-0 flex-1 flex-col">
                <Link to={r.person.username ? `/u/${r.person.username}` : "#"} className="text-[15px] font-semibold text-navy no-underline">
                  {r.person.name}
                </Link>
                <span className="text-xs text-ink-3">
                  {[r.person.headline ? identityHeading(r.person.headline) : "No public journeys yet", r.person.location, `requested ${ago(r.created_at)}`].filter(Boolean).join(" · ")}
                </span>
                {r.person.following && <span className="text-xs text-coral">You follow them</span>}
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <Button size="sm" onClick={() => decide(r, "approve")} disabled={Boolean(busy)} className="flex-1 sm:flex-none">
                  <Check size={15} strokeWidth={2} aria-hidden="true" />
                  Approve
                </Button>
                <Button size="sm" variant="secondary" onClick={() => decide(r, "decline")} disabled={Boolean(busy)} className="flex-1 sm:flex-none">
                  Decline
                </Button>
              </div>
            </div>
            {r.answer && (
              <div className="rounded-[14px] bg-cream px-3.5 py-3 sm:ml-[52px]">
                {circle.join_question && <p className="m-0 text-xs text-ink-3">{circle.join_question}</p>}
                <p className="m-0 mt-1 text-sm text-navy">{r.answer}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_524px]">
      <section className={`overflow-hidden ${CARD} rounded-none border-x-0 md:rounded-card md:border-x`} aria-labelledby="requests-title">
        <div className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3.5">
          <h2 id="requests-title" className="m-0 font-display text-[17px] font-semibold text-navy">
            Join requests {requests?.length ? <span className="ml-1 font-sans text-xs font-normal text-ink-3">{requests.length} waiting</span> : null}
          </h2>
          {requests?.length > 1 && (
            <Button size="sm" variant="secondary" onClick={everyone} disabled={Boolean(busy)}>
              {busy === "all" ? "Approving…" : "Approve all"}
            </Button>
          )}
        </div>
        {list}
      </section>

      <div className="flex flex-col gap-4">
        <section className={`flex flex-col gap-2 p-4 ${CARD} rounded-none border-x-0 md:rounded-card md:border-x`} aria-labelledby="joining-title">
          <h2 id="joining-title" className="m-0 font-display text-[17px] font-semibold text-navy">
            Joining
          </h2>
          <p className="m-0 text-sm text-ink-2">
            {circle.visibility === "private" ? "People request to join and a moderator approves them." : "Anyone can join. Make the circle private to approve people first."}
          </p>
          {circle.join_question && (
            <p className="m-0 text-sm text-ink-2">
              Question for people who want to join: <span className="text-navy">“{circle.join_question}”</span>
            </p>
          )}
          <p className="m-0 text-sm text-ink-2">{circle.rules_required ? "Members must agree to the circle rules." : "Members don't have to agree to the rules to join."}</p>
          {circle.can_manage && (
            <Link to={`/community/circles/${circle.id}/edit`} className="text-sm font-semibold text-coral">
              Change joining settings
            </Link>
          )}
        </section>

        <section className={`overflow-hidden ${CARD} rounded-none border-x-0 md:rounded-card md:border-x`} aria-labelledby="roles-title">
          <h2 id="roles-title" className="m-0 px-4 py-3.5 font-display text-[17px] font-semibold text-navy">
            Roles and permissions
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] border-collapse text-left">
              <thead>
                <tr className="bg-cream text-xs text-ink-3">
                  <th className="py-2.5 pl-4 font-medium">Permission</th>
                  {["Owner", "Admin", "Moderator", "Member"].map((r) => (
                    <th key={r} className="px-2 py-2.5 text-center font-medium">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSIONS.map(([label, allowed]) => (
                  <tr key={label} className="border-t border-divider">
                    <td className="py-3 pl-4 text-[13px] text-navy">{label}</td>
                    {allowed.map((yes, i) => (
                      <td key={i} className="px-2 py-3 text-center">
                        {yes ? (
                          <Check size={15} strokeWidth={2} className="inline text-coral" aria-label="Yes" />
                        ) : (
                          <Minus size={14} className="inline text-line" aria-label="No" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 border-t border-divider px-4 py-3 text-xs text-ink-3">Only the owner can make someone an admin. A circle always keeps its owner.</p>
        </section>
      </div>
    </div>
  );
}
