import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, LayoutGrid, Lock, MoreHorizontal, Plus, RotateCcw, UserPlus } from "lucide-react";
import { Button, Dialog, Input, LoadError, Select, Skeleton, Textarea, useToast } from "../../components/ui";
import { CircleTile } from "../community/circles/circleStyle";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, Pill, Stat } from "./adminParts";
import { archiveCommunity, getCommunities, restoreCommunity, suspendCommunity, unarchiveCommunity } from "./adminService";

export const HEALTH_STYLE = {
  thriving: "bg-[#E3F0E6] text-[#17573D]",
  steady: "bg-[#E3EAF8] text-[#24396F]",
  quiet: "bg-[#FBE3D3] text-[#9A3412]",
  needs_admin: "bg-[#FDF0D5] text-[#6E4210]",
  suspended: "bg-[#FDE2E0] text-[#B42318]",
  archived: "bg-[#EFE8E1] text-[#6B6776]",
};

const FILTERS = [
  ["thriving", "Thriving"],
  ["steady", "Steady"],
  ["quiet", "Quiet"],
  ["needs_admin", "Needs an admin"],
  ["suspended", "Suspended"],
  ["archived", "Archived"],
];

export function HealthChip({ row }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${HEALTH_STYLE[row.health]}`}>{row.health_label}</span>;
}

/** AdminCommunities.html: every circle, who runs it and how it's doing. */
export default function AdminCommunities() {
  const { relock } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState("");
  const [acting, setActing] = useState(null); // { row, kind: "suspend" | "archive" }
  const [sheet, setSheet] = useState(null); // phone action sheet
  const toast = useToast();

  const load = useCallback(() => {
    setError(false);
    getCommunities()
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock]);
  useEffect(() => {
    load();
  }, [load]);

  async function quick(fn, message) {
    try {
      await fn();
      toast.show(message);
      load();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }

  const actions = {
    suspend: (row) => setActing({ row, kind: "suspend" }),
    archive: (row) => setActing({ row, kind: "archive" }),
    restore: (row) => quick(() => restoreCommunity(row.id), `${row.name} is open again.`),
    unarchive: (row) => quick(() => unarchiveCommunity(row.id), `${row.name} is back in the directory.`),
  };

  const rows = (data?.communities ?? []).filter((r) => !filter || r.health === filter);

  return (
    <>
      <PageHeader
        title="Communities"
        intro="Every community and Growth Circle on Becoming, who runs it and how it's doing."
        actions={
          <>
            <Button to="/admin/roles/appoint" variant="secondary" size="sm" className="hidden md:inline-flex">
              <UserPlus size={16} strokeWidth={1.8} aria-hidden="true" />
              Appoint an admin
            </Button>
            <Button to="/community/circles/new" size="sm" className="hidden md:inline-flex">
              <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
              New community
            </Button>
          </>
        }
      />
      <Button to="/admin/roles/appoint" className="mb-4 w-full md:hidden">
        <UserPlus size={16} strokeWidth={1.8} aria-hidden="true" />
        Appoint an admin
      </Button>

      {error && !data ? (
        <LoadError what="communities" onRetry={load} />
      ) : !data ? (
        <div className="grid gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-[22px]" />
          ))}
        </div>
      ) : (
        <>
          <section aria-label="Key numbers" className="mb-5 hidden grid-cols-4 gap-4 md:grid">
            <Stat label="Communities" value={data.cards.communities.value.toLocaleString()}>
              <span className="font-bold text-[#17573D]">▲ {data.cards.communities.new}</span> <span className="text-ink-2">new in the last 90 days</span>
            </Stat>
            <Stat label="Community admins" value={data.cards.admins.value.toLocaleString()}>
              <span className="text-ink-2">
                {data.cards.admins.need_one ? `${data.cards.admins.need_one} ${data.cards.admins.need_one === 1 ? "community needs" : "communities need"} one` : "Every community has one"}
              </span>
            </Stat>
            <Stat label="Moderators" value={data.cards.moderators.value.toLocaleString()}>
              <span className="text-ink-2">across all communities</span>
            </Stat>
            <Stat label="Members in at least one" value={`${data.cards.members_in_one.value}%`}>
              <span className="text-ink-2">of all members</span>
            </Stat>
          </section>

          <div role="group" aria-label="Health" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
            <Pill on={!filter} onClick={() => setFilter("")} label="All" count={data.counts.all} />
            {FILTERS.map(([key, label]) => (
              <Pill key={key} on={filter === key} onClick={() => setFilter(key)} label={label} count={data.counts[key]} />
            ))}
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div>
              {rows.length === 0 ? (
                <p className={`${CARD} m-0 p-6 text-sm text-ink-2`}>{data.counts.all === 0 ? "No communities yet." : "No communities match this filter."}</p>
              ) : (
                <>
                  <Table rows={rows} actions={actions} />
                  <PhoneList rows={rows} onOpen={setSheet} />
                </>
              )}
            </div>
            <Attention items={data.attention} />
          </div>
        </>
      )}

      {acting?.kind === "suspend" && (
        <SuspendDialog
          row={acting.row}
          reasons={data.reasons}
          onClose={() => setActing(null)}
          onDone={() => {
            setActing(null);
            toast.show(`${acting.row.name} is suspended. Its admins have been told why.`);
            load();
          }}
        />
      )}
      {acting?.kind === "archive" && (
        <ArchiveDialog
          row={acting.row}
          onClose={() => setActing(null)}
          onDone={() => {
            setActing(null);
            toast.show(`${acting.row.name} is archived.`);
            load();
          }}
        />
      )}
      <Dialog open={Boolean(sheet)} onClose={() => setSheet(null)} title={sheet?.name ?? ""} size="sm">
        {sheet && (
          <ActionList
            row={sheet}
            actions={actions}
            onPicked={() => setSheet(null)}
          />
        )}
      </Dialog>
    </>
  );
}

function Table({ rows, actions }) {
  const th = "px-3 py-3 text-left text-xs font-semibold text-ink-2";
  const td = "px-3 py-3.5 text-sm text-navy";
  return (
    <div className={`${CARD} hidden overflow-visible md:block`}>
      <table className="w-full border-collapse">
        <thead className="bg-[#FBF5EE]">
          <tr>
            <th scope="col" className={`${th} rounded-tl-[22px] pl-5`}>Community</th>
            <th scope="col" className={`${th} text-right`}>Members</th>
            <th scope="col" className={`${th} text-right`}>Active this week</th>
            <th scope="col" className={th}>Admin</th>
            <th scope="col" className={`${th} text-right`}>Moderators</th>
            <th scope="col" className={`${th} text-right`}>Open reports</th>
            <th scope="col" className={th}>Health</th>
            <th scope="col" className={`${th} rounded-tr-[22px]`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={`border-t border-divider ${r.health === "archived" ? "opacity-60" : ""}`}>
              <td className={`${td} pl-5`}>
                <span className="flex items-center gap-3">
                  <CircleTile name={r.name} colour={r.colour} size="sm" filled />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-bold">{r.name}</span>
                    <span className="text-xs text-ink-2">
                      {r.category} · {r.approval ? "Approval needed" : "Public"}
                    </span>
                  </span>
                </span>
              </td>
              <td className={`${td} text-right tabular-nums`}>{r.members.toLocaleString()}</td>
              <td className={`${td} text-right tabular-nums`}>{r.active.toLocaleString()}</td>
              <td className={td}>{adminText(r)}</td>
              <td className={`${td} text-right tabular-nums`}>{r.moderators}</td>
              <td className={`${td} text-right tabular-nums ${r.reports ? "font-bold text-danger" : "text-ink-3"}`}>{r.reports || "–"}</td>
              <td className={td}>
                <HealthChip row={r} />
              </td>
              <td className={`${td} pr-4 text-right`}>
                <RowMenu row={r} actions={actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function adminText(r) {
  if (r.health === "suspended" && r.suspended_by) return `Suspended by ${r.suspended_by}`;
  if (!r.admin) return r.health === "archived" ? "—" : "Unassigned";
  return r.admins > 1 ? `${r.admin} +${r.admins - 1}` : r.admin;
}

/** The ⋯ menu on a row (AdminCommunities.html, right column). */
function RowMenu({ row, actions }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${row.name}`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-navy hover:bg-hover"
      >
        <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-20 w-64 rounded-[18px] bg-white p-2 text-left shadow-[0_18px_40px_rgba(20,33,61,.16)]">
          <ActionList row={row} actions={actions} onPicked={() => setOpen(false)} menu />
        </div>
      )}
    </span>
  );
}

function ActionList({ row, actions, onPicked, menu = false }) {
  const item = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold no-underline hover:bg-hover";
  const role = menu ? { role: "menuitem" } : {};
  const pick = (fn) => () => {
    onPicked();
    fn(row);
  };
  return (
    <div className="flex flex-col">
      {row.health !== "archived" && (
        <Link {...role} to={`/community/circles/${row.id}`} className={`${item} text-navy`} onClick={onPicked}>
          <LayoutGrid size={17} strokeWidth={1.8} aria-hidden="true" />
          Open community
        </Link>
      )}
      {row.health !== "archived" && (
        <Link {...role} to={`/admin/roles/appoint?community=${row.id}`} className={`${item} text-navy`} onClick={onPicked}>
          <UserPlus size={17} strokeWidth={1.8} aria-hidden="true" />
          Appoint a community admin
        </Link>
      )}
      {row.health === "suspended" ? (
        <button {...role} type="button" className={`${item} text-navy`} onClick={pick(actions.restore)}>
          <RotateCcw size={17} strokeWidth={1.8} aria-hidden="true" />
          Restore community
        </button>
      ) : (
        row.health !== "archived" && (
          <button {...role} type="button" className={`${item} text-danger`} onClick={pick(actions.suspend)}>
            <Lock size={17} strokeWidth={1.8} aria-hidden="true" />
            Suspend community
          </button>
        )
      )}
      {row.health === "archived" ? (
        <button {...role} type="button" className={`${item} text-navy`} onClick={pick(actions.unarchive)}>
          <ArchiveRestore size={17} strokeWidth={1.8} aria-hidden="true" />
          Bring it back
        </button>
      ) : (
        <button {...role} type="button" className={`${item} text-danger`} onClick={pick(actions.archive)}>
          <Archive size={17} strokeWidth={1.8} aria-hidden="true" />
          Archive community
        </button>
      )}
    </div>
  );
}

function PhoneList({ rows, onOpen }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            onClick={() => onOpen(r)}
            className={`${CARD} flex w-full items-center gap-3 border border-line p-3.5 text-left hover:bg-hover ${r.health === "archived" ? "opacity-70" : ""}`}
          >
            <CircleTile name={r.name} colour={r.colour} filled />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-bold text-navy">{r.name}</span>
              <span className="text-meta text-ink-2">
                {r.members.toLocaleString()} {r.members === 1 ? "member" : "members"} · {adminText(r)}
              </span>
            </span>
            <HealthChip row={r} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Attention({ items }) {
  return (
    <section aria-labelledby="attention-h" className={`${CARD} p-5`}>
      <h2 id="attention-h" className={H2}>
        Needs attention
      </h2>
      {items.length === 0 ? (
        <p className="m-0 mt-3 text-sm text-ink-2">Nothing right now. Every community has an admin and nothing is waiting.</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col p-0">
          {items.map((a, i) => (
            <li key={i} className="flex gap-2.5 border-t border-divider py-3.5 text-sm text-navy first:border-t-0">
              <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-coral" aria-hidden="true" />
              <span>
                {a.kind === "escalations" ? (
                  <Link to="/admin/reports" className="text-navy">
                    <strong>
                      {a.count} {a.count === 1 ? "escalation" : "escalations"}
                    </strong>{" "}
                    from {a.communities.join(", ")}.
                  </Link>
                ) : (
                  <>
                    <strong>{a.community}</strong> {a.text}
                    {a.kind === "needs_admin" && (
                      <>
                        {" "}
                        <Link to={`/admin/roles/appoint?community=${a.id}`} className="font-semibold text-coral">
                          Appoint one
                        </Link>
                      </>
                    )}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** AdminCommunityAction.html */
function SuspendDialog({ row, reasons, onClose, onDone }) {
  const { relock } = useAdmin();
  const [reason, setReason] = useState(reasons[0].key);
  const [note, setNote] = useState("");
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await suspendCommunity(row.id, { reason, note: note.trim() || null, days: days ? Number(days) : null });
      onDone();
    } catch (err) {
      relock(err);
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Suspend ${row.name}?`}
      description={`Members can't post, reply or join while it's suspended. The community stays visible to its ${row.members.toLocaleString()} ${row.members === 1 ? "member" : "members"} with a notice. You can restore it at any time. To remove it for good, archive it instead.`}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Select label="Reason (shown to the community admin and recorded in the audit log)" value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasons.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </Select>
        <Textarea label="Note to the admin" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <Select label="Suspend for" value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="">Until a super admin restores it</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
        </Select>
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={busy}>
            {busy ? "Suspending…" : "Suspend community"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ArchiveDialog({ row, onClose, onDone }) {
  const { relock } = useAdmin();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await archiveCommunity(row.id, reason.trim());
      onDone();
    } catch (err) {
      relock(err);
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Archive ${row.name}?`}
      description="It leaves the directory and becomes read-only: members can still read it, but nobody can post, reply or join. Nothing is deleted, and you can bring it back later."
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input label="Reason (shown to the community admin and recorded in the audit log)" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={busy || !reason.trim()}>
            {busy ? "Archiving…" : "Archive community"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
