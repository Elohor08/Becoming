import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Image as ImageIcon, MoreHorizontal, Route } from "lucide-react";
import { Avatar, Button, Dialog, LoadError, Skeleton, UploadButton, useToast } from "../../components/ui";
import { identityHeading } from "../../lib/identity";
import { useFileUrl } from "../../services/files";
import { listJourneys } from "../journeys/journeyService";
import { useUnread } from "../notifications/UnreadContext";
import { dayLabel, sameDay, timeOf } from "./chatTime";
import { acceptRequest, declineRequest, getNewMessages, openConversation, sendMessage } from "./messageService";
import { sendTyping, useLive, useLiveConnected, useOnline } from "../../lib/live";
import OnlineDot from "./OnlineDot";

const OPEN_EVERY = 4000;
// With the live connection up, new messages arrive the moment they're sent;
// this slower check is only a safety net.
const OPEN_EVERY_LIVE = 30_000;
const TYPING_SHOWN = 4000;

/**
 * The middle column of Messages.html, and MessageThreadM.html on phone.
 * New messages arrive over the live connection (lib/live.js), with a check
 * every few seconds while that's down.
 */
export default function Thread({ id, onChanged, onOptions, onReport, setDetails }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useUnread();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const bottom = useRef(null);
  const lastSeen = useRef(null);
  const input = useRef(null);
  const typingTimer = useRef(null);
  const live = useLiveConnected();
  const online = useOnline(data?.person?.id);

  const load = useCallback(() => {
    setError(null);
    return openConversation(id)
      .then((d) => {
        setData(d);
        setDetails?.(d);
        lastSeen.current = d.messages.at(-1)?.created_at ?? d.server_time;
        refresh();
      })
      .catch(setError);
  }, [id, refresh, setDetails]);

  useEffect(() => {
    setData(null);
    setDraft("");
    setTyping(false);
    load();
  }, [load]);
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  const ready = Boolean(data);
  const checkNew = useCallback(() => {
    if (document.visibilityState === "hidden" || !lastSeen.current) return;
    getNewMessages(id, lastSeen.current)
      .then((news) => {
        setData((d) => {
          if (!d) return d;
          const known = new Set(d.messages.map((m) => m.id));
          const fresh = news.messages.filter((m) => !known.has(m.id));
          if (fresh.length) lastSeen.current = fresh.at(-1).created_at;
          if (!fresh.length && news.their_read_at === d.their_read_at && news.pending === d.pending) return d;
          if (fresh.some((m) => !m.mine)) {
            setTyping(false);
            onChanged?.();
          }
          return { ...d, messages: [...d.messages, ...fresh], their_read_at: news.their_read_at, pending: news.pending };
        });
      })
      .catch(() => {});
  }, [id, onChanged]);

  // Check for new messages while the chat is open and the tab is visible.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setInterval(checkNew, live ? OPEN_EVERY_LIVE : OPEN_EVERY);
    return () => clearInterval(timer);
  }, [ready, checkNew, live]);

  useLive((event) => {
    if (!ready) return;
    if (event.type === "ready") return checkNew();
    if (event.conversation_id !== id) return;
    if (event.type === "message" || event.type === "read") checkNew();
    if (event.type === "typing") {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), TYPING_SHOWN);
    }
  });
  useEffect(() => {
    if (!online) setTyping(false);
  }, [online]);

  const count = data?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count, typing]);

  async function send(body) {
    setSending(true);
    try {
      const message = await sendMessage(id, body);
      setData((d) => ({
        ...d,
        messages: [...d.messages, message],
        limits: { ...d.limits, left: Math.max(0, d.limits.left - 1) },
        pending_left: d.pending_left != null ? Math.max(0, d.pending_left - 1) : null,
      }));
      lastSeen.current = message.created_at;
      onChanged?.();
      return true;
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      return false;
    } finally {
      setSending(false);
    }
  }

  async function submit(event) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    if (await send({ kind: "text", body: text })) setDraft("");
    input.current?.focus();
  }

  async function older() {
    setOlderBusy(true);
    try {
      const page = await openConversation(id, data.messages[0].created_at);
      setData((d) => ({ ...d, messages: [...page.messages, ...d.messages], more: page.more }));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setOlderBusy(false);
    }
  }

  async function answer(accept) {
    try {
      if (accept) {
        await acceptRequest(id);
        setData((d) => ({ ...d, request: false, can_send: true }));
        toast.show(`You can now message ${first}.`);
      } else {
        await declineRequest(id);
        toast.show("Request declined. They won't be told.");
        navigate("/messages", { replace: true });
      }
      onChanged?.();
      refresh();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        {error.status === 404 ? (
          <div className="text-center">
            <p className="m-0 font-semibold text-navy">We couldn't find that conversation</p>
            <Button to="/messages" variant="secondary" size="sm" className="mt-3">
              Back to messages
            </Button>
          </div>
        ) : (
          <LoadError what="this conversation" onRetry={load} />
        )}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-1 flex-col gap-3 p-5" aria-hidden="true">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="ml-auto h-12 w-1/2" />
      </div>
    );
  }

  const person = data.person;
  const first = person.name.split(" ")[0];
  const lastMine = [...data.messages].reverse().find((m) => m.mine);
  const read = lastMine && data.their_read_at && new Date(data.their_read_at) >= new Date(lastMine.created_at);
  const low = data.limits.left <= 10;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-line bg-cream px-2 py-2 md:gap-3 md:bg-white md:px-4 md:py-3">
        <button
          type="button"
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/messages"))}
          aria-label="Back to messages"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-navy hover:bg-hover md:hidden"
        >
          <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <span className="relative flex-none">
          <Avatar name={person.name} photoId={person.photo_id} size="md" />
          <OnlineDot personId={person.id} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          {person.username ? (
            <Link to={`/u/${person.username}`} className="truncate text-[15px] font-semibold text-navy no-underline">
              {person.name}
            </Link>
          ) : (
            <span className="text-[15px] font-semibold text-navy">{person.name}</span>
          )}
          {online ? (
            <span className="truncate text-xs text-ink-3">
              <span className="text-coral">Online</span> · {data.relation}
            </span>
          ) : (
            <span className="truncate text-xs text-ink-3">{data.relation}</span>
          )}
        </span>
        <button
          type="button"
          onClick={onOptions}
          aria-label="Mute, block or report"
          className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-edge bg-white text-ink-2 hover:bg-hover lg:hidden"
        >
          <MoreHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex min-h-[320px] flex-1 flex-col gap-2 overflow-y-auto bg-[#FCFCFB] px-4 py-5 md:px-5" aria-live="polite">
        {data.more && (
          <button type="button" onClick={older} disabled={olderBusy} className="self-center rounded-full px-3 py-1 text-xs font-semibold text-navy hover:bg-hover">
            {olderBusy ? "Loading…" : "Show earlier messages"}
          </button>
        )}
        {data.messages.length === 0 && (
          <div className="m-auto flex max-w-xs flex-col items-center gap-2 text-center">
            <Avatar name={person.name} photoId={person.photo_id} size="lg" />
            <p className="m-0 font-semibold text-navy">Start a conversation with {first}</p>
          </div>
        )}
        {data.messages.map((m, i) => {
          const prev = data.messages[i - 1];
          const newDay = !prev || !sameDay(prev.created_at, m.created_at);
          const isLast = m.id === lastMine?.id;
          return (
            <Fragment key={m.id}>
              {newDay && <span className="my-2 self-center rounded-full bg-[#FBEFE3] px-2.5 py-0.5 text-xs text-ink-3">{dayLabel(m.created_at)}</span>}
              <div className={`flex flex-col gap-1 ${m.mine ? "items-end" : "items-start"}`}>
                <MessageBody message={m} person={person} />
                <span className="text-[11px] text-ink-3">
                  {timeOf(m.created_at)}
                  {isLast && (read ? " · Read" : " · Sent")}
                </span>
              </div>
            </Fragment>
          );
        })}
        {typing && <span className="text-xs text-ink-3">{first} is typing…</span>}
        <div ref={bottom} />
      </div>

      {/* Request, pending or composer */}
      {data.request ? (
        <div className="flex flex-col gap-2.5 border-t border-line bg-[#FFFBF2] p-4">
          <span className="text-sm font-semibold text-navy">{first} wants to message you</span>
          <span className="text-[13px] text-ink-2">You're not connected. Accept to reply. If you decline, {first} won't be told.</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => answer(true)}>
              Accept
            </Button>
            <Button size="sm" variant="secondary" onClick={() => answer(false)}>
              Decline
            </Button>
            <button type="button" onClick={onReport} className="h-9 rounded-full px-3 text-[13px] font-semibold text-danger hover:bg-hover">
              Block and report
            </button>
          </div>
        </div>
      ) : data.can_send ? (
        <div className="border-t border-line bg-white">
          {data.pending && (
            <p className="m-0 bg-[#FFFBF2] px-4 py-2 text-xs text-ink-2">
              Waiting for {first} to accept your request.{" "}
              {data.pending_left > 0 ? `You can send ${data.pending_left} more ${data.pending_left === 1 ? "message" : "messages"} until then.` : "You can send more once they accept."}
            </p>
          )}
          {low && (
            <p className="m-0 px-4 pt-2 text-xs text-ink-3">
              {data.limits.left} of {data.limits.cap} messages left today
            </p>
          )}
          <form onSubmit={submit} className="flex items-center gap-1.5 px-3 py-3 md:gap-2 md:px-4">
            <UploadButton
              purpose="message"
              label="Attach a photo"
              onUploaded={(upload) => send({ kind: "photo", upload_id: upload.id })}
              className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-2 hover:bg-hover disabled:text-[10px]"
            >
              <ImageIcon size={20} strokeWidth={1.7} aria-hidden="true" />
            </UploadButton>
            <button type="button" onClick={() => setSharing(true)} aria-label="Share a journey" className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-2 hover:bg-hover">
              <Route size={20} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Message</span>
              <input
                ref={input}
                type="text"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (e.target.value.trim()) sendTyping(id);
                }}
                maxLength={2000}
                placeholder="Write a message…"
                className="h-10 w-full rounded-full border border-edge bg-white px-4 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
              />
            </label>
            <button type="submit" disabled={sending || !draft.trim()} aria-label="Send" className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-navy text-white disabled:opacity-50">
              <ArrowRight size={18} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </form>
        </div>
      ) : (
        <p className="m-0 border-t border-line bg-white px-4 py-4 text-center text-[13px] text-ink-3">
          {person.username ? "You can't reply to this conversation." : "This account no longer exists."}
        </p>
      )}

      <ShareJourneyDialog
        open={sharing}
        onClose={() => setSharing(false)}
        onPick={async (journey) => {
          setSharing(false);
          await send({ kind: "journey", journey_id: journey.id });
        }}
      />
    </div>
  );
}

function MessageBody({ message, person }) {
  if (message.kind === "photo") return <MessagePhoto id={message.upload_id} caption={message.body} mine={message.mine} />;
  if (message.kind === "journey") {
    const j = message.journey;
    const to = message.mine ? `/journeys/${j.id}` : j.public && person.username ? `/u/${person.username}` : null;
    const card = (
      <>
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[14px] bg-[#EAF0FB] text-[#2F5FD0]">
          <Route size={18} strokeWidth={1.7} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-navy">{j.title}</span>
          <span className="text-xs text-ink-3">
            {j.meta} · {j.public ? "Shared journey" : "Private journey"}
          </span>
        </span>
      </>
    );
    const cls = "flex w-[280px] max-w-full items-center gap-2.5 rounded-[18px] border border-line bg-white p-3 text-navy no-underline shadow-[0_6px_22px_rgba(20,33,61,.05)] hover:no-underline";
    return to ? (
      <Link to={to} className={cls}>
        {card}
      </Link>
    ) : (
      <div className={cls}>{card}</div>
    );
  }
  return (
    <div
      className={`max-w-[78%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-sm leading-[1.45] md:max-w-[70%] ${
        message.mine ? "rounded-[16px] rounded-br-[4px] bg-navy text-white" : "rounded-[16px] rounded-bl-[4px] border border-line bg-white text-navy"
      }`}
    >
      {message.body}
    </div>
  );
}

function MessagePhoto({ id, caption }) {
  const url = useFileUrl(id, "full");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Open photo" className="overflow-hidden rounded-[18px] bg-[#1F2A44]">
        {url ? <img src={url} alt={caption || "Photo"} className="block max-h-[220px] w-[240px] object-cover" /> : <span className="block h-[150px] w-[240px]" />}
      </button>
      {caption && <span className="max-w-[240px] text-[13px] text-navy">{caption}</span>}
      <Dialog open={open} onClose={() => setOpen(false)} title="Photo" size="lg">
        {url && <img src={url} alt={caption || "Photo"} className="mx-auto block max-h-[70vh] max-w-full rounded-[12px]" />}
      </Dialog>
    </>
  );
}

function ShareJourneyDialog({ open, onClose, onPick }) {
  const [journeys, setJourneys] = useState(null);
  useEffect(() => {
    if (!open) return;
    listJourneys()
      .then((list) => setJourneys(Array.isArray(list) ? list : list.journeys ?? []))
      .catch(() => setJourneys([]));
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} size="sm" title="Share a journey" description="They'll see its title and how many milestones you've reached.">
      {journeys === null ? (
        <Skeleton className="h-24 w-full" />
      ) : journeys.length === 0 ? (
        <p className="m-0 text-sm text-ink-3">You don't have any journeys yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {journeys.map((j) => (
            <li key={j.id}>
              <button type="button" onClick={() => onPick(j)} className="flex w-full items-center gap-3 rounded-row px-2 py-2.5 text-left hover:bg-hover">
                <Route size={18} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-navy">{j.title}</span>
                  <span className="text-xs text-ink-3">{j.visibility === "public" ? "Public" : "Private"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** The right-hand panel of Messages.html (desktop). */
export function DetailsPanel({ data, onMute, onBlock, onReport }) {
  if (!data) return null;
  const person = data.person;
  return (
    <aside aria-label="Conversation details" className="hidden w-[280px] flex-none flex-col items-center gap-3.5 border-l border-line px-4 py-5 text-center lg:flex">
      <Avatar name={person.name} photoId={person.photo_id} size="lg" />
      <span className="flex flex-col gap-0.5">
        <span className="text-base font-semibold text-navy">{person.name}</span>
        {person.headline && <span className="text-[13px] text-ink-2">{identityHeading(person.headline)}</span>}
      </span>
      {person.username && (
        <Button to={`/u/${person.username}`} variant="secondary" size="sm">
          View profile
        </Button>
      )}
      <div className="flex flex-col gap-1.5 self-stretch border-t border-divider pt-3 text-left">
        <span className="text-xs text-ink-3">Shared circles</span>
        <span className="text-[13px] text-navy">{data.shared_circles.length ? data.shared_circles.join(", ") : "No shared circles"}</span>
      </div>
      {person.username && (
        <div className="flex flex-col self-stretch border-t border-divider pt-2">
          <button type="button" onClick={onMute} className="flex min-h-10 items-center gap-2.5 rounded-row px-2 text-[13px] text-navy hover:bg-hover">
            {data.muted ? "Unmute conversation" : "Mute conversation"}
          </button>
          <button type="button" onClick={onBlock} className="flex min-h-10 items-center gap-2.5 rounded-row px-2 text-[13px] text-navy hover:bg-hover">
            Block
          </button>
          <button type="button" onClick={onReport} className="flex min-h-10 items-center gap-2.5 rounded-row px-2 text-[13px] text-danger hover:bg-hover">
            Report conversation
          </button>
        </div>
      )}
      <p className="m-0 text-left text-xs text-ink-3">
        Only people you follow, share a circle with, or partner with can message you directly. Others arrive as requests. Change this in{" "}
        <Link to="/settings?section=privacy">Settings</Link>.
      </p>
    </aside>
  );
}
