import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronLeft, Pin } from "lucide-react";
import Landscape, { PATH_POINTS } from "../../components/brand/Landscape";
import { LoadError, Skeleton, Switch, useToast } from "../../components/ui";
import { parseDay } from "../../lib/dates";
import { BadgeIcon, badgeColor } from "./badgeArt";
import { getShowingUp, pinBadge, setShowingPrefs } from "./showingService";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CARD = "flex flex-col rounded-[24px] bg-white p-[18px] md:p-5";
const H2 = "m-0 font-display text-[22px] font-extrabold tracking-[-0.02em] text-navy";

const CELL = {
  done: "bg-coral text-white font-bold",
  today_done: "bg-coral text-white font-bold ring-2 ring-navy ring-offset-2",
  today: "border-2 border-navy bg-white text-navy font-bold",
  missed: "border border-line bg-white text-[#A9A6B0]",
  future: "border border-dashed border-[#EBD9C8] text-[#B9B6BE]",
  before: "border border-dashed border-divider text-[#CFCCD2]",
};
const CELL_WORDS = {
  done: "showed up",
  today_done: "today, showed up",
  today: "today",
  missed: "not this day",
  future: "still to come",
  before: "before you joined",
};

const HERO_STOPS = [
  { ...PATH_POINTS[2], state: "done" },
  { ...PATH_POINTS[4], state: "current" },
];

const shortMonth = (key) => parseDay(`${key}-01`).toLocaleDateString("en-GB", { month: "short" });
const shortDay = (iso) => parseDay(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** /showing-up: Consistency.html (desktop) and ConsistencyM.html (phone). */
export default function ShowingUpPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setData(await getShowingUp());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function setPref(key, value) {
    const before = data.prefs;
    setData((d) => ({ ...d, prefs: { ...d.prefs, [key]: value } }));
    try {
      await setShowingPrefs({ [key]: value });
    } catch (err) {
      setData((d) => ({ ...d, prefs: before }));
      toast.show(err.message, { tone: "error" });
    }
  }

  async function pin(badge) {
    const next = !badge.on_profile;
    const swap = (value) => setData((d) => ({ ...d, badges: d.badges.map((b) => (b.key === badge.key ? { ...b, on_profile: value } : b)) }));
    swap(next);
    try {
      await pinBadge(badge.key, next);
      toast.show(next ? `${badge.name} now shows on your profile.` : `${badge.name} is off your profile.`);
    } catch (err) {
      swap(!next);
      toast.show(err.message, { tone: "error" });
    }
  }

  if (error && !data) return <LoadError what="Showing up" onRetry={load} />;
  if (!data) {
    return (
      <div className="mx-auto flex max-w-content flex-col gap-5 px-4 py-6 md:px-8" aria-hidden="true">
        <Skeleton className="h-[230px] rounded-hero" />
        <Skeleton className="h-[360px] rounded-[24px]" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-content flex-col pb-12 md:gap-6 md:px-8 md:pt-6">
      <BackHeader />
      <div className="flex flex-col gap-3.5 px-4 pt-4 md:gap-6 md:p-0">
        <Hero data={data} />
        <div className="grid items-start gap-3.5 md:grid-cols-[minmax(0,1fr)_424px] md:gap-6">
          <div className="flex flex-col gap-3.5 md:gap-5">
            <Calendar data={data} />
            <Badges data={data} onPin={pin} />
          </div>
          <div className="flex flex-col gap-3.5 md:gap-5">
            <Months months={data.months} />
            <Choices prefs={data.prefs} month={data.month} count={data.count} onChange={setPref} />
          </div>
        </div>
      </div>
    </div>
  );
}

function BackHeader() {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-1 border-b border-line bg-cream px-2 py-1.5 md:hidden">
      <button type="button" onClick={() => navigate("/home")} aria-label="Back to Today" className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover">
        <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <span className="text-[17px] font-bold text-navy">Showing up</span>
    </header>
  );
}

function Hero({ data }) {
  const days = `${data.count} ${data.count === 1 ? "day" : "days"} so far.`;
  return (
    <section aria-labelledby="showing-title" className="relative overflow-hidden rounded-[24px] md:rounded-hero">
      <Landscape path stops={HERO_STOPS} className="h-[160px] md:h-[230px]" />
      <div className="absolute left-4 right-4 top-5 flex flex-col gap-1 md:left-9 md:top-7 md:max-w-[560px] md:gap-1.5">
        <span className="text-xs font-bold text-navy/80 md:text-sm">Showing up · {data.month}</span>
        <h1 id="showing-title" className="m-0 font-display text-[34px] font-extrabold leading-none tracking-[-0.035em] text-navy md:text-[52px]">
          {days}
        </h1>
        <p className="m-0 mt-1 hidden w-fit rounded-xl bg-white/80 px-3 py-1.5 text-[16px] font-medium text-navy backdrop-blur-sm md:block">{data.line}</p>
      </div>
    </section>
  );
}

function Calendar({ data }) {
  return (
    <section aria-labelledby="calendar-title" className={`${CARD} gap-3`}>
      <div className="flex flex-col gap-1">
        <h2 id="calendar-title" className={H2}>
          {data.month}
        </h2>
        <p className="m-0 hidden text-meta text-ink-2 md:block">Coral days are days you showed up</p>
        <p className="m-0 text-meta text-ink-2 md:hidden">{data.line}</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5 md:gap-2" role="list">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1 text-center text-xs font-semibold text-ink-2" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: data.first_weekday }, (_, n) => (
          <span key={`gap-${n}`} aria-hidden="true" />
        ))}
        {data.calendar.map((d) => (
          <span key={d.date} role="listitem" className={`flex h-[38px] items-center justify-center rounded-[10px] text-meta md:h-[42px] md:rounded-xl ${CELL[d.state]}`}>
            <span aria-hidden="true">{d.day}</span>
            <span className="sr-only">
              {data.month} {d.day}: {CELL_WORDS[d.state]}
            </span>
          </span>
        ))}
      </div>
      <p className="m-0 mt-1 flex gap-2.5 rounded-2xl border border-dashed border-[#EBD9C8] px-4 py-3 text-meta leading-relaxed text-ink-2">
        <Check size={15} strokeWidth={2} className="mt-0.5 flex-none text-coral" aria-hidden="true" />
        <span>
          A day counts when you do at least one step: a habit, a task, a check-in or a journal line. Missed days don&rsquo;t reset anything. Your count
          simply starts again each month.
        </span>
      </p>
    </section>
  );
}

function Badges({ data, onPin }) {
  const pinning = data.prefs.profile_badges;
  return (
    <section aria-labelledby="badges-title" className={`${CARD} gap-4`}>
      <div className="flex flex-col gap-1">
        <h2 id="badges-title" className={H2}>
          Badges
        </h2>
        <p className="m-0 hidden text-meta text-ink-2 md:block">
          {data.earned_count} earned · each one is for showing up, never for being perfect
        </p>
      </div>
      <ul className="m-0 grid list-none grid-cols-3 gap-x-2 gap-y-4 p-0 md:grid-cols-5 md:gap-x-3">
        {data.badges.map((b) => (
          <li
            key={b.key}
            className={`flex flex-col items-center gap-1 rounded-2xl px-1.5 py-3 text-center ${b.earned ? "" : "border border-dashed border-[#EBD9C8]"}`}
          >
            <BadgeIcon badgeKey={b.key} earned={b.earned} size={60} />
            <span className={`mt-2 text-[15px] font-bold leading-snug ${b.earned ? "text-navy" : "text-ink-2"}`}>{b.name}</span>
            <span className="text-xs leading-snug text-ink-2">{b.why}</span>
            {b.earned ? (
              <span className="mt-1 text-xs font-bold" style={{ color: badgeColor(b.key) }}>
                {b.month ? shortMonth(b.month) : shortDay(b.earned_on)}
              </span>
            ) : (
              <span className="mt-1 text-xs font-bold text-navy">Not yet</span>
            )}
            {b.earned && pinning && (
              <button
                type="button"
                onClick={() => onPin(b)}
                aria-pressed={b.on_profile}
                className={`mt-1 inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${
                  b.on_profile ? "bg-navy text-cream" : "border border-line bg-white text-navy hover:bg-hover"
                }`}
              >
                <Pin size={12} strokeWidth={2} aria-hidden="true" />
                {b.on_profile ? "On profile" : "Show on profile"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Months({ months }) {
  const most = Math.max(31, ...months.map((m) => m.days));
  return (
    <section aria-labelledby="months-title" className={`${CARD} gap-3`}>
      <h2 id="months-title" className={H2}>
        Month by month
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {months.map((m) => {
          const days = `${m.days} ${m.days === 1 ? "day" : "days"}`;
          const extra = m.so_far ? ` · of ${m.of_days} days` : m.best ? " · your best month" : "";
          return (
            <li key={m.month} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2 text-meta">
                <span className="font-semibold text-navy">{m.so_far ? `${m.name} so far` : m.name}</span>
                <span className="text-ink-2">
                  {days}
                  {extra}
                </span>
              </div>
              <span className="block h-2 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
                <span className="block h-full rounded-full bg-coral" style={{ width: `${Math.round((m.days / most) * 100)}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Choices({ prefs, month, count, onChange }) {
  const rows = [
    { key: "today_count", label: "Show my days count on Today", hint: `The small "${count} days in ${month}" line` },
    { key: "celebrate", label: "Celebrate new badges", hint: "A short moment when you earn one" },
    { key: "profile_badges", label: "Show badges on my profile", hint: "Only the ones you pick" },
  ];
  return (
    <section aria-labelledby="choice-title" className={`${CARD} gap-1`}>
      <h2 id="choice-title" className={`${H2} pb-2`}>
        Your choice
      </h2>
      {rows.map((r) => (
        <div key={r.key} className="border-t border-divider py-2.5">
          <Switch checked={prefs[r.key]} onChange={(value) => onChange(r.key, value)} label={r.label} description={r.hint} />
        </div>
      ))}
      <p className="m-0 pt-3 text-meta text-ink-2">There are no leaderboards. Nobody else sees your count unless you share it.</p>
    </section>
  );
}
