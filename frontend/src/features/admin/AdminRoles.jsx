import { useCallback, useEffect, useState } from "react";
import { Check, Plus, ShieldCheck } from "lucide-react";
import { Avatar, Button, Dialog, Input, LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, shortDate } from "./adminParts";
import { changePlatformRole, getRoles, revokeRole, sendInvite, withdrawInvite } from "./adminService";

export const ROLE_STYLE = {
  super_admin: "bg-navy text-white",
  analyst: "bg-[#E3F0E6] text-[#17573D]",
  community_admin: "bg-[#FBE3D3] text-[#9A3412]",
  moderator: "bg-[#EEE6F7] text-[#4B2A86]",
};

export function RoleChip({ role, label }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${ROLE_STYLE[role]}`}>{label}</span>;
}

const PROTECTED = [
  "Every admin action is checked on the server against the person's role and assigned communities. Hiding a button is never the only protection.",
  "Community admins and moderators can only manage the communities they're assigned to. Other circles' Manage pages say they don't have access.",
  "The admin tools need a code sent by email. Revoking a role takes effect immediately and closes the admin tools for that person.",
  "Every grant, change and revocation is recorded in the audit log.",
];

// Soft avatar colours, the same for a person every time.
const TONES = ["amber", "blue", "green", "rose"];
export const toneFor = (name = "") => TONES[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TONES.length];

const lastAction = (value) => {
  if (!value) return "—";
  const days = Math.floor((Date.now() - new Date(value)) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  return shortDate(value);
};

/** AdminRoles.html */
export default function AdminRoles() {
  const { relock } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(null);
  const [revoking, setRevoking] = useState(null);
  const toast = useToast();

  const load = useCallback(() => {
    setError(false);
    getRoles()
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock]);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn, message) {
    try {
      await fn();
      toast.show(message);
      load();
      return true;
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
      return false;
    }
  }

  return (
    <>
      <PageHeader
        title="Roles and permissions"
        intro="Who can do what, and where. Super admins see everything; community admins and moderators see only their own communities."
      />
      {error && !data ? (
        <LoadError what="roles" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-80 rounded-[22px]" />
      ) : (
        <div className="flex flex-col gap-5">
          <section aria-labelledby="people-h" className="md:rounded-[22px] md:bg-white md:p-5 md:shadow-[0_10px_30px_rgba(20,33,61,.05)]">
            <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <h2 id="people-h" className={`${H2} hidden md:block`}>
                  Admins, community admins and moderators
                </h2>
                <h2 className="sr-only md:hidden">People with admin access</h2>
                <p className="m-0 mt-1 hidden text-meta text-ink-2 md:block">
                  {data.people.length} {data.people.length === 1 ? "person" : "people"} with admin access
                </p>
              </div>
              <Button to="/admin/roles/appoint" size="sm" className="w-full md:w-auto">
                <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
                Appoint someone
              </Button>
            </div>
            <PeopleTable people={data.people} onEdit={setEditing} onRevoke={setRevoking} />
            <PeopleList people={data.people} onEdit={setEditing} />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
            <Defaults rows={data.defaults} />
            <div className="flex flex-col gap-5">
              <Invites
                invites={data.invites}
                onSend={(inv) => run(() => sendInvite(inv.id), `Invitation sent to ${inv.person}.`)}
                onWithdraw={(inv) => run(() => withdrawInvite(inv.id), `Invitation to ${inv.person} withdrawn.`)}
              />
              <section aria-labelledby="protect-h" className={`${CARD} p-5`}>
                <h2 id="protect-h" className={H2}>
                  How access is protected
                </h2>
                <ul className="m-0 mt-3 flex list-none flex-col gap-4 p-0">
                  {PROTECTED.map((line) => (
                    <li key={line} className="flex gap-3 text-sm text-navy">
                      <ShieldCheck size={16} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
                      {line}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <EditDialog
          person={editing}
          onClose={() => setEditing(null)}
          onRevoke={(body) => {
            setEditing(null);
            setRevoking({ ...editing, only: body });
          }}
          onPlatform={async (role) => {
            if (await run(() => changePlatformRole(editing.id, role), `${editing.name} is now ${role === "super_admin" ? "a super admin" : "an analyst"}.`)) setEditing(null);
          }}
        />
      )}
      {revoking && (
        <RevokeDialog
          person={revoking}
          onClose={() => setRevoking(null)}
          onConfirm={async (reason) => {
            const body = revoking.only ?? { scope: revoking.platform ? "platform" : "community" };
            if (await run(() => revokeRole(revoking.id, { ...body, reason: reason || null }), `${revoking.name}'s role was revoked.`)) setRevoking(null);
          }}
        />
      )}
    </>
  );
}

function PeopleTable({ people, onEdit, onRevoke }) {
  const th = "whitespace-nowrap px-3 py-3 text-left text-xs font-semibold text-ink-2";
  const td = "px-3 py-3 text-sm text-navy";
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse">
        <thead className="bg-[#FBF5EE]">
          <tr>
            <th scope="col" className={th}>Person</th>
            <th scope="col" className={th}>Role</th>
            <th scope="col" className={th}>Scope</th>
            <th scope="col" className={th}>Last admin action</th>
            <th scope="col" className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="border-t border-divider">
              <td className={td}>
                <span className="flex items-center gap-3">
                  <Avatar name={p.name} photoId={p.photo_id} size="sm" tone={toneFor(p.name)} />
                  <span className="font-bold">
                    {p.name}
                    {p.is_me && <span className="ml-1 font-normal text-ink-3">(you)</span>}
                  </span>
                </span>
              </td>
              <td className={td}>
                <RoleChip role={p.role} label={p.role_label} />
              </td>
              <td className={td}>{p.scope}</td>
              <td className={td}>{lastAction(p.last_action)}</td>
              <td className={`${td} whitespace-nowrap text-right`}>
                {!p.is_me && (
                  <>
                    <button type="button" onClick={() => onEdit(p)} className="min-h-10 px-2 text-sm font-bold text-coral hover:underline">
                      Edit<span className="sr-only"> {p.name}</span>
                    </button>
                    <button type="button" onClick={() => onRevoke(p)} className="min-h-10 px-2 text-sm font-bold text-danger hover:underline">
                      Revoke<span className="sr-only"> {p.name}&rsquo;s role</span>
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PeopleList({ people, onEdit }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
      {people.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            disabled={p.is_me}
            onClick={() => onEdit(p)}
            className="flex w-full items-center gap-3 rounded-[18px] border border-line bg-white p-3.5 text-left enabled:hover:bg-hover"
          >
            <Avatar name={p.name} photoId={p.photo_id} tone={toneFor(p.name)} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-bold text-navy">
                {p.name}
                {p.is_me && <span className="ml-1 font-normal text-ink-3">(you)</span>}
              </span>
              <span className="text-meta text-ink-2">{p.scope}</span>
            </span>
            <RoleChip role={p.role} label={p.role_label} />
          </button>
        </li>
      ))}
    </ul>
  );
}

const CELL = {
  yes: { text: "Yes", style: "bg-[#E3F0E6] text-[#17573D]", icon: true },
  no: { text: "No", style: "bg-[#EFE8E1] text-ink-2" },
  limited: { text: "Limited", style: "bg-[#FDF0D5] text-[#6E4210]" },
  theirs: { text: "Their communities", style: "bg-[#FBE3D3] text-[#9A3412]" },
};

function Cell({ value }) {
  const c = CELL[value];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${c.style}`}>
      {c.icon && <Check size={12} strokeWidth={2.4} aria-hidden="true" />}
      {c.text}
    </span>
  );
}

function Defaults({ rows }) {
  const th = "px-3 py-3 text-left text-xs font-semibold text-ink-2";
  return (
    <section aria-labelledby="defaults-h" className={`${CARD} hidden p-5 md:block`}>
      <h2 id="defaults-h" className={H2}>
        Default permissions by role
      </h2>
      <p className="m-0 mt-1 text-meta text-ink-2">These are the rules the server applies to each role.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="bg-[#FBF5EE]">
            <tr>
              <th scope="col" className={th}>Permission</th>
              <th scope="col" className={th}>Super admin</th>
              <th scope="col" className={th}>Community admin</th>
              <th scope="col" className={th}>Moderator</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-divider">
                <th scope="row" className="px-3 py-3 text-left text-sm font-semibold text-navy">
                  {r.label}
                </th>
                <td className="px-3 py-3">
                  <Cell value={r.super_admin} />
                </td>
                <td className="px-3 py-3">
                  <Cell value={r.community_admin} />
                </td>
                <td className="px-3 py-3">
                  <Cell value={r.moderator} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Invites({ invites, onSend, onWithdraw }) {
  return (
    <section aria-labelledby="invites-h" className={`${CARD} p-5`}>
      <h2 id="invites-h" className={H2}>
        Pending invitations
      </h2>
      {invites.length === 0 ? (
        <p className="m-0 mt-3 text-sm text-ink-2">No invitations waiting for an answer.</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col p-0">
          {invites.map((inv) => (
            <li key={inv.id} className="flex items-start justify-between gap-3 border-t border-divider py-3.5">
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-bold text-navy">{inv.person}</span>
                <span className="text-xs text-ink-2">
                  {inv.role_label} · {inv.communities.join(", ")} · {inv.status === "draft" ? "not sent yet" : `expires ${shortDate(inv.expires_at)}`}
                </span>
              </span>
              <span className="flex flex-none gap-1">
                {inv.status === "draft" && (
                  <button type="button" onClick={() => onSend(inv)} className="min-h-9 px-1.5 text-sm font-bold text-coral hover:underline">
                    Send
                  </button>
                )}
                <button type="button" onClick={() => onWithdraw(inv)} className="min-h-9 px-1.5 text-sm font-bold text-navy hover:underline">
                  Withdraw<span className="sr-only"> invitation to {inv.person}</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditDialog({ person, onClose, onRevoke, onPlatform }) {
  return (
    <Dialog open onClose={onClose} title={person.name} description={`${person.role_label} · ${person.scope}`}>
      <div className="flex flex-col gap-4">
        {person.platform ? (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm font-semibold text-navy">Platform role</p>
            {["super_admin", "analyst"].map((role) => (
              <button
                key={role}
                type="button"
                aria-pressed={person.platform === role}
                onClick={() => person.platform !== role && onPlatform(role)}
                className={`flex items-center justify-between rounded-2xl border p-3.5 text-left ${person.platform === role ? "border-2 border-navy" : "border-line hover:bg-hover"}`}
              >
                <span className="flex flex-col gap-0.5">
                  <RoleChip role={role} label={role === "super_admin" ? "Super admin" : "Analyst"} />
                  <span className="text-meta text-ink-2">{role === "super_admin" ? "Everything in the admin tools." : "Overview and analytics, read-only."}</span>
                </span>
                {person.platform === role && <Check size={18} strokeWidth={2} aria-hidden="true" />}
              </button>
            ))}
            <Button variant="secondary" className="text-danger" onClick={() => onRevoke({ scope: "platform" })}>
              Revoke platform role
            </Button>
          </div>
        ) : null}
        {person.communities.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm font-semibold text-navy">Communities</p>
            <ul className="m-0 flex list-none flex-col p-0">
              {person.communities.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 border-t border-divider py-2.5 first:border-t-0">
                  <span className="flex flex-col">
                    <span className="text-sm font-bold text-navy">{c.name}</span>
                    <span className="text-xs text-ink-2">{c.owner ? "Owner" : c.role === "community_admin" ? "Community admin" : "Moderator"}</span>
                  </span>
                  <button type="button" onClick={() => onRevoke({ scope: "community", circle_id: c.id })} className="min-h-10 px-2 text-sm font-bold text-danger hover:underline">
                    Revoke<span className="sr-only"> in {c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Button to={`/admin/roles/appoint?person=${person.id}`} variant="secondary">
              Appoint to another community
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function RevokeDialog({ person, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const where = person.only?.circle_id
    ? person.communities.find((c) => c.id === person.only.circle_id)?.name
    : (person.only?.scope ?? (person.platform ? "platform" : "community")) === "platform"
      ? "the admin tools"
      : "all their communities";
  return (
    <Dialog open onClose={onClose} title={`Revoke ${person.name}'s role?`} description={`This takes effect straight away in ${where}. It's recorded in the audit log, and you can appoint them again later.`} size="sm">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onConfirm(reason.trim());
          setBusy(false);
        }}
        className="flex flex-col gap-4"
      >
        <Input label="Reason (optional, recorded in the audit log)" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={busy}>
            {busy ? "Revoking…" : "Revoke role"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
