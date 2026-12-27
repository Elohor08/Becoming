import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Check, ChevronRight, CircleCheck, Flag, NotebookPen, Plus } from "lucide-react";
import { Button, useToast } from "../../components/ui";
import { dayDate, longDate } from "../../lib/dates";
import { categoryColour } from "../habits/habitLook";
import AddDialog from "./AddDialog";
import { getReview, saveReviewStep, writeReview } from "./aiService";
import { AIBadge, CARD } from "./parts";

/**
 * Growth Insights pieces (AIInsights.html, AIInsightsMonthly.html and their
 * phone versions). Every number here comes from the app's own counting; only
 * the summary, the gentle note, the steps and the questions are written by
 * Becoming AI.
 */

/**
 * Load a review, and write it if it hasn't been written yet (that counts as
 * one message; opening it again is free).
 */
export function useReview(kind, start, { onUsed } = {}) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState(null);
  const asked = useRef("");

  const write = useCallback(
    async (refresh = false) => {
      setWriting(true);
      setWriteError(null);
      try {
        const written = await writeReview(kind, { start: start || null, refresh });
        setData(written);
        onUsed?.();
      } catch (err) {
        setWriteError(err);
      } finally {
        setWriting(false);
      }
    },
    [kind, start, onUsed]
  );

  const load = useCallback(() => {
    setLoadError(null);
    setWriteError(null);
    setData(null);
    return getReview(kind, start)
      .then((found) => {
        setData(found);
        const key = `${kind}:${found.start}`;
        if (found.state === "write" && asked.current !== key) {
          asked.current = key;
          write();
        }
      })
      .catch(setLoadError);
  }, [kind, start, write]);

  useEffect(() => {
    load();
  }, [load]);

  const setStep = (id, values) =>
    setData((current) =>
      current?.review
        ? { ...current, review: { ...current.review, steps: current.review.steps.map((s) => (s.id === id ? { ...s, ...values } : s)) } }
        : current
    );

  return { data, loadError, writing, writeError, load, write, setStep };
}

/* ---------- number tiles ---------- */

function change(now, before, unit = "%") {
  if (now == null || before == null) return null;
  if (now === before) return `Same as before`;
  return `${now > before ? "Up" : "Down"} from ${before}${unit}`;
}

export function tilesFor(data) {
  const { stats, compare } = data;
  const h = stats.habits;
  if (data.kind === "week") {
    return [
      { label: "Habits on track", short: "Habits on track", value: h.tracked ? `${h.on_track} of ${h.tracked}` : "–", note: h.most_consistent ? `${h.most_consistent} most consistent` : h.tracked ? "" : "No habits due" },
      { label: stats.milestones.length === 1 ? "Milestone achieved" : "Milestones achieved", short: stats.milestones.length === 1 ? "Milestone" : "Milestones", value: stats.milestones.length, note: stats.milestones[0]?.title ?? "" },
      { label: "Journeys progressed", short: "Journeys", value: stats.journeys_progressed.length, note: stats.journeys_progressed.map((j) => j.title).join(", ") },
      { label: "Habit consistency", short: "Consistency", value: h.consistency == null ? "–" : `${h.consistency}%`, note: change(h.consistency, compare.consistency) ?? "" },
    ];
  }
  return [
    { label: stats.journeys_completed.length === 1 ? "Journey completed" : "Journeys completed", short: "Journeys done", value: stats.journeys_completed.length, note: stats.journeys_completed.map((j) => j.title).join(", ") },
    { label: "Goals completed", short: "Goals done", value: stats.goals_done.length, note: stats.goals_planned ? `of ${stats.goals_planned} planned` : "" },
    { label: "Milestones", short: "Milestones", value: stats.milestones.length, note: compare.milestones !== stats.milestones.length ? `${stats.milestones.length > compare.milestones ? "up" : "down"} from ${compare.milestones}` : "" },
    { label: "Habits maintained", short: "Habits kept", value: h.consistency == null ? "–" : `${h.consistency}%`, note: (change(h.consistency, compare.consistency) ?? "").toLowerCase() },
  ];
}

export function Tiles({ tiles }) {
  return (
    <>
      <div className="hidden grid-cols-4 gap-3 md:grid">
        {tiles.map((tile) => (
          <div key={tile.label} className={`flex min-h-[102px] flex-col p-4 ${CARD}`}>
            <span className="text-xs text-ink-2">{tile.label}</span>
            <span className="mt-1.5 font-display text-[26px] font-bold leading-none text-navy">{tile.value}</span>
            {tile.note && <span className="mt-2.5 truncate text-xs text-ink-2" title={tile.note}>{tile.note}</span>}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 bg-white p-4 md:hidden">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-[14px] bg-[#FFF3E6] p-3">
            <span className="block text-xs text-ink-2">{tile.short}</span>
            <span className="mt-1 block font-display text-xl font-bold text-navy">{tile.value}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- charts and lists ---------- */

/** "Career and Professional Development" → "Career", as the designs show them. */
export const shortArea = (label) => label.split(" and ")[0];

export function HabitChart({ days }) {
  const has = days.some((d) => d.pct != null);
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="habit-chart">
      <h2 id="habit-chart" className="m-0 font-display text-[17px] font-bold text-navy">
        Habit consistency <span className="ml-1 font-sans text-xs font-normal text-ink-3">Last 7 days</span>
      </h2>
      {has ? (
        <ul className="m-0 mt-3 flex h-[120px] list-none items-end gap-2.5 p-0" aria-label="Share of habits done each day">
          {days.map((day) => (
            <li key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] text-ink-2">{day.pct == null ? "" : `${day.pct}%`}</span>
              <span
                className={`w-full rounded-[3px] ${day.pct == null ? "bg-line" : "bg-coral"}`}
                style={{ height: day.pct == null ? 4 : `${Math.max(4, day.pct * 0.82)}px` }}
                aria-hidden="true"
              />
              <span className="text-[11px] text-ink-2">
                {day.label}
                <span className="sr-only">: {day.pct == null ? "no habits due" : `${day.pct}% done`}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-0 mt-3 text-sm text-ink-2">No daily habits were due this week.</p>
      )}
    </section>
  );
}

export function MilestoneList({ milestones }) {
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="milestones-done">
      <h2 id="milestones-done" className="m-0 font-display text-[17px] font-bold text-navy">
        Milestones completed
      </h2>
      {milestones.length === 0 ? (
        <p className="mb-0 mt-2 text-sm text-ink-2">None this time, and that&rsquo;s fine. Steps and habits still count.</p>
      ) : (
        <ul className="m-0 mt-2 list-none p-0">
          {milestones.slice(0, 5).map((m) => (
            <li key={m.id}>
              <Link to="/timeline" className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-2 no-underline hover:bg-hover">
                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
                  <Flag size={14} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-navy">{m.title}</span>
                  <span className="block truncate text-xs text-ink-2">
                    {[dayDate(m.date), m.journey, m.evidence ? (m.evidence === 1 ? "evidence attached" : `${m.evidence} pieces of evidence`) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <ChevronRight size={15} className="text-ink-2" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CategoryBars({ categories }) {
  if (!categories.length) return null;
  const most = Math.max(...categories.map((c) => c.count));
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="categories">
      <h2 id="categories" className="m-0 font-display text-[17px] font-bold text-navy">
        Development categories
      </h2>
      <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
        {categories.map((c) => (
          <li key={c.key} className="grid grid-cols-[150px_minmax(0,1fr)_86px] items-center gap-3 text-[13px] text-navy">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: categoryColour(c.key) }} aria-hidden="true" />
              <span className="truncate" title={c.label}>{shortArea(c.label)}</span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: `${(c.count / most) * 100}%`, background: categoryColour(c.key) }} />
            </span>
            <span className="text-right text-ink-2">
              {c.count} {c.count === 1 ? "activity" : "activities"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CompareChart({ compare, label, className = "" }) {
  const rows = compare.rows;
  if (!rows.length) return null;
  return (
    <section className={`p-4 ${className}`} aria-labelledby="compare">
      <h2 id="compare" className="m-0 font-display text-[17px] font-bold text-navy">
        Compared with {compare.label}
      </h2>
      <ul className="m-0 mt-3 flex list-none flex-col gap-3.5 p-0">
        {rows.map((row) => (
          <li key={row.label} className="flex flex-col gap-1.5 md:grid md:grid-cols-[130px_minmax(0,1fr)_86px] md:items-center md:gap-3">
            <span className="flex justify-between text-[13px] text-navy md:block">
              {row.label}
              <span className="text-ink-2 md:hidden">
                {row.before ?? "–"}% → {row.now ?? "–"}%
              </span>
            </span>
            <span className="flex flex-col gap-1" aria-hidden="true">
              <span className="block h-1.5 rounded-full bg-[#C9C2BA]" style={{ width: `${Math.max(2, row.before ?? 0)}%` }} />
              <span className="block h-1.5 rounded-full bg-coral" style={{ width: `${Math.max(2, row.now ?? 0)}%` }} />
            </span>
            <span className="hidden text-right text-[13px] text-ink-2 md:block">
              {row.before ?? "–"}% → {row.now ?? "–"}%
            </span>
          </li>
        ))}
      </ul>
      <p className="mb-0 mt-3 hidden items-center gap-4 text-xs text-ink-2 md:flex">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-sm bg-[#C9C2BA]" aria-hidden="true" />
          {compare.label}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-sm bg-coral" aria-hidden="true" />
          {label}
        </span>
      </p>
    </section>
  );
}

export function Achievements({ stats }) {
  const items = [
    ...stats.journeys_completed.map((j) => `Completed ${j.title}`),
    ...stats.goals_done.map((g) => g.title),
    ...stats.milestones.map((m) => m.title),
  ].slice(0, 6);
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="achievements">
      <h2 id="achievements" className="m-0 font-display text-[17px] font-bold text-navy">
        Major achievements
      </h2>
      {items.length === 0 ? (
        <p className="mb-0 mt-2 text-sm text-ink-2">Nothing finished yet this month. Every habit you tick still moves you forward.</p>
      ) : (
        <ul className="m-0 mt-1 list-none p-0">
          {items.map((text, index) => (
            <li key={index} className="flex items-center gap-2.5 border-t border-divider py-2.5 text-sm text-navy first:border-t-0">
              <CircleCheck size={18} className="flex-none fill-coral text-white" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Priorities({ shifts }) {
  if (!shifts.length) return null;
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="priorities">
      <h2 id="priorities" className="m-0 font-display text-[17px] font-bold text-navy">
        How your priorities shifted
      </h2>
      <p className="mb-0 mt-2 text-sm leading-relaxed text-ink-2">
        {shifts.map((s) => `${shortArea(s.label)} ${s.now > s.before ? "went from" : "dropped from"} ${s.before}% to ${s.now}% of your activity.`).join(" ")}
      </p>
      <p className="mb-0 mt-2 text-xs text-ink-2">
        Is this what you want?{" "}
        <Link to="/journeys" className="text-coral">
          Update your priorities
        </Link>
      </p>
    </section>
  );
}

export function Attention({ text }) {
  if (!text) return null;
  return (
    <section className="border-y border-line bg-[#FFF7EE] p-4 md:rounded-card md:border" aria-labelledby="attention">
      <h2 id="attention" className="m-0 text-[15px] font-bold text-navy md:font-display md:text-[17px]">
        Needs a little attention
      </h2>
      <p className="mb-0 mt-1.5 text-sm leading-relaxed text-ink-2">{text}</p>
    </section>
  );
}

/* ---------- suggested steps ---------- */

const ADD_LABEL = { task: "Add as task", habit: "Add as habit", goal: "Add as goal" };

export function Steps({ title, review, onStep }) {
  const [adding, setAdding] = useState(null);
  const [busy, setBusy] = useState("");
  const toast = useToast();
  if (!review?.steps?.length) return null;

  async function save(step) {
    setBusy(step.id);
    try {
      await saveReviewStep(review.id, step.id);
      onStep(step.id, { status: "saved" });
      toast.show("Saved to your recommendations");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="bg-white p-4 md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]" aria-labelledby="steps">
      <div className="flex items-center justify-between gap-2">
        <h2 id="steps" className="m-0 text-[15px] font-bold text-navy md:font-display md:text-[17px]">
          {title}
        </h2>
        <span className="hidden md:inline">
          <AIBadge>Suggested</AIBadge>
        </span>
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0">
        {review.steps.map((step) => (
          <li key={step.id} className="rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-3.5">
            <p className="m-0 text-sm font-semibold text-navy">{step.title}</p>
            {step.detail && <p className="m-0 mt-1 text-xs text-ink-2">{step.detail}</p>}
            {step.journey_title && <p className="m-0 mt-0.5 text-xs text-ink-3">{step.journey_title}</p>}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {step.status === "added" ? (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-coral px-3.5 text-[13px] text-coral">
                  <Check size={14} aria-hidden="true" /> Added
                </span>
              ) : (
                <>
                  <Button variant="secondary" size="sm" onClick={() => setAdding(step)}>
                    <Plus size={14} aria-hidden="true" />
                    {ADD_LABEL[step.kind]}
                  </Button>
                  {step.status === "saved" ? (
                    <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-coral px-3.5 text-[13px] text-coral">
                      <Check size={14} aria-hidden="true" /> Saved
                    </span>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => save(step)} disabled={busy === step.id}>
                      <Bookmark size={14} aria-hidden="true" />
                      Save
                    </Button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {adding && (
        <AddDialog
          suggestion={adding}
          source={{ review_id: review.id, suggestion_id: adding.id }}
          onClose={() => setAdding(null)}
          onAdded={(result) => {
            onStep(adding.id, { status: "added", added_id: result.id });
            setAdding(null);
          }}
        />
      )}
    </section>
  );
}

export function Questions({ questions }) {
  if (!questions?.length) return null;
  const journal = (q) => `/journal/new?prompt=${encodeURIComponent(q)}`;
  return (
    <section className={`p-4 ${CARD}`} aria-labelledby="questions">
      <h2 id="questions" className="m-0 font-display text-[17px] font-bold text-navy">
        Reflect on your week
      </h2>
      <ul className="m-0 mt-2 list-none p-0">
        {questions.map((q) => (
          <li key={q} className="border-t border-divider first:border-t-0">
            <Link to={journal(q)} className="block py-3 text-sm text-navy no-underline hover:underline">
              {q}
            </Link>
          </li>
        ))}
      </ul>
      <Button to={journal(questions[0])} variant="secondary" className="mt-1 w-full">
        <NotebookPen size={15} aria-hidden="true" />
        Reflect in my journal
      </Button>
    </section>
  );
}

export function writtenOn(review) {
  return review?.as_of ? `written ${longDate(review.as_of)}` : "";
}
