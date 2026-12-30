import { useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArrowLeft, BellOff, Bell, Check, Flag, Pin, PinOff, Plus, Search, Trash2, MessageSquare, MessageSquareDot } from "lucide-react";
import { Avatar, Skeleton } from "../../components/ui";
import OnlineDot from "./OnlineDot";
import OptionsMenu from "../safety/OptionsMenu";
import { listTime } from "./chatTime";

const FILTERS = [
  ["all", "All"],
  ["unread", "Unread"],
  ["partners", "Partners"],
  ["circles", "Circles"],
  ["requests", "Requests"],
];

/**
 * The left column of Messages.html / MessagesManage.html, and the whole
 * screen on phone (MessagesM.html). Select mode is MessagesSelect.html.
 */
export default function ChatList({ data, filter, setFilter, q, setQ, currentId, onNew, onAction, onBulk, loading }) {
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState([]);
  const rows = data?.conversations ?? [];
  const counts = data?.counts ?? {};
  const pinned = filter !== "archived" ? rows.filter((r) => r.pinned) : [];
  const rest = filter !== "archived" ? rows.filter((r) => !r.pinned) : rows;

  function toggle(id) {
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }
  function stopSelecting() {
    setSelecting(false);
    setChosen([]);
  }
  async function bulk(action) {
    await onBulk(chosen, action);
    stopSelecting();
  }

  const row = (c) => {
    const on = c.id === currentId;
    const body = (
      <>
        <span className="relative flex-none">
          <Avatar name={c.person.name} photoId={c.person.photo_id} size="md" />
          <OnlineDot personId={c.person.id} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-navy">{c.person.name}</span>
              {c.relation === "Partner" && <span className="flex-none rounded-md bg-[#F6EBD5] px-1.5 py-px text-[11px] font-semibold text-[#6E4210]">Partner</span>}
              {c.muted && (
                <span className="flex flex-none items-center gap-0.5 text-[11px] text-ink-3">
                  <BellOff size={11} aria-hidden="true" />
                  Muted
                </span>
              )}
            </span>
            <span className="flex flex-none items-center gap-1 text-[11px] text-ink-3">
              {c.pinned && <Pin size={11} aria-label="Pinned" />}
              {listTime(c.last?.at ?? c.last_at)}
            </span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className={`truncate text-[13px] ${c.unread ? "font-semibold text-navy" : "text-ink-3"}`}>
              {c.last ? `${c.last.mine ? "You: " : ""}${c.last.preview}` : "No messages yet"}
            </span>
            {c.unread > 0 && (
              <span className="flex h-[18px] min-w-[18px] flex-none items-center justify-center rounded-full bg-coral px-1.5 text-[11px] font-semibold text-white tabular">{c.unread}</span>
            )}
          </span>
          {c.request && <span className="self-start rounded-md bg-[#F6EBD5] px-1.5 py-px text-[11px] font-semibold text-[#6E4210]">Message request</span>}
          {c.pending && <span className="self-start text-[11px] text-ink-3">Waiting for them to accept</span>}
        </span>
      </>
    );
    return (
      <li key={c.id} className={`group relative flex items-center border-t border-divider ${on ? "bg-[#FBEFE3]" : "bg-white hover:bg-cream/60"}`}>
        {selecting ? (
          <label className="flex w-full cursor-pointer items-start gap-3 px-4 py-3">
            <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} className="mt-3 h-[18px] w-[18px] flex-none accent-navy" aria-label={`Select ${c.person.name}`} />
            {body}
          </label>
        ) : (
          <>
            <Link to={`/messages/${c.id}`} aria-current={on ? "page" : undefined} className="flex w-full items-start gap-3 py-3 pl-4 pr-12 text-navy no-underline hover:no-underline">
              {body}
            </Link>
            <OptionsMenu
              size="sm"
              label={`Options for ${c.person.name}`}
              className="absolute right-2 top-1/2 -translate-y-1/2 md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100"
              items={[
                !c.request && { label: c.pinned ? "Unpin" : "Pin", icon: c.pinned ? PinOff : Pin, onSelect: () => onAction(c, { pinned: !c.pinned }) },
                { label: c.unread ? "Mark as read" : "Mark as unread", icon: c.unread ? MessageSquare : MessageSquareDot, onSelect: () => onAction(c, { unread: !c.unread }) },
                !c.request && { label: c.muted ? "Unmute notifications" : "Mute notifications", icon: c.muted ? Bell : BellOff, onSelect: () => onAction(c, { muted: !c.muted }) },
                { label: c.archived ? "Move to inbox" : "Archive", icon: Archive, onSelect: () => onAction(c, { archived: !c.archived }) },
                { label: "Delete conversation", icon: Trash2, danger: true, onSelect: () => onAction(c, "delete") },
                c.person.username && { label: "Block or report", icon: Flag, danger: true, onSelect: () => onAction(c, "report") },
              ]}
            />
          </>
        )}
      </li>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
        {filter === "archived" ? (
          <button type="button" onClick={() => setFilter("all")} className="flex items-center gap-2 text-navy">
            <ArrowLeft size={18} strokeWidth={1.8} aria-hidden="true" />
            <h1 className="m-0 font-display text-xl font-bold">Archived chats</h1>
          </button>
        ) : (
          <h1 className="m-0 font-display text-xl font-bold text-navy">Messages</h1>
        )}
        <div className="flex items-center gap-1">
          {rows.length > 0 &&
            (selecting ? (
              <button type="button" onClick={stopSelecting} className="h-9 rounded-full px-3 text-[13px] font-semibold text-navy hover:bg-hover">
                Cancel
              </button>
            ) : (
              <button type="button" onClick={() => setSelecting(true)} className="h-9 rounded-full px-3 text-[13px] font-semibold text-navy hover:bg-hover">
                Select
              </button>
            ))}
          <button type="button" onClick={onNew} aria-label="New message" className="hidden h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover md:flex">
            <Plus size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="px-3 pb-2">
        <label className="relative flex items-center">
          <span className="sr-only">Search people and messages</span>
          <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 text-ink-3" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people and messages"
            className="h-10 w-full rounded-field border border-edge bg-white pl-9 pr-3 text-[13px] text-navy outline-none placeholder:text-ink-3 focus:border-navy"
          />
        </label>
      </div>
      {filter !== "archived" && (
        <div role="group" aria-label="Filter conversations" className="flex gap-1.5 overflow-x-auto px-3 pb-2.5">
          {FILTERS.map(([key, label]) => {
            const on = filter === key;
            const n = key === "all" ? counts.all : key === "unread" ? counts.unread : key === "requests" ? counts.requests : null;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(key)}
                className={`h-8 flex-none whitespace-nowrap rounded-full border px-3 text-xs font-semibold ${on ? "border-navy bg-navy text-white" : "border-edge bg-white text-ink-2 hover:bg-hover"}`}
              >
                {label}
                {n ? ` ${n}` : ""}
              </button>
            );
          })}
        </div>
      )}

      {selecting && (
        <div className="flex flex-wrap items-center gap-1.5 bg-navy px-4 py-2.5 text-white">
          <span className="mr-auto text-[13px] font-semibold">{chosen.length} selected</span>
          {[
            ["read", "Mark read", Check],
            [filter === "archived" ? "unarchive" : "archive", filter === "archived" ? "Unarchive" : "Archive", Archive],
            ["mute", "Mute", BellOff],
            ["delete", "Delete", Trash2],
          ].map(([action, label, Icon]) => (
            <button
              key={action}
              type="button"
              disabled={!chosen.length}
              onClick={() => bulk(action)}
              className={`flex h-8 items-center gap-1.5 rounded-full border border-white/30 px-3 text-xs font-semibold disabled:opacity-50 ${action === "delete" ? "text-[#FFB4A6]" : ""}`}
            >
              <Icon size={13} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && !data ? (
          <div className="flex flex-col gap-3 p-4" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-11 w-11" rounded="rounded-full" />
                <Skeleton className="h-10 flex-1" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="m-0 px-4 py-8 text-center text-[13px] text-ink-3">
            {q ? "No conversations match." : filter === "requests" ? "No message requests." : filter === "archived" ? "No archived chats." : filter === "all" ? "No conversations yet. Start one with the + button." : "Nothing here."}
          </p>
        ) : (
          <>
            {pinned.length > 0 && <p className="m-0 bg-cream px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">Pinned</p>}
            {pinned.length > 0 && <ul className="m-0 list-none p-0">{pinned.map(row)}</ul>}
            {pinned.length > 0 && rest.length > 0 && <p className="m-0 bg-cream px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">All conversations</p>}
            <ul className="m-0 list-none p-0">{rest.map(row)}</ul>
          </>
        )}
        {filter !== "archived" && counts.archived > 0 && (
          <button type="button" onClick={() => setFilter("archived")} className="flex w-full items-center gap-3 border-t border-divider px-4 py-3.5 text-left text-[13px] font-medium text-navy hover:bg-hover">
            <Archive size={16} strokeWidth={1.7} aria-hidden="true" />
            <span className="flex-1">Archived chats</span>
            <span className="text-ink-3 tabular">{counts.archived}</span>
          </button>
        )}
      </div>
    </div>
  );
}
