import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronLeft } from "lucide-react";
import { Avatar, Button, Dialog, LoadError, Skeleton, Textarea, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, PrivacyNote, StageChip, StateChip, shortDate } from "./adminParts";
import { getMember, messageMember, unsuspendMember } from "./adminService";

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit" });

function lastActive(value) {
  if (!value) return "not yet";
  const d = new Date(value);
  return d.toDateString() === new Date().toDateString() ? `today ${TIME.format(d)}` : shortDate(value);
}

/** AdminMember.html (desktop) and AdminMemberM.html (phone). */
export default function AdminMember() {
  const { id } = useParams();
  const { relock, can } = useAdmin();
  const [m, setM] = useState(null);
  const [error, setError] = useState(null);
  const [lifting, setLifting] = useState(false);
  const toast = useToast();

  async function lift() {
    setLifting(true);
    try {
      await unsuspendMember(id);
      toast.show(`${m.name}'s suspension is lifted.`);
      load();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setLifting(false);
    }
  }

  const load = useCallback(() => {
    setError(null);
    getMember(id)
      .then(setM)
      .catch((err) => (relock(err), setError(err)));
  }, [id, relock]);
  useEffect(() => {
    load();
  }, [load]);

  const crumb = (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-meta text-ink-2">
      <Link to="/admin/members" className="inline-flex min-h-8 items-center gap-1 text-ink-2 no-underline hover:text-navy">
        <ChevronLeft size={14} strokeWidth={1.8} className="md:hidden" aria-hidden="true" />
        Members
      </Link>
      {m && <span className="hidden md:inline">/ {m.name}</span>}
    </nav>
  );

  if (error) {
    return (
      <>
        <PageHeader title="Member activity" crumb={crumb} />
        {error.status === 404 ? (
          <div className={`${CARD} p-8 text-center`}>
            <p className="m-0 font-semibold text-navy">We couldn&rsquo;t find that member.</p>
            <Button to="/admin/members" variant="secondary" size="sm" className="mt-3">
              Back to Members
            </Button>
          </div>
        ) : (
          <LoadError what="this member" onRetry={load} />
        )}
      </>
    );
  }

  const first = m?.name.split(" ")[0];
  return (
    <>
      <PageHeader
        title="Member activity"
        crumb={crumb}
        intro={m ? `A summary built from activity metadata. What ${first} writes or keeps private is not visible.` : null}
      />
      {!m ? (
        <Skeleton className="h-[320px] rounded-[22px]" />
      ) : (
        <div className="flex flex-col gap-4 md:gap-5">
          {m.suspended && (
            <section aria-label="Suspension" className="flex flex-col gap-3 rounded-[22px] border border-[#F3C9C2] bg-[#FDF1EE] p-5 md:flex-row md:items-center md:justify-between">
              <p className="m-0 text-sm text-navy">
                <strong>Account suspended</strong>
                {m.suspended.until ? ` until ${WHEN.format(new Date(m.suspended.until))}` : " until a super admin lifts it"}.{m.suspended.reason && ` Reason: ${m.suspended.reason}.`}
              </p>
              {can("reports") && (
                <Button variant="secondary" size="sm" onClick={lift} disabled={lifting}>
                  {lifting ? "Lifting…" : "Lift suspension"}
                </Button>
              )}
            </section>
          )}
          <section aria-labelledby="member-name" className={`${CARD} flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6`}>
            <div className="flex items-center gap-4">
              <Avatar name={m.name} photoId={m.photo_id} size="lg" tone="amber" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <h2 id="member-name" className="m-0 font-display text-[24px] font-extrabold tracking-[-0.02em] text-navy md:text-[28px]">
                  {m.name}
                </h2>
                <span className="text-meta text-ink-2">
                  {m.email} · Joined {m.joined ? WHEN.format(new Date(m.joined)) : "—"} · Last active {lastActive(m.last_active)}
                </span>
                {(m.invited_by || m.invited_count > 0) && (
                  <span className="text-meta text-ink-2">
                    {m.invited_by ? `Invited by @${m.invited_by}` : ""}
                    {m.invited_by && m.invited_count > 0 ? " · " : ""}
                    {m.invited_count > 0 ? `Invited ${m.invited_count} ${m.invited_count === 1 ? "person" : "people"}` : ""}
                  </span>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <StateChip state={m.state} small />
                  {m.under_18 && (
                    <span
                      title="Handle reports about this member with extra care. Only people they follow can message them."
                      className="inline-flex items-center rounded-lg bg-[#EAF1FB] px-2 py-0.5 text-[11px] font-semibold text-[#1F4E8C]"
                    >
                      Under 18
                    </span>
                  )}
                  <Channel on={m.channels.email} label="Email" />
                  <Channel on={m.channels.in_app} label="In-app" />
                  {m.team_warnings > 0 && (
                    <span className="rounded-full bg-[#FDE2E0] px-2 py-0.5 text-[11px] font-bold text-[#B42318]">
                      {m.team_warnings} {m.team_warnings === 1 ? "warning" : "warnings"} from the team
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {can("engagement") && !m.is_me && <SendMessage member={m} />}
              {m.username && (
                <Button to={`/u/${m.username}`} variant="secondary" size="sm">
                  View public profile
                </Button>
              )}
            </div>
          </section>

          <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1fr)_436px]">
            <div className="flex flex-col gap-4 md:gap-5">
              {m.steps && <WhereTheyGot member={m} />}
              <section aria-labelledby="summary-title" className={`${CARD} flex flex-col gap-4 p-5`}>
                <h2 id="summary-title" className={H2}>
                  Activity summary
                </h2>
                <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 md:grid-cols-3">
                  {m.summary.map((s) => (
                    <li key={s.label} className="flex flex-col gap-1.5 rounded-2xl bg-[#FFF4EA] p-3.5">
                      <span className="text-xs text-ink-2">{s.label}</span>
                      <span className="font-display text-[22px] font-extrabold leading-none text-navy md:text-[24px]">{s.value}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section aria-labelledby="recent-title" className={`${CARD} flex flex-col gap-3 p-5`}>
                <h2 id="recent-title" className={H2}>
                  Recent activity
                </h2>
                {m.recent.length === 0 ? (
                  <p className="m-0 text-sm text-ink-2">Nothing yet.</p>
                ) : (
                  <ul className="m-0 list-none p-0">
                    {m.recent.map((r, i) => (
                      <li key={i} className="flex gap-6 border-t border-divider py-3 text-sm">
                        <span className="w-16 flex-none text-ink-2">{shortDate(r.date)}</span>
                        <span className="text-navy">{r.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <div className="flex flex-col gap-4 md:gap-5">
              <section aria-labelledby="messages-title" className={`${CARD} flex flex-col gap-2 p-5`}>
                <h2 id="messages-title" className={H2}>
                  Messages from Becoming
                </h2>
                {m.messages.length === 0 ? (
                  <p className="m-0 text-sm text-ink-2">None yet.</p>
                ) : (
                  <ul className="m-0 list-none p-0">
                    {m.messages.map((msg, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 border-t border-divider py-3">
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm font-bold text-navy">{msg.title}</span>
                          <span className="text-xs text-ink-2">
                            {msg.source} · {msg.channels} · {shortDate(msg.date)}
                          </span>
                        </span>
                        <span className={`flex-none rounded-xl px-2.5 py-1.5 text-xs font-bold ${msg.status === "Opened" ? "bg-[#E3F0E6] text-[#17573D]" : "bg-sand text-navy"}`}>
                          {msg.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <PrivacyNote />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Step 51: each step reached, and each journey as category and stops. */
function WhereTheyGot({ member }) {
  return (
    <section aria-labelledby="got-title" className={`${CARD} flex flex-col gap-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="got-title" className={H2}>
          Where they got to
        </h2>
        <StageChip stage={member.stage} />
      </div>
      <ol className="m-0 grid list-none grid-cols-1 gap-x-6 gap-y-2 p-0 sm:grid-cols-2">
        {member.steps.map((s) => (
          <li key={s.key} className="flex items-center gap-2.5 text-sm">
            <span
              className={`flex h-5 w-5 flex-none items-center justify-center rounded-full ${s.reached ? "bg-coral text-white" : "border-2 border-dashed border-[#D9D2CA]"}`}
              aria-hidden="true"
            >
              {s.reached && <Check size={12} strokeWidth={3} />}
            </span>
            <span className={s.reached ? "font-semibold text-navy" : "text-ink-3"}>
              <span className="sr-only">{s.reached ? "Reached: " : "Not yet: "}</span>
              {s.label}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 border-t border-divider pt-3">
        <h3 className="m-0 text-sm font-bold text-navy">Journeys</h3>
        {member.journeys.length === 0 ? (
          <p className="m-0 text-sm text-ink-2">No journeys yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {member.journeys.map((j, i) => (
              <li key={i} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-navy">
                    {j.category} <span className="text-ink-2">· {j.status}</span>
                  </span>
                  <span className="flex-none text-ink-2">
                    {j.stops_reached} of {j.stops_total} {j.stops_total === 1 ? "stop" : "stops"}
                  </span>
                </div>
                <span className="block h-1.5 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
                  <span className="block h-full rounded-full bg-coral" style={{ width: `${j.stops_total ? Math.round((j.stops_reached / j.stops_total) * 100) : 0}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 text-xs text-ink-3">Journey names stay private. Only the area of life and the stops reached are shown.</p>
      </div>
    </section>
  );
}

function Channel({ on, label }) {
  return (
    <span className="rounded-full bg-sand px-2.5 py-0.5 text-[11px] font-bold text-navy">
      {label}: {on ? "on" : "off"}
    </span>
  );
}

/** AdminMember.html "Send a message": a direct message from you, in Messages. */
function SendMessage({ member }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = (member.name || "them").split(" ")[0];

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await messageMember(member.id, body);
      toast.show(`Sent to ${first} in Messages.`);
      navigate(`/messages/${r.conversation_id}`);
    } catch (err) {
      relock(err);
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Send a message
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Message ${member.name}`} description={`It arrives as a direct message from you in Messages, so ${first} can reply.`}>
        <form onSubmit={send} className="flex flex-col gap-4">
          <Textarea label="Message" rows={5} maxLength={2000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Hi ${first}, …`} />
          {error && (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !body.trim()}>
              {busy ? "Sending…" : "Send message"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
