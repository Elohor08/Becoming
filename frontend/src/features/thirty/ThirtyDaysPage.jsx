import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronLeft } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button, Dialog, LoadError, Skeleton, Switch, useToast } from "../../components/ui";
import { parseDay } from "../../lib/dates";
import ThirtyDaysDone from "./ThirtyDaysDone";
import { JoinBody, useStart } from "./ThirtyDaysJoin";
import { Dots, WeekCard, weekStops } from "./thirtyParts";
import { getProgramme, tickStep, updateProgramme } from "./thirtyService";

const PACES = [
  { id: "steady", title: "Steady", hint: "One step a day, 30 days" },
  { id: "gentle", title: "Gentle", hint: "Weekdays only, about 6 weeks" },
  { id: "own", title: "My own pace", hint: "Steps unlock when you're ready" },
];

const shortDate = (iso) => parseDay(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const longDate = (iso) => parseDay(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** ThirtyDays.html (desktop) and ThirtyDaysM.html (phone). */
export default function ThirtyDaysPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await getProgramme());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (error && !data) return <LoadError what="30 Days of Becoming" onRetry={load} />;
  if (!data) return <PageSkeleton />;
  const p = data.programme;
  if (!p) return <NotStarted />;
  if (p.status === "done") return <ThirtyDaysDone programme={p} onRestart={(next) => setData({ ...data, programme: next })} />;
  return <Programme p={p} onChange={(next) => setData({ ...data, programme: next })} />;
}

function PageSkeleton() {
  return (
    <div className="mx-auto flex max-w-content flex-col gap-6 px-4 py-6 md:px-8">
      <Skeleton className="h-[300px] rounded-hero" />
      <Skeleton className="h-[220px] rounded-[24px]" />
    </div>
  );
}

function NotStarted() {
  const { start, busy } = useStart();
  return (
    <div className="mx-auto flex max-w-[560px] flex-col py-0 md:py-10">
      <BackHeader title="30 Days of Becoming" />
      <div className="overflow-hidden bg-white md:rounded-[28px] md:shadow-hero">
        <Landscape variant="night" path stops={[]} className="h-[170px]" />
        <JoinBody onStart={start} busy={busy} />
      </div>
    </div>
  );
}

function BackHeader({ title }) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-1 border-b border-line bg-cream px-2 py-1.5 md:hidden">
      <button type="button" onClick={() => navigate("/home")} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover">
        <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <span className="text-[17px] font-bold text-navy">{title}</span>
    </header>
  );
}

function Hero({ p }) {
  const navigate = useNavigate();
  const own = p.pace === "own";
  const dayLine = own ? `Week ${p.this_week}.` : `Day ${p.day} of ${p.days}.`;
  const started = `${p.round > 1 ? `Round ${p.round}` : "Optional programme"} · started ${shortDate(p.started)}`;
  return (
    <section aria-labelledby="thirty-title" className="relative overflow-hidden md:rounded-hero">
      <Landscape path labelFill="#14213D" stops={weekStops(p.this_week)} className="h-[230px] md:h-[300px]" />
      <button
        type="button"
        onClick={() => navigate("/home")}
        aria-label="Back to Today"
        className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy md:hidden"
      >
        <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <div className="absolute left-5 right-5 top-[62px] flex max-w-[600px] flex-col md:left-9 md:right-auto md:top-8 md:gap-2">
        <span className="hidden text-sm font-bold text-navy/75 md:block">{started}</span>
        <h1 id="thirty-title" className="m-0 text-[30px] font-extrabold leading-none tracking-[-0.03em] text-navy md:text-[52px] md:tracking-[-0.035em]">
          30 Days of Becoming
        </h1>
        <p className="m-0 mt-1 text-meta font-semibold text-navy/80 md:hidden">
          {own ? `Week ${p.this_week}` : `Day ${p.day} of ${p.days} · Week ${p.this_week}`}
          {p.status === "paused" ? " · Paused" : ""}
        </p>
        <p className="m-0 hidden text-[17px] text-navy/85 md:block">
          {p.status === "paused" ? "Paused. Your place is kept until you come back." : `${dayLine} ${p.intro}`}
        </p>
        {!own && <Dots day={p.day} days={p.days} className="mt-2 hidden max-w-[420px] md:flex" />}
      </div>
    </section>
  );
}

function TodayStep({ p, onManual, onResume, busy }) {
  const box = "flex flex-col gap-3 rounded-[24px] bg-navy p-5 text-cream md:gap-3.5 md:p-6";
  const eyebrow = "text-xs font-bold uppercase tracking-[0.06em] text-[#F2A93B]";
  if (p.status === "paused") {
    return (
      <section className={box} aria-labelledby="today-step">
        <span className={eyebrow}>Paused</span>
        <h2 id="today-step" className="m-0 font-display text-2xl font-bold text-white md:text-[28px]">
          Your 30 days are on hold
        </h2>
        <p className="m-0 text-[15px] text-cream/85">The days don&rsquo;t count while you&rsquo;re paused. Pick it back up whenever you&rsquo;re ready.</p>
        <div>
          <Button variant="accent" size="lg" onClick={onResume} disabled={busy}>
            Resume
          </Button>
        </div>
      </section>
    );
  }
  const step = p.today;
  if (!step) {
    return (
      <section className={box} aria-labelledby="today-step">
        <span className={eyebrow}>You&rsquo;re ahead</span>
        <h2 id="today-step" className="m-0 font-display text-2xl font-bold text-white md:text-[28px]">
          This week&rsquo;s steps are done
        </h2>
        <p className="m-0 text-[15px] text-cream/85">
          {p.next_opens ? `Week ${p.weeks_open + 1} opens on ${longDate(p.next_opens)}. Until then, keep up your habits.` : "Keep up your habits; the next week opens soon."}
        </p>
      </section>
    );
  }
  const label = p.pace === "own" ? `Week ${step.week} · Today's step` : `Day ${p.day} · Today's step`;
  return (
    <section className={box} aria-labelledby="today-step">
      <span className={eyebrow}>{label}</span>
      <h2 id="today-step" className="m-0 font-display text-2xl font-bold leading-tight text-white md:text-[28px]">
        {step.title}
      </h2>
      <p className="m-0 text-[15px] text-cream/90">{step.why}</p>
      <div className="flex flex-col items-start gap-2.5 md:flex-row md:flex-wrap">
        {step.auto ? (
          <Button variant="accent" size="lg" to={step.link}>
            {step.label}
          </Button>
        ) : step.link ? (
          <>
            <Button variant="accent" size="lg" to={step.link}>
              {step.label}
            </Button>
            <Button variant="outline" size="lg" onClick={() => onManual({ key: step.key, done: false })} disabled={busy}>
              Mark as done
            </Button>
          </>
        ) : (
          <Button variant="accent" size="lg" onClick={() => onManual({ key: step.key, done: false })} disabled={busy}>
            {step.label}
          </Button>
        )}
        {step.ai && (
          <Button variant="outline" size="lg" to="/habits?suggest=1">
            Suggest one with AI
          </Button>
        )}
      </div>
      <span className="text-meta text-cream/75">About {step.minutes} minutes</span>
    </section>
  );
}

function PaceCard({ p, onChange, busy }) {
  return (
    <section aria-labelledby="pace-title" className="flex flex-col gap-3 rounded-[24px] bg-white p-5">
      <h2 id="pace-title" className="m-0 font-display text-2xl font-bold text-navy">
        Your pace
      </h2>
      <div role="radiogroup" aria-labelledby="pace-title" className="flex flex-col gap-2.5">
        {PACES.map((pace) => {
          const on = p.pace === pace.id;
          return (
            <button
              key={pace.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => !on && onChange({ pace: pace.id })}
              className={`flex items-center justify-between gap-3 rounded-[16px] border-2 bg-white px-4 py-3 text-left ${on ? "border-navy" : "border-line hover:bg-hover"}`}
            >
              <span className="flex flex-col">
                <span className="text-sm font-bold text-navy">{pace.title}</span>
                <span className="text-xs text-ink-2">{pace.hint}</span>
              </span>
              {on && <Check size={16} strokeWidth={2} className="text-navy" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="mt-1 border-t border-divider pt-2">
        <Switch label="Daily reminder" description="7:30 AM · in the app" checked={p.reminder} onChange={(value) => onChange({ reminder: value })} disabled={busy} />
        <button type="button" onClick={() => onChange({ paused: p.status !== "paused" })} disabled={busy} className="mt-1 py-2 text-sm font-bold text-navy underline-offset-2 hover:underline">
          {p.status === "paused" ? "Resume the programme" : "Pause the programme"}
        </button>
      </div>
    </section>
  );
}

function CohortCard({ cohort, week }) {
  if (!cohort) return null;
  return (
    <section aria-labelledby="cohort-title" className="flex flex-col gap-2.5 rounded-[24px] bg-white p-5">
      <h2 id="cohort-title" className="m-0 font-display text-2xl font-bold text-navy">
        {cohort.month} cohort
      </h2>
      <p className="m-0 text-sm text-[#1F1D2B]">
        {cohort.started} people started 30 Days of Becoming this month.
        {cohort.same_week > 1 ? ` ${cohort.same_week - 1} are on week ${week} with you.` : ""}
      </p>
    </section>
  );
}

function BlockerDialog({ open, onClose, onSave, initial }) {
  const [note, setNote] = useState(initial ?? "");
  useEffect(() => {
    if (open) setNote(initial ?? "");
  }, [open, initial]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="What got in the way?"
      description="One honest sentence. Only you can see it."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(note)} disabled={!note.trim()}>
            Save
          </Button>
        </>
      }
    >
      <label htmlFor="blocker" className="sr-only">
        What got in the way
      </label>
      <textarea
        id="blocker"
        value={note}
        maxLength={200}
        rows={3}
        onChange={(e) => setNote(e.target.value)}
        placeholder="e.g. Weekends. I kept skipping Saturdays and Sundays."
        className="w-full rounded-field border border-field bg-white p-3 text-[15px] text-navy"
      />
    </Dialog>
  );
}

function Programme({ p, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try {
      onChange(await action());
      if (message) toast.show(message);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const change = (changes) =>
    run(() => updateProgramme(changes), changes.paused === true ? "Paused. Your place is kept." : changes.paused === false ? "Welcome back. The days count again." : null);

  function manual(step) {
    if (step.key === "blocker" && !step.done) return setWriting(true);
    return run(() => tickStep(step.key, !step.done));
  }

  const saveBlocker = (note) => {
    setWriting(false);
    run(() => tickStep("blocker", true, note), "Saved. Only you can see it.");
  };

  const weeks = p.weeks.map((week) => <WeekCard key={week.number} week={week} current={week.number === p.this_week} onManual={manual} busy={busy} />);

  return (
    <div className="mx-auto flex max-w-content flex-col md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <Hero p={p} />
      <div className="flex flex-col gap-3.5 px-4 py-[18px] md:flex-row md:items-start md:gap-6 md:p-0">
        <div className="flex flex-col gap-3.5 md:flex-[3_1_520px] md:gap-5">
          <TodayStep p={p} onManual={manual} onResume={() => change({ paused: false })} busy={busy} />
          <div className="grid gap-3.5 md:grid-cols-2 md:gap-4">{weeks}</div>
        </div>
        <aside className="flex flex-col gap-3.5 md:flex-[2_1_340px] md:gap-5">
          <PaceCard p={p} onChange={change} busy={busy} />
          <CohortCard cohort={p.cohort} week={p.this_week} />
        </aside>
      </div>
      <BlockerDialog open={writing} onClose={() => setWriting(false)} onSave={saveBlocker} initial={p.blocker} />
    </div>
  );
}
