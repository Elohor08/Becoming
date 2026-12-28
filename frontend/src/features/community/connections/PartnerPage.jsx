import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronRight, MessageSquare } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Avatar, Button, Dialog, LoadError, Skeleton, useToast } from "../../../components/ui";
import { useAccount } from "../../auth/AccountContext";
import { getReach } from "../../messages/messageService";
import { CARD } from "../CommunityLayout";
import { MightNeedBanner, NudgeSwitches, SendNudge } from "./NudgeParts";
import { addPartnerCheckin, endPartnership, getPartnerCheckins, getPartnerPage, setPartnerShare } from "./partnerService";

const DAY = new Intl.DateTimeFormat("en", { day: "numeric" });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const LONG = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short" });
const MONTH = new Intl.DateTimeFormat("en", { month: "short" });

function weekLabel(start, end) {
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end}T00:00:00`);
  return a.getMonth() === b.getMonth() ? `${DAY.format(a)}–${DAY_MONTH.format(b)}` : `${DAY_MONTH.format(a)}–${DAY_MONTH.format(b)}`;
}

function when(value) {
  const date = new Date(value);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days < 1 && new Date().getDate() === date.getDate()) return "Today";
  if (days < 7) return WEEKDAY.format(date);
  return DAY_MONTH.format(date);
}

const SHARES = [
  { key: "weekly_goals", label: "Weekly goals" },
  { key: "habits", label: "Habit completion" },
  { key: "milestones", label: "Journey milestones" },
  { key: "journal", label: "Journal entries", hint: "Never shared unless you turn this on." },
];

/** /community/connections/partners/:id — AccountabilityPartner.html. */
export default function PartnerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAccount();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const last = useRef(null);

  const load = useCallback(() => {
    setError(null);
    return getPartnerPage(id)
      .then((d) => {
        setData(d);
        last.current = d.checkins.at(-1)?.created_at ?? null;
      })
      .catch(setError);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  // New check-ins from your partner while the page is open.
  useEffect(() => {
    if (!data) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      getPartnerCheckins(id, last.current)
        .then((fresh) => {
          if (!fresh.length) return;
          setData((d) => {
            const known = new Set(d.checkins.map((c) => c.id));
            const add = fresh.filter((c) => !known.has(c.id));
            if (!add.length) return d;
            last.current = add.at(-1).created_at;
            return { ...d, checkins: [...d.checkins, ...add] };
          });
        })
        .catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [id, data]);

  async function share(key, value) {
    const next = { ...data.my_share, [key]: value };
    setData((d) => ({ ...d, my_share: next }));
    try {
      await setPartnerShare(id, next);
      toast.show(value ? `${first} can now see your ${SHARES.find((s) => s.key === key).label.toLowerCase()}.` : "Stopped sharing.");
    } catch (err) {
      setData((d) => ({ ...d, my_share: { ...next, [key]: !value } }));
      toast.show(err.message, { tone: "error" });
    }
  }

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    try {
      const c = await addPartnerCheckin(id, body);
      setData((d) => ({ ...d, checkins: [...d.checkins, c] }));
      last.current = c.created_at;
      setDraft("");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setSending(false);
    }
  }

  async function message() {
    try {
      const reach = await getReach(data.person.username);
      navigate(reach.conversation_id ? `/messages/${reach.conversation_id}` : `/messages?to=${encodeURIComponent(data.person.username)}`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function end() {
    try {
      await endPartnership(id);
      toast.show("Partnership ended.");
      navigate("/community/connections", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar title="Partner" fallback="/community/connections" />
        <div className={`m-4 md:mx-auto md:my-10 md:max-w-[640px] ${CARD}`}>
          {error.status === 404 ? (
            <div className="p-8 text-center">
              <p className="m-0 font-semibold text-navy">This partnership has ended or doesn't exist</p>
              <Button to="/community/connections" variant="secondary" size="sm" className="mt-3">
                Back to Connections
              </Button>
            </div>
          ) : (
            <LoadError what="this partnership" onRetry={load} />
          )}
        </div>
      </>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 p-4 md:px-6 md:pt-8" aria-hidden="true">
        <Skeleton className="h-14 w-80" />
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-36" rounded="rounded-card" />
          <Skeleton className="h-36" rounded="rounded-card" />
        </div>
      </div>
    );
  }

  const person = data.person;
  const first = person.name.split(" ")[0];
  const nudgeSwitches = (
    <NudgeSwitches id={id} first={first} prefs={data.my_nudges} onChange={(next) => setData((d) => ({ ...d, my_nudges: next }))} />
  );

  return (
    <>
      <PhoneBackBar
        title="Partner"
        fallback="/community/connections"
        action={
          <button type="button" onClick={message} aria-label={`Message ${first}`} className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover">
            <MessageSquare size={20} strokeWidth={1.7} aria-hidden="true" />
          </button>
        }
      />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 pb-12 md:gap-4 md:px-6 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to="/community/connections" className="text-ink-3">
            Connections
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            {person.name}
          </span>
        </nav>

        <header className={`flex items-center justify-between gap-3 p-4 md:bg-transparent md:p-0 md:shadow-none ${CARD} rounded-none md:rounded-none`}>
          <div className="flex items-center gap-3">
            <Avatar name={person.name} photoId={person.photo_id} size="lg" tone="blue" />
            <div className="flex flex-col">
              <span className="text-xs text-ink-3">
                Accountability partner{data.since ? <span className="md:hidden"> since {MONTH.format(new Date(data.since))}</span> : null}
              </span>
              <h1 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[26px]">
                You and <span className="md:hidden">{first}</span>
                <span className="hidden md:inline">{person.name}</span>
              </h1>
              {data.journey_title && <span className="text-xs text-ink-3">For {data.journey_title}</span>}
            </div>
          </div>
          <div className="hidden gap-2 md:flex">
            <Button variant="secondary" size="sm" onClick={message}>
              <MessageSquare size={15} strokeWidth={1.8} aria-hidden="true" />
              Message
            </Button>
            {person.username && (
              <Button to={`/u/${person.username}`} variant="secondary" size="sm">
                View profile
              </Button>
            )}
          </div>
        </header>

        {data.nudge?.might_need && !data.nudge.sent_today && <MightNeedBanner first={first} />}
        {data.nudge?.allowed && (
          <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_398px] md:gap-4">
            <SendNudge id={id} person={person} first={first} nudge={data.nudge} onSent={(r) => setData((d) => ({ ...d, nudge: { ...d.nudge, ...r } }))} />
            {nudgeSwitches}
          </div>
        )}

        {/* Goals this week */}
        <section aria-labelledby="goals-week" className="flex flex-col gap-2.5">
          <h2 id="goals-week" className="m-0 px-4 font-display text-[17px] font-semibold text-navy md:px-0">
            Goals this week <span className="ml-1 font-sans text-xs font-normal text-ink-3">{weekLabel(data.week.start, data.week.end)}</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2 md:gap-4">
            <SidePanel title="You" avatar={user} view={data.mine} shared={data.my_share} you />
            <SidePanel title={person.name} avatar={person} view={data.theirs} shared={data.their_share} first={first} />
          </div>
        </section>

        <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_398px] md:gap-4">
          {/* Check-ins */}
          <section aria-labelledby="checkins" className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card`}>
            <h2 id="checkins" className="m-0 font-display text-[17px] font-semibold text-navy">
              Check-ins
            </h2>
            {data.checkins.length === 0 ? (
              <p className="m-0 text-[13px] text-ink-3">No check-ins yet. Say how your week is going, or cheer {first} on.</p>
            ) : (
              <ul className="m-0 flex max-h-[420px] list-none flex-col overflow-y-auto p-0">
                {data.checkins.map((c) => (
                  <li key={c.id} className="flex gap-3 border-b border-divider py-3 last:border-b-0">
                    <Avatar name={c.mine ? user?.name ?? "You" : person.name} photoId={c.mine ? user?.photo_id : person.photo_id} size="sm" tone={c.mine ? "forest" : "blue"} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[13px]">
                        <span className="font-semibold text-navy">{c.mine ? "You" : first}</span>
                        <span className="text-ink-3"> · {when(c.created_at)}</span>
                      </span>
                      <p className="m-0 whitespace-pre-wrap break-words text-sm text-navy">{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={send} className="flex items-center gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Write a check-in</span>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={1000}
                  placeholder="Write a check-in or encouragement…"
                  className="h-11 w-full rounded-field border border-edge bg-white px-3.5 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
                />
              </label>
              <Button type="submit" size="sm" disabled={sending || !draft.trim()}>
                Send
              </Button>
            </form>
          </section>

          <div className="flex flex-col gap-3 md:gap-4">
            {!data.nudge?.allowed && nudgeSwitches}
            {/* What you share */}
            <section aria-labelledby="you-share" className={`flex flex-col p-4 ${CARD} rounded-none md:rounded-card`}>
              <h2 id="you-share" className="m-0 border-b border-divider pb-2 text-[15px] font-semibold text-navy">
                What you share with {first}
              </h2>
              {SHARES.map((s) => (
                <label key={s.key} className="flex cursor-pointer items-center justify-between gap-3 border-b border-divider py-3 last:border-b-0">
                  <span className="flex flex-col">
                    <span className="text-sm text-navy">{s.label}</span>
                    {s.hint && <span className="text-xs text-ink-3">{s.hint}</span>}
                  </span>
                  <input type="checkbox" checked={data.my_share[s.key]} onChange={(e) => share(s.key, e.target.checked)} className="h-5 w-5 flex-none accent-navy" />
                </label>
              ))}
            </section>
            <section className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card`}>
              <p className="m-0 text-[13px] text-ink-2">
                Partners since {data.since ? LONG.format(new Date(data.since)) : "recently"}. Either of you can end this at any time.
              </p>
              <button type="button" onClick={() => setEnding(true)} className="h-11 rounded-full border border-line bg-white text-sm font-semibold text-danger hover:bg-hover">
                End partnership
              </button>
            </section>
          </div>
        </div>
      </div>

      <Dialog
        open={ending}
        onClose={() => setEnding(false)}
        size="sm"
        title={`End your partnership with ${first}?`}
        description="Your check-ins together are deleted and nothing is shared any more. You can invite each other again later."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEnding(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={end}>
              End partnership
            </Button>
          </div>
        }
      />
    </>
  );
}

function Tick({ done }) {
  return done ? (
    <span className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-coral text-white">
      <Check size={12} strokeWidth={3} aria-hidden="true" />
    </span>
  ) : (
    <span className="h-[18px] w-[18px] flex-none rounded-full border-[1.5px] border-edge" />
  );
}

function SidePanel({ title, avatar, view, shared, you = false, first }) {
  const nothing = !you && !Object.values(shared).some(Boolean);
  const goals = view.weekly_goals;
  return (
    <section className={`flex flex-col gap-2.5 p-4 ${CARD} rounded-none md:rounded-card`}>
      <div className="flex items-center gap-2.5">
        <Avatar name={avatar?.name ?? title} photoId={avatar?.photo_id} size="sm" tone={you ? "forest" : "blue"} />
        <span className="text-sm font-semibold text-navy">{title}</span>
        {you && !shared.weekly_goals && <span className="ml-auto text-[11px] text-ink-3">Only you see this</span>}
      </div>
      {nothing ? (
        <p className="m-0 text-[13px] text-ink-3">{first} hasn't chosen to share anything yet.</p>
      ) : (
        <>
          {goals && (goals.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {goals.map((g) => (
                <li key={g.id} className="flex items-center gap-2.5 text-sm">
                  <Tick done={g.done} />
                  <span className={g.done ? "text-ink-3 line-through" : "text-navy"}>{g.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-[13px] text-ink-3">
              {you ? (
                <>
                  No weekly goals this week. <Link to="/habits">Add some</Link>
                </>
              ) : (
                `${first} hasn't set weekly goals this week.`
              )}
            </p>
          ))}
          {!you && !goals && shared.weekly_goals === false && <p className="m-0 text-[13px] text-ink-3">Weekly goals aren't shared.</p>}
          {view.habits && view.habits.length > 0 && (!you || shared.habits) && (
            <div className="flex flex-col gap-1 border-t border-divider pt-2">
              <span className="text-xs text-ink-3">Habits this week</span>
              {view.habits.map((h) => (
                <span key={h.title} className="flex justify-between text-[13px] text-navy">
                  <span>{h.title}</span>
                  <span className="tabular text-ink-2">
                    {h.done} of {h.due}
                  </span>
                </span>
              ))}
            </div>
          )}
          {view.milestones && view.milestones.length > 0 && (!you || shared.milestones) && (
            <div className="flex flex-col gap-1 border-t border-divider pt-2">
              <span className="text-xs text-ink-3">Milestones reached lately</span>
              {view.milestones.map((m) => (
                <span key={m.title} className="text-[13px] text-navy">
                  {m.title}
                </span>
              ))}
            </div>
          )}
          {view.journal && view.journal.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-divider pt-2">
              <span className="text-xs text-ink-3">Journal</span>
              {view.journal.map((j, i) => (
                <span key={i} className="flex flex-col">
                  <span className="text-[13px] font-semibold text-navy">{j.title}</span>
                  {j.excerpt && <span className="text-xs text-ink-2">{j.excerpt}</span>}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
