import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { Button, LoadError, Select, Skeleton, Textarea, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, PageHeader, Stat, shortDate } from "./adminParts";
import { decideCase, getReports } from "./adminService";

const PRIORITY = {
  high: { label: "High", style: "bg-[#FDE2E0] text-[#B42318]" },
  medium: { label: "Medium", style: "bg-[#FDF0D5] text-[#6E4210]" },
};
const DECISIONS = {
  suspend: "Account suspended",
  warn: "Warned",
  send_back: "Sent back",
  no_action: "No action needed",
};

function ago(value) {
  if (!value) return "";
  const mins = Math.floor((Date.now() - new Date(value)) / 60000);
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(value);
}

function byLine(c) {
  if (c.escalated_by) return `Escalated by ${c.escalated_by.name}, ${c.escalated_by.role}`;
  return `${c.count} ${c.count === 1 ? "report" : "reports"} from members`;
}

/** AdminEscalations.html */
export default function AdminReports() {
  const { relock } = useAdmin();
  const [status, setStatus] = useState("open");
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [picked, setPicked] = useState(null);

  const load = useCallback(() => {
    setError(false);
    getReports(status)
      .then((d) => {
        setData(d);
        setPicked((p) => (d.cases.some((c) => c.id === p) ? p : window.matchMedia("(min-width: 768px)").matches ? d.cases[0]?.id ?? null : null));
      })
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock, status]);
  useEffect(() => {
    load();
  }, [load]);

  const current = data?.cases.find((c) => c.id === picked);
  const c = data?.cards;
  return (
    <>
      <PageHeader title="Reports and escalations" intro="Serious problems that community admins and moderators have passed to the Becoming team, and reports about things outside any community." />
      {error && !data ? (
        <LoadError what="reports" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-72 rounded-[22px]" />
      ) : (
        <>
          <section aria-label="Key numbers" className="mb-5 hidden grid-cols-4 gap-4 md:grid">
            <Stat label="Open cases" value={c.open.value}>
              <span className="text-ink-2">{c.open.high} high priority</span>
            </Stat>
            <Stat label="Reports handled by communities" value={c.handled.value === null ? "—" : `${c.handled.value}%`}>
              <span className="text-ink-2">last 30 days, without escalation</span>
            </Stat>
            <Stat label="Average time to resolve" value={c.resolve_hours.value === null ? "—" : `${c.resolve_hours.value}h`}>
              <span className="text-ink-2">cases the team closed, last 30 days</span>
            </Stat>
            <Stat label="Accounts suspended" value={c.suspended.value}>
              <span className="text-ink-2">last 30 days</span>
            </Stat>
          </section>

          <div role="group" aria-label="Show" className="mb-4 flex gap-2">
            {[
              ["open", "Open"],
              ["closed", "Closed"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={status === key}
                onClick={() => setStatus(key)}
                className={`min-h-10 rounded-full border px-4 text-sm font-bold ${status === key ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:bg-hover"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {data.cases.length === 0 ? (
            <p className={`${CARD} m-0 p-6 text-sm text-ink-2`}>
              {status === "open" ? "Nothing waiting. When a community passes a report to the team, or someone reports something outside a community, it shows up here." : "Cases the team has decided show up here."}
            </p>
          ) : (
            <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <ul className={`m-0 list-none flex-col gap-3 p-0 ${current ? "hidden md:flex" : "flex"}`}>
                {data.cases.map((k) => (
                  <li key={k.id}>
                    <button
                      type="button"
                      aria-current={k.id === picked}
                      onClick={() => setPicked(k.id)}
                      className={`flex w-full flex-col gap-2 rounded-[20px] bg-white p-4 text-left ${k.id === picked ? "border-2 border-navy" : "border border-line hover:bg-hover"}`}
                    >
                      <span className="flex flex-wrap items-center gap-2 text-meta text-ink-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PRIORITY[k.priority].style}`}>{PRIORITY[k.priority].label}</span>
                        {k.community?.name ?? `A ${k.type_label}`} · {ago(status === "open" ? k.at : k.decided_at)}
                      </span>
                      <span className="line-clamp-2 text-[15px] font-bold text-navy">{k.title}</span>
                      <span className="text-xs text-ink-2">{status === "open" ? byLine(k) : `${DECISIONS[k.decision]} · ${k.decision_reason}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {current && <CaseDetail key={current.id} item={current} open={status === "open"} reasons={data.reasons} onBack={() => setPicked(null)} onDone={load} />}
            </div>
          )}
        </>
      )}
    </>
  );
}

function CaseDetail({ item, open, reasons, onBack, onDone }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState(reasons[0].key);
  const [note, setNote] = useState("");
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const p = item.person;

  const choices = [
    { key: "suspend", label: "Suspend account platform-wide", danger: true, show: p && !p.admin && !p.suspended },
    { key: "warn", label: "Warn", show: Boolean(p) },
    { key: "send_back", label: "Send back to community admin", show: Boolean(item.escalated_by) },
    { key: "no_action", label: "No action needed", show: true },
  ].filter((x) => x.show);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await decideCase({ target_type: item.target_type, target_id: item.target_id, decision, reason, note: note.trim() || null, days: decision === "suspend" && days ? Number(days) : null });
      toast.show(
        decision === "suspend" ? `${p.name}'s account is suspended.` : decision === "warn" ? `${p.name} has been warned.` : decision === "send_back" ? "Sent back to the community." : "Case closed."
      );
      onDone();
    } catch (err) {
      relock(err);
      setError(err.message);
      setBusy(false);
    }
  }

  const where = item.content?.where;
  return (
    <article aria-labelledby="case-h" className={`${CARD} flex flex-col gap-4 p-5 md:p-6`}>
      <button type="button" onClick={onBack} className="flex items-center gap-1 self-start text-sm font-semibold text-navy md:hidden">
        <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
        All cases
      </button>
      <p className="m-0 flex flex-wrap items-center gap-2 text-meta text-ink-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PRIORITY[item.priority].style}`}>{PRIORITY[item.priority].label}</span>
        {item.community && <span className="rounded-full bg-sand px-2.5 py-0.5 text-xs font-bold text-navy">{item.community.name}</span>}
        {item.escalated_by ? `Escalated ${ago(item.at).toLowerCase()} by ${item.escalated_by.name}, ${item.escalated_by.role}` : `Reported ${ago(item.at).toLowerCase()}`}
      </p>
      <h2 id="case-h" className="m-0 font-display text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-navy md:text-[28px]">
        {item.title}
      </h2>

      <div className="rounded-2xl bg-[#FBF5EE] p-4">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.06em] text-ink-2">
          Reported {item.type_label}
          {where && item.target_type !== "circle" ? ` (in ${where})` : item.content?.public ? " (public)" : ""}
        </p>
        <Reported item={item} />
        <p className="m-0 mt-2 text-xs text-ink-2">
          {item.reasons.map((r) => (item.reasons.length > 1 ? `${r.label} (${r.count})` : r.label)).join(", ")} · {item.count} {item.count === 1 ? "report" : "reports"}. People who report are never named.
        </p>
        {item.details.filter((d) => d !== item.title).length > 0 && (
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
            {item.details.filter((d) => d !== item.title).map((d, i) => (
              <li key={i} className="text-[13px] text-ink-2">
                &ldquo;{d}&rdquo;
              </li>
            ))}
          </ul>
        )}
      </div>

      {item.note && (
        <p className="m-0 text-sm text-navy">
          <strong>{item.escalated_by?.role === "community admin" ? "Admin's note" : "Moderator's note"}:</strong> {item.note}
        </p>
      )}
      {p && (
        <p className="m-0 text-sm text-navy">
          <strong>What we know:</strong>{" "}
          <Link to={`/admin/members/${p.id}`} className="font-semibold text-navy">
            {p.name}
          </Link>{" "}
          joined {p.joined_days === 0 ? "today" : `${p.joined_days} ${p.joined_days === 1 ? "day" : "days"} ago`} · {p.reports} {p.reports === 1 ? "report" : "reports"}
          {p.communities ? ` from ${p.communities} ${p.communities === 1 ? "community" : "communities"}` : ""} · {p.warnings ? `${p.warnings} earlier ${p.warnings === 1 ? "warning" : "warnings"}` : "no earlier warnings"}
          {p.suspended && " · already suspended"}
        </p>
      )}

      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-4 border-t border-divider pt-4">
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 text-sm font-bold text-navy">Platform action</legend>
            <div className="flex flex-wrap gap-2">
              {choices.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  aria-pressed={decision === x.key}
                  onClick={() => {
                    setDecision(x.key);
                    // A reason that fits the choice; the admin can still change it.
                    if (x.key === "send_back") setReason("community");
                    else if (x.key === "no_action") setReason("no_breach");
                    else if (reason === "community" || reason === "no_breach") setReason(reasons[0].key);
                  }}
                  className={`min-h-11 rounded-full px-4 text-sm font-bold ${
                    decision === x.key ? (x.danger ? "bg-danger text-white" : "bg-navy text-white") : x.danger ? "border border-danger bg-white text-danger" : "border border-line bg-white text-navy hover:bg-hover"
                  }`}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </fieldset>
          {decision && (
            <>
              <Select label="Reason (recorded in the audit log, shared with the member)" value={reason} onChange={(e) => setReason(e.target.value)}>
                {reasons.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </Select>
              {decision === "suspend" && (
                <Select label="Suspend for" value={days} onChange={(e) => setDays(e.target.value)}>
                  <option value="">Until a super admin lifts it</option>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                </Select>
              )}
              <Textarea
                label={decision === "send_back" ? "Note to the community admin" : decision === "warn" ? "Note to the member (optional)" : "Note (optional)"}
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {error && (
                <p role="alert" className="m-0 text-sm text-danger">
                  {error}
                </p>
              )}
              <Button type="submit" variant={decision === "suspend" ? "danger" : "primary"} disabled={busy} className="self-start">
                {busy ? "Saving…" : decision === "suspend" ? "Suspend account" : decision === "warn" ? "Send warning" : decision === "send_back" ? "Send back" : "Close case"}
              </Button>
            </>
          )}
        </form>
      ) : (
        <p className="m-0 border-t border-divider pt-4 text-sm text-navy">
          <strong>{DECISIONS[item.decision]}</strong> on {shortDate(item.decided_at)}. Reason: {item.decision_reason}.
        </p>
      )}
    </article>
  );
}

function Reported({ item }) {
  const c = item.content;
  if (item.target_type === "member") return <p className="m-0 mt-1.5 text-sm text-navy">The member&rsquo;s account{item.person ? `: ${item.person.name}${item.person.username ? ` (@${item.person.username})` : ""}` : ""}</p>;
  if (!c) return null;
  if (c.gone) return <p className="m-0 mt-1.5 text-sm text-ink-2">This has since been deleted.</p>;
  if (c.messages) {
    return (
      <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
        {c.messages.length === 0 ? (
          <li className="text-sm text-ink-2">The reporter didn&rsquo;t pick any messages to share.</li>
        ) : (
          c.messages.map((m, i) => (
            <li key={i} className="text-sm text-navy">
              &ldquo;{m.text}&rdquo; <span className="text-xs text-ink-2">· {shortDate(m.sent_at)}</span>
            </li>
          ))
        )}
      </ul>
    );
  }
  return (
    <p className="m-0 mt-1.5 text-sm text-navy">
      {item.target_type === "circle" ? <strong>{c.where}</strong> : null}
      {item.target_type === "circle" && c.text ? ": " : ""}
      {c.text ? `“${c.text}”` : ""}
      {c.removed && <span className="text-ink-2"> (already removed by the community)</span>}
      {item.person && item.target_type !== "circle" && <span className="text-ink-2"> · posted by {item.person.username ? `@${item.person.username}` : item.person.name}</span>}
    </p>
  );
}
