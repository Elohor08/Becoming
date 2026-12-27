import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronRight, Flag, X } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Checkbox, Input, Select, Textarea, useToast } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { createHabit } from "../habits/habitService";
import { createJourney } from "../journeys/journeyService";
import { draftJourney, habitBody } from "./aiService";
import { AssistProblem, DISCLAIMER, Thinking, TurnOnNote, useAIOn } from "./assist";
import { AIBadge } from "./parts";

/**
 * New journey, with Becoming AI (AIJourneyCreate.html, AIJourneyCreateM.html).
 * The member describes it, the AI drafts it, the member edits anything, and
 * nothing is saved until "Save journey". Steps along the way belong to goals
 * in Becoming, so each goal shows its milestones underneath.
 */

const TIME = [
  ["1-2", "1–2 hours", "1–2 h/week"],
  ["3-5", "3–5 hours", "3–5 h/week"],
  ["6-8", "6–8 hours", "6–8 h/week"],
  ["9+", "9+ hours", "9+ h/week"],
];
const LEVEL = [
  ["new", "Completely new"],
  ["basics", "Some basics"],
  ["some", "Some experience"],
  ["experienced", "Experienced"],
];
const TARGET = [
  ["3", "About 3 months", "3 months"],
  ["6", "About 6 months", "6 months"],
  ["12", "About a year", "1 year"],
];

const CARD = "flex flex-col gap-3.5 border-y border-line bg-white px-4 py-4 md:rounded-dialog md:border md:border-edge md:p-5 md:shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const FIELD = "rounded-field border border-transparent bg-white px-2 text-navy hover:border-field focus:border-field focus:outline-none focus-visible:outline-2 focus-visible:outline-coral";

let nextKey = 1;
const key = () => `k${nextKey++}`;

/** "Create manually" / "With Becoming AI" at the top of New journey. */
export function ModeSwitch({ ai }) {
  const tab = (active) => `inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold no-underline ${active ? "bg-white text-ai shadow-[0_1px_3px_rgba(20,33,61,.12)]" : "text-ink-2 hover:text-navy"}`;
  return (
    <div role="tablist" aria-label="How to create it" className="grid grid-cols-2 rounded-2xl bg-sand p-1 md:inline-flex md:bg-transparent md:p-0">
      <Link role="tab" aria-selected={!ai} to="/journeys/new" replace className={`${tab(!ai)} justify-center ${!ai ? "!text-navy" : ""}`}>
        <span className="md:hidden">Manually</span>
        <span className="max-md:hidden">Create manually</span>
      </Link>
      <Link role="tab" aria-selected={ai} to="/journeys/new?ai=1" replace className={`${tab(ai)} justify-center`}>
        <CompanionIcon size={13} strokeWidth={2.2} />
        <span className="md:hidden">With AI</span>
        <span className="max-md:hidden">With Becoming AI</span>
      </Link>
    </div>
  );
}

function withKeys(draft) {
  return {
    ...draft,
    category: draft.category ?? "",
    goals: draft.goals.map((g) => ({ ...g, key: key(), milestones: g.milestones.map((m) => ({ ...m, key: key() })) })),
    habits: draft.habits.map((h) => ({ ...h, key: key(), chosen: false })),
  };
}

function PillSelect({ label, value, options, onChange }) {
  return (
    <label className="relative inline-flex">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 appearance-none rounded-full bg-navy px-3.5 text-xs font-semibold text-white focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
      >
        {options.map(([v, , short]) => (
          <option key={v} value={v}>
            {short ?? v}
          </option>
        ))}
      </select>
    </label>
  );
}

function GoalBlock({ goal, index, onChange, onRemove }) {
  const setStop = (k, fields) => onChange({ ...goal, milestones: goal.milestones.map((m) => (m.key === k ? { ...m, ...fields } : m)) });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
        <input
          aria-label={`Goal ${index + 1}`}
          value={goal.title}
          maxLength={120}
          onChange={(event) => onChange({ ...goal, title: event.target.value })}
          className={`${FIELD} h-10 min-w-0 flex-1 text-[15px] font-semibold max-md:basis-[calc(100%-44px)]`}
        />
        <label className="flex flex-none items-center gap-1.5 text-xs text-ink-3 max-md:order-last max-md:pl-2">
          By
          <input
            type="date"
            aria-label={`Goal ${index + 1} deadline`}
            value={goal.deadline ?? ""}
            onChange={(event) => onChange({ ...goal, deadline: event.target.value || null })}
            className={`${FIELD} h-9 w-[132px] text-xs`}
          />
        </label>
        <button type="button" aria-label={`Remove goal ${index + 1}`} onClick={onRemove} className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover">
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      {goal.milestones.map((stop, m) => (
        <div key={stop.key} className="flex flex-col gap-1 rounded-[14px] border border-dashed border-ai-border bg-ai-wash px-3 py-2.5 md:ml-4">
          <div className="flex items-center gap-2">
            <Flag size={14} className="flex-none text-ai" aria-hidden="true" />
            <input
              aria-label={`Goal ${index + 1}, milestone ${m + 1}`}
              value={stop.title}
              maxLength={120}
              onChange={(event) => setStop(stop.key, { title: event.target.value })}
              className={`${FIELD} h-9 min-w-0 flex-1 bg-transparent text-sm font-semibold`}
            />
            <button
              type="button"
              aria-label={`Remove milestone ${m + 1}`}
              onClick={() => onChange({ ...goal, milestones: goal.milestones.filter((x) => x.key !== stop.key) })}
              className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="ml-5 flex flex-wrap items-center gap-2 md:flex-nowrap">
            <input
              aria-label={`Milestone ${m + 1} steps`}
              value={stop.steps ?? ""}
              maxLength={200}
              placeholder="Steps (optional)"
              onChange={(event) => setStop(stop.key, { steps: event.target.value })}
              className={`${FIELD} h-8 min-w-0 flex-1 bg-transparent text-[13px] text-ink-2 placeholder:text-ink-3/70 max-md:basis-full`}
            />
            <label className="flex flex-none items-center gap-1.5 text-xs text-ink-3">
              By
              <input
                type="date"
                aria-label={`Milestone ${m + 1} due date`}
                value={stop.due_date ?? ""}
                onChange={(event) => setStop(stop.key, { due_date: event.target.value || null })}
                className={`${FIELD} h-8 w-[132px] bg-transparent text-xs`}
              />
            </label>
          </div>
        </div>
      ))}
      {goal.milestones.length < 6 && (
        <button
          type="button"
          onClick={() => onChange({ ...goal, milestones: [...goal.milestones, { key: key(), title: "", due_date: null, steps: "" }] })}
          className="h-10 rounded-full border border-line bg-white text-[13px] font-semibold text-navy hover:bg-hover md:ml-4"
        >
          + Add milestone
        </button>
      )}
    </div>
  );
}

export default function JourneyDraft() {
  const aiOn = useAIOn();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const ideas = location.state?.ideas ?? [];
  const aspiration = params.get("aspiration") ?? "";
  const [ask, setAsk] = useState({ text: params.get("text") ?? aspiration, time_per_week: "3-5", level: "basics", target: "6" });
  const [draft, setDraft] = useState(null);
  const [using, setUsing] = useState("");
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState({});
  const busy = useRef(false);
  const draftRef = useRef(null);

  useEffect(() => {
    if (draft && !asking) draftRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [draft, asking]);

  async function generate() {
    if (ask.text.trim().length < 3) {
      setProblems({ text: "Tell Becoming AI what you want to become." });
      return;
    }
    setProblems({});
    setAsking(true);
    setError(null);
    try {
      const data = await draftJourney({ ...ask, text: ask.text.trim(), ideas });
      setDraft(withKeys(data.draft));
      setUsing(data.using);
    } catch (err) {
      setError(err);
    } finally {
      setAsking(false);
    }
  }

  const set = (field) => (event) => setDraft((d) => ({ ...d, [field]: event.target.value }));

  async function save() {
    const found = {};
    if (draft.title.trim().length < 3) found.title = "Give your journey a title of at least 3 characters.";
    if (!draft.category) found.category = "Choose a category.";
    if (draft.target_date && draft.start_date && draft.target_date < draft.start_date) found.target = "The target date can't be before the start date.";
    setProblems(found);
    if (Object.keys(found).length || busy.current) return;
    busy.current = true;
    setSaving(true);
    const learning = draft.learning.filter((l) => l.trim());
    let description = draft.description.trim();
    if (learning.length) description += `${description ? "\n\n" : ""}Learning ideas:\n${learning.map((l) => `- ${l}`).join("\n")}`;
    try {
      const journey = await createJourney({
        title: draft.title.trim(),
        category: draft.category,
        description: description.slice(0, 1000) || null,
        status: "active",
        scene: "sunrise",
        aspiration: aspiration.slice(0, 80) || null,
        start_date: draft.start_date || null,
        target_date: draft.target_date || null,
        visibility: "private",
        goals: draft.goals
          .filter((g) => g.title.trim().length >= 2)
          .map((g) => ({
            title: g.title.trim(),
            deadline: g.deadline || null,
            milestones: g.milestones
              .filter((m) => m.title.trim().length >= 2)
              .map((m) => ({ title: m.title.trim(), due_date: m.due_date || null, description: m.steps?.trim().slice(0, 280) || null })),
          })),
        habit_ids: [],
      });
      for (const habit of draft.habits.filter((h) => h.chosen)) {
        await createHabit(habitBody(habit, { journey_id: journey.id, category: draft.category })).catch(() => {});
      }
      toast.show("Journey created. The path is yours.");
      navigate(`/journeys/${journey.id}`, { replace: true });
    } catch (err) {
      setProblems({ form: err.message });
      busy.current = false;
      setSaving(false);
    }
  }

  const askCard = (
    <section aria-label="Describe your journey" className={CARD}>
      <Textarea
        id="draft-text"
        label="What do you want to become?"
        rows={2}
        maxLength={1000}
        value={ask.text}
        error={problems.text}
        placeholder="e.g. A frontend developer who builds products people in Lagos use"
        onChange={(event) => setAsk((a) => ({ ...a, text: event.target.value }))}
      />
      {ideas.length > 0 && <p className="-mt-1.5 mb-0 text-xs text-ink-3">Including from your vision board: {ideas.join(" · ")}</p>}
      <div className="hidden grid-cols-3 gap-3 md:grid">
        {[
          ["time_per_week", "Time per week", TIME],
          ["level", "Where you are now", LEVEL],
          ["target", "Target", TARGET],
        ].map(([field, label, options]) => (
          <Select key={field} id={`draft-${field}`} label={label} value={ask[field]} onChange={(event) => setAsk((a) => ({ ...a, [field]: event.target.value }))}>
            {options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 md:hidden">
        <PillSelect label="Time per week" value={ask.time_per_week} options={TIME} onChange={(v) => setAsk((a) => ({ ...a, time_per_week: v }))} />
        <PillSelect label="Where you are now" value={ask.level} options={LEVEL.map(([v, t]) => [v, t, t])} onChange={(v) => setAsk((a) => ({ ...a, level: v }))} />
        <PillSelect label="Target" value={ask.target} options={TARGET} onChange={(v) => setAsk((a) => ({ ...a, target: v }))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-xs text-ink-3">{using ? `Also using: ${using}` : "Uses only what you've allowed in AI settings."}</p>
        <Button onClick={generate} disabled={asking || aiOn !== true} className={draft ? "!border-ai-border !bg-ai-tint !text-ai" : ""} variant={draft ? "secondary" : "primary"} size="sm">
          <CompanionIcon size={14} strokeWidth={2} />
          {draft ? "Regenerate" : "Draft my journey"}
        </Button>
      </div>
      {asking && <Thinking label="Drafting your journey… this can take up to half a minute." />}
      <AssistProblem error={error} onRetry={generate} />
    </section>
  );

  const draftCard = draft && (
    <section ref={draftRef} aria-label="Suggested journey" className={`${CARD} scroll-mt-4 md:!border-ai-border`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AIBadge>Suggested journey</AIBadge>
        <span className="text-xs text-ink-2 max-md:hidden">Edit anything. Nothing is saved until you confirm.</span>
      </div>
      <Input id="draft-title" label="Journey title" value={draft.title} onChange={set("title")} maxLength={120} error={problems.title} />
      <Textarea id="draft-description" label="Description" rows={2} value={draft.description} onChange={set("description")} maxLength={600} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Select id="draft-category" label="Category" value={draft.category} onChange={set("category")} error={problems.category}>
          <option value="">Choose a category</option>
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </Select>
        <Input id="draft-start" label="Start" type="date" value={draft.start_date ?? ""} onChange={set("start_date")} />
        <Input id="draft-target" label="Target" type="date" value={draft.target_date ?? ""} min={draft.start_date || undefined} onChange={set("target_date")} error={problems.target} />
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 text-sm font-semibold text-navy">Goals and milestones</h2>
        <span className="text-xs text-ink-2 max-md:hidden">Progress = milestones completed</span>
      </div>
      {draft.goals.map((goal, index) => (
        <GoalBlock
          key={goal.key}
          goal={goal}
          index={index}
          onChange={(next) => setDraft((d) => ({ ...d, goals: d.goals.map((g) => (g.key === goal.key ? next : g)) }))}
          onRemove={() => setDraft((d) => ({ ...d, goals: d.goals.filter((g) => g.key !== goal.key) }))}
        />
      ))}
      {draft.goals.length < 6 && (
        <button
          type="button"
          onClick={() => setDraft((d) => ({ ...d, goals: [...d.goals, { key: key(), title: "", deadline: null, milestones: [] }] }))}
          className="h-10 rounded-2xl border border-dashed border-[#E3D5C7] bg-white text-meta font-semibold text-navy hover:bg-hover"
        >
          + Add goal
        </button>
      )}

      {draft.habits.length > 0 && (
        <>
          <h2 className="m-0 text-sm font-semibold text-navy">Suggested habits</h2>
          <div className="flex flex-col gap-2">
            {draft.habits.map((habit) => (
              <div key={habit.key} className="flex items-center justify-between gap-3 rounded-[14px] border border-dashed border-ai-border bg-ai-wash px-3">
                <Checkbox checked={habit.chosen} onChange={(event) => setDraft((d) => ({ ...d, habits: d.habits.map((h) => (h.key === habit.key ? { ...h, chosen: event.target.checked } : h)) }))}>
                  {habit.title}
                </Checkbox>
                <span className="flex-none text-xs text-ink-2">{habit.label}</span>
              </div>
            ))}
          </div>
          <p className="-mt-1.5 mb-0 text-xs text-ink-3">Ticked habits are added to this journey.</p>
        </>
      )}

      {draft.learning.length > 0 && (
        <>
          <h2 className="m-0 text-sm font-semibold text-navy">Learning activities</h2>
          <ul className="m-0 flex flex-col gap-1 pl-[18px] text-sm text-ink">
            {draft.learning.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="-mt-1.5 mb-0 text-xs text-ink-3">Saved in the journey&rsquo;s description.</p>
        </>
      )}
      <p className="m-0 text-[11px] text-ink-3">{DISCLAIMER}</p>
      {problems.form && (
        <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
          {problems.form}
        </p>
      )}
      <div className="hidden items-center justify-end gap-2 border-t border-divider pt-4 md:flex">
        <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
          Discard
        </Button>
        <Button variant="secondary" size="sm" onClick={generate} disabled={asking || saving} className="!border-ai-border !bg-ai-tint !text-ai">
          <CompanionIcon size={14} strokeWidth={2} />
          Regenerate
        </Button>
        <Button size="sm" onClick={save} disabled={saving || asking}>
          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
          {saving ? "Saving…" : "Save journey"}
        </Button>
      </div>
    </section>
  );

  return (
    <>
      <PhoneBackBar title="New journey" fallback="/journeys" />
      <div className="mx-auto flex max-w-[880px] flex-col gap-3 pb-28 md:px-6 md:pb-14 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/journeys" className="text-ink-3">
            Journeys
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            New journey
          </span>
        </nav>
        <div className="flex flex-col gap-3 px-4 pt-3 md:flex-row md:items-end md:justify-between md:px-0 md:py-1 md:pt-0">
          <div className="hidden md:block">
            <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">New journey</h1>
            <p className="m-0 mt-1 text-sm text-ink-2">Describe it in your own words and Becoming AI will draft a plan you can edit.</p>
          </div>
          <ModeSwitch ai />
        </div>
        {aiOn === false ? (
          <div className="px-4 md:px-0">
            <TurnOnNote what="journey drafts" />
          </div>
        ) : (
          <>
            {askCard}
            {draftCard}
          </>
        )}
      </div>
      {draft && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-line bg-white px-4 py-3 md:hidden">
          <Button variant="secondary" onClick={generate} disabled={asking || saving} className="flex-1 !border-ai-border !bg-ai-tint !text-ai">
            <CompanionIcon size={14} strokeWidth={2} />
            Regenerate
          </Button>
          <Button onClick={save} disabled={saving || asking} className="flex-1">
            <Check size={15} strokeWidth={2.2} aria-hidden="true" />
            {saving ? "Saving…" : "Save journey"}
          </Button>
        </div>
      )}
    </>
  );
}
