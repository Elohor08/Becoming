import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, Dialog, Select, useToast } from "../../components/ui";
import { createGoal } from "../goals/goalService";
import { createHabit } from "../habits/habitService";
import { habitBody, suggestForJourney } from "./aiService";
import { AssistProblem, DISCLAIMER, Proposal, SectionLabel, Thinking, TurnOnNote, shortDate, useAIOn } from "./assist";
import { AIBadge } from "./parts";

/**
 * "Ask Becoming AI" on a journey, and "Suggest habits" on the Habits page
 * (AIGoalHabit.html, AIGoalHabitM.html). Suggestions are accepted, edited or
 * rejected one by one; only the accepted ones are created, on Save.
 */
export default function SuggestPanel({ open, onClose, journey, journeys, only = "both", onSaved }) {
  const aiOn = useAIOn();
  const toast = useToast();
  const [journeyId, setJourneyId] = useState(journey?.id ?? "");
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  // Start fresh each time it opens.
  useEffect(() => {
    if (!open) return;
    setJourneyId(journey?.id ?? "");
    setResult(null);
    setItems([]);
    setError(null);
    setText("");
  }, [open, journey?.id]);

  // With only one journey to choose from, choose it.
  const onlyJourney = journeys?.length === 1 ? journeys[0].id : "";
  useEffect(() => {
    if (open && !journey && onlyJourney) setJourneyId((current) => current || onlyJourney);
  }, [open, journey, onlyJourney]);

  const target = journey ?? journeys?.find((j) => j.id === journeyId);
  const accepted = items.filter((i) => i.state === "accepted");

  async function ask() {
    if (!target || asking) return;
    setAsking(true);
    setError(null);
    try {
      const data = await suggestForJourney(target.id, { text: text.trim() || null, only });
      setResult(data);
      setItems([...data.goals.map((g) => ({ ...g, kind: "goal" })), ...data.habits.map((h) => ({ ...h, kind: "habit" }))]);
    } catch (err) {
      setError(err);
    } finally {
      setAsking(false);
    }
  }

  async function save() {
    if (!accepted.length || busy.current) return;
    busy.current = true;
    setSaving(true);
    let done = 0;
    try {
      for (const item of accepted) {
        if (item.kind === "goal") {
          await createGoal({ journey_id: target.id, title: item.title, deadline: item.deadline || null, milestones: item.milestones ?? [] });
        } else {
          await createHabit(habitBody(item, { journey_id: target.id, category: result?.journey?.category ?? null }));
        }
        done += 1;
        setItems((current) => current.map((i) => (i.id === item.id ? { ...i, state: "saved" } : i)));
      }
      toast.show(`Added ${done} to ${target.title}`);
      onSaved?.();
      onClose();
    } catch (err) {
      toast.show(done ? `Added ${done}. ${err.message}` : err.message, { tone: "error" });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const change = (next) => setItems((current) => current.map((i) => (i.id === next.id ? next : i)));
  const goals = items.filter((i) => i.kind === "goal" && i.state !== "saved");
  const habits = items.filter((i) => i.kind === "habit" && i.state !== "saved");
  const title = only === "habits" ? "Suggest habits" : "Suggestions for this journey";

  const footer = result && (
    <div className="flex w-full flex-col gap-2">
      <p className="m-0 hidden text-xs text-ink-2 md:block">
        {accepted.length ? `${accepted.length} selected. You can edit them after saving.` : "Accept the ones you want, then save."}
      </p>
      <div className="flex gap-2">
        <Button onClick={save} disabled={!accepted.length || saving} className="flex-1">
          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
          {saving ? "Saving…" : accepted.length ? `Save ${accepted.length} to journey` : "Save to journey"}
        </Button>
        <Button variant="secondary" onClick={ask} disabled={asking || saving} className="!border-ai-border !bg-ai-tint !text-ai">
          <CompanionIcon size={14} strokeWidth={2} />
          Regenerate
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onClose={onClose} title={title} size="lg" footer={footer}>
      <div className="flex flex-col gap-3">
        <span className="self-start">
          <AIBadge>Becoming AI</AIBadge>
        </span>
        {aiOn === false ? (
          <TurnOnNote what="suggestions" />
        ) : (
          <>
            {!journey && (
              <Select id="suggest-journey" label="For which journey?" value={journeyId} onChange={(event) => (setJourneyId(event.target.value), setResult(null), setItems([]))}>
                <option value="">Choose a journey</option>
                {(journeys ?? []).map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </Select>
            )}
            {!result && (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  ask();
                }}
              >
                <label htmlFor="suggest-text" className="text-sm font-medium text-navy">
                  What would help? <span className="font-normal text-ink-3">(optional)</span>
                </label>
                <textarea
                  id="suggest-text"
                  rows={2}
                  maxLength={500}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={only === "habits" ? "e.g. Something I can do in 10 minutes" : "e.g. I want to improve my financial discipline"}
                  className="rounded-field border border-field bg-white px-3 py-2 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
                />
                <p className="m-0 text-xs text-ink-3">Shares {target ? `"${target.title}"` : "the journey you choose"} with Becoming AI for this request.</p>
                <Button type="submit" disabled={!target || asking || aiOn === null} className="self-start">
                  <CompanionIcon size={14} strokeWidth={2} />
                  Suggest
                </Button>
              </form>
            )}
            {asking && <Thinking />}
            <AssistProblem error={error} onRetry={ask} />
            {result && (
              <>
                <p className="m-0 text-xs text-ink-2">
                  {target?.title}
                  {result.ask && text.trim() ? ` · from "${text.trim()}"` : ""}
                </p>
                {result.intro && <p className="m-0 text-[15px] leading-relaxed text-navy">{result.intro}</p>}
                {goals.length > 0 && <SectionLabel>Goals</SectionLabel>}
                {goals.map((item) => (
                  <Proposal
                    key={item.id}
                    item={item}
                    onChange={change}
                    meta={[item.deadline && `Deadline: ${shortDate(item.deadline)}`, item.milestones?.length && `Milestones: ${item.milestones.join(", ")}`].filter(Boolean).join(" · ") || item.detail}
                  />
                ))}
                {habits.length > 0 && <SectionLabel>{only === "habits" ? "Habits" : "Supporting habits"}</SectionLabel>}
                {habits.map((item) => (
                  <Proposal key={item.id} item={item} onChange={change} />
                ))}
                <p className="m-0 text-[11px] text-ink-3">{DISCLAIMER}</p>
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
