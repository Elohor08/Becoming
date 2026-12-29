import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { EmptyState, LoadError, Skeleton, Textarea, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { decideReport, getCircleReports, getModerationLog } from "../../safety/safetyService";
import { ROLE_LABELS } from "./ManageLayout";

const TYPE_LABELS = { post: "Post", comment: "Reply", member: "Member" };
const WHEN = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function ago(value) {
  if (!value) return "";
  const mins = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
}

function contentLine(r) {
  if (r.target_type === "member") return r.person ? `${r.person.name}${r.person.username ? ` (@${r.person.username})` : ""}` : "A former member";
  return r.content ? `“${r.content}”` : "This was already taken down";
}

/** /community/circles/:id/manage/moderation — Moderation.html, ModerationM.html. */
export default function ModerationPage() {
  const { circle } = useOutletContext();
  const [tab, setTab] = useState("reports");
  const tabs = [
    ["reports", `Reports${circle.open_reports ? ` ${circle.open_reports}` : ""}`],
    ["removed", "Removed content"],
    ["log", "Activity log"],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Moderation" className="flex gap-1 overflow-x-auto border-b border-line px-4 md:px-0">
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
      {tab === "reports" && <Reports />}
      {tab === "removed" && <Log removedOnly key="removed" />}
      {tab === "log" && <Log key="log" />}
    </div>
  );
}

function Reports() {
  const { circle, reload } = useOutletContext();
  const toast = useToast();
  const [status, setStatus] = useState("open");
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return getCircleReports(circle.id, status)
      .then((list) => {
        setReports(list);
        setSelected((cur) => (list.some((r) => key(r) === cur) ? cur : list[0] ? key(list[0]) : null));
      })
      .catch(setError);
  }, [circle.id, status]);
  useEffect(() => {
    setReports(null);
    load();
  }, [load]);
  useEffect(() => setNote(""), [selected]);

  const current = reports?.find((r) => key(r) === selected);

  async function decide(decision) {
    setBusy(decision);
    try {
      await decideReport(circle.id, { target_type: current.target_type, target_id: current.target_id, decision, note: note.trim() || null });
      const what = TYPE_LABELS[current.target_type].toLowerCase();
      toast.show(
        decision === "escalate"
          ? "Passed to the Becoming team. They'll decide what happens next."
          : decision === "dismiss"
          ? "Report dismissed."
          : decision === "remove_and_member"
            ? `The ${what} was removed and ${current.person?.name ?? "the member"} left the circle.`
            : current.target_type === "member"
              ? `${current.person?.name ?? "The member"} was removed from the circle.`
              : `The ${what} was removed.`,
      );
      load();
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  const filter = (
    <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Show" className="h-9 rounded-[10px] border border-edge bg-white px-2.5 text-[13px] text-navy">
      <option value="open">Open</option>
      <option value="closed">Closed</option>
    </select>
  );

  let body;
  if (error) body = <LoadError what="reports" onRetry={load} />;
  else if (!reports)
    body = (
      <div className="flex flex-col gap-3 p-4" aria-hidden="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  else if (!reports.length)
    body = (
      <EmptyState title={status === "open" ? "Nothing to review" : "No closed reports yet"}>
        {status === "open" ? "When someone reports a post, reply or member of this circle, it shows up here." : "Reports you act on or dismiss move here."}
      </EmptyState>
    );
  else
    body = (
      <>
        <table className="hidden w-full border-collapse text-left md:table">
          <thead>
            <tr className="bg-cream text-xs text-ink-3">
              <th className="py-2.5 pl-4 font-medium">Type</th>
              <th className="py-2.5 font-medium">Content</th>
              <th className="py-2.5 font-medium">Reason</th>
              <th className="py-2.5 text-center font-medium">Reports</th>
              <th className="py-2.5 pr-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr
                key={key(r)}
                onClick={() => setSelected(key(r))}
                aria-selected={key(r) === selected}
                className={`cursor-pointer border-t border-divider ${key(r) === selected ? "bg-cream" : "hover:bg-cream/60"}`}
              >
                <td className="py-3 pl-4 text-sm text-navy">{TYPE_LABELS[r.target_type]}</td>
                <td className="max-w-[300px] truncate py-3 pr-3 text-sm text-ink-2">{contentLine(r)}</td>
                <td className="py-3 pr-3">
                  <ReasonChip label={r.reason_label} />
                </td>
                <td className="py-3 text-center text-sm tabular text-navy">{r.count}</td>
                <td className="py-3 pr-4">
                  <StatusTag status={r.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="m-0 list-none p-0 md:hidden">
          {reports.map((r) => {
            const open = key(r) === selected;
            return (
              <li key={key(r)} className="border-t border-divider first:border-t-0">
                <button type="button" onClick={() => setSelected(open ? null : key(r))} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2 text-xs text-ink-3">
                      {TYPE_LABELS[r.target_type]} · {r.count} {r.count === 1 ? "report" : "reports"}
                    </span>
                    <span className="line-clamp-2 text-sm text-navy">{contentLine(r)}</span>
                  </span>
                  <ReasonChip label={r.reason_label} />
                </button>
                {open && (
                  <div className="flex flex-col gap-3 px-4 pb-4">
                    <Details report={r} circle={circle} note={note} setNote={setNote} busy={busy} onDecide={decide} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );

  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_383px]">
      <section className={`overflow-hidden ${CARD} rounded-none border-x-0 md:rounded-card md:border-x`} aria-labelledby="reports-title">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <h2 id="reports-title" className="m-0 font-display text-[17px] font-semibold text-navy">
            Reports {reports && status === "open" ? <span className="ml-1 font-sans text-xs font-normal text-ink-3">{reports.length} open</span> : null}
          </h2>
          {filter}
        </div>
        {body}
      </section>
      {current && (
        <aside className={`sticky top-24 hidden flex-col gap-3 p-4 md:flex ${CARD}`} aria-labelledby="report-details">
          <h2 id="report-details" className="m-0 font-display text-[17px] font-semibold text-navy">
            Report details
          </h2>
          <Details report={current} circle={circle} note={note} setNote={setNote} busy={busy} onDecide={decide} />
        </aside>
      )}
    </div>
  );
}

const key = (r) => `${r.target_type}:${r.target_id}`;

function ReasonChip({ label }) {
  return <span className="inline-flex flex-none rounded-md bg-[#FBE9E4] px-2 py-0.5 text-[11px] font-semibold text-[#9C3B26]">{label}</span>;
}

function StatusTag({ status }) {
  const open = status === "open";
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${open ? "bg-[#FBE9E4] text-[#9C3B26]" : "bg-sand text-ink-2"}`}>
      {open ? "Open" : status === "dismissed" ? "Dismissed" : "Resolved"}
    </span>
  );
}

function Details({ report, circle, note, setNote, busy, onDecide }) {
  const isMember = report.target_type === "member";
  const first = report.person?.name.split(" ")[0] ?? "them";
  const open = report.status === "open";
  return (
    <>
      <div className="flex flex-col gap-1.5 rounded-[14px] border border-line p-3.5">
        <span className="text-xs text-ink-3">
          {isMember ? "Member" : `${TYPE_LABELS[report.target_type]} by `}
          {!isMember && report.person && <span className="font-semibold text-navy">{report.person.username ?? report.person.name}</span>}
          {!isMember && report.posted_at && ` · ${ago(report.posted_at)}`}
          {` · ${circle.name}`}
        </span>
        <p className="m-0 text-[15px] text-navy">{contentLine(report)}</p>
        {report.post_id && report.content && (
          <Link to={`/community/posts/${report.post_id}`} className="text-xs font-semibold text-coral">
            Open the discussion
          </Link>
        )}
        {isMember && report.person?.username && (
          <Link to={`/u/${report.person.username}`} className="text-xs font-semibold text-coral">
            View profile
          </Link>
        )}
      </div>
      {open && report.returned_note && (
        <p className="m-0 rounded-[12px] bg-[#FDF0D5] px-3 py-2 text-[13px] text-navy">
          <span className="font-semibold">Sent back by the Becoming team:</span> {report.returned_note}
        </p>
      )}
      <p className="m-0 text-[13px] text-ink-2">
        <span className="font-semibold text-navy">
          {report.count} {report.count === 1 ? "report" : "reports"}
        </span>
        {" · "}
        {report.reasons.map((r) => (report.reasons.length > 1 ? `${r.label} (${r.count})` : r.label)).join(", ")}
      </p>
      {report.details.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {report.details.map((d, i) => (
            <li key={i} className="rounded-[10px] bg-cream px-3 py-2 text-[13px] text-ink-2">
              “{d}”
            </li>
          ))}
        </ul>
      )}
      <p className="m-0 text-xs text-ink-3">People who report are never named.</p>
      {open ? (
        <>
          <Textarea label={`Note to ${first}, or to the Becoming team`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          {isMember ? (
            circle.can_manage && (
              <button type="button" disabled={Boolean(busy)} onClick={() => onDecide("remove")} className="flex h-11 items-center justify-center gap-2 rounded-full bg-danger text-sm font-semibold text-white disabled:opacity-60">
                Remove {first} from the circle
              </button>
            )
          ) : (
            <>
              <button type="button" disabled={Boolean(busy)} onClick={() => onDecide("remove")} className="flex h-11 items-center justify-center gap-2 rounded-full bg-danger text-sm font-semibold text-white disabled:opacity-60">
                <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                {busy === "remove" ? "Removing…" : `Remove ${TYPE_LABELS[report.target_type].toLowerCase()}`}
              </button>
              {circle.can_manage && report.person && !report.person.is_me && (
                <button type="button" disabled={Boolean(busy)} onClick={() => onDecide("remove_and_member")} className="flex h-11 items-center justify-center rounded-full border border-line bg-white text-sm font-semibold text-danger disabled:opacity-60">
                  Remove {TYPE_LABELS[report.target_type].toLowerCase()} and member
                </button>
              )}
            </>
          )}
          <button type="button" disabled={Boolean(busy)} onClick={() => onDecide("dismiss")} className="h-10 text-sm text-navy hover:underline disabled:opacity-60">
            Dismiss report
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || !note.trim()}
            onClick={() => onDecide("escalate")}
            className="flex h-11 items-center justify-center rounded-full border border-line bg-white text-sm font-semibold text-navy disabled:opacity-60"
          >
            {busy === "escalate" ? "Passing it on…" : "Pass to the Becoming team"}
          </button>
          <p className="m-0 -mt-1 text-xs text-ink-3">For problems bigger than this circle, like scams or someone at risk. Add a note above first: what happened and what you've done.</p>
          {isMember && !circle.can_manage && <p className="m-0 text-xs text-ink-3">Only the owner and admins can remove members. You can still warn or mute from the Members tab.</p>}
        </>
      ) : (
        <p className="m-0 text-xs text-ink-3">This report is closed.</p>
      )}
    </>
  );
}

function sentence(a) {
  const target = a.target ?? "";
  if (a.action === "settings") return `${a.moderator} changed the settings${a.changed ? `: ${a.changed}` : ""}`;
  if (a.action === "role") return `${a.moderator} made ${target} ${a.role === "admin" ? "an admin" : `a ${(ROLE_LABELS[a.role] ?? a.role).toLowerCase()}`}`;
  if (a.action === "remove_content") return `${a.moderator} removed a ${a.content?.type === "comment" ? "reply" : "post"} by ${target}`;
  if (a.action === "mute" && a.days) return `${a.moderator} muted ${target} for ${a.days} ${a.days === 1 ? "day" : "days"}`;
  return `${a.moderator} ${a.label} ${target}`.trim();
}

function Log({ removedOnly = false }) {
  const { circle } = useOutletContext();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    setError(null);
    return getModerationLog(circle.id, removedOnly).then(setRows).catch(setError);
  }, [circle.id, removedOnly]);
  useEffect(() => {
    load();
  }, [load]);

  let body;
  if (error) body = <LoadError what={removedOnly ? "removed content" : "the activity log"} onRetry={load} />;
  else if (!rows)
    body = (
      <div className="flex flex-col gap-3 p-4" aria-hidden="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  else if (!rows.length)
    body = (
      <EmptyState title={removedOnly ? "Nothing removed" : "Nothing yet"}>
        {removedOnly ? "Posts and replies moderators take down are kept here." : "Every action moderators take in this circle is recorded here."}
      </EmptyState>
    );
  else
    body = (
      <ul className="m-0 list-none p-0">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-col gap-1 border-t border-divider px-4 py-3 first:border-t-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm text-navy">{sentence(a)}</span>
              <time dateTime={a.created_at} className="text-xs text-ink-3">
                {WHEN.format(new Date(a.created_at))}
              </time>
            </div>
            {a.content?.body && <p className="m-0 rounded-[10px] bg-cream px-3 py-2 text-[13px] text-ink-2">“{a.content.body}”</p>}
            {(a.reason || a.note) && <p className="m-0 text-xs text-ink-3">{[a.reason, a.note && `Note: ${a.note}`].filter(Boolean).join(" · ")}</p>}
          </li>
        ))}
      </ul>
    );

  return (
    <section className={`overflow-hidden ${CARD} rounded-none border-x-0 md:max-w-[760px] md:rounded-card md:border-x`} aria-label={removedOnly ? "Removed content" : "Activity log"}>
      {body}
    </section>
  );
}
