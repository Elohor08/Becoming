import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Bell, Calendar, Heart, MessageSquare, Plus, Repeat, Target } from "lucide-react";
import { Avatar, Button, Dialog, LoadError, Select, Skeleton, Switch, Textarea, useToast } from "../../../components/ui";
import {
  cancelEvent,
  createPinned,
  downloadRegistrations,
  getActivities,
  getEvent,
  messageRegistrants,
  setCheckin,
  setModsAnnounce,
  setPinned,
} from "../../safety/safetyService";
import EventDialog from "./EventDialog";
import { CARD, CardHead } from "./manageParts";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DATE = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
// "7 PM", "7:30 PM" (the designs' clock).
const clock = (d, suffix = true) => {
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, "0")}` : "";
  return `${h}${m}${suffix ? (d.getHours() < 12 ? " AM" : " PM") : ""}`;
};
const span = (start, end) => {
  if (!end) return clock(start);
  const same = start.getHours() < 12 === end.getHours() < 12;
  return `${clock(start, !same)}–${clock(end)}`;
};
const WHEN = { format: (d) => `${DATE.format(d)}, ${clock(d)}` };
const short = (iso) => DAY.format(new Date(iso.length === 10 ? `${iso}T00:00:00` : iso));

const TYPES = {
  event: "Event",
  checkin: "Group check-in",
  challenge: "Challenge",
  announcement: "Announcement",
  introductions: "Introductions",
  discussion: "Discussion",
};
const STATUS = {
  scheduled: ["Scheduled", "bg-[#E3ECFA] text-[#2E4F8A]"],
  recurring: ["Recurring", "bg-[#ECE6FA] text-[#4E3A91]"],
  live: ["Live", "bg-[#E3F2E8] text-[#1F6B3D]"],
  pinned: ["Pinned", "bg-[#E3F2E8] text-[#1F6B3D]"],
  unpinned: ["Not pinned", "bg-sand text-ink-2"],
  finished: ["Finished", "bg-sand text-ink-2"],
  cancelled: ["Cancelled", "bg-[#FCE4E1] text-danger"],
};

function when(r) {
  if (r.type === "event") return `${WHEN.format(new Date(r.date))} · ${r.mode === "online" ? "online" : "in person"}`;
  if (r.type === "checkin") return `Every ${DAYS[r.day]}`;
  if (r.type === "challenge") return `${r.status === "scheduled" ? "Starts" : "Started"} ${short(r.date)} · ${r.days} days`;
  if (r.type === "introductions") return "Invites new members";
  return `Posted ${short(r.date)}${r.pinned ? " · pinned" : ""}`;
}

function participation(r) {
  if (r.type === "event") return `${r.registered} registered${r.spots ? ` · ${r.spots} spots` : ""}`;
  if (r.type === "checkin") return r.active ? `${r.checked} of ${r.active} active members, last 4 weeks` : "No check-ins yet";
  if (r.type === "challenge") return `${r.joined} joined`;
  if (r.type === "announcement") return `Seen by ${r.seen}`;
  if (r.type === "introductions") return r.new_members ? `${r.introduced} of ${r.new_members} introduced` : "No new members yet";
  return `${r.replies} ${r.replies === 1 ? "reply" : "replies"}`;
}

function Chip({ children, tone = "bg-[#F4EBE1] text-navy" }) {
  return <span className={`inline-flex w-fit whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{children}</span>;
}

/** Activities and events (CommActivities.html). */
export default function ActivitiesPage() {
  const { circle, reload } = useOutletContext();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  // On a phone the event panel opens only when someone taps an event.
  const [picked, setPicked] = useState(false);
  const [picking, setPicking] = useState(false);
  const [dialog, setDialog] = useState(null); // "event" | "edit" | "announcement" | "discussion" | "introductions" | "checkin"

  const load = useCallback(() => {
    setError(null);
    return getActivities(circle.id)
      .then((d) => {
        setData(d);
        setSelected((cur) => cur ?? d.rows.find((r) => r.type === "event" && r.status !== "cancelled")?.id ?? null);
      })
      .catch(setError);
  }, [circle.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <div className={`mx-4 md:mx-0 ${CARD}`}><LoadError what="activities" onRetry={load} /></div>;
  if (!data)
    return (
      <div className="flex flex-col gap-3 px-4 md:px-0" aria-hidden="true">
        <Skeleton className="h-[140px] w-full" rounded="rounded-card" />
        <Skeleton className="h-[360px] w-full" rounded="rounded-card" />
      </div>
    );

  const admin = data.can_manage;
  const tiles = [
    { key: "announcement", icon: Bell, tone: "bg-[#FCE3D9] text-coral", title: "Announcement", line: "Shows at the top of the community", show: data.can_announce },
    { key: "event", icon: Calendar, tone: "bg-[#E3ECFA] text-[#2E4F8A]", title: "Event", line: "Online or in person, with registration", show: admin },
    { key: "challenge", icon: Target, tone: "bg-[#FDF0D5] text-[#8A5A00]", title: "Challenge", line: "A shared goal with daily check-ins", show: admin, to: `/community/challenges/new?circle=${circle.id}` },
    { key: "checkin", icon: Repeat, tone: "bg-[#E3F2E8] text-[#1F6B3D]", title: "Group check-in", line: "A weekly prompt, e.g. every Saturday", show: admin },
    { key: "discussion", icon: MessageSquare, tone: "bg-[#ECE6FA] text-[#4E3A91]", title: "Discussion", line: "Start a topic and pin it to the top", show: admin },
    { key: "introductions", icon: Heart, tone: "bg-[#FBE7EF] text-[#9D2B5B]", title: "Introductions", line: "Invite new members to say hello", show: admin },
  ].filter((t) => t.show);

  async function unpin(r) {
    try {
      await setPinned(circle.id, r.id, !r.pinned);
      toast.show(r.pinned ? "Unpinned." : "Pinned to the top.");
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  function manage(r) {
    if (r.type === "event")
      return {
        label: r.status === "finished" ? "Details" : "Manage",
        onClick: () => {
          setSelected(r.id);
          setPicked(true);
          if (window.matchMedia("(max-width: 767px)").matches) setTimeout(() => document.getElementById("event-panel")?.scrollIntoView({ behavior: "smooth" }), 50);
        },
      };
    if (r.type === "checkin") return admin ? { label: "Manage", onClick: () => setDialog("checkin") } : null;
    if (r.type === "challenge") return { label: "Open", to: `/community/challenges/${r.id}` };
    if (r.type === "announcement" && !data.can_announce) return { label: "Open", to: `/community/posts/${r.id}` };
    if (r.type !== "announcement" && !admin) return { label: "Open", to: `/community/posts/${r.id}` };
    return { label: r.pinned ? "Unpin" : "Pin", onClick: () => unpin(r) };
  }

  const done = () => {
    setDialog(null);
    load();
    reload();
  };

  return (
    <div className="flex flex-col gap-4 px-4 md:gap-5 md:px-0">
      <div className="hidden grid-cols-6 gap-3 md:grid">
        {tiles.map((t) => {
          const inner = (
            <>
              <span className={`flex h-10 w-10 items-center justify-center rounded-[12px] ${t.tone}`} aria-hidden="true">
                <t.icon size={17} strokeWidth={1.8} />
              </span>
              <span className="mt-2 text-[15px] font-semibold text-navy">{t.title}</span>
              <span className="text-xs leading-snug text-ink-2">{t.line}</span>
            </>
          );
          const cls = `flex flex-col items-start gap-1 p-4 text-left no-underline hover:no-underline hover:bg-hover ${CARD}`;
          return t.to ? (
            <Link key={t.key} to={t.to} className={cls}>
              {inner}
            </Link>
          ) : (
            <button key={t.key} type="button" onClick={() => setDialog(t.key)} className={cls}>
              {inner}
            </button>
          );
        })}
      </div>

      <CreateMenu tiles={tiles} onPick={setDialog} open={picking} setOpen={setPicking} />

      <div className="grid gap-4 md:grid-cols-[1fr_410px] md:gap-5">
        <section className={data.rows.length ? "md:rounded-card md:bg-white md:p-5 md:shadow-[0_10px_30px_rgba(20,33,61,.06)]" : `p-5 ${CARD}`}>
          <div className="hidden md:block">
            <CardHead title="Activities" action={tiles.length > 0 && (
              <Button variant="accent" size="sm" onClick={() => setPicking(true)}>
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Create
              </Button>
            )} />
          </div>
          {data.rows.length === 0 ? (
            <p className="m-0 text-sm text-ink-2">Nothing planned yet. Start with an announcement, an event or a weekly check-in.</p>
          ) : (
            <>
              <table className="hidden w-full border-separate border-spacing-0 text-left text-sm md:table">
                <caption className="sr-only">Activities in {circle.name}</caption>
                <thead>
                  <tr className="text-xs text-navy">
                    {["Type", "Activity", "When", "Participation", "Status", ""].map((col, i) => (
                      <th key={i} scope="col" className="border-y border-divider bg-[#FAFAF9] px-3 py-2.5 font-semibold">
                        {col || <span className="sr-only">Actions</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => {
                    const action = manage(r);
                    const [label, tone] = STATUS[r.status] ?? STATUS.scheduled;
                    const here = r.type === "event" && r.id === selected;
                    return (
                      <tr key={`${r.type}${r.id}`} className={here ? "bg-cream" : ""}>
                        <td className="border-b border-divider px-3 py-3.5">
                          <Chip>{TYPES[r.type]}</Chip>
                        </td>
                        <td className="max-w-[180px] border-b border-divider px-3 py-3.5 font-semibold text-navy">{r.title}</td>
                        <td className="border-b border-divider px-3 py-3.5 text-navy">{when(r)}</td>
                        <td className="border-b border-divider px-3 py-3.5 text-navy">{participation(r)}</td>
                        <td className="border-b border-divider px-3 py-3.5">
                          <Chip tone={tone}>{label}</Chip>
                        </td>
                        <td className="border-b border-divider px-3 py-3.5 text-right">
                          {action &&
                            (action.to ? (
                              <Link to={action.to} className="text-[13px] font-semibold text-coral">
                                {action.label}
                              </Link>
                            ) : (
                              <button type="button" onClick={action.onClick} className="text-[13px] font-semibold text-coral hover:underline">
                                {action.label}
                              </button>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
                {data.rows.map((r) => {
                  const action = manage(r);
                  const [label, tone] = STATUS[r.status] ?? STATUS.scheduled;
                  const body = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <Chip>{TYPES[r.type]}</Chip>
                        <Chip tone={tone}>{label}</Chip>
                      </div>
                      <span className="text-[15px] font-semibold text-navy">{r.title}</span>
                      <span className="text-xs text-ink-2">
                        {when(r)} · {participation(r)}
                      </span>
                    </>
                  );
                  const cls = `flex w-full flex-col gap-2 p-4 text-left no-underline hover:no-underline ${CARD}`;
                  return (
                    <li key={`${r.type}${r.id}`}>
                      {action?.to ? (
                        <Link to={action.to} className={cls}>
                          {body}
                        </Link>
                      ) : (
                        <button type="button" onClick={action?.onClick} className={cls}>
                          {body}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <div className="flex flex-col gap-4 md:gap-5">
          {selected && (
            <div id="event-panel" className={picked ? "" : "hidden md:block"}>
              <EventPanel circle={circle} eventId={selected} onEdit={(ev) => setDialog({ edit: ev })} onChanged={load} onClose={() => setSelected(null)} />
            </div>
          )}
          <Participation p={data.participation} />
          {admin && (
            <section className={`p-5 ${CARD}`}>
              <Switch
                label="Moderators can post announcements"
                description="Announcements show at the top of the circle for everyone."
                checked={data.mods_announce}
                onChange={async (on) => {
                  try {
                    await setModsAnnounce(circle.id, on);
                    toast.show(on ? "Moderators can now post announcements." : "Only admins post announcements now.");
                    load();
                    reload();
                  } catch (err) {
                    toast.show(err.message, { tone: "error" });
                  }
                }}
              />
            </section>
          )}
        </div>
      </div>

      <EventDialog
        circleId={circle.id}
        event={dialog?.edit ?? null}
        open={dialog === "event" || Boolean(dialog?.edit)}
        onClose={() => setDialog(null)}
        onSaved={(ev) => {
          setSelected(ev.id);
          done();
        }}
      />
      <PinnedDialog circle={circle} kind={["announcement", "discussion", "introductions"].includes(dialog) ? dialog : null} onClose={() => setDialog(null)} onDone={done} />
      <CheckinDialog circle={circle} open={dialog === "checkin"} current={data.checkin} onClose={() => setDialog(null)} onDone={done} />
    </div>
  );
}

function CreateMenu({ tiles, onPick, open, setOpen }) {
  if (!tiles.length) return null;
  return (
    <div className="md:hidden">
      <Button variant="accent" className="w-full" onClick={() => setOpen(true)}>
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
        Create activity
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Create an activity">
        <ul className="m-0 flex list-none flex-col p-0">
          {tiles.map((t) => {
            const inner = (
              <>
                <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-[12px] ${t.tone}`} aria-hidden="true">
                  <t.icon size={17} strokeWidth={1.8} />
                </span>
                <span className="flex flex-col text-left">
                  <span className="text-[15px] font-semibold text-navy">{t.title}</span>
                  <span className="text-xs text-ink-2">{t.line}</span>
                </span>
              </>
            );
            const cls = "flex w-full items-center gap-3 border-t border-divider py-3 no-underline first:border-t-0 hover:no-underline";
            return (
              <li key={t.key}>
                {t.to ? (
                  <Link to={t.to} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={cls}
                    onClick={() => {
                      setOpen(false);
                      onPick(t.key);
                    }}
                  >
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Dialog>
    </div>
  );
}

function EventPanel({ circle, eventId, onEdit, onChanged, onClose }) {
  const toast = useToast();
  const [ev, setEv] = useState(null);
  const [error, setError] = useState(null);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(() => {
    setError(null);
    return getEvent(circle.id, eventId).then(setEv).catch(setError);
  }, [circle.id, eventId]);
  useEffect(() => {
    setEv(null);
    load();
  }, [load]);

  if (error) return <div className={CARD}><LoadError what="this event" onRetry={load} /></div>;
  if (!ev) return <Skeleton className="h-[300px] w-full" rounded="rounded-card" />;

  const start = new Date(ev.starts_at);
  const time = `${DATE.format(start)}, ${span(start, ev.ends_at ? new Date(ev.ends_at) : null)}`;
  const where = ev.mode === "online" ? ev.place || "Online" : ev.place;
  const [label, tone] = STATUS[ev.status] ?? STATUS.scheduled;
  const open = ev.status === "scheduled" || ev.status === "live";
  const pct = (v) => (ev.spots ? Math.min(100, Math.round((v / ev.spots) * 100)) : ev.registered ? Math.round((v / ev.registered) * 100) : 0);

  async function send() {
    setBusy(true);
    try {
      const { sent } = await messageRegistrants(circle.id, ev.id, message);
      toast.show(`Sent to ${sent} ${sent === 1 ? "person" : "people"}.`);
      setWriting(false);
      setMessage("");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await cancelEvent(circle.id, ev.id);
      toast.show("Event cancelled. Everyone who registered has been told.");
      setCancelling(false);
      onChanged();
      onClose();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  return (
    <section className={`flex flex-col gap-3 p-5 ${CARD}`} aria-label={ev.title}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[22px]">{ev.title}</h2>
        <Chip tone={tone}>{label}</Chip>
      </div>
      <p className="m-0 text-sm text-ink-2">
        {time} · {where}
        {ev.hosts.length ? ` · hosts: ${ev.hosts.map((h) => h.split(" ")[0]).join(", ")}` : ""}
      </p>
      <Bar label="Registered" right={ev.spots ? `${ev.registered} of ${ev.spots} spots` : `${ev.registered}`} pct={pct(ev.registered)} />
      {ev.question && <Bar label={ev.question} right={`${ev.said_yes} said yes`} pct={pct(ev.said_yes)} />}
      {ev.registrants.length > 0 && (
        <div className="flex items-center">
          {ev.registrants.slice(0, 4).map((r, i) => (
            <Avatar key={r.person.id} name={r.person.name} photoId={r.person.photo_id} size="sm" ring className={i ? "-ml-2" : ""} />
          ))}
          {ev.registrants.length > 4 && <span className="-ml-2 flex h-8 items-center rounded-full border-2 border-white bg-sand px-2 text-xs font-semibold text-navy">+{ev.registrants.length - 4}</span>}
        </div>
      )}
      {writing ? (
        <div className="flex flex-col gap-2">
          <Textarea label="Message to everyone registered" value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={600} placeholder="Bring one project you're proud of." />
          <div className="flex gap-2">
            <Button size="sm" onClick={send} disabled={busy || message.trim().length < 2}>
              {busy ? "Sending…" : "Send"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWriting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : cancelling ? (
        <div className="flex flex-col gap-2 rounded-[14px] bg-cream p-3">
          <p className="m-0 text-sm text-navy">Cancel this event? Everyone who registered will be told.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" onClick={cancel} disabled={busy}>
              {busy ? "Cancelling…" : "Cancel event"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(false)}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {ev.registered > 0 && (
            <Button size="sm" onClick={() => setWriting(true)}>
              Message registrants
            </Button>
          )}
          {open && (
            <Button size="sm" variant="secondary" onClick={() => onEdit(ev)}>
              Edit event
            </Button>
          )}
          {ev.registered > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadRegistrations(circle.id, ev.id, `${ev.title}.csv`).catch((err) => toast.show(err.message, { tone: "error" }))}
            >
              Export list
            </Button>
          )}
          {open && (
            <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
              Cancel event
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function Bar({ label, right, pct, tone = "bg-coral" }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-[13px]">
        <span className="font-semibold text-navy">{label}</span>
        <span className="flex-none text-ink-2 tabular">{right}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#F1E8DE]" aria-hidden="true">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Participation({ p }) {
  const rows = [
    ["Weekly check-ins", p.checkins_pct === null ? "Off" : `${p.checkins_pct}% of active members`, p.checkins_pct ?? 0],
    ["Discussion replies", `${p.replies}`, Math.min(100, p.replies)],
    ["Introductions from new members", p.introductions_pct === null ? "No new members" : `${p.introductions_pct}%`, p.introductions_pct ?? 0],
    ["Event registrations", `${p.registrations}`, Math.min(100, p.registrations * 5)],
  ];
  return (
    <section className={`flex flex-col gap-3.5 p-5 ${CARD}`}>
      <CardHead title="Participation, last 30 days" />
      {rows.map(([label, right, pct]) => (
        <Bar key={label} label={label} right={right} pct={pct} tone="bg-navy" />
      ))}
    </section>
  );
}

const PINNED_COPY = {
  announcement: {
    title: "Post an announcement",
    description: "It shows at the top of the circle for everyone, and members get a notification. A new announcement replaces the last one.",
    label: "Announcement",
    placeholder: "New rule: credit work you share. If you post someone else's design, link to them.",
    button: "Post announcement",
    done: "Announcement posted.",
  },
  discussion: {
    title: "Start a pinned discussion",
    description: "A topic that stays at the top of Discussions. Up to 3 can be pinned.",
    label: "Topic",
    placeholder: "What did your first paid project look like?",
    button: "Post and pin",
    done: "Discussion posted and pinned.",
  },
  introductions: {
    title: "Start the introductions thread",
    description: "New members see it at the top with a \u201cSay hello\u201d button.",
    label: "Welcome message",
    placeholder: "Welcome! Say hello: who are you becoming, and what are you working on this month?",
    button: "Start thread",
    done: "Introductions thread started.",
  },
};

function PinnedDialog({ circle, kind, onClose, onDone }) {
  const toast = useToast();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    setBody("");
    setError(null);
  }, [kind]);
  const copy = PINNED_COPY[kind ?? "announcement"];

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createPinned(circle.id, { kind, body });
      toast.show(copy.done);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={Boolean(kind)}
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="pinned-form" disabled={busy || body.trim().length < 3}>
            {busy ? "Posting…" : copy.button}
          </Button>
        </>
      }
    >
      <form id="pinned-form" onSubmit={save} className="flex flex-col gap-3">
        <Textarea label={copy.label} value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder={copy.placeholder} />
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

function CheckinDialog({ circle, open, current, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setForm(current);
  }, [open, current]);

  async function save(enabled) {
    setBusy(true);
    try {
      await setCheckin(circle.id, { enabled, day: Number(form.day), prompt: form.prompt });
      toast.show(enabled ? `Weekly check-ins on ${DAYS[form.day]}s.` : "Weekly check-ins turned off.");
      onDone();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Group check-in"
      description="Once a week, members share what they worked on. The circle page shows the prompt and who checked in."
      footer={
        <>
          {current.enabled && (
            <Button variant="ghost" onClick={() => save(false)} disabled={busy}>
              Turn off
            </Button>
          )}
          <Button onClick={() => save(true)} disabled={busy}>
            {busy ? "Saving…" : current.enabled ? "Save" : "Turn on"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Select label="Day" value={form.day} onChange={(e) => setForm((f) => ({ ...f, day: Number(e.target.value) }))}>
          {DAYS.map((d, i) => (
            <option key={d} value={i}>
              Every {d}
            </option>
          ))}
        </Select>
        <Textarea label="Prompt" value={form.prompt} onChange={(e) => setForm((f) => ({ ...f, prompt: e.target.value }))} rows={2} maxLength={140} />
      </div>
    </Dialog>
  );
}
