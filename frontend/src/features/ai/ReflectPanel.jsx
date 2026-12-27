import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Lock, PenLine, Plus } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, useToast } from "../../components/ui";
import { reflectOnEntry, saveLesson } from "./aiService";
import { AssistProblem, DISCLAIMER, SectionLabel, Thinking, TurnOnNote, useAIOn } from "./assist";

/**
 * Reflect on one journal entry (AIReflection.html, AIReflectionM.html). The
 * entry is shared for this reflection only; nothing from it is stored unless
 * the member saves a lesson to their memory.
 */

const TABS = [
  ["summary", "Summarise"],
  ["lessons", "Find lessons"],
  ["next", "Next steps"],
  ["prompts", "More prompts"],
];

export default function ReflectPanel({ entryId, beforeAsk, onStop }) {
  const aiOn = useAIOn();
  const toast = useToast();
  const [tab, setTab] = useState("summary");
  const [result, setResult] = useState(null);
  const [lessons, setLessons] = useState({}); // text → "saved" | "dismissed"
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);
  const started = useRef(false);

  async function reflect() {
    setAsking(true);
    setError(null);
    try {
      await beforeAsk?.();
      setResult(await reflectOnEntry(entryId));
      setLessons({});
    } catch (err) {
      setError(err);
    } finally {
      setAsking(false);
    }
  }

  useEffect(() => {
    if (aiOn && !started.current) {
      started.current = true;
      reflect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiOn]);

  async function keep(text) {
    try {
      await saveLesson(entryId, text);
      setLessons((current) => ({ ...current, [text]: "saved" }));
      toast.show("Saved to your Personal Growth Memory");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const lessonTiles = result && (
    <>
      <SectionLabel>Lessons you might keep</SectionLabel>
      {result.lessons.length === 0 && <p className="m-0 text-[13px] text-ink-2">No clear lesson this time, and that&rsquo;s fine.</p>}
      {result.lessons
        .filter((text) => lessons[text] !== "dismissed")
        .map((text) => (
          <div key={text} className="flex flex-col gap-2 rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-3.5">
            <p className="m-0 text-sm text-navy">{text}</p>
            <div className="flex items-center gap-1">
              {lessons[text] === "saved" ? (
                <Button to="/companion/memory" variant="secondary" size="sm" className="!border-coral !text-coral">
                  <Check size={14} strokeWidth={2.2} aria-hidden="true" /> Saved
                </Button>
              ) : (
                <>
                  <Button variant="secondary" size="sm" onClick={() => keep(text)}>
                    <Plus size={14} strokeWidth={2.2} aria-hidden="true" /> Save to memory
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setLessons((current) => ({ ...current, [text]: "dismissed" }))}>
                    Not quite
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 flex items-center gap-1.5 rounded-lg bg-ai-tint px-2 py-1 text-xs font-semibold text-ai">
        <CompanionIcon size={12} strokeWidth={2.2} />
        Reflect with Becoming AI
      </p>
      <div className="rounded-[14px] bg-[#FFF6EC] px-3 py-2.5 text-xs leading-relaxed text-ink-2">
        <p className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-navy">
          <Lock size={13} aria-hidden="true" /> Shared for this reflection only
        </p>
        <p className="m-0 mt-1">Becoming AI can read this one entry until you close the panel. It won&rsquo;t be added to your memory unless you save a lesson below.</p>
        <button type="button" onClick={onStop} className="mt-1.5 text-xs font-semibold text-danger hover:underline">
          Stop sharing
        </button>
      </div>

      {aiOn === false && <TurnOnNote what="reflections" />}
      {asking && <Thinking label="Reading this entry…" />}
      <AssistProblem error={error} onRetry={reflect} />

      {result && (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Reflection">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`h-9 rounded-full px-3 text-xs font-semibold ${tab === key ? "bg-navy text-white" : "border border-line bg-white text-navy hover:bg-hover"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "summary" && (
            <>
              <p className="m-0 text-sm leading-relaxed text-navy">
                <strong>Summary:</strong> {result.summary}
              </p>
              {lessonTiles}
              {result.question && (
                <>
                  <SectionLabel>A question to sit with</SectionLabel>
                  <p className="m-0 text-sm italic leading-relaxed text-navy">{result.question}</p>
                </>
              )}
            </>
          )}
          {tab === "lessons" && lessonTiles}
          {tab === "next" && (
            <>
              <SectionLabel>Small next steps</SectionLabel>
              <ul className="m-0 flex flex-col gap-1.5 pl-[18px] text-sm text-navy">
                {result.next_steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </>
          )}
          {tab === "prompts" && (
            <>
              <SectionLabel>For your next entry</SectionLabel>
              {result.prompts.map((prompt) => (
                <Link
                  key={prompt}
                  to={`/journal/new?prompt=${encodeURIComponent(prompt)}`}
                  className="flex items-center justify-between gap-2 rounded-[14px] border border-line bg-white px-3 py-2.5 text-sm text-navy no-underline hover:bg-hover"
                >
                  {prompt}
                  <PenLine size={14} className="flex-none text-ink-3" aria-hidden="true" />
                </Link>
              ))}
            </>
          )}
          <Button variant="ghost" size="sm" onClick={reflect} disabled={asking} className="self-start">
            Reflect again
          </Button>
          <p className="m-0 text-[11px] text-ink-3">{DISCLAIMER}</p>
        </>
      )}
    </div>
  );
}
