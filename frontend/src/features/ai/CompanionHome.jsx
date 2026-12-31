import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { ChevronRight, Search, Shield } from "lucide-react";
import { Avatar, Button, Dialog, useToast } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import AddDialog from "./AddDialog";
import Composer from "./Composer";
import { deleteAllConversations, deleteConversation, getConversations, getSaved, greeting, removeSaved, startConversation } from "./aiService";
import { AIMark, CARD, ConversationRows, SavedRows } from "./parts";

const USES = {
  journeys: "Uses your journeys",
  timeline: "Uses your timeline",
  habits: "Uses your habits",
};

export function PhoneHeader({ title = "Becoming AI" }) {
  const { user } = useAccount();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b border-line bg-white px-3 py-2.5 md:hidden">
      <Avatar name={user?.name} photoId={user?.photo_id} size="sm" tone="forest" />
      <h1 className="m-0 flex-1 font-display text-lg font-bold text-navy">{title}</h1>
      <Link
        to="/companion/settings"
        aria-label="AI settings and privacy"
        className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
      >
        <Shield size={20} strokeWidth={1.7} aria-hidden="true" />
      </Link>
    </header>
  );
}

export function UsingLine({ status, className = "" }) {
  if (status.using) {
    return (
      <span className={className}>
        I&rsquo;ll use what you&rsquo;ve allowed:{" "}
        <Link to="/companion/settings" className="text-coral no-underline hover:underline">
          {status.using}
        </Link>
        .
      </span>
    );
  }
  return (
    <span className={className}>
      You haven&rsquo;t shared any part of Becoming yet.{" "}
      <Link to="/companion/settings" className="text-coral no-underline hover:underline">
        Choose what it can use
      </Link>
      .
    </span>
  );
}

export const DISCLAIMER = "Becoming AI can make mistakes and isn't medical, financial or psychological advice.";

/** Start a conversation, and see history and saved recommendations (AIHome.html). */
export default function CompanionHome() {
  const { status, reload } = useOutletContext();
  const [conversations, setConversations] = useState(null);
  const [saved, setSaved] = useState(null);
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);
  const [adding, setAdding] = useState(null);
  const [confirm, setConfirm] = useState(null); // {kind: "one", conversation} | {kind: "all"}
  const navigate = useNavigate();
  const toast = useToast();
  // "Edit message" on a first message comes back here with its text.
  const draft = useLocation().state?.draft ?? "";

  useEffect(() => {
    const timer = setTimeout(
      () => {
        getConversations(query)
          .then((data) => setConversations(data.conversations))
          .catch(() => setConversations([]));
      },
      query ? 250 : 0
    );
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    getSaved()
      .then((data) => setSaved(data.saved))
      .catch(() => setSaved([]));
  }, []);

  async function send(text) {
    setSending(true);
    try {
      const data = await startConversation(text);
      navigate(`/companion/c/${data.conversation.id}`, {
        state: { answer: true },
      });
      return true;
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setSending(false);
      return false;
    }
  }

  async function doDelete() {
    try {
      if (confirm.kind === "all") {
        await deleteAllConversations();
        setConversations([]);
        toast.show("All conversations deleted");
      } else {
        await deleteConversation(confirm.conversation.id);
        setConversations((list) => list.filter((c) => c.id !== confirm.conversation.id));
        toast.show("Conversation deleted");
      }
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
    setConfirm(null);
  }

  async function remove(item) {
    try {
      await removeSaved(item.id);
      setSaved((list) => list.filter((s) => s.id !== item.id));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const starters = status.starters ?? [];

  return (
    <>
      <PhoneHeader />

      {/* Desktop */}
      <div className="hidden flex-col gap-[18px] md:flex">
        <section className={`flex flex-col items-center px-10 pb-7 pt-10 text-center ${CARD}`}>
          <AIMark size="lg" />
          <h1 className="mb-0 mt-5 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">
            {greeting(status.first_name)} What&rsquo;s on your mind?
          </h1>
          <p className="mx-auto mb-0 mt-3 max-w-[520px] text-[15px] text-ink-2">
            Ask about a goal, a habit you&rsquo;re struggling with, or what to focus on next. <UsingLine status={status} />
          </p>
          <div className="mt-6 w-full max-w-[640px]">
            <Composer onSend={send} disabled={sending || status.usage.left <= 0} initial={draft} />
          </div>
          <div className="mt-4 grid w-full max-w-[640px] grid-cols-2 gap-2.5 text-left">
            {starters.map((s) => (
              <button
                key={s.text}
                type="button"
                disabled={sending || status.usage.left <= 0}
                onClick={() => send(s.text)}
                className="rounded-[16px] border border-line bg-white px-4 py-3 text-left hover:bg-hover disabled:opacity-50"
              >
                <span className="block text-sm text-navy">{s.text}</span>
                {s.uses && status.permissions[s.uses] && <span className="mt-1 block text-xs text-ink-3">{USES[s.uses]}</span>}
              </button>
            ))}
          </div>
          <LimitNote status={status} />
          <p className="mb-0 mt-5 text-xs text-ink-3">{DISCLAIMER}</p>
        </section>

        <div className="grid grid-cols-2 items-start gap-[18px]">
          <section className={`overflow-hidden ${CARD}`}>
            <div className="px-4 pb-3 pt-4">
              <h2 className="m-0 text-base font-semibold text-navy">
                Conversation history{" "}
                {conversations?.length ? <span className="ml-1 text-xs font-normal text-ink-3">{conversations.length} conversations</span> : null}
              </h2>
              {(conversations?.length > 0 || query) && (
                <div className="mt-3 flex items-center justify-between gap-3">
                  <label className="flex h-10 max-w-[240px] flex-1 items-center gap-2 rounded-full border border-field px-3">
                    <Search size={15} className="text-ink-3" aria-hidden="true" />
                    <span className="sr-only">Search conversations</span>
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search conversations"
                      className="min-w-0 flex-1 bg-transparent text-sm text-navy outline-none placeholder:text-ink-3"
                    />
                  </label>
                  {conversations?.length > 0 && (
                    <button type="button" onClick={() => setConfirm({ kind: "all" })} className="text-[13px] font-medium text-danger hover:underline">
                      Delete all
                    </button>
                  )}
                </div>
              )}
            </div>
            {conversations === null ? null : conversations.length === 0 ? (
              <p className="m-0 border-t border-divider px-4 py-5 text-sm text-ink-3">
                {query ? "No conversations match." : "No conversations yet. Ask Becoming AI anything about your goals, habits or what to focus on."}
              </p>
            ) : (
              <div className="border-t border-divider">
                <ConversationRows conversations={conversations.slice(0, 6)} onDelete={(c) => setConfirm({ kind: "one", conversation: c })} />
                {conversations.length > 6 && (
                  <Link to="/companion/history" className="block border-t border-divider px-4 py-3 text-sm text-coral no-underline hover:bg-hover">
                    See all conversations
                  </Link>
                )}
              </div>
            )}
          </section>

          <section className={`overflow-hidden ${CARD}`}>
            <div className="px-4 pb-3 pt-4">
              <h2 className="m-0 text-base font-semibold text-navy">
                Saved recommendations {saved?.length ? <span className="ml-1 text-xs font-normal text-ink-3">{saved.length} saved</span> : null}
              </h2>
            </div>
            {saved === null ? null : saved.length === 0 ? (
              <p className="m-0 border-t border-divider px-4 py-5 text-sm text-ink-3">Suggestions you save from a conversation appear here.</p>
            ) : (
              <div className="border-t border-divider">
                <SavedRows saved={saved.slice(0, 4)} onAdd={setAdding} onRemove={remove} />
                {saved.length > 4 && (
                  <Link to="/companion/saved" className="block border-t border-divider px-4 py-3 text-sm text-coral no-underline hover:bg-hover">
                    See all saved recommendations
                  </Link>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Phone */}
      <div className="md:hidden">
        <section className="bg-white px-4 pb-4 pt-5">
          <AIMark size="md" />
          <h2 className="mb-0 mt-3 font-display text-2xl font-bold text-navy">What&rsquo;s on your mind?</h2>
          <p className="mb-0 mt-1.5 text-[13px] text-ink-2">
            <UsingLine status={status} />
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {starters.map((s) => (
              <button
                key={s.text}
                type="button"
                disabled={sending || status.usage.left <= 0}
                onClick={() => send(s.text)}
                className="rounded-[16px] border border-line bg-white px-4 py-3 text-left text-sm text-navy hover:bg-hover disabled:opacity-50"
              >
                {s.text}
              </button>
            ))}
          </div>
          <LimitNote status={status} />
        </section>
        <section className="mt-2 bg-white pt-3">
          <h2 className="m-0 px-4 pb-2 text-base font-semibold text-navy">Recent conversations</h2>
          {conversations?.length ? (
            <>
              <ConversationRows conversations={conversations.slice(0, 3)} onDelete={(c) => setConfirm({ kind: "one", conversation: c })} />
              {conversations.length > 3 && (
                <Link to="/companion/history" className="block border-t border-divider px-4 py-3 text-sm text-coral no-underline">
                  See all
                </Link>
              )}
            </>
          ) : (
            <p className="m-0 border-t border-divider px-4 py-4 text-sm text-ink-3">No conversations yet.</p>
          )}
        </section>
        <Link
          to="/companion/memory"
          className="mt-2 flex min-h-14 items-center justify-between bg-white px-4 text-[15px] font-semibold text-navy no-underline"
        >
          What Becoming AI knows about me
          <ChevronRight size={16} className="text-ink-2" aria-hidden="true" />
        </Link>
        <Link
          to="/companion/insights"
          className="mt-px flex min-h-14 items-center justify-between bg-white px-4 text-[15px] font-semibold text-navy no-underline"
        >
          Growth Insights
          <ChevronRight size={16} className="text-ink-2" aria-hidden="true" />
        </Link>
        <Link
          to="/companion/saved"
          className="mt-px flex min-h-14 items-center justify-between bg-white px-4 text-[15px] font-semibold text-navy no-underline"
        >
          Saved recommendations
          <span className="flex items-center gap-2 text-sm font-normal text-ink-2">
            {saved?.length ?? 0}
            <ChevronRight size={16} aria-hidden="true" />
          </span>
        </Link>
        <p className="m-0 px-4 py-3 text-xs text-ink-3">{DISCLAIMER}</p>
        <div className="h-20" />
        <div className="fixed inset-x-0 bottom-[calc(62px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-white px-3 py-2">
          <Composer onSend={send} disabled={sending || status.usage.left <= 0} initial={draft} compact />
        </div>
      </div>

      {adding && (
        <AddDialog
          suggestion={adding.suggestion ? { ...adding.suggestion, kind: adding.kind } : { kind: adding.kind, title: adding.title }}
          source={{ saved_id: adding.id }}
          onClose={() => setAdding(null)}
          onAdded={() => {
            setSaved((list) => list.map((s) => (s.id === adding.id ? { ...s, status: "added" } : s)));
            setAdding(null);
          }}
        />
      )}

      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm?.kind === "all" ? "Delete all conversations?" : "Delete this conversation?"}
        description={
          confirm?.kind === "all"
            ? "Every conversation with Becoming AI will be deleted. Saved recommendations and anything you've added stay."
            : "It will be deleted for good. Saved recommendations and anything you've added stay."
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={doDelete}>
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}

export function LimitNote({ status }) {
  if (status.usage.left > 0) return null;
  return (
    <div className="mt-4 w-full max-w-[640px] rounded-[16px] border border-line bg-white px-4 py-3 text-left">
      <p className="m-0 text-sm font-semibold text-navy">You&rsquo;ve used today&rsquo;s {status.usage.limit} messages</p>
      <p className="mb-0 mt-1 text-[13px] text-ink-2">
        Your limit resets at midnight. Your journeys, habits and saved recommendations are all still here.
      </p>
    </div>
  );
}
