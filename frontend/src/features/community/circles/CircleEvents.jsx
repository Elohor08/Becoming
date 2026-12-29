import { useEffect, useState } from "react";
import { CalendarClock, ExternalLink, MapPin, Video } from "lucide-react";
import { Button, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { getCircleEvents, leaveEvent, registerForEvent } from "../communityService";

function when(ev) {
  const start = new Date(ev.starts_at);
  const day = start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = (d) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time(start)}${ev.ends_at ? ` – ${time(new Date(ev.ends_at))}` : ""}`;
}

function spotsLine(ev) {
  if (!ev.spots) return `${ev.registered} registered`;
  const left = Math.max(ev.spots - ev.registered, 0);
  return left ? `${left} of ${ev.spots} spots left` : "Full";
}

function EventItem({ circleId, ev, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const live = ev.status === "live";

  async function run(fn, message) {
    setBusy(true);
    try {
      onChange(await fn());
      toast.show(message);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 border-t border-divider pt-3.5 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <h3 className="m-0 text-sm font-semibold text-navy">{ev.title}</h3>
        {live && <span className="flex-none rounded-[10px] bg-[#E7F4EC] px-2 py-1 text-xs font-semibold text-[#1E6B3A]">Live now</span>}
      </div>
      <span className="flex items-center gap-1.5 text-xs text-ink-2">
        <CalendarClock size={13} strokeWidth={1.8} aria-hidden="true" />
        {when(ev)}
      </span>
      <span className="flex items-center gap-1.5 text-xs text-ink-2">
        {ev.mode === "online" ? <Video size={13} strokeWidth={1.8} aria-hidden="true" /> : <MapPin size={13} strokeWidth={1.8} aria-hidden="true" />}
        {ev.mode === "online" ? "Online" : ev.place}
        {" · "}
        {spotsLine(ev)}
      </span>
      {ev.hosts.length > 0 && <span className="text-xs text-ink-3">Hosted by {ev.hosts.join(", ")}</span>}
      {ev.description && <p className="m-0 text-[13px] leading-snug text-ink-2">{ev.description}</p>}

      {ev.mine ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-progress">You&rsquo;re registered</span>
          {ev.link && (
            <a href={ev.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-navy underline">
              {live ? "Join now" : "Joining link"}
              <ExternalLink size={12} strokeWidth={1.8} aria-hidden="true" />
            </a>
          )}
          <Button size="sm" variant="secondary" className="ml-auto" disabled={busy} onClick={() => run(() => leaveEvent(circleId, ev.id), "Registration cancelled.")}>
            Cancel registration
          </Button>
        </div>
      ) : ev.full ? (
        <span className="text-xs text-ink-2">This event is full.</span>
      ) : (
        <>
          {ev.question && (
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 text-xs text-navy">{ev.question}</legend>
              <div className="flex gap-2">
                {[
                  [true, "Yes"],
                  [false, "No"],
                ].map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={answer === value}
                    onClick={() => setAnswer(value)}
                    className={`min-h-9 rounded-[10px] border px-3.5 text-xs font-semibold ${answer === value ? "border-navy bg-navy text-white" : "border-line bg-white text-navy"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <Button size="sm" disabled={busy} onClick={() => run(() => registerForEvent(circleId, ev.id, answer), "You're registered. We'll remind you the day before and an hour before.")}>
            Register
          </Button>
        </>
      )}
    </li>
  );
}

/** Upcoming events in this circle, for members. Hidden when nothing is planned. */
export default function CircleEvents({ circleId }) {
  const [events, setEvents] = useState(null);

  useEffect(() => {
    let alive = true;
    getCircleEvents(circleId)
      .then((rows) => alive && setEvents(rows))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [circleId]);

  if (!events?.length) return null;
  const replace = (next) => setEvents((rows) => rows.map((e) => (e.id === next.id ? next : e)));
  return (
    <section aria-labelledby="events-title" className={`flex flex-col gap-3.5 p-4 ${CARD}`}>
      <h2 id="events-title" className="m-0 text-[15px] font-semibold text-navy">
        Upcoming events
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {events.map((ev) => (
          <EventItem key={ev.id} circleId={circleId} ev={ev} onChange={replace} />
        ))}
      </ul>
    </section>
  );
}
