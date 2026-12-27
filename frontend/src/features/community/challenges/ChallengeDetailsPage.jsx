import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bell, BellOff, ChevronRight, FileText, X } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Avatar, Button, Checkbox, Dialog, LoadError, Skeleton, Textarea, UploadButton, useToast } from "../../../components/ui";
import { useFileUrl } from "../../../services/files";
import { CARD } from "../CommunityLayout";
import {
  checkInChallenge,
  deleteChallenge,
  getChallenge,
  joinChallenge,
  leaveChallenge,
  range,
  setChallengeReminders,
  shortDate,
  startsOn,
  tileOf,
} from "./challengeService";

function ago(value) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function list(numbers) {
  if (numbers.length === 1) return `day ${numbers[0]}`;
  if (numbers.length <= 4) return `days ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
  return `${numbers.length} days`;
}

/** /community/challenges/:id — ChallengeDetails.html, ChallengeDetailsM.html. */
export default function ChallengeDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    return getChallenge(id).then(setC).catch(setError);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  async function join() {
    setBusy(true);
    try {
      await joinChallenge(id);
      await load();
      toast.show("You're in. Missing a day never disqualifies you.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setBusy(true);
    try {
      await leaveChallenge(id);
      setLeaving(false);
      toast.show("You left the challenge.");
      await load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteChallenge(id);
      toast.show("Challenge deleted.");
      navigate("/community/challenges", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  async function reminders() {
    const on = !c.me.reminders;
    setC((d) => ({ ...d, me: { ...d.me, reminders: on } }));
    try {
      await setChallengeReminders(id, on);
    } catch (err) {
      setC((d) => ({ ...d, me: { ...d.me, reminders: !on } }));
      toast.show(err.message, { tone: "error" });
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar title="Challenge" fallback="/community/challenges" />
        <div className={`mx-4 my-4 md:mx-auto md:my-10 md:max-w-[710px] ${CARD}`}>
          <LoadError what="this challenge" onRetry={load} />
        </div>
      </>
    );
  }
  if (!c) {
    return (
      <div className="mx-auto flex max-w-[1128px] flex-col gap-3 p-4 md:px-0 md:pt-8" aria-hidden="true">
        <Skeleton className="h-[180px] w-full" rounded="rounded-card" />
        <Skeleton className="h-[300px] w-full" rounded="rounded-card" />
      </div>
    );
  }

  const me = c.me;
  const when = me?.start ? range(me.start, me.end, true) : c.start ? range(c.start, c.end, true) : "Start any day you choose";
  const where = c.circle ? c.circle.name : "Public";

  const progress = me && <Progress c={c} />;
  const checkin = me?.status === "active" && <CheckIn c={c} onSaved={load} />;
  const summary = me?.status === "ended" && <Summary c={c} />;
  const recent = <Recent c={c} />;

  return (
    <>
      <PhoneBackBar title="Challenge" fallback="/community/challenges" />
      <div className="mx-auto flex max-w-[1160px] flex-col gap-3 pb-10 md:gap-3.5 md:px-4 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to="/community/challenges" className="text-ink-3">
            Challenges
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            {c.title}
          </span>
        </nav>

        <header className={`overflow-hidden ${CARD} rounded-none md:rounded-card`}>
          <div className={`hidden h-24 items-center px-6 md:flex ${tileOf(c.category)}`}>
            <span className="font-display text-[38px] font-bold tracking-[-0.02em] text-navy">{c.days} days</span>
          </div>
          <div className="flex items-start gap-3 px-4 py-4 md:items-center md:px-6 md:py-5">
            <span className={`flex h-14 w-14 flex-none flex-col items-center justify-center rounded-[14px] md:hidden ${tileOf(c.category)}`} aria-hidden="true">
              <span className="font-display text-xl font-bold leading-none text-navy">{c.days}</span>
              <span className="text-[10px] text-ink-2">days</span>
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h1 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[24px]">{c.title}</h1>
              <p className="m-0 text-[13px] text-ink-2">
                <span className="hidden md:inline">
                  {when} · {c.category_label} · {where}
                </span>
                <span className="md:hidden">
                  {when} · {c.participants.toLocaleString()} taking part
                  {c.checked_in_yesterday != null && ` · ${c.checked_in_yesterday}% checked in yesterday`}
                </span>
              </p>
            </div>
            {me && (
              <span className="hidden rounded-md bg-coral-tint px-2 py-1 text-xs font-semibold text-coral md:inline-flex">
                {me.status === "active" ? `Joined · Day ${me.day} of ${c.days}` : me.status === "upcoming" ? `Joined · starts ${startsOn(me.start)}` : me.completed ? "Completed" : "Finished"}
              </span>
            )}
          </div>
        </header>

        <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_378px] md:gap-3.5">
          <div className="flex min-w-0 flex-col gap-3 md:gap-3.5">
            {!me && <About c={c} onJoin={join} busy={busy} />}
            {me?.status === "upcoming" && (
              <section className={`p-4 ${CARD} rounded-none md:rounded-card`}>
                <h2 className="m-0 font-display text-[17px] font-semibold text-navy">Starts {startsOn(me.start)}</h2>
                <p className="mb-0 mt-1.5 text-sm text-ink-2">You can check in from day 1. Each day: {c.activity}</p>
              </section>
            )}
            {/* Phone shows progress before the check-in (ChallengeDetailsM.html). */}
            {checkin && <div className="order-3 md:order-1">{checkin}</div>}
            {summary && <div className="order-1 md:order-2">{summary}</div>}
            {progress && <div className="order-2 md:order-3">{progress}</div>}
            <div className="order-4">{recent}</div>
          </div>

          <aside className="flex flex-col gap-3 md:gap-3.5">
            <section className={`p-4 ${CARD} hidden md:block`}>
              <h2 className="m-0 text-sm font-semibold text-navy">Everyone</h2>
              <div className="mt-3 flex gap-6">
                <p className="m-0 flex flex-col">
                  <span className="font-display text-2xl font-bold text-navy">{c.participants.toLocaleString()}</span>
                  <span className="text-xs text-ink-2">taking part</span>
                </p>
                {c.checked_in_yesterday != null && (
                  <p className="m-0 flex flex-col">
                    <span className="font-display text-2xl font-bold text-navy">{c.checked_in_yesterday}%</span>
                    <span className="text-xs text-ink-2">checked in yesterday</span>
                  </p>
                )}
              </div>
            </section>
            <section className={`p-4 ${CARD} rounded-none md:rounded-card`}>
              <h2 className="m-0 text-sm font-semibold text-navy">Rules</h2>
              <ul className="mb-0 mt-2 flex list-disc flex-col gap-1.5 pl-[18px] text-[13px] text-navy">
                {c.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
                <li>
                  Complete at least {c.required} of {c.days} days
                </li>
              </ul>
              <p className="mb-0 mt-2.5 text-xs text-ink-2">
                Created by{" "}
                {c.creator.kind === "member" ? (
                  <Link to={`/u/${c.creator.username}`} className="text-ink-2 underline">
                    {c.creator.name}
                  </Link>
                ) : (
                  c.creator.name
                )}
                {c.circle && (
                  <>
                    {" "}
                    in <Link to={`/community/circles/${c.circle.id}`}>{c.circle.name}</Link>
                  </>
                )}
              </p>
            </section>
            {(me || c.can_delete) && (
              <div className="flex flex-wrap items-center gap-3 px-4 md:px-0">
                {me && me.status !== "ended" && (
                  <button
                    type="button"
                    onClick={reminders}
                    aria-pressed={me.reminders}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-[13px] font-semibold text-navy hover:bg-hover"
                    title="Saved for when reminders arrive"
                  >
                    {me.reminders ? <Bell size={14} strokeWidth={1.8} aria-hidden="true" /> : <BellOff size={14} strokeWidth={1.8} aria-hidden="true" />}
                    Reminders {me.reminders ? "on" : "off"}
                  </button>
                )}
                {me && !c.can_delete && (
                  <button type="button" onClick={() => setLeaving(true)} className="text-[13px] font-semibold text-danger hover:underline">
                    Leave challenge
                  </button>
                )}
                {c.can_delete && (
                  <button type="button" onClick={() => setDeleting(true)} className="text-[13px] font-semibold text-danger hover:underline">
                    Delete challenge
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>

      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        size="sm"
        title="Leave this challenge?"
        description="Your check-ins for it are removed. You can join again later, starting from day 1."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setLeaving(false)}>
              Stay
            </Button>
            <Button variant="danger" size="sm" onClick={leave} disabled={busy}>
              {busy ? "Leaving…" : "Leave"}
            </Button>
          </div>
        }
      />
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        size="sm"
        title="Delete this challenge?"
        description="Nobody else has joined yet. This removes it for good."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={remove} disabled={busy}>
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </div>
        }
      />
    </>
  );
}

function About({ c, onJoin, busy }) {
  return (
    <section className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card md:p-5`}>
      <h2 className="m-0 font-display text-[17px] font-semibold text-navy">About this challenge</h2>
      {c.description && <p className="m-0 text-sm text-ink-2">{c.description}</p>}
      <p className="m-0 text-sm text-navy">
        <span className="font-semibold">Each day:</span> {c.activity}
      </p>
      <p className="m-0 text-[13px] text-ink-2">
        {c.self_paced
          ? `Your day 1 is the day you join. Do the activity on ${c.required} of ${c.days} days to complete it — missing a day never disqualifies you.`
          : `Runs ${range(c.start, c.end, true)}. Do the activity on ${c.required} of ${c.days} days to complete it — missing a day never disqualifies you.`}
      </p>
      <div>
        <Button onClick={onJoin} disabled={busy}>
          {busy ? "Joining…" : "Join challenge"}
        </Button>
      </div>
    </section>
  );
}

function CheckIn({ c, onSaved }) {
  const toast = useToast();
  const existing = c.me.today_checkin;
  const [editing, setEditing] = useState(!existing);
  const [text, setText] = useState(existing?.text ?? "");
  const [did, setDid] = useState(existing?.did_activity ?? false);
  const [shared, setShared] = useState(existing?.shared ?? false);
  const [upload, setUpload] = useState(existing?.upload_id ? { id: existing.upload_id } : null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (!text.trim() && !did) {
      setProblem("Write a few words or tick that you did today's activity.");
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const result = await checkInChallenge(c.id, { text, did_activity: did, shared, upload_id: upload?.id ?? null });
      toast.show(result.completed && !c.me.completed ? "That's the challenge complete. Well done." : "Checked in for today.");
      setEditing(false);
      onSaved();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="checkin" aria-labelledby="checkin-title" className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="checkin-title" className="m-0 font-display text-[17px] font-semibold text-navy">
        <span className="hidden md:inline">Today's check-in</span>
        <span className="md:hidden">Day {c.me.day} check-in</span>
        <span className="ml-2 hidden font-sans text-xs font-normal text-ink-3 md:inline">Day {c.me.day}</span>
      </h2>
      <p className="m-0 text-sm text-navy">
        <span className="hidden md:inline">Today's activity: </span>
        {c.activity}
      </p>
      {existing && !editing ? (
        <div className="flex flex-col gap-2 rounded-[14px] bg-cream p-3">
          <p className="m-0 text-sm font-semibold text-navy">{existing.did_activity ? "You did today's activity." : "You checked in today."}</p>
          {existing.text && <p className="m-0 text-sm text-ink-2">{existing.text}</p>}
          <p className="m-0 text-xs text-ink-3">{existing.shared ? "Shared with participants" : "Only you can see this"}</p>
          <div>
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Edit check-in
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-2">
          <Textarea id="checkin-text" label={c.prompt || "How did today go?"} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} error={problem} />
          {upload && <Evidence id={upload.id} onRemove={() => setUpload(null)} />}
          <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
            <Checkbox checked={did} onChange={(e) => setDid(e.target.checked)}>
              I did today's activity
            </Checkbox>
            {!upload && (
              <UploadButton purpose="challenge" onUploaded={setUpload} label="Attach evidence" className="inline-flex items-center gap-1.5 self-start text-[13px] text-navy">
                <FileText size={15} strokeWidth={1.7} aria-hidden="true" />
                Attach evidence
              </UploadButton>
            )}
          </div>
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <Checkbox checked={shared} onChange={(e) => setShared(e.target.checked)}>
              Share with challenge participants
            </Checkbox>
            <Button type="submit" disabled={saving} className="w-full md:w-auto">
              {saving ? "Saving…" : existing ? "Update check-in" : "Submit check-in"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function Evidence({ id, onRemove }) {
  const url = useFileUrl(id, "thumb");
  return (
    <div className="relative w-fit">
      {url ? <img src={url} alt="Your evidence" className="h-20 w-20 rounded-[12px] object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-[12px] bg-sand text-xs text-ink-3">File</div>}
      <button type="button" onClick={onRemove} aria-label="Remove evidence" className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-ink-2">
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}

const CELL = {
  done: "bg-coral text-white",
  missed: "border border-line bg-white text-ink-2",
  checked: "bg-coral-tint text-coral",
  today: "border border-dashed border-coral bg-white font-semibold text-coral",
  future: "bg-[#FBF1E6] text-ink-2",
};
const LABEL = { done: "done", missed: "missed", checked: "checked in, activity not done", today: "today", future: "to come" };

function Progress({ c }) {
  const me = c.me;
  const sofar = me.days.filter((d) => d.state !== "future").length;
  return (
    <section aria-labelledby="progress-title" className={`flex flex-col gap-3 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="progress-title" className="m-0 font-display text-[17px] font-semibold text-navy">
        Your progress{" "}
        <span className="ml-1 font-sans text-xs font-normal text-ink-3">
          {me.done} of {sofar} {sofar === 1 ? "day" : "days"}
        </span>
      </h2>
      <ol className="m-0 grid list-none grid-cols-7 gap-1.5 p-0 md:grid-cols-10">
        {me.days.map((d) => (
          <li key={d.day} className={`flex aspect-square items-center justify-center rounded-[10px] text-[11px] md:rounded-[12px] ${CELL[d.state]}`} aria-label={`Day ${d.day}, ${shortDate(d.date)}: ${LABEL[d.state]}`}>
            {d.day}
          </li>
        ))}
      </ol>
      <p className="m-0 text-xs text-ink-2">
        {me.missed.length > 0 && `Missed ${list(me.missed)}. `}
        Completion counts days done, not streaks: {c.required} of {c.days} days completes the challenge.
      </p>
    </section>
  );
}

function Summary({ c }) {
  const me = c.me;
  return (
    <section className={`flex flex-col gap-1.5 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 className="m-0 font-display text-[17px] font-semibold text-navy">{me.completed ? "Challenge complete" : "Challenge finished"}</h2>
      <p className="m-0 text-sm text-ink-2">
        {me.completed
          ? `You did the activity on ${me.done} of ${c.days} days. That's the kind of consistency that adds up.`
          : `You did the activity on ${me.done} of ${c.days} days. Every one of those counts — you can always take it on again.`}
      </p>
    </section>
  );
}

function Recent({ c }) {
  return (
    <section aria-labelledby="recent-title" className={`flex flex-col gap-1 p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="recent-title" className="m-0 mb-1 font-display text-[17px] font-semibold text-navy">
        Recent check-ins {c.today_count > 0 && <span className="ml-1 font-sans text-xs font-normal text-ink-3">{c.today_count} today</span>}
      </h2>
      {c.recent.length === 0 ? (
        <p className="m-0 text-[13px] text-ink-3">No shared check-ins yet. Tick "Share with challenge participants" to encourage others.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {c.recent.map((r) => (
            <li key={r.id} className="flex gap-3 border-t border-divider py-3 first:border-t-0 first:pt-1">
              <Avatar name={r.person.name} photoId={r.person.photo_id} size="sm" tone="amber" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="m-0 text-[13px] text-ink-2">
                  <Link to={`/u/${r.person.username}`} className="font-semibold text-navy">
                    {r.mine ? "You" : r.person.name}
                  </Link>{" "}
                  · Day {r.day} · {ago(r.created_at)}
                </p>
                {r.text ? <p className="m-0 text-sm text-navy">{r.text}</p> : <p className="m-0 text-sm text-ink-2">Did today's activity.</p>}
                {r.upload_id && <SharedEvidence id={r.upload_id} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SharedEvidence({ id }) {
  const url = useFileUrl(id, "thumb");
  if (!url) return null;
  return <img src={url} alt="Evidence" className="mt-1 h-24 w-24 rounded-[12px] object-cover" />;
}
