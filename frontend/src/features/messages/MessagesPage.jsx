import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Archive, Bell, BellOff, Flag, MessageSquare, Pin, PinOff, Plus, Trash2, User, Ban } from "lucide-react";
import { Avatar, Button, Dialog, useToast } from "../../components/ui";
import { CARD } from "../community/CommunityLayout";
import { useUnread } from "../notifications/UnreadContext";
import { blockPerson } from "../safety/safetyService";
import ChatList from "./ChatList";
import NewMessageDialog from "./NewMessageDialog";
import ReportChatDialog from "./ReportChatDialog";
import Thread, { DetailsPanel } from "./Thread";
import { bulkChats, deleteChat, getConversations, setChatState } from "./messageService";
import { useLive, useLiveConnected } from "../../lib/live";

const LIST_EVERY = 30_000;
// With the live connection up, the list updates the moment something changes;
// this is only a safety net.
const LIST_EVERY_LIVE = 120_000;

/**
 * /messages and /messages/:id — Messages.html, MessagesManage.html and
 * MessagesSelect.html on desktop; MessagesM.html (list) and
 * MessageThreadM.html (one chat) on phone.
 */
export default function MessagesPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useUnread();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState(null);
  const [options, setOptions] = useState(false);
  const [reporting, setReporting] = useState(null);
  const [blocking, setBlocking] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [threadKey, setThreadKey] = useState(0);

  const newOpen = params.has("new") || params.has("to");
  const to = params.get("to");

  const load = useCallback(() => {
    return getConversations({ filter, q: q.trim() })
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [filter, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  const live = useLiveConnected();
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState !== "hidden" && load(), live ? LIST_EVERY_LIVE : LIST_EVERY);
    return () => clearInterval(timer);
  }, [load, live]);
  // A message (or a reply to a request) anywhere: refresh the list, a moment
  // later so several arriving together make one request.
  const liveTimer = useRef(null);
  useLive((event) => {
    if (event.type !== "inbox" && event.type !== "ready") return;
    clearTimeout(liveTimer.current);
    liveTimer.current = setTimeout(() => loadRef.current(), 300);
  });
  useEffect(() => () => clearTimeout(liveTimer.current), []);
  useEffect(() => {
    setDetails(null);
  }, [id]);

  // Stable for the chat, so changing the list filter doesn't reload the chat.
  const loadRef = useRef(load);
  loadRef.current = load;
  const changed = useCallback(() => {
    loadRef.current();
    refresh();
  }, [refresh]);
  const showDetails = useCallback((d) => {
    setDetails(d);
    loadRef.current(); // Opening it marked it read.
  }, []);

  // The current chat's row, for options when the details panel isn't shown.
  const current = details ? { id: details.id, person: details.person, muted: details.muted, pinned: details.pinned, archived: details.archived } : null;

  async function act(chat, change) {
    if (change === "delete") return setDeleting(chat);
    if (change === "report") return setReporting(chat);
    try {
      await setChatState(chat.id, change);
      if (chat.id === id) {
        setDetails((d) => (d ? { ...d, ...("muted" in change ? { muted: change.muted } : {}), ...("pinned" in change ? { pinned: change.pinned } : {}), ...("archived" in change ? { archived: change.archived } : {}) } : d));
        if (change.unread) navigate("/messages");
      }
      const said = change.archived === true ? "Archived." : change.archived === false ? "Moved to your inbox." : change.muted === true ? "Muted." : change.muted === false ? "Unmuted." : null;
      if (said) toast.show(said);
      changed();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function bulk(ids, action) {
    try {
      const result = await bulkChats(ids, action);
      toast.show(`${result.changed} ${result.changed === 1 ? "conversation" : "conversations"} updated.`);
      if (action === "delete" && ids.includes(id)) navigate("/messages");
      changed();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function confirmDelete() {
    const chat = deleting;
    setDeleting(null);
    try {
      await deleteChat(chat.id);
      toast.show("Conversation deleted for you.");
      if (chat.id === id) navigate("/messages");
      changed();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function confirmBlock() {
    const person = blocking;
    setBlocking(null);
    try {
      await blockPerson(person.username);
      toast.show(`${person.name} is blocked.`);
      navigate("/messages");
      changed();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const closeNew = () => {
    const next = new URLSearchParams(params);
    next.delete("new");
    next.delete("to");
    setParams(next, { replace: true });
  };

  const list = (
    <ChatList
      data={data}
      loading={loading}
      filter={filter}
      setFilter={(f) => {
        setFilter(f);
        setLoading(true);
      }}
      q={q}
      setQ={setQ}
      currentId={id}
      onNew={() => setParams({ new: "1" })}
      onAction={act}
      onBulk={bulk}
    />
  );

  return (
    <div className="mx-auto max-w-[1176px] md:px-6 md:pb-10 md:pt-5">
      <section className={`flex ${id ? "h-[100dvh]" : "min-h-[calc(100dvh-140px)]"} overflow-hidden md:h-[calc(100dvh-170px)] md:min-h-[560px] ${CARD} rounded-none border-0 md:rounded-card md:border`}>
        {/* List: always on desktop, only without a chat on phone. */}
        <div className={`${id ? "hidden md:flex" : "flex"} w-full flex-col border-line md:w-[340px] md:flex-none md:border-r`}>{list}</div>

        {/* Chat */}
        {id ? (
          <div className="flex min-w-0 flex-1">
            <Thread key={`${id}-${threadKey}`} id={id} onChanged={changed} onOptions={() => setOptions(true)} onReport={() => current && setReporting(current)} setDetails={showDetails} />
            <DetailsPanel
              data={details}
              onMute={() => current && act(current, { muted: !current.muted })}
              onBlock={() => details && setBlocking(details.person)}
              onReport={() => current && setReporting(current)}
            />
          </div>
        ) : (
          <div className="hidden flex-1 flex-col items-center justify-center gap-3 bg-[#FCFCFB] p-6 text-center md:flex">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-coral-tint text-coral">
              <MessageSquare size={24} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <p className="m-0 font-display text-lg font-bold text-navy">Your messages</p>
            <p className="m-0 max-w-xs text-sm text-ink-2">Choose a conversation, or start a new one with someone you follow or share a circle with.</p>
            <Button size="sm" onClick={() => setParams({ new: "1" })}>
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              New message
            </Button>
          </div>
        )}
      </section>

      {/* Phone: new message button (MessagesM.html) */}
      {!id && (
        <button
          type="button"
          onClick={() => setParams({ new: "1" })}
          aria-label="New message"
          className="fixed bottom-24 right-4 z-10 flex h-14 w-14 items-center justify-center rounded-[18px] bg-navy text-white shadow-[0_12px_30px_rgba(20,33,61,.25)] md:hidden"
        >
          <Plus size={24} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}

      <NewMessageDialog open={newOpen} onClose={closeNew} to={to} />

      {/* ChatOptionsM.html (and the ⋯ button when the side panel is hidden) */}
      <Dialog open={options && Boolean(details)} onClose={() => setOptions(false)} size="sm" title={details?.person.name ?? ""} description={details?.relation}>
        {details && current && (
          <ul className="m-0 flex list-none flex-col p-0">
            {[
              details.person.username && { label: "View profile", icon: User, run: () => navigate(`/u/${details.person.username}`) },
              !details.request && { label: details.pinned ? "Unpin" : "Pin", icon: details.pinned ? PinOff : Pin, run: () => act(current, { pinned: !details.pinned }) },
              !details.request && { label: details.muted ? "Unmute notifications" : "Mute notifications", icon: details.muted ? Bell : BellOff, run: () => act(current, { muted: !details.muted }) },
              { label: details.archived ? "Move to inbox" : "Archive", icon: Archive, run: () => act(current, { archived: !details.archived }) },
              { label: "Delete conversation", icon: Trash2, danger: true, run: () => setDeleting(current) },
              details.person.username && { label: `Block ${details.person.name.split(" ")[0]}`, icon: Ban, danger: true, run: () => setBlocking(details.person) },
              details.person.username && { label: "Report conversation", icon: Flag, danger: true, run: () => setReporting(current) },
            ]
              .filter(Boolean)
              .map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => {
                      setOptions(false);
                      item.run();
                    }}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-row px-2 text-left text-sm hover:bg-hover ${item.danger ? "text-danger" : "text-navy"}`}
                  >
                    <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />
                    {item.label}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Dialog>

      <ReportChatDialog
        conversation={reporting}
        onClose={() => setReporting(null)}
        onDone={({ blocked }) => {
          if (blocked || reporting?.id === id) navigate("/messages");
          setThreadKey((k) => k + 1);
          changed();
        }}
      />

      <Dialog
        open={Boolean(blocking)}
        onClose={() => setBlocking(null)}
        size="sm"
        title={`Block ${blocking?.name ?? "this person"}?`}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setBlocking(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmBlock}>
              Block
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-3">
          {blocking && <Avatar name={blocking.name} photoId={blocking.photo_id} />}
          <p className="m-0 text-sm text-ink-2">They won't be able to message you or see your profile and posts, and you won't see theirs. They aren't told. You can unblock them in Settings.</p>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        size="sm"
        title="Delete this conversation?"
        description={`It's removed from your messages only. ${deleting?.person.name.split(" ")[0] ?? "They"} keeps their copy, and new messages from them will start it again.`}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete}>
              Delete
            </Button>
          </div>
        }
      />
    </div>
  );
}
