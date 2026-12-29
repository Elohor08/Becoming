import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Plus, Sparkles, Target, X } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, EmptyState, LoadError, Skeleton, Switch, useToast } from "../../components/ui";
import JourneyLandscape from "../journeys/JourneyLandscape";
import { getPlanSetup, savePlan, savePlanDraft } from "./planService";
import { CARD, DAY_LETTERS, Dot, MilestoneChip, PlanHero, QUARTERS, QuarterTabs, Stepper, VisionChips, ink } from "./planParts";

const DAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
let counter = 0;
const newKey = () => `new-${++counter}`;

function daysLabel(days) {
  if (days.length === 7) return "Every day";
  if (days.length === 1) return DAY_NAMES[days[0]];
  if (days.length === 0) return "Pick days";
  return `${days.length} days a week`;
}

/** Starting state: what was saved, a draft, or the suggestions. */
function initial(data) {
  const draft = data.draft;
  const focus = draft?.focus_ids?.length ? draft.focus_ids : data.focus_ids;
  const drafted = new Map((draft?.placements ?? []).filter((p) => p.id).map((p) => [p.id, p.quarter]));
  const items = [];
  for (const j of data.journeys) {
    for (const m of j.milestones) {
      let quarter = m.quarter;
      let suggested = false;
      if (drafted.size) quarter = drafted.get(m.id) ?? null;
      else if (!quarter && m.suggested) {
        quarter = m.suggested;
        suggested = true;
      }
      items.push({ key: m.id, id: m.id, journey_id: j.id, title: m.title, quarter, suggested, done: m.done });
    }
  }
  for (const p of draft?.placements ?? []) {
    if (!p.id && p.title) items.push({ key: newKey(), journey_id: p.journey_id, title: p.title, quarter: p.quarter, suggested: false, done: false });
  }
  const drafts = new Map((draft?.actions ?? []).filter((a) => a.id).map((a) => [a.id, a.days]));
  const actions = data.habits.map((h) => ({
    key: h.id,
    id: h.id,
    journey_id: h.journey_id,
    title: h.title,
    schedule: h.schedule,
    days: drafts.get(h.id) ?? (h.frequency === "days" ? h.days : h.frequency === "daily" ? [0, 1, 2, 3, 4, 5, 6] : []),
    original: h,
  }));
  for (const a of draft?.actions ?? []) if (!a.id) actions.push({ key: newKey(), journey_id: a.journey_id, title: a.title ?? "", days: a.days });
  return {
    step: draft?.step ?? 1,
    focus: focus.filter((id) => data.journeys.some((j) => j.id === id)),
    items,
    actions,
    monthly: draft?.monthly_checkin ?? data.monthly_checkin,
    weekly: draft?.weekly_question ?? data.weekly_question,
  };
}

export default function PlanSetupPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const top = useRef(null);

  function load() {
    setError(null);
    getPlanSetup()
      .then((d) => {
        setData(d);
        const start = initial(d);
        setState(start);
        if (!params.get("step") && start.step > 1) setParams({ step: String(start.step) }, { replace: true });
      })
      .catch(setError);
  }
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const step = Math.min(3, Math.max(1, Number(params.get("step")) || 1));
  const journeys = useMemo(() => new Map((data?.journeys ?? []).map((j) => [j.id, j])), [data]);

  if (error) return <LoadError what="your plan" onRetry={load} />;
  if (!data || !state) return <Skeleton className="m-4 h-[420px] md:mx-auto md:mt-6 md:max-w-content" rounded="rounded-card" />;
  if (!data.journeys.length)
    return (
      <div className="mx-auto max-w-content p-4 md:p-8">
        <EmptyState title={`Start a journey to plan your ${data.year}`} action={<Button to="/journeys/new">Start a journey</Button>}>
          Your year plan is made from your journeys: pick the ones to focus on, then give their milestones a quarter.
        </EmptyState>
      </div>
    );

  // Changes, or a function of the current state (for quick taps in a row).
  const set = (changes) => setState((s) => ({ ...s, ...(typeof changes === "function" ? changes(s) : changes) }));
  const focusJourneys = state.focus.map((id) => journeys.get(id)).filter(Boolean);
  const later = data.journeys.filter((j) => !state.focus.includes(j.id));

  function payload() {
    const inFocus = (x) => state.focus.includes(x.journey_id);
    return {
      focus_ids: state.focus,
      placements: state.items
        .filter((i) => inFocus(i) && !i.suggested)
        .filter((i) => i.id || (i.title && i.quarter))
        .map((i) => ({ id: i.id ?? null, journey_id: i.journey_id, title: i.id ? null : i.title, quarter: i.quarter ?? null })),
      actions: state.actions
        .filter((a) => inFocus(a) && (a.id || a.title.trim()))
        .map((a) => ({ id: a.id ?? null, journey_id: a.journey_id, title: a.id ? null : a.title.trim(), days: a.days })),
      monthly_checkin: state.monthly,
      weekly_question: state.weekly,
    };
  }

  function go(next) {
    savePlanDraft({ ...payload(), step: next }).catch(() => {});
    setParams({ step: String(next) });
    top.current?.scrollIntoView();
    window.scrollTo(0, 0);
  }

  async function later_() {
    setBusy(true);
    try {
      await savePlanDraft({ ...payload(), step });
      toast.show("Saved. Pick up where you left off from Journeys.");
      navigate("/journeys");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const unnamed = state.actions.find((a) => !a.id && state.focus.includes(a.journey_id) && a.title.trim() && !a.days.length);
    if (unnamed) {
      toast.show(`Pick at least one day for “${unnamed.title.trim()}”.`, { tone: "error" });
      return;
    }
    setBusy(true);
    try {
      await savePlan(payload());
      toast.show(`Your ${data.year} plan is saved.`);
      navigate("/plan");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const back = () => (step === 1 ? navigate(-1) : go(step - 1));
  const canNext = state.focus.length > 0;

  return (
    <div ref={top} className="mx-auto flex max-w-content flex-col pb-24 md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <PhoneBackBar title={`Plan your ${data.year}`} fallback="/journeys" />
      <div className="flex flex-col gap-4 px-4 pt-4 md:gap-6 md:p-0">
        {step === 1 ? (
          <PlanHero className="hidden rounded-card md:block">
            <div className="flex min-h-[230px] flex-col justify-center gap-3 px-9 py-8">
              <span className="text-sm font-bold text-[#F2A93B]">Plan your {data.year} · about 20 minutes</span>
              <h1 className="m-0 max-w-[560px] font-display text-[44px] font-extrabold leading-[1.05] tracking-[-0.03em] text-cream">What will you focus on in {data.year}?</h1>
              <p className="m-0 text-[17px] text-[#E9E2DA]">Pick 2 or 3 journeys. Everything else can wait without being forgotten.</p>
            </div>
          </PlanHero>
        ) : (
          <header className="hidden flex-col gap-2 md:flex">
            <span className="text-sm font-semibold text-coral">Plan your {data.year}</span>
            <h1 className="m-0 font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] text-navy">{step === 2 ? "Map your quarters" : "Plan your weeks"}</h1>
            <p className="m-0 text-[15px] text-ink-2">
              {step === 2
                ? "Break each journey into a milestone for every quarter. Big goals feel possible when you can see the next 90 days."
                : "What will you do every week to reach this quarter's milestones? Small and steady beats big and rare."}
            </p>
          </header>
        )}
        <header className="flex flex-col gap-1.5 md:hidden">
          <span className="text-xs font-semibold text-ink-2">Step {step} of 3</span>
          <h1 className="m-0 font-display text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-navy">
            {step === 1 ? `What will you focus on in ${data.year}?` : step === 2 ? "Map your quarters" : "Plan your weeks"}
          </h1>
          {step === 1 && <p className="m-0 text-sm text-ink-2">Pick 2 or 3 journeys.</p>}
        </header>
        <Stepper step={step} />

        {step === 1 && <FocusStep data={data} state={state} set={set} later={later} />}
        {step === 2 && <QuartersStep data={data} journeys={focusJourneys} state={state} set={set} />}
        {step === 3 && <WeeksStep data={data} journeys={focusJourneys} state={state} set={set} later={later} onSave={save} busy={busy} />}

        {/* Desktop footer */}
        <div className="hidden items-center justify-between md:flex">
          {step === 1 ? (
            <button type="button" onClick={later_} disabled={busy} className="text-sm font-semibold text-navy hover:underline">
              Save and finish later
            </button>
          ) : (
            <Button variant="secondary" size="lg" onClick={back} className="!border-2 !border-navy">
              Back
            </Button>
          )}
          {step < 3 && (
            <Button variant="accent" size="lg" onClick={() => go(step + 1)} disabled={!canNext}>
              {step === 1 ? "Next: map your quarters" : "Next: plan your weeks"}
            </Button>
          )}
        </div>
      </div>

      {/* Phone footer */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2.5 border-t border-line bg-cream px-4 py-3 md:hidden">
        <Button variant="secondary" size="lg" onClick={back} className="!border-2 !border-navy">
          Back
        </Button>
        {step < 3 ? (
          <Button variant="accent" size="lg" className="flex-1" onClick={() => go(step + 1)} disabled={!canNext}>
            Next
          </Button>
        ) : (
          <Button variant="accent" size="lg" className="flex-1" onClick={save} disabled={busy}>
            Save my plan
          </Button>
        )}
      </div>
    </div>
  );
}

// --- 1. Choose your focus ------------------------------------------------------

function focusNote(chosen, later) {
  const n = chosen.length;
  if (n === 0) return { title: "Pick the journeys that matter most this year.", body: "Two or three is the sweet spot. The rest wait in “Later this year”." };
  const wait = later.length
    ? ` ${later.length === 1 ? later[0].title : `${later.length} other journeys`} can wait in “Later this year” and you can bring ${later.length === 1 ? "it" : "them"} in after any monthly check-in.`
    : "";
  if (n === 1) return { title: "One focus is fine.", body: `Most people make more progress with 2 or 3 focus journeys than with 5, but one done well beats five half-done.${wait}` };
  if (n <= 3) return { title: `You've chosen ${n}. That's the sweet spot.`, body: `Most people make more progress with 2 or 3 focus journeys than with 5.${wait}` };
  return { title: `You've chosen ${n}. That's a lot to carry.`, body: `You can keep them all. If the weeks start to feel crowded, move one to “Later this year” at a monthly check-in.${wait}` };
}

function FocusStep({ data, state, set, later }) {
  const toggle = (id) => set({ focus: state.focus.includes(id) ? state.focus.filter((f) => f !== id) : [...state.focus, id] });
  const chosen = state.focus;
  const note = focusNote(chosen, later);
  return (
    <>
      <div className="hidden md:block">
        <VisionChips year={data.year} vision={data.vision} />
      </div>
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-3 md:gap-4">
        {data.journeys.map((j) => {
          const on = chosen.includes(j.id);
          const line = j.vision ? `From your vision: ${j.vision}` : null;
          return (
            <li key={j.id}>
              <label
                className={`relative flex cursor-pointer items-center gap-3.5 overflow-hidden rounded-[20px] bg-white p-3.5 shadow-[0_10px_30px_rgba(20,33,61,.06)] md:h-full md:flex-col md:items-stretch md:gap-0 md:p-0 ${
                  on ? "outline outline-[3px] outline-navy" : ""
                }`}
              >
                <span className="block h-14 w-14 flex-none overflow-hidden rounded-[12px] md:h-[120px] md:w-full md:rounded-none">
                  <JourneyLandscape coverId={j.cover_id} variant={j.scene} path className="h-full" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 md:px-4 md:pb-5 md:pt-4">
                  <span className="text-[15px] font-semibold text-navy md:font-display md:text-lg md:font-bold">{j.title}</span>
                  <span className="text-xs text-ink-2 md:hidden">{on ? "Focus" : "Later this year"}</span>
                  {line && <span className="hidden text-[13px] text-ink-2 md:block">{line}</span>}
                </span>
                <input type="checkbox" checked={on} onChange={() => toggle(j.id)} className="h-5 w-5 flex-none accent-navy md:absolute md:right-3 md:top-3" aria-label={`Focus on ${j.title}`} />
              </label>
            </li>
          );
        })}
        <li className="hidden md:block">
          <Link
            to="/journeys/new"
            className="flex h-full min-h-[230px] flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-line text-[15px] font-semibold text-navy no-underline hover:bg-white/60 hover:no-underline"
          >
            <Plus size={20} strokeWidth={1.8} aria-hidden="true" />
            Start a new journey
          </Link>
        </li>
      </ul>
      <div className="flex gap-3 rounded-[16px] border border-dashed border-[#E3B9A8] bg-white/50 p-4" role="status">
        <Target size={18} strokeWidth={1.8} className="mt-0.5 flex-none text-coral" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-semibold text-navy">{note.title}</span>
          <span className="text-sm text-ink-2">{note.body}</span>
        </div>
      </div>
    </>
  );
}

// --- 2. Map your quarters ------------------------------------------------------

function QuartersStep({ data, journeys, state, set }) {
  const [tab, setTab] = useState(data.start_quarter);
  const [moving, setMoving] = useState(null);
  const [adding, setAdding] = useState(null); // {journey_id, quarter}
  const [dragKey, setDragKey] = useState(null);
  const focusIds = new Set(journeys.map((j) => j.id));
  const pending = state.items.filter((i) => i.suggested && focusIds.has(i.journey_id));

  const update = (key, changes) => set((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...changes } : i)) }));
  const move = (key, quarter) => update(key, { quarter, suggested: false });
  const remove = (key) => set({ items: state.items.filter((i) => i.key !== key) });
  const add = (journey_id, quarter, title) => set({ items: [...state.items, { key: newKey(), journey_id, title, quarter, suggested: false, done: false }] });

  const cell = (j, q) => state.items.filter((i) => i.journey_id === j.id && i.quarter === q);
  const chip = (i, j) => (
    <MilestoneChip
      key={i.key}
      as="button"
      type="button"
      title={i.title}
      scene={j.scene}
      look={i.done ? "done" : i.suggested ? "suggested" : "plain"}
      draggable={!i.done}
      onDragStart={() => setDragKey(i.key)}
      onDragEnd={() => setDragKey(null)}
      onClick={() => !i.done && setMoving(i)}
      aria-label={i.done ? `${i.title}, reached` : `${i.title}${i.suggested ? ", suggested" : ""}. Move to another quarter`}
    />
  );

  return (
    <>
      {pending.length > 0 && (
        <section className="flex flex-col gap-3 rounded-[20px] border border-[#D9CCF2] bg-[#F1ECFB] p-4 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:px-6 md:py-5">
          <p className="m-0 flex-1 text-sm text-navy md:basis-[600px]">
            <span className="mr-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#4E3A91]">
              <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
              Suggested
            </span>
            I placed milestones with a date in the quarter they're due, and spread the others one a quarter in the order of your path. Dashed ones are suggestions.
          </p>
          <div className="flex gap-2 md:basis-full">
            <Button size="md" onClick={() => set({ items: state.items.map((i) => (i.suggested ? { ...i, suggested: false } : i)) })}>
              Keep suggestions
            </Button>
            <Button size="md" variant="secondary" onClick={() => set({ items: state.items.map((i) => (i.suggested ? { ...i, suggested: false, quarter: null } : i)) })}>
              Clear them
            </Button>
          </div>
        </section>
      )}

      {/* Desktop grid */}
      <section className={`hidden p-5 md:block ${CARD}`} aria-label="Milestones by quarter">
        <div className="grid grid-cols-[210px_repeat(4,minmax(0,1fr))] gap-x-2.5">
          <span />
          {QUARTERS.map(({ q, label }) => (
            <span key={q} className="pb-3 text-center text-[13px] font-semibold text-navy">
              {label}
            </span>
          ))}
          {journeys.map((j) => (
            <div key={j.id} className="contents">
              <span className="flex items-center gap-2.5 border-t border-divider py-3 pr-2 text-sm font-semibold text-navy">
                <Dot scene={j.scene} />
                {j.title}
              </span>
              {QUARTERS.map(({ q }) => (
                <div
                  key={q}
                  onDragOver={(e) => dragKey && e.preventDefault()}
                  onDrop={() => dragKey && move(dragKey, q)}
                  className={`group flex min-h-[64px] flex-col gap-1.5 border-t border-divider py-3 ${dragKey ? "rounded-[12px] bg-cream/60" : ""}`}
                >
                  {cell(j, q).map((i) => chip(i, j))}
                  {adding?.journey_id === j.id && adding.quarter === q ? (
                    <AddInline onAdd={(title) => add(j.id, q, title)} onClose={() => setAdding(null)} />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAdding({ journey_id: j.id, quarter: q })}
                      className="flex h-7 items-center justify-center rounded-[10px] text-ink-3 opacity-0 hover:bg-cream hover:text-navy focus:opacity-100 group-hover:opacity-100"
                      aria-label={`Add a milestone to ${j.title} in Q${q}`}
                    >
                      <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* Phone: one quarter at a time */}
      <div className="flex flex-col gap-3 md:hidden">
        <QuarterTabs value={tab} onChange={setTab} />
        {journeys.map((j) => (
          <section key={j.id} className={`flex flex-col gap-2.5 p-4 ${CARD}`}>
            <h2 className="m-0 flex items-center gap-2.5 text-sm font-semibold text-navy">
              <Dot scene={j.scene} />
              {j.title}
            </h2>
            {cell(j, tab).map((i) => chip(i, j))}
            {adding?.journey_id === j.id && adding.quarter === tab ? (
              <AddInline onAdd={(title) => add(j.id, tab, title)} onClose={() => setAdding(null)} />
            ) : (
              <button type="button" onClick={() => setAdding({ journey_id: j.id, quarter: tab })} className="self-start text-[13px] font-semibold text-coral">
                + Add a milestone
              </button>
            )}
          </section>
        ))}
      </div>

      <Unplaced journeys={journeys} items={state.items} onPick={setMoving} />
      <p className="m-0 hidden text-[13px] text-ink-2 md:block">
        Drag a milestone to move it between quarters, or click it. Add one with + in any cell. One or two milestones per quarter per journey is plenty.
      </p>

      <Dialog open={Boolean(moving)} onClose={() => setMoving(null)} title="Which quarter?" description={moving?.title}>
        <div className="flex flex-col gap-2">
          {QUARTERS.map(({ q, label }) => (
            <Button
              key={q}
              variant={moving?.quarter === q && !moving?.suggested ? "primary" : "secondary"}
              onClick={() => {
                move(moving.key, q);
                setMoving(null);
              }}
            >
              {label}
            </Button>
          ))}
          <Button
            variant="ghost"
            onClick={() => {
              if (moving.id) move(moving.key, null);
              else remove(moving.key);
              setMoving(null);
            }}
          >
            {moving?.id ? "Not this year" : "Remove it"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function Unplaced({ journeys, items, onPick }) {
  const rows = journeys
    .map((j) => ({ j, left: items.filter((i) => i.journey_id === j.id && !i.quarter && !i.done) }))
    .filter((r) => r.left.length);
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2.5" aria-label="Not placed yet">
      <h2 className="m-0 text-[13px] font-semibold text-ink-2">Not in a quarter yet</h2>
      {rows.map(({ j, left }) => (
        <div key={j.id} className="flex flex-wrap items-center gap-2">
          <Dot scene={j.scene} />
          {left.map((i) => (
            <MilestoneChip key={i.key} as="button" type="button" title={i.title} scene={j.scene} className="!w-auto" onClick={() => onPick(i)} aria-label={`Place ${i.title} in a quarter`} />
          ))}
        </div>
      ))}
    </section>
  );
}

function AddInline({ onAdd, onClose }) {
  const [value, setValue] = useState("");
  function submit(e) {
    e.preventDefault();
    if (value.trim().length >= 2) onAdd(value.trim());
    onClose();
  }
  return (
    <form onSubmit={submit} className="flex gap-1.5">
      <input
        autoFocus
        value={value}
        maxLength={120}
        onChange={(e) => setValue(e.target.value)}
        onBlur={submit}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        placeholder="New milestone"
        aria-label="New milestone"
        className="h-9 min-w-0 flex-1 rounded-[10px] border border-field bg-white px-2.5 text-[13px] text-navy"
      />
    </form>
  );
}

// --- 3. Plan your weeks --------------------------------------------------------

function minutesOf(title) {
  const hours = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(title);
  if (hours) return Number(hours[1]) * 60;
  const mins = /(\d+)\s*(?:m|min|mins|minutes)\b/i.exec(title);
  return mins ? Number(mins[1]) : null;
}

function glance(actions) {
  let total = 0;
  let guessed = false;
  const perDay = [0, 0, 0, 0, 0, 0, 0];
  for (const a of actions) {
    const sessions = a.days.length || a.original?.times_per_week || 0;
    const each = minutesOf(a.title);
    if (each == null && sessions) guessed = true;
    total += sessions * (each ?? 30);
    a.days.forEach((d) => (perDay[d] += 1));
  }
  const hours = total / 60;
  const head = !total ? "Nothing planned yet" : hours < 1 ? `About ${Math.max(5, Math.round(total / 5) * 5)} minutes a week` : `About ${Math.round(hours * 2) / 2} ${hours < 1.25 ? "hour" : "hours"} a week`;
  const free = perDay.map((n, i) => (n ? null : DAY_NAMES[i])).filter(Boolean);
  const busiest = perDay.indexOf(Math.max(...perDay));
  const reminders = actions.map((a) => a.original?.reminder).filter(Boolean);
  const mornings = reminders.filter((r) => r < "12:00").length;
  const parts = [];
  if (reminders.length) parts.push(mornings >= reminders.length / 2 ? "Mostly mornings." : "Mostly afternoons and evenings.");
  if (total) parts.push(`${DAY_NAMES[busiest].slice(0, -1)} is your busiest day.`);
  if (free.length === 1) parts.push(`${free[0]} stay free.`);
  else if (free.length > 1) parts.push(`${free.slice(0, -1).join(", ")} and ${free.at(-1)} stay free.`);
  else if (total) parts.push("Every day has something, so keep the actions small.");
  if (guessed) parts.push("Actions without a time in their name count as 30 minutes.");
  return { head, body: parts.join(" ") };
}

function saveSummary(data, state, later) {
  const inFocus = (x) => state.focus.includes(x.journey_id);
  const newHabits = state.actions.filter((a) => !a.id && inFocus(a) && a.title.trim() && a.days.length).length;
  const saved = new Map(data.journeys.flatMap((j) => j.milestones.map((m) => [m.id, m.quarter])));
  const dated = state.items.filter((i) => inFocus(i) && !i.suggested && !i.done && i.quarter && (!i.id || saved.get(i.id) !== i.quarter)).length;
  const parts = [];
  if (newHabits) parts.push(`${newHabits} new ${newHabits === 1 ? "habit is" : "habits are"} added to your tracker`);
  if (dated) parts.push(`${dated} ${dated === 1 ? "milestone gets a quarter date" : "milestones get quarter dates"}`);
  if (later.length) parts.push(`${later.length === 1 ? later[0].title : `${later.length} journeys`} ${later.length === 1 ? "moves" : "move"} to “Later this year”`);
  if (!parts.length) return "Your focus journeys are saved as your plan. Nothing else changes.";
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `${text[0].toUpperCase()}${text.slice(1)}. Nothing else changes.`;
}

function WeeksStep({ data, journeys, state, set, later, onSave, busy }) {
  const update = (key, changes) => set((s) => ({ actions: s.actions.map((a) => (a.key === key ? { ...a, ...changes } : a)) }));
  const toggleDay = (a, d) =>
    set((s) => ({
      actions: s.actions.map((x) => (x.key === a.key ? { ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort() } : x)),
    }));
  const focusActions = state.actions.filter((a) => state.focus.includes(a.journey_id));
  const g = glance(focusActions);
  const q = data.start_quarter;

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_418px] md:items-start md:gap-5">
      <div className="flex flex-col gap-3.5 md:gap-4">
        {journeys.map((j) => {
          const milestone = state.items.find((i) => i.journey_id === j.id && i.quarter === q && !i.done);
          const rows = state.actions.filter((a) => a.journey_id === j.id);
          return (
            <section key={j.id} className={`flex flex-col p-4 md:p-5 ${CARD}`} aria-label={j.title}>
              <div className="flex flex-col gap-1 border-b border-divider pb-3 md:flex-row md:items-center md:justify-between md:gap-3">
                <h2 className="m-0 flex items-center gap-2.5 font-display text-xl font-bold tracking-[-0.02em] text-navy">
                  <Dot scene={j.scene} />
                  {j.title}
                </h2>
                {milestone && (
                  <span className="text-[13px] text-ink-2">
                    Q{q} milestone: <b className="font-semibold text-navy">{milestone.title}</b>
                  </span>
                )}
              </div>
              {rows.map((a) => (
                <div key={a.key} className="flex flex-col gap-2.5 border-b border-divider py-3.5 md:flex-row md:items-center md:justify-between">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    {a.id ? (
                      <span className="text-[15px] font-semibold text-navy">{a.title}</span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <input
                          value={a.title}
                          maxLength={80}
                          autoFocus={!a.title}
                          onChange={(e) => update(a.key, { title: e.target.value })}
                          placeholder="e.g. Build something"
                          aria-label="Weekly action"
                          className="h-9 min-w-0 flex-1 rounded-[10px] border border-field bg-white px-2.5 text-sm font-semibold text-navy"
                        />
                        <button type="button" onClick={() => set({ actions: state.actions.filter((x) => x.key !== a.key) })} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-2 hover:bg-cream" aria-label="Remove this action">
                          <X size={16} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </span>
                    )}
                    <span className="text-xs text-ink-2">{a.id ? `Already a habit · ${sameDays(a) ? a.schedule : daysLabel(a.days)}` : `New habit · ${daysLabel(a.days)}`}</span>
                  </div>
                  <div className="flex gap-1.5" role="group" aria-label={`Days for ${a.title || "this action"}`}>
                    {DAY_LETTERS.map((letter, d) => {
                      const on = a.days.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          aria-label={DAY_NAMES[d].slice(0, -1)}
                          onClick={() => toggleDay(a, d)}
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${on ? "text-white" : "bg-[#F4EBE1] text-ink-2"}`}
                          style={on ? { background: ink(j.scene) } : undefined}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => set({ actions: [...state.actions, { key: newKey(), journey_id: j.id, title: "", days: [] }] })}
                className="mt-3 self-start text-[13px] font-semibold text-coral"
              >
                + Add a weekly action
              </button>
            </section>
          );
        })}
      </div>

      <aside className="flex flex-col gap-4 md:gap-5">
        <section className="flex flex-col gap-2 rounded-card bg-navy p-5">
          <span className="text-xs font-bold uppercase tracking-[0.06em] text-[#F2A93B]">Your week at a glance</span>
          <h2 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-cream">{g.head}</h2>
          {g.body && <p className="m-0 text-sm text-[#E9E2DA]">{g.body}</p>}
        </section>
        <section className={`hidden flex-col gap-1 p-5 md:flex ${CARD}`}>
          <h2 className="m-0 mb-1 font-display text-xl font-bold tracking-[-0.02em] text-navy">Review and adjust</h2>
          <Switch label="Monthly check-in" description="First Saturday of each month · 15 minutes" checked={state.monthly} onChange={(on) => set({ monthly: on })} />
          <Switch label="Weekly plan question" description="Added to your Sunday reflection" checked={state.weekly} onChange={(on) => set({ weekly: on })} />
        </section>
        <section className={`hidden flex-col gap-3 p-5 md:flex ${CARD}`}>
          <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">When you save</h2>
          <p className="m-0 text-sm text-ink-2">{saveSummary(data, state, later)}</p>
          <Button variant="accent" size="lg" onClick={onSave} disabled={busy}>
            <Check size={16} strokeWidth={2.2} aria-hidden="true" />
            Save my {data.year} plan
          </Button>
        </section>
      </aside>
    </div>
  );
}

function sameDays(a) {
  const h = a.original;
  if (!h) return false;
  const before = h.frequency === "days" ? h.days : h.frequency === "daily" ? [0, 1, 2, 3, 4, 5, 6] : [];
  return before.length === a.days.length && before.every((d) => a.days.includes(d));
}
