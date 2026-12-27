import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Plus, Route } from "lucide-react";
import { Button } from "../../components/ui";
import { assistAspiration } from "./aiService";
import { AssistProblem, Proposal, SectionLabel, Thinking, TurnOnNote, shortDate, useAIOn } from "./assist";
import { AIBadge } from "./parts";

/**
 * Help with one aspiration on a vision board (AIVisionAssist.html,
 * AIVisionAssistM.html). Only the aspiration and the board's title are shared.
 * The AI never changes the board: "Add to board" is the member's own action.
 */

const MODES = [
  ["clarify", "Clarify it"],
  ["affirmations", "Affirmations"],
  ["goals", "Goals"],
  ["habits", "Habits"],
  ["actions", "Actions"],
];

let nextId = 1;

export default function VisionAssist({ boardId, item, beforeAsk, onAddAffirmation, compact = false }) {
  const aiOn = useAIOn();
  const navigate = useNavigate();
  const [mode, setMode] = useState(null);
  const [results, setResults] = useState({});
  const [added, setAdded] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  async function run(next, again = false) {
    setMode(next);
    setError(null);
    if (results[next] && !again) return;
    setBusy(next);
    try {
      await beforeAsk?.();
      const data = await assistAspiration(boardId, item.id, next);
      const tiles = (list, kind) => list.map((x) => (typeof x === "string" ? { id: `v${nextId++}`, title: x, kind } : { ...x, kind }));
      setResults((current) => ({
        ...current,
        [next]:
          next === "clarify"
            ? data.clarify
            : next === "affirmations"
              ? data.affirmations
              : next === "goals"
                ? tiles(data.goals, "goal")
                : next === "habits"
                  ? tiles(data.habits, "habit")
                  : tiles(data.actions, "action"),
      }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  const change = (key) => (next) => setResults((current) => ({ ...current, [key]: current[key].map((x) => (x.id === next.id ? next : x)) }));
  const accepted = ["goals", "habits", "actions"].flatMap((key) => (results[key] ?? []).filter((x) => x.state === "accepted"));

  function turnIntoJourney() {
    const params = new URLSearchParams({ ai: "1", aspiration: item.text.slice(0, 80), text: results.clarify || item.text });
    const ideas = accepted.map((x) => (x.kind === "habit" ? `Habit: ${x.title}` : x.kind === "goal" ? `Goal: ${x.title}` : x.title));
    navigate(`/journeys/new?${params}`, { state: { ideas } });
  }

  if (aiOn === false) return <TurnOnNote what="the vision assistant" />;

  const shown = mode && results[mode];
  return (
    <div className="flex flex-col gap-3">
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <AIBadge>Becoming AI</AIBadge>
          <span className="text-xs text-ink-2">Board stays private</span>
        </div>
      )}
      {!compact && (
        <div>
          <p className="m-0 text-xs text-ink-2">Selected aspiration</p>
          <p className="m-0 mt-0.5 font-display text-[19px] font-bold leading-snug tracking-[-0.02em] text-navy">{item.text}</p>
        </div>
      )}
      {compact && (
        <span className="self-start">
          <AIBadge>Becoming AI</AIBadge>
        </span>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="What would help?">
        {MODES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            disabled={Boolean(busy)}
            onClick={() => run(key)}
            className={`h-9 rounded-full px-3 text-xs font-semibold disabled:opacity-60 ${mode === key ? "bg-navy text-white" : "border border-line bg-white text-navy hover:bg-hover"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {!mode && <p className="m-0 text-[13px] text-ink-2">Choose what would help. Each one uses a message from today&rsquo;s allowance.</p>}
      {busy && <Thinking />}
      <AssistProblem error={error} onRetry={() => run(mode, true)} />

      {results.clarify && (mode === "clarify" || accepted.length > 0) && (
        <div className="rounded-[14px] bg-[#FFF6EC] px-3.5 py-3 text-sm leading-relaxed text-navy">
          <strong>A clearer version:</strong> {results.clarify}
        </div>
      )}

      {shown && mode === "affirmations" && (
        <>
          <SectionLabel>Affirmations</SectionLabel>
          {results.affirmations.map((text) => {
            const done = added.includes(text);
            return (
              <div key={text} className="flex flex-col gap-2 rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-3.5">
                <p className="m-0 text-sm italic text-navy">&ldquo;{text}&rdquo;</p>
                <div className="flex items-center gap-1">
                  {done ? (
                    <span className="inline-flex h-9 items-center gap-1.5 px-1 text-[13px] text-coral">
                      <Check size={14} strokeWidth={2.2} aria-hidden="true" /> Added to board
                    </span>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        onAddAffirmation(text);
                        setAdded((list) => [...list, text]);
                      }}
                    >
                      <Plus size={14} strokeWidth={2.2} aria-hidden="true" /> Add to board
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          <Button variant="ghost" size="sm" onClick={() => run("affirmations", true)} disabled={Boolean(busy)} className="self-start">
            Another set
          </Button>
        </>
      )}

      {shown && ["goals", "habits", "actions"].includes(mode) && (
        <>
          <SectionLabel>{{ goals: "Goals", habits: "Habits", actions: "Actions this week" }[mode]}</SectionLabel>
          {results[mode].map((x) => (
            <Proposal
              key={x.id}
              item={x}
              onChange={change(mode)}
              meta={x.kind === "goal" ? [x.deadline && `By ${shortDate(x.deadline)}`, x.detail].filter(Boolean).join(" · ") : x.detail}
            />
          ))}
        </>
      )}

      <div className="mt-1 flex flex-col gap-2 border-t border-divider pt-3">
        <Button onClick={turnIntoJourney} className="w-full">
          <Route size={16} strokeWidth={1.8} className="flex-none" aria-hidden="true" />
          {accepted.length ? `Turn into a journey with these (${accepted.length})` : "Turn into a journey"}
        </Button>
        <p className="m-0 text-xs text-ink-2">AI never changes your board. Add items yourself.</p>
      </div>
    </div>
  );
}
