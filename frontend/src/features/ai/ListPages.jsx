import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, EmptyState, Skeleton, useToast } from "../../components/ui";
import AddDialog from "./AddDialog";
import { deleteAllConversations, deleteConversation, getConversations, getSaved, removeSaved } from "./aiService";
import { CARD, ConversationRows, SavedRows } from "./parts";

function Heading({ title, intro, children }) {
  return (
    <div className="mb-4 hidden items-end justify-between gap-3 md:flex">
      <div>
        <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">{title}</h1>
        {intro && <p className="mb-0 mt-1.5 text-sm text-ink-2">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

/** Every conversation, searchable (AIHome.html → Conversation history). */
export function HistoryPage() {
  const { reload } = useOutletContext();
  const [conversations, setConversations] = useState(null);
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState(null);
  const toast = useToast();

  useEffect(() => {
    const timer = setTimeout(
      () =>
        getConversations(query)
          .then((data) => setConversations(data.conversations))
          .catch(() => setConversations([])),
      query ? 250 : 0
    );
    return () => clearTimeout(timer);
  }, [query]);

  async function doDelete() {
    try {
      if (confirm.kind === "all") {
        await deleteAllConversations();
        setConversations([]);
      } else {
        await deleteConversation(confirm.conversation.id);
        setConversations((list) => list.filter((c) => c.id !== confirm.conversation.id));
      }
      toast.show(confirm.kind === "all" ? "All conversations deleted" : "Conversation deleted");
      reload();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
    setConfirm(null);
  }

  return (
    <>
      <PhoneBackBar title="Conversation history" fallback="/companion" />
      <Heading title="Conversation history" intro="Only you can see these. Delete any conversation at any time." />
      <section className={`overflow-hidden ${CARD} max-md:rounded-none max-md:shadow-none`}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <label className="flex h-10 max-w-[320px] flex-1 items-center gap-2 rounded-full border border-field px-3">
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
        {conversations === null ? (
          <Skeleton className="mx-4 mb-4 h-40" />
        ) : conversations.length === 0 ? (
          query ? (
            <p className="m-0 border-t border-divider px-4 py-5 text-sm text-ink-3">No conversations match.</p>
          ) : (
            <EmptyState
              title="No conversations yet"
              className="border-t border-divider"
              action={
                <Button to="/companion">
                  <Plus size={16} aria-hidden="true" /> Start a conversation
                </Button>
              }
            >
              Ask Becoming AI anything about your goals, habits or what to focus on.
            </EmptyState>
          )
        ) : (
          <div className="border-t border-divider">
            <ConversationRows conversations={conversations} onDelete={(c) => setConfirm({ kind: "one", conversation: c })} />
          </div>
        )}
      </section>
      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm?.kind === "all" ? "Delete all conversations?" : "Delete this conversation?"}
        description="Saved recommendations and anything you've added stay."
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

/** Suggestions kept for later (AIHome.html → Saved recommendations). */
export function SavedPage() {
  const [saved, setSaved] = useState(null);
  const [adding, setAdding] = useState(null);
  const toast = useToast();

  useEffect(() => {
    getSaved()
      .then((data) => setSaved(data.saved))
      .catch(() => setSaved([]));
  }, []);

  async function remove(item) {
    try {
      await removeSaved(item.id);
      setSaved((list) => list.filter((s) => s.id !== item.id));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  return (
    <>
      <PhoneBackBar title="Saved recommendations" fallback="/companion" />
      <Heading title="Saved recommendations" intro="Ideas from your conversations, kept for later. Add them when you're ready." />
      <section className={`overflow-hidden ${CARD} max-md:rounded-none max-md:shadow-none`}>
        {saved === null ? (
          <Skeleton className="m-4 h-40" />
        ) : saved.length === 0 ? (
          <EmptyState title="Nothing saved yet" action={<Button to="/companion">Start a conversation</Button>}>
            When Becoming AI suggests a goal, habit or task, tap Save to keep it here.
          </EmptyState>
        ) : (
          <SavedRows saved={saved} onAdd={setAdding} onRemove={remove} />
        )}
      </section>
      {adding && (
        <AddDialog
          suggestion={{
            ...adding.suggestion,
            kind: adding.kind,
            title: adding.suggestion?.title ?? adding.title,
          }}
          source={{ saved_id: adding.id }}
          onClose={() => setAdding(null)}
          onAdded={() => {
            setSaved((list) => list.map((s) => (s.id === adding.id ? { ...s, status: "added" } : s)));
            setAdding(null);
          }}
        />
      )}
    </>
  );
}
