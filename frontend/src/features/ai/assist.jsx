import { useEffect, useState } from "react";
import { Check, Loader2, WifiOff } from "lucide-react";
import { Button } from "../../components/ui";
import { getAIStatus } from "./aiService";

/**
 * Pieces shared by Becoming AI inside other screens (Step 16): the accept /
 * edit / reject tile, the thinking line, and what to say when it can't help.
 */

export const DISCLAIMER = "Becoming AI can make mistakes and isn't medical, financial or psychological advice.";

/** Has the member turned Becoming AI on? null while checking. */
export function useAIOn() {
  const [on, setOn] = useState(null);
  useEffect(() => {
    let live = true;
    getAIStatus()
      .then((status) => live && setOn(Boolean(status.consented)))
      .catch(() => live && setOn(false));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

export function TurnOnNote({ what = "this" }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-[14px] bg-ai-wash p-4">
      <p className="m-0 text-sm font-semibold text-navy">Turn on Becoming AI to use {what}</p>
      <p className="m-0 text-[13px] text-ink-2">You choose what it can see, and nothing is added without you.</p>
      <Button to="/companion" variant="secondary" size="sm">
        Turn on Becoming AI
      </Button>
    </div>
  );
}

export function Thinking({ label = "Becoming AI is thinking…" }) {
  return (
    <p className="m-0 flex items-center gap-2 text-[13px] text-ai" role="status">
      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
      {label}
    </p>
  );
}

function problemOf(err) {
  if (!err?.status) return { title: "You're offline", message: "Becoming AI needs a connection.", retry: true, offline: true };
  if (err.status === 409) return { title: "Becoming AI is off", message: "Turn it on in Companion first.", turnOn: true };
  if (err.status === 429) return { title: "That's today's limit", message: err.message };
  if (err.status === 503) return { title: "Becoming AI is resting", message: err.message, retry: true };
  if (err.status === 501) return { title: "Becoming AI isn't set up yet", message: "It will be available soon." };
  if (err.status === 422 || err.status === 404) return { title: "Can't do that", message: err.message };
  return { title: "That didn't work", message: err.message || "Try again. Failed answers don't count towards your limit.", retry: true };
}

export function AssistProblem({ error, onRetry }) {
  if (!error) return null;
  const problem = problemOf(error);
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-[14px] border border-line bg-white p-4">
      <p className="m-0 flex items-center gap-2 text-sm font-semibold text-navy">
        {problem.offline && <WifiOff size={15} aria-hidden="true" />}
        {problem.title}
      </p>
      <p className="m-0 text-[13px] text-ink-2">{problem.message}</p>
      {problem.retry && onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
      {problem.turnOn && (
        <Button to="/companion" variant="secondary" size="sm">
          Turn on Becoming AI
        </Button>
      )}
    </div>
  );
}

export function SectionLabel({ children }) {
  return <p className="m-0 mt-1 text-xs font-semibold uppercase tracking-[0.04em] text-ink-2">{children}</p>;
}

/**
 * One suggestion to accept, edit or reject (AIGoalHabit.html). Rejected ones
 * stay visible, crossed out, with Undo.
 */
export function Proposal({ item, meta, onChange }) {
  const [draft, setDraft] = useState(null);
  const state = item.state ?? "new";
  const rejected = state === "rejected";
  const accepted = state === "accepted";

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2 rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-3.5">
        <input
          aria-label="Edit suggestion"
          value={draft}
          maxLength={item.kind === "habit" ? 80 : item.kind === "plan" ? 240 : 120}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          className="h-10 rounded-field border border-field bg-white px-2.5 text-sm text-navy focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
        />
        <div className="flex gap-1">
          <Button
            size="sm"
            disabled={draft.trim().length < 2}
            onClick={() => {
              onChange({ ...item, title: draft.trim(), state: "accepted" });
              setDraft(null);
            }}
          >
            Save
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-3.5">
      <div className="flex items-start justify-between gap-3">
        <p className={`m-0 text-[15px] font-semibold leading-snug ${rejected ? "text-ink-3 line-through" : "text-navy"}`}>{item.title}</p>
        {item.label && !rejected && <span className="flex-none pt-0.5 text-xs text-ink-2">{item.label}</span>}
      </div>
      {rejected ? (
        <p className="m-0 text-[13px] text-ink-3">Rejected</p>
      ) : (
        (meta || item.detail) && <p className="m-0 text-[13px] text-ink-2">{meta ?? item.detail}</p>
      )}
      <div className="flex flex-wrap items-center gap-1 pt-1">
        {rejected ? (
          <Button variant="ghost" size="sm" onClick={() => onChange({ ...item, state: "new" })}>
            Undo
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              aria-pressed={accepted}
              onClick={() => onChange({ ...item, state: accepted ? "new" : "accepted" })}
              className={accepted ? "!border-coral !text-coral" : ""}
            >
              <Check size={14} strokeWidth={2.2} aria-hidden="true" />
              {accepted ? "Accepted" : "Accept"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDraft(item.title)}>
              Edit
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onChange({ ...item, state: "rejected" })}>
              Reject
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** "15 Jan" for a YYYY-MM-DD date. */
export function shortDate(value) {
  if (!value) return "";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
