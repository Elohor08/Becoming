import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CircleCheck, Circle } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { getPlanWeek, savePlanWeek } from "./planService";
import { CARD, Dot } from "./planParts";

/**
 * The weekly plan question (PlanWeekly.html: "Weekly plan question, added to
 * your Sunday reflection"). No screen was designed for it, so it follows the
 * monthly check-in: last week's goals, this quarter's open milestones and
 * weekly actions, then "What would make next week a win?". Answers become
 * next week's weekly goals in the habit tracker.
 */
const MAX_ANSWERS = 3;

function shortDue(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function PlanWeekPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [carry, setCarry] = useState([]);
  const [busy, setBusy] = useState(false);

  function load() {
    setError(null);
    getPlanWeek()
      .then((d) => {
        setData(d);
        // Unfinished goals from last week are ticked to carry over by default,
        // unless they're already on next week's list.
        if (d.available) {
          const planned = new Set(d.planned.map((g) => g.title.toLowerCase()));
          setCarry(d.last_week.filter((g) => !g.done && !planned.has(g.title.toLowerCase())).map((g) => g.id));
        }
      })
      .catch(setError);
  }
  useEffect(load, []);

  if (error) return <LoadError what="your week" onRetry={load} />;
  if (!data) return <Skeleton className="m-4 h-[420px] md:mx-auto md:mt-6 md:max-w-content" rounded="rounded-card" />;
  if (!data.available)
    return (
      <div className="mx-auto flex max-w-content flex-col gap-4 px-4 pt-4 md:px-8 md:pt-10">
        <PhoneBackBar title="Plan your week" fallback="/plan" />
        <h1 className="m-0 font-display text-[32px] font-extrabold tracking-[-0.03em] text-navy">
          {data.reason === "off" ? "Weekly planning is off" : "Start with a year plan"}
        </h1>
        <p className="m-0 text-[15px] text-ink-2">
          {data.reason === "off"
            ? "You turned off the weekly plan question in your year plan. You can turn it back on under Review and adjust."
            : "Planning your weeks comes with a year plan: choose your focus, map your quarters, then plan each week."}
        </p>
        <Button to={data.reason === "off" ? "/plan/setup?step=3" : "/plan"} variant="secondary" className="self-start">
          {data.reason === "off" ? "Review my plan" : "Plan my year"}
        </Button>
      </div>
    );

  const toggleCarry = (id) => setCarry((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const setAnswer = (i, value) => setAnswers((a) => a.map((x, j) => (j === i ? value : x)));
  const filled = answers.map((a) => a.trim()).filter(Boolean);
  const unfinished = data.last_week.filter((g) => !g.done);
  const finished = data.last_week.length - unfinished.length;
  const weekWord = data.this_week ? "this week" : "next week";

  async function save() {
    if (!filled.length && !carry.length) {
      toast.show(`Add at least one thing for ${weekWord}.`, { tone: "error" });
      return;
    }
    setBusy(true);
    try {
      await savePlanWeek({ week_start: data.week_start, answers: filled, carry });
      toast.show(`Your plan for ${data.week_label} is saved. You'll find it in your habit tracker.`);
      navigate("/habits");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const saveNote = `Your answers become weekly goals for ${data.week_label}, in your habit tracker. Only you can see them.`;
  const saveLabel = data.saved ? "Add to my week" : "Save my week";

  return (
    <div className="mx-auto flex max-w-content flex-col pb-28 md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <PhoneBackBar title="Plan your week" fallback="/plan" />
      <header className="flex flex-col gap-1.5 px-4 pt-4 md:gap-2 md:p-0">
        <Link to="/plan" className="hidden text-[13px] font-semibold text-navy md:block">
          My plan
        </Link>
        <span className="text-xs text-ink-2 md:hidden">{data.week_label} · 5 minutes</span>
        <h1 className="m-0 font-display text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-navy md:text-[40px]">
          Plan {weekWord}
        </h1>
        <p className="m-0 hidden text-[15px] text-ink-2 md:block">{data.week_label} · 5 minutes · Only you can see this</p>
      </header>

      <div className="grid gap-4 px-4 pt-4 md:grid-cols-[minmax(0,1fr)_398px] md:items-start md:gap-5 md:p-0">
        <div className="flex flex-col gap-4">
          <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`} aria-labelledby="last-title">
            <h2 id="last-title" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
              1. Last week
            </h2>
            {data.last_week.length === 0 ? (
              <p className="m-0 text-sm text-ink-2">You didn&rsquo;t set weekly goals last week. That&rsquo;s fine: start with {weekWord}.</p>
            ) : (
              <>
                <p className="m-0 text-sm text-ink-2">
                  {finished} of {data.last_week.length} weekly {data.last_week.length === 1 ? "goal" : "goals"} done.
                  {unfinished.length > 0 && " Tick any you want to carry into " + weekWord + "."}
                </p>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {data.last_week.map((g) =>
                    g.done ? (
                      <li key={g.id} className="flex items-center gap-3 rounded-[14px] bg-cream px-4 py-3 text-sm text-ink-2">
                        <CircleCheck size={18} strokeWidth={1.8} className="flex-none text-[#1F6B3D]" aria-hidden="true" />
                        <span className="line-through decoration-ink-3">{g.title}</span>
                        <span className="sr-only">(done)</span>
                      </li>
                    ) : (
                      <li key={g.id}>
                        <label className={`flex cursor-pointer items-center gap-3 rounded-[14px] bg-white px-4 py-3 ${carry.includes(g.id) ? "border-2 border-navy" : "border border-line"}`}>
                          <input type="checkbox" checked={carry.includes(g.id)} onChange={() => toggleCarry(g.id)} className="h-5 w-5 flex-none accent-navy" />
                          <span className="flex flex-col">
                            <span className="text-sm font-semibold text-navy">{g.title}</span>
                            <span className="text-xs text-ink-2">Not done yet · carry into {weekWord}</span>
                          </span>
                        </label>
                      </li>
                    ),
                  )}
                </ul>
              </>
            )}
          </section>

          <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`} aria-labelledby="win-title">
            <h2 id="win-title" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
              2. What would make {weekWord} a win?
            </h2>
            <p className="m-0 text-sm text-ink-2">
              Up to {MAX_ANSWERS} small, clear things. Your quarter plan <span className="md:hidden">below</span>
              <span className="hidden md:inline">on the right</span> can help.
            </p>
            {answers.map((value, i) => (
              <div key={i} className="flex flex-col gap-1">
                <label htmlFor={`win-${i}`} className="sr-only">
                  Win {i + 1}
                </label>
                <input
                  id={`win-${i}`}
                  value={value}
                  maxLength={80}
                  onChange={(e) => setAnswer(i, e.target.value)}
                  placeholder={["e.g. Finish module 3 of the React course", "e.g. Move ₦25,000 to savings on Monday", "e.g. Two runs before work"][i]}
                  className="h-12 w-full rounded-[14px] border border-field bg-white px-3.5 text-[15px] text-navy"
                />
              </div>
            ))}
          </section>

          {data.planned.length > 0 && (
            <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`} aria-labelledby="planned-title">
              <h2 id="planned-title" className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">
                Already on {data.week_label}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {data.planned.map((g) => (
                  <li key={g.id} className="flex items-center gap-2.5 text-sm text-navy">
                    {g.done ? (
                      <CircleCheck size={16} strokeWidth={1.8} className="flex-none text-[#1F6B3D]" aria-hidden="true" />
                    ) : (
                      <Circle size={16} strokeWidth={1.8} className="flex-none text-ink-3" aria-hidden="true" />
                    )}
                    {g.title}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <section className={`flex flex-col gap-4 p-5 ${CARD}`} aria-labelledby="quarter-title">
            <h2 id="quarter-title" className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">
              Q{data.quarter} is for
            </h2>
            {data.journeys.map((j) => (
              <div key={j.id} className="flex flex-col gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-navy">
                  <Dot scene={j.scene} />
                  {j.title}
                </span>
                {j.milestones.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 pl-5">
                    {j.milestones.map((m) => (
                      <li key={m.title} className="flex items-baseline justify-between gap-3 text-[13px]">
                        <span className="text-navy">{m.title}</span>
                        <span className="flex-none text-ink-2">{m.due_date ? `Due ${shortDue(m.due_date)}` : "Open"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 pl-5 text-[13px] text-ink-2">No milestones left this quarter.</p>
                )}
                {j.actions.length > 0 && (
                  <p className="m-0 pl-5 text-xs text-ink-2">
                    Weekly actions: {j.actions.map((a) => `${a.title} (${a.schedule})`).join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </section>
          <section className={`hidden flex-col gap-3 p-5 md:flex ${CARD}`}>
            <p className="m-0 text-sm text-ink-2">{saveNote}</p>
            <Button variant="accent" size="lg" onClick={save} disabled={busy}>
              {saveLabel}
            </Button>
          </section>
          <p className="m-0 text-xs text-ink-2 md:hidden">{saveNote}</p>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream px-4 py-3 md:hidden">
        <Button variant="accent" size="lg" className="w-full" onClick={save} disabled={busy}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
