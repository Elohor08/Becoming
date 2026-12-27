import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { ArrowLeft, BellOff, Heart, MoreHorizontal, RotateCcw, Trash2, WifiOff } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, Dialog, LoadError, Skeleton, useToast } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import AddDialog from "./AddDialog";
import Composer from "./Composer";
import { DISCLAIMER } from "./CompanionHome";
import {
  deleteConversation,
  dismissSuggestion,
  getConversation,
  giveFeedback,
  requestReply,
  saveSuggestion,
  sendMessage,
  takeBackMessage,
} from "./aiService";
import { AIBadge, AIMark, BasedOn, CARD, RichText, SuggestionCard } from "./parts";

/** Turn an API failure into one of the states in AIStates.html. */
function problemOf(err) {
  if (!err?.status) return { kind: "offline" };
  if (err.status === 429) return { kind: "limit", message: err.message };
  if (err.status === 503) return { kind: "resting", message: err.message };
  if (err.status === 501) return { kind: "setup", message: err.message };
  return { kind: "failed", message: err.message };
}

function Thinking({ using }) {
  return (
    <div className="flex items-center gap-3">
      <AIMark size="sm" />
      <span className="flex h-8 items-center gap-1 rounded-full border border-line bg-white px-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-3" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      <span role="status" className="text-[13px] text-ink-2">
        {using ? `Looking at your ${using}…` : "Thinking…"}
      </span>
    </div>
  );
}

function Problem({ problem, onRetry, onEdit }) {
  if (problem.kind === "offline") {
    return (
      <div className="rounded-[16px] border border-line bg-white p-4">
        <p className="m-0 flex items-center gap-2 rounded-[12px] bg-[#FFF8E8] px-3 py-2 text-[13px] text-navy">
          <WifiOff size={15} aria-hidden="true" /> You&rsquo;re offline. Becoming AI needs a connection.
        </p>
        <p className="mb-0 mt-3 text-[13px] text-ink-2">Everything else in Becoming still works: habits, tasks and your journal.</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          <RotateCcw size={14} aria-hidden="true" /> Retry
        </Button>
      </div>
    );
  }
  if (problem.kind === "limit") {
    return (
      <div className="rounded-[16px] border border-line bg-white p-4">
        <p className="m-0 text-[15px] font-semibold text-navy">{problem.message}</p>
        <p className="mb-0 mt-1 text-[13px] text-ink-2">Your journeys, habits and saved recommendations are all still here.</p>
        <Button to="/companion/saved" variant="secondary" size="sm" className="mt-3">
          See saved recommendations
        </Button>
      </div>
    );
  }
  if (problem.kind === "resting" || problem.kind === "setup") {
    return (
      <div className="rounded-[16px] border border-line bg-white p-4">
        <p className="m-0 flex items-center gap-2 text-[15px] font-semibold text-navy">
          <BellOff size={16} aria-hidden="true" />
          {problem.kind === "resting" ? "Becoming AI is resting" : "Becoming AI isn't set up yet"}
        </p>
        <p className="mb-0 mt-1 text-[13px] text-ink-2">
          {problem.kind === "resting"
            ? "Lots of people are using it right now. Your message is saved, and trying again won't count towards your limit."
            : "It can't answer on this server yet. Your message is saved."}
        </p>
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={onRetry}>
            <RotateCcw size={14} aria-hidden="true" /> Try again
          </Button>
          <Button variant="ghost" size="sm" onClick={onEdit}>
            Edit message
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-[16px] border border-line bg-white p-4">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-danger-tint text-danger">
        <RotateCcw size={16} aria-hidden="true" />
      </span>
      <p className="mb-0 mt-3 text-[15px] font-semibold text-navy">Becoming AI couldn&rsquo;t finish that response</p>
      <p className="mb-0 mt-1 text-[13px] text-ink-2">Your message is saved. Try again, and this won&rsquo;t count towards your limit.</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={onRetry}>
          <RotateCcw size={14} aria-hidden="true" /> Try again
        </Button>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          Edit message
        </Button>
      </div>
    </div>
  );
}

function Answer({ message, last, busy, onAdd, onSave, onDismiss, onFeedback, onRegenerate }) {
  const visible = message.suggestions.filter((s) => s.status !== "dismissed");
  return (
    <div className="flex gap-3">
      <span className="hidden md:block">
        <AIMark size="sm" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-center gap-2">
          <span className="md:hidden">
            <AIMark size="sm" />
          </span>
          <span className="text-sm font-semibold text-navy">Becoming AI</span>
          <AIBadge />
        </div>
        <RichText text={message.text} className="text-[15px] leading-relaxed text-navy" />
        {message.based_on?.length > 0 && (
          <div className="mt-3">
            <BasedOn items={message.based_on} />
          </div>
        )}
        {visible.length > 0 && (
          <div className="mt-3 grid gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
            {visible.map((s) => (
              <SuggestionCard
                key={s.id}
                suggestion={s}
                busy={busy}
                onAdd={(sug) => onAdd(message, sug)}
                onSave={(sug) => onSave(message, sug)}
                onDismiss={(sug) => onDismiss(message, sug)}
              />
            ))}
          </div>
        )}
        {message.remembered?.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[12px] bg-ai-wash px-3 py-2 text-xs text-ink-2">
            <CompanionIcon size={12} strokeWidth={2.2} className="text-ai" />
            <span>Remembered: {message.remembered.map((m) => (m.source === "ai" ? `${m.text} (unconfirmed)` : m.text)).join(" · ")}</span>
            <Link to="/companion/memory" className="font-semibold text-coral no-underline hover:underline">
              Review
            </Link>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1 text-[13px]">
          <button
            type="button"
            aria-pressed={message.feedback === "helpful"}
            onClick={() => onFeedback(message, message.feedback === "helpful" ? null : "helpful")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 hover:bg-hover ${message.feedback === "helpful" ? "font-semibold text-coral" : "text-ink-2"}`}
          >
            <Heart size={14} aria-hidden="true" fill={message.feedback === "helpful" ? "currentColor" : "none"} />
            Helpful
          </button>
          <button
            type="button"
            aria-pressed={message.feedback === "not_quite"}
            onClick={() => onFeedback(message, message.feedback === "not_quite" ? null : "not_quite")}
            className={`inline-flex h-9 items-center rounded-full px-3 hover:bg-hover ${message.feedback === "not_quite" ? "font-semibold text-navy" : "text-ink-2"}`}
          >
            Not quite
          </button>
          {last && !message.suggestions.some((s) => s.status === "added") && (
            <button
              type="button"
              disabled={busy}
              onClick={onRegenerate}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-ink-2 hover:bg-hover disabled:opacity-40"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Regenerate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** One conversation (AICompanion.html, AICompanionM.html). */
export default function ConversationPage() {
  const { id } = useParams();
  const { status, setUsage, reload } = useOutletContext();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [problem, setProblem] = useState(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(null); // {message, suggestion}
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const bottom = useRef(null);
  const isDesktop = useIsDesktop();
  const asked = useRef(false);

  const scrollDown = () => setTimeout(() => bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);

  const answer = useCallback(
    async (regenerate = false) => {
      setProblem(null);
      setThinking(true);
      scrollDown();
      try {
        const result = await requestReply(id, regenerate);
        setData((current) => {
          const messages = regenerate && current.messages.at(-1)?.role === "assistant" ? current.messages.slice(0, -1) : current.messages;
          return {
            ...current,
            messages: [...messages, result.message],
            pending: false,
          };
        });
        setUsage(result.usage);
        if (!regenerate) getConversation(id).then((fresh) => setData((c) => ({ ...c, conversation: fresh.conversation })));
      } catch (err) {
        setProblem(problemOf(err));
      } finally {
        setThinking(false);
        scrollDown();
      }
    },
    [id, setUsage]
  );

  useEffect(() => {
    let live = true;
    asked.current = false;
    setData(null);
    setProblem(null);
    getConversation(id)
      .then((result) => {
        if (!live) return;
        setData(result);
        scrollDown();
        if (result.pending && !asked.current) {
          asked.current = true;
          if (location.state?.answer) {
            navigate(location.pathname, { replace: true, state: null });
            answer();
          } else {
            setProblem({ kind: "failed" });
          }
        }
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function send(text) {
    setProblem(null);
    const temp = {
      id: `temp-${Date.now()}`,
      role: "user",
      text,
      created_at: new Date().toISOString(),
      suggestions: [],
    };
    setData((current) => ({
      ...current,
      messages: [...current.messages, temp],
    }));
    setThinking(true);
    scrollDown();
    try {
      const result = await sendMessage(id, text);
      setData((current) => ({
        ...current,
        messages: [...current.messages.filter((m) => m.id !== temp.id), ...result.messages],
      }));
      setUsage(result.usage);
      return true;
    } catch (err) {
      const kind = problemOf(err);
      if (err.status === 429 || err.status === 409 || err.status === 422 || !err.status) {
        // Not saved: take the message back out and keep the text.
        setData((current) => ({
          ...current,
          messages: current.messages.filter((m) => m.id !== temp.id),
        }));
        setDraft(text);
        if (err.status === 409 || err.status === 422) toast.show(err.message, { tone: "error" });
        else setProblem(kind);
      } else {
        setProblem(kind);
      }
      return false;
    } finally {
      setThinking(false);
      scrollDown();
    }
  }

  async function editMessage() {
    try {
      const result = await takeBackMessage(id);
      setProblem(null);
      if (result.conversation_deleted) {
        navigate("/companion", {
          replace: true,
          state: { draft: result.text },
        });
        reload();
        return;
      }
      setData((current) => ({
        ...current,
        messages: current.messages.slice(0, -1),
        pending: false,
      }));
      setDraft(result.text);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  function updateSuggestion(messageId, suggestionId, values) {
    setData((current) => ({
      ...current,
      messages: current.messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              suggestions: m.suggestions.map((s) => (s.id === suggestionId ? { ...s, ...values } : s)),
            }
          : m
      ),
    }));
  }

  async function save(message, suggestion) {
    try {
      await saveSuggestion(message.id, suggestion.id);
      updateSuggestion(message.id, suggestion.id, { status: "saved" });
      toast.show("Saved to your recommendations");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function dismiss(message, suggestion) {
    try {
      await dismissSuggestion(message.id, suggestion.id);
      updateSuggestion(message.id, suggestion.id, { status: "dismissed" });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function feedback(message, value) {
    setData((current) => ({
      ...current,
      messages: current.messages.map((m) => (m.id === message.id ? { ...m, feedback: value } : m)),
    }));
    giveFeedback(message.id, value).catch(() => {});
  }

  async function remove() {
    try {
      await deleteConversation(id);
      toast.show("Conversation deleted");
      reload();
      navigate("/companion", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  if (failed) return <LoadError what="this conversation" onRetry={() => window.location.reload()} className="m-4 md:m-0" />;
  if (!data) return <Skeleton className="m-4 h-[480px] rounded-card md:m-0" />;

  const messages = data.messages;
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const using = data.using || status.using;
  const locked = thinking || Boolean(problem && problem.kind !== "limit" && problem.kind !== "offline" && data.messages.at(-1)?.role === "user");

  return (
    <>
      {/* Phone header */}
      <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-white px-2 py-1.5 md:hidden">
        <button
          type="button"
          onClick={() => navigate("/companion")}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
        >
          <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[17px] font-semibold text-navy">{data.conversation.title}</h1>
          {using && <p className="m-0 truncate text-xs text-ink-3">Using {using}</p>}
        </div>
        <button
          type="button"
          aria-label="Conversation options"
          onClick={() => setSheet(true)}
          className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
        >
          <MoreHorizontal size={20} aria-hidden="true" />
        </button>
      </header>

      <section
        className={`flex min-h-[calc(100vh-180px)] flex-col max-md:min-h-[calc(100vh-60px)] max-md:bg-[#FCFBF9] md:min-h-[600px] ${CARD} max-md:rounded-none max-md:shadow-none`}
      >
        <div className="hidden items-start justify-between gap-3 border-b border-divider px-4 py-3.5 md:flex">
          <div className="min-w-0">
            <h1 className="m-0 truncate text-base font-semibold text-navy">{data.conversation.title}</h1>
            <p className="m-0 text-xs text-ink-3">
              {using ? `Using ${using} · ` : "Not using any of your Becoming data · "}
              <Link to="/companion/settings" className="text-coral no-underline hover:underline">
                Change what AI uses
              </Link>
            </p>
          </div>
          <div className="relative">
            <button
              type="button"
              aria-label="Conversation options"
              aria-expanded={menu}
              onClick={() => setMenu((open) => !open)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-navy hover:bg-hover"
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
            {menu && (
              <div className="absolute right-0 top-11 z-10 w-56 rounded-[14px] border border-line bg-white p-1 shadow-hero">
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    setConfirmDelete(true);
                  }}
                  className="flex h-10 w-full items-center gap-2 rounded-[10px] px-3 text-left text-sm text-danger hover:bg-hover"
                >
                  <Trash2 size={15} aria-hidden="true" /> Delete conversation
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-6 px-4 py-5 md:px-6">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <p className="m-0 max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-navy px-4 py-2.5 text-[15px] text-white">
                  {m.text}
                </p>
              </div>
            ) : (
              <Answer
                key={m.id}
                message={m}
                last={m.id === lastAssistant?.id && m.id === messages.at(-1)?.id}
                busy={thinking}
                onAdd={(message, suggestion) => setAdding({ message, suggestion })}
                onSave={save}
                onDismiss={dismiss}
                onFeedback={feedback}
                onRegenerate={() => answer(true)}
              />
            )
          )}
          {thinking && <Thinking using={using} />}
          {problem && !thinking && (
            <Problem problem={problem} onRetry={() => (messages.at(-1)?.role === "user" ? answer() : setProblem(null))} onEdit={editMessage} />
          )}
          <div ref={bottom} />
        </div>

        <div className="sticky bottom-0 z-10 rounded-b-card border-t border-line bg-white px-3 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 md:px-4 md:pb-3 md:pt-3">
          <Composer
            onSend={send}
            disabled={locked || status.usage.left <= 0}
            initial={draft}
            placeholder={
              status.usage.left <= 0
                ? "You've used today's messages"
                : isDesktop
                  ? "Ask about your goals, habits or a challenge…"
                  : "Ask Becoming AI…"
            }
          />
          <p className="mb-0 mt-1.5 text-[11px] text-ink-3">{DISCLAIMER}</p>
        </div>
      </section>

      {adding && (
        <AddDialog
          suggestion={adding.suggestion}
          source={{
            message_id: adding.message.id,
            suggestion_id: adding.suggestion.id,
          }}
          onClose={() => setAdding(null)}
          onAdded={(result) => {
            updateSuggestion(adding.message.id, adding.suggestion.id, {
              status: "added",
              added_id: result.id,
              added_kind: result.kind,
            });
            setAdding(null);
          }}
        />
      )}

      {/* Phone options sheet */}
      <div className="md:hidden">
        <Dialog open={sheet} onClose={() => setSheet(false)} title="Conversation">
          <button
            type="button"
            onClick={() => {
              setSheet(false);
              setConfirmDelete(true);
            }}
            className="flex min-h-12 w-full items-center gap-2 rounded-[12px] px-2 text-left text-[15px] text-danger hover:bg-hover"
          >
            <Trash2 size={16} aria-hidden="true" /> Delete conversation
          </button>
        </Dialog>
      </div>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Delete this conversation?"
        description="It will be deleted for good. Saved recommendations and anything you've added stay."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}
