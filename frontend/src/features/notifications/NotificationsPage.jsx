import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarClock, CalendarX, Check, Compass, Flag, Handshake, Heart, Megaphone, MessageSquare, NotebookPen, Repeat, Repeat2, Shield, Target, Trophy, UserCheck, UserPlus, Users } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, EmptyState, LoadError, Skeleton, useToast } from "../../components/ui";
import { acceptPartner, declinePartner } from "../community/connections/partnerService";
import { CARD } from "../community/CommunityLayout";
import { getNotifications, markAllRead, markRead } from "./notificationService";
import { useUnread } from "./UnreadContext";
import { openTeamMessage } from "../engagement/TeamMessage";

const TABS = [
  { id: "all", label: "All" },
  { id: "circles", label: "Circles" },
  { id: "people", label: "People" },
];

// Icon and its colours, by kind (Notifications.html).
const LOOK = {
  post_encouraged: { icon: Heart, tone: "bg-[#FBEDE6] text-[#C2410C]" },
  comment_encouraged: { icon: Heart, tone: "bg-[#FBEDE6] text-[#C2410C]" },
  post_reply: { icon: MessageSquare, tone: "bg-[#E3EAF8] text-[#24396F]" },
  post_reposted: { icon: Repeat2, tone: "bg-progress-tint text-progress" },
  comment_reply: { icon: MessageSquare, tone: "bg-[#E3EAF8] text-[#24396F]" },
  new_follower: { icon: Users, tone: "bg-[#FBEFE3] text-navy" },
  invite_joined: { icon: UserPlus, tone: "bg-coral-tint text-coral" },
  join_request: { icon: UserPlus, tone: "bg-[#F0EAFB] text-[#4C1D95]" },
  request_approved: { icon: UserCheck, tone: "bg-progress-tint text-progress" },
  role_changed: { icon: Shield, tone: "bg-[#F6E6C8] text-[#6E4210]" },
  mod_action: { icon: Shield, tone: "bg-sand text-ink-2" },
  content_removed: { icon: Shield, tone: "bg-sand text-ink-2" },
  partner_invite: { icon: Handshake, tone: "bg-[#F0EAFB] text-[#4C1D95]" },
  partner_accepted: { icon: Handshake, tone: "bg-progress-tint text-progress" },
  partner_checkin: { icon: MessageSquare, tone: "bg-[#E3EAF8] text-[#24396F]" },
  next_stop: { icon: Flag, tone: "bg-progress-tint text-progress" },
  habit_reminder: { icon: Repeat, tone: "bg-[#FBE3D3] text-[#8A2F0A]" },
  deadline: { icon: CalendarClock, tone: "bg-[#F6E6C8] text-[#6E4210]" },
  weekly_reflection: { icon: NotebookPen, tone: "bg-[#F0EAFB] text-[#4C1D95]" },
  monthly_review: { icon: NotebookPen, tone: "bg-[#F0EAFB] text-[#4C1D95]" },
  challenge_prompt: { icon: Trophy, tone: "bg-[#E7F4EC] text-[#1E6B3A]" },
};

LOOK.thirty_days = { icon: Flag, tone: "bg-[#FBE3D3] text-[#8A2F0A]" };
LOOK.circle_announcement = { icon: Megaphone, tone: "bg-[#FBE3D3] text-[#8A2F0A]" };
LOOK.event_new = { icon: CalendarClock, tone: "bg-[#E3EEF9] text-[#1F4E8C]" };
LOOK.event_reminder = { icon: CalendarClock, tone: "bg-[#E3EEF9] text-[#1F4E8C]" };
LOOK.event_message = { icon: MessageSquare, tone: "bg-[#E3EEF9] text-[#1F4E8C]" };
LOOK.event_cancelled = { icon: CalendarX, tone: "bg-sand text-ink-2" };
LOOK.milestone_cheer = { icon: Heart, tone: "bg-[#FBEDE6] text-[#C2410C]" };
// Year plan (Step 30).
LOOK.plan_checkin = { icon: NotebookPen, tone: "bg-[#FDF0D5] text-[#6E4210]" };
LOOK.quarter_done = { icon: Flag, tone: "bg-[#FDF0D5] text-[#6E4210]" };
// From the Becoming team (Step 23).
LOOK.role_invite = { icon: Shield, tone: "bg-[#FBE3D3] text-[#8A2F0A]" };
LOOK.team_warning = { icon: Shield, tone: "bg-[#FDE2E0] text-[#B42318]" };
LOOK.community_status = { icon: Shield, tone: "bg-sand text-ink-2" };
LOOK.report_returned = { icon: Flag, tone: "bg-[#FDF0D5] text-[#6E4210]" };
LOOK.team_message = { icon: Heart, tone: "bg-[#FBE3D3] text-[#8A2F0A]" };
const TEAM_KINDS = new Set(["team_warning", "community_status", "report_returned"]);

const STATUS = {
  suspended: "suspended",
  restored: "restored",
  archived: "archived",
  unarchived: "brought back",
};
LOOK.partner_nudge = { icon: Heart, tone: "bg-[#FBE3D3] text-coral" };
LOOK.partner_might_need = { icon: Handshake, tone: "bg-[#F0EAFB] text-[#4C1D95]" };

// Encouragement from Becoming (EngagementMessages.html): by what it's about.
const BECOMING = {
  achievement: { icon: Heart, tone: "bg-[#FBE3D3] text-coral" },
  check_in: { icon: Target, tone: "bg-[#E3EAF8] text-[#24396F]" },
  away: { icon: Target, tone: "bg-[#E3EAF8] text-[#24396F]" },
  circle: { icon: Users, tone: "bg-[#F6E3EE] text-[#7A2456]" },
  setup: { icon: Compass, tone: "bg-[#F6E6C8] text-[#6E4210]" },
};

const quoteList = (titles = [], count = 0) => {
  const shown = titles.map((t) => `\u201c${t}\u201d`);
  const more = count > titles.length ? ` and ${count - titles.length} more` : "";
  if (shown.length <= 1) return `${shown[0] ?? ""}${more}`;
  return more ? `${shown.join(", ")}${more}` : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
};

const ROLE = { admin: "an admin", moderator: "a moderator", member: "a member" };
const ACTION = {
  warn: "sent you a warning",
  mute: "muted you",
  unmute: "unmuted you",
  remove: "removed you from",
  ban: "removed you from",
};

const sentenceEnd = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

function B({ children }) {
  return <strong className="font-semibold">{children}</strong>;
}

/** The sentence for one notification. Names come first, in bold. */
function Message({ n }) {
  const who = n.actor ? (
    <>
      <B>{n.actor.name}</B>
      {n.others > 0 && ` and ${n.others} ${n.others === 1 ? "other" : "others"}`}
    </>
  ) : null;
  const quote = n.snippet ? `: “${n.snippet}”` : "";
  const circle = n.circle ? <B>{n.circle.name}</B> : "a circle";
  switch (n.kind) {
    case "post_encouraged":
      return <>{who} encouraged your post{quote}</>;
    case "comment_encouraged":
      return <>{who} encouraged your reply{quote}</>;
    case "post_reposted":
      return <>{who} reposted your post{quote}</>;
    case "post_reply":
      return n.circle ? <>{who} replied in {n.circle.name}{quote}</> : <>{who} replied to your post{quote}</>;
    case "comment_reply":
      return <>{who} replied to you{quote}</>;
    case "new_follower":
      return <>{who} started following you</>;
    case "invite_joined":
      return <>{who} joined Becoming from your invite. You now follow each other</>;
    case "join_request":
      return <>{who} asked to join {circle}</>;
    case "request_approved":
      return <>You&rsquo;re in. Your request to join {circle} was approved</>;
    case "role_changed":
      return <>You&rsquo;re now {ROLE[n.role] ?? "a member"} of {circle}</>;
    case "mod_action": {
      const what = ACTION[n.action] ?? "took action on your account in";
      const where = n.action === "remove" || n.action === "ban" ? <> {circle}</> : <> in {circle}</>;
      const time = n.action === "mute" && n.days ? ` for ${n.days} ${n.days === 1 ? "day" : "days"}` : "";
      return (
        <>
          A moderator {what}
          {where}
          {time}.{n.reason && ` Reason: ${sentenceEnd(n.reason)}`}
          {n.action === "mute" && " You can still read and encourage."}
          {n.action === "ban" && " You can't rejoin this circle."}
        </>
      );
    }
    case "content_removed":
      return (
        <>
          A moderator removed your {n.removed === "comment" ? "reply" : "post"} in {circle}
          {n.reason ? `. Reason: ${sentenceEnd(n.reason)}` : "."}
        </>
      );
    case "partner_invite":
      return (
        <>
          {who} invited you to be accountability partners{n.snippet ? " for " : ""}
          {n.snippet && <B>{n.snippet}</B>}
        </>
      );
    case "partner_accepted":
      return <>{who} accepted your accountability partner invitation</>;
    case "partner_checkin":
      return <>{who} wrote a check-in{quote}</>;
    case "partner_nudge":
      return <>{who} nudged you{quote}</>;
    case "partner_might_need":
      return <>{who} might need a nudge today</>;
    case "next_stop":
      return (
        <>
          Your next stop is ready: <B>{n.extra?.title ?? n.snippet}</B>
        </>
      );
    case "habit_reminder": {
      const x = n.extra ?? {};
      if (x.slot === "own") return <>It&rsquo;s time for <B>{x.titles?.[0]}</B></>;
      return (
        <>
          {x.slot === "pm" ? "Still to do today: " : "Today: "}
          <B>{quoteList(x.titles, x.count)}</B>
        </>
      );
    }
    case "deadline":
      return (
        <>
          Your {n.extra?.type ?? "goal"} <B>{n.extra?.title}</B> is due {n.extra?.days === 1 ? "tomorrow" : `in ${n.extra?.days} days`}
        </>
      );
    case "weekly_reflection":
      if (n.extra?.plan) return <><B>Look back on your week and plan the next one.</B> Choose what would make next week a win</>;
      return <>Your week is ready for a short look back: what went well, and one thing to carry into next week</>;
    case "monthly_review":
      return (
        <>
          <B>Your {n.extra?.month} review is ready.</B> Your month in one page.
        </>
      );
    case "challenge_prompt":
      return (
        <>
          Day {n.extra?.day} of <B>{n.extra?.title}</B>: check in when you&rsquo;ve done today&rsquo;s step
        </>
      );
    case "milestone_cheer":
      return (
        <>
          {who} cheered you on for <B>{n.extra?.title}</B>
        </>
      );
    case "plan_checkin":
      return (
        <>
          <B>Your {n.extra?.month} check-in is ready.</B> 15 minutes to look back and adjust your plan.
        </>
      );
    case "quarter_done":
      return (
        <>
          <B>Quarter {n.extra?.quarter} is done.</B> See what you reached and start Q{n.extra?.next}.
        </>
      );
    case "circle_announcement":
      return <>{who} posted an announcement in {circle}{quote}</>;
    case "event_new":
      return (
        <>
          New event in {circle}: <B>{n.snippet}</B>
          {n.extra?.starts_at && `, ${eventTime(n.extra.starts_at)}`}
        </>
      );
    case "event_reminder":
      return (
        <>
          <B>{n.extra?.title}</B> starts {n.extra?.when}
          {n.extra?.circle && ` in ${n.extra.circle}`}
        </>
      );
    case "event_message":
      return (
        <>
          {who} sent a message about <B>{n.extra?.title}</B>
          {quote}
        </>
      );
    case "event_cancelled":
      return (
        <>
          <B>{n.snippet}</B> in {circle} was cancelled
        </>
      );
    case "thirty_days":
      return (
        <>
          <B>30 Days of Becoming, day {n.extra?.day}:</B> {n.extra?.title}
        </>
      );
    case "becoming":
      return (
        <>
          <B>{n.extra?.title}</B>
          <span className="mt-0.5 block text-ink-2">{n.extra?.body}</span>
        </>
      );
    case "team_message":
      return (
        <>
          <span className="block text-meta font-semibold text-coral">From the Becoming team</span>
          <B>{n.extra?.title}</B>
          <span className="mt-0.5 block text-ink-2">{n.extra?.body}</span>
        </>
      );
    case "role_invite":
      return (
        <>
          The Becoming team invited you to be {n.role === "admin" ? "the community admin" : "a moderator"} of {circle}. Tap to answer.
        </>
      );
    case "team_warning":
      return (
        <>
          The Becoming team sent you a warning.{n.reason && ` Reason: ${sentenceEnd(n.reason)}`} Please follow the community guidelines, or your account may be suspended.
        </>
      );
    case "community_status":
      return (
        <>
          The Becoming team {STATUS[n.action] ?? "changed"} {circle}
          {n.action === "suspended" && n.days ? ` for ${n.days} days` : ""}.{n.reason && ` Reason: ${sentenceEnd(n.reason)}`}
        </>
      );
    case "report_returned":
      return (
        <>
          The Becoming team sent a report back to you in {circle}.{n.reason && ` Reason: ${sentenceEnd(n.reason)}`} Open it to decide what happens next.
        </>
      );
    default:
      return <>Something new happened.</>;
  }
}

function eventTime(iso) {
  const date = new Date(iso);
  const day = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${day} at ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

function when(timestamp, now = new Date()) {
  const date = new Date(timestamp);
  const minutes = Math.round((now - date) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  if (now - date < 6 * 86400000) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function PartnerAnswer({ n, onChanged }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function answer(yes) {
    setBusy(true);
    try {
      if (yes) await acceptPartner(n.partnership.id);
      else await declinePartner(n.partnership.id);
      toast.show(yes ? `You and ${n.actor.name.split(" ")[0]} are now accountability partners.` : "Invitation declined. They won't be told.");
      onChanged();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={`flex gap-2 px-4 pb-3.5 pl-[68px] ${n.read ? "bg-white" : "bg-[#F5FAF7]"}`}>
      <Button size="sm" onClick={() => answer(true)} disabled={busy}>
        Accept
      </Button>
      <Button size="sm" variant="secondary" onClick={() => answer(false)} disabled={busy}>
        Decline
      </Button>
    </div>
  );
}

function Row({ n, onOpen, onChanged }) {
  const look = (n.kind === "becoming" ? BECOMING[n.extra?.what] : LOOK[n.kind]) ?? { icon: Bell, tone: "bg-sand text-ink-2" };
  const Icon = look.icon;
  const inner = (
    <>
      <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${look.tone}`} aria-hidden="true">
        <Icon size={16} strokeWidth={1.8} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="break-words text-sm leading-snug text-navy">
          <Message n={n} />
        </span>
        {n.note && <span className="rounded-[10px] bg-cream px-2.5 py-1.5 text-[13px] text-ink-2">{n.kind === "partner_invite" ? `“${n.note}”` : `${TEAM_KINDS.has(n.kind) ? "Note from the Becoming team" : "Note from the moderators"}: ${n.note}`}</span>}
        <time dateTime={n.created_at} className="text-xs text-ink-3">
          {n.kind === "becoming" && n.extra?.label ? `${n.extra.label} · ` : ""}
          {when(n.created_at)}
        </time>
      </span>
      {!n.read && <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-coral" aria-label="Unread" />}
    </>
  );
  const classes = `flex w-full items-start gap-3 px-4 py-3.5 text-left no-underline hover:bg-hover ${n.read ? "bg-white" : "bg-[#F5FAF7]"}`;
  return (
    <li className="border-b border-divider last:border-b-0">
      {n.link ? (
        <Link to={n.link} onClick={() => onOpen(n)} className={classes}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={() => onOpen(n)} className={classes}>
          {inner}
        </button>
      )}
      {n.kind === "partner_invite" && n.partnership?.status === "pending" && <PartnerAnswer n={n} onChanged={onChanged} />}
    </li>
  );
}

function groupByDay(items) {
  const today = new Date().toDateString();
  const groups = [
    { label: "Today", items: [] },
    { label: "Earlier", items: [] },
  ];
  for (const n of items) groups[new Date(n.created_at).toDateString() === today ? 0 : 1].items.push(n);
  return groups.filter((g) => g.items.length);
}

/** /notifications — Notifications.html and NotificationsM.html. */
export default function NotificationsPage() {
  const navigate = useNavigate();
  const { refresh, setCount } = useUnread();
  const [tab, setTab] = useState("all");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setItems(null);
    setError(null);
    getNotifications(tab)
      .then((list) => live && setItems(list))
      .catch((err) => live && setError(err));
    return () => {
      live = false;
    };
  }, [tab, attempt]);

  function open(n) {
    if (n.kind === "team_message" && n.extra?.delivery_id) openTeamMessage(n.extra.delivery_id, "app");
    if (n.read) return;
    setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    markRead(n.id)
      .then(refresh)
      .catch(() => {});
  }

  async function readAll() {
    setItems((list) => list?.map((x) => ({ ...x, read: true })));
    setCount(0);
    try {
      await markAllRead();
    } catch {
      refresh();
    }
  }

  const anyUnread = items?.some((n) => !n.read);
  const markButton = (
    <button
      type="button"
      onClick={readAll}
      disabled={!anyUnread}
      aria-label="Mark all as read"
      className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover disabled:opacity-40"
    >
      <Check size={20} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );

  return (
    <>
      <PhoneBackBar title="Notifications" fallback="/home" action={markButton} />
      <div className="mx-auto flex max-w-[742px] flex-col gap-4 pb-10 md:px-4 md:pb-16 md:pt-6">
        <div className="hidden items-center justify-between md:flex">
          <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Notifications</h1>
          <Button variant="secondary" size="sm" onClick={() => navigate("/settings/notifications")}>
            <Bell size={15} strokeWidth={1.8} aria-hidden="true" />
            Reminder settings
          </Button>
        </div>

        <section className={`overflow-hidden md:rounded-card ${CARD} !rounded-none md:!rounded-card`} aria-label="Notifications">
          <div className="flex items-center gap-2 border-b border-divider bg-cream px-4 py-3 md:bg-white">
            <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Show">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`h-8 flex-none rounded-full px-3 text-xs ${tab === t.id ? "bg-navy font-semibold text-white" : "border border-field bg-white text-navy hover:bg-hover"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={readAll} disabled={!anyUnread} className="ml-auto hidden rounded-full px-3 py-1.5 text-[13px] text-navy hover:bg-hover disabled:text-ink-3 md:block">
              Mark all as read
            </button>
          </div>

          {error ? (
            <LoadError what="your notifications" onRetry={() => setAttempt((n) => n + 1)} />
          ) : !items ? (
            <div className="flex flex-col gap-4 p-4" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-10 w-10" rounded="rounded-full" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState title={tab === "all" ? "You're all caught up" : "Nothing here yet"}>
              {tab === "circles"
                ? "News from your Growth Circles shows here: requests, approvals and replies."
                : tab === "people"
                  ? "When someone follows you, encourages your progress or replies, you'll see it here."
                  : "Encouragements, replies, new followers and circle news will show up here."}
            </EmptyState>
          ) : (
            groupByDay(items).map((g) => (
              <div key={g.label}>
                <h2 className="m-0 border-b border-divider bg-[#FFF7EE] px-4 py-2 text-xs font-semibold text-ink-2">{g.label}</h2>
                <ul className="m-0 list-none p-0">
                  {g.items.map((n) => (
                    <Row key={n.id} n={n} onOpen={open} onChanged={() => { setAttempt((a) => a + 1); refresh(); }} />
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
        <p className="m-0 px-4 text-xs text-ink-3 md:px-1">
          Choose what reaches you in <Link to="/settings?section=notifications" className="text-navy">Settings → Notifications</Link>. Notifications are kept for 90 days.
        </p>
      </div>
    </>
  );
}
