import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { LoadError, Skeleton } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import { useAdmin } from "./AdminLayout";
import LineChart from "./LineChart";
import { CARD, H2, PageHeader, STATE_STYLE, StateChip, Stat } from "./adminParts";
import { getOverview } from "./adminService";
import AdminVisitors from "./AdminVisitors";

const RANGES = [7, 30, 90];
const LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const short = (iso) => SHORT.format(new Date(`${iso}T00:00:00`));

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** AdminOverview.html (desktop) and AdminOverviewM.html (phone). */
export default function AdminOverview() {
  const { user } = useAccount();
  const { relock } = useAdmin();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    getOverview(days)
      .then(setData)
      .catch((err) => (relock(err), setError(err.message)));
  }, [days, relock]);
  useEffect(() => {
    load();
  }, [load]);

  const first = (user?.name || "").split(" ")[0];
  const range = data ? `${short(data.start)} – ${short(data.end)}` : "";

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${first}`}
        intro={`How Becoming is doing across all members. ${LONG.format(new Date())}.`}
        actions={<RangePicker days={days} setDays={setDays} range={range} />}
      />
      {error && !data ? (
        <LoadError what="the overview" onRetry={load} />
      ) : !data ? (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-[118px] rounded-[22px]" />
          ))}
        </div>
      ) : (
        <>
          <Body data={data} />
          <div className="mt-4 md:mt-5">
            <AdminVisitors days={days} />
          </div>
        </>
      )}
    </>
  );
}

function RangePicker({ days, setDays, range }) {
  return (
    <label className="relative flex h-11 items-center gap-2 rounded-full border border-line bg-white pl-4 pr-3 text-sm font-semibold text-navy">
      <CalendarDays size={15} strokeWidth={1.8} aria-hidden="true" />
      <span className="sr-only">Period</span>
      <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="cursor-pointer appearance-none bg-transparent pr-1 font-semibold outline-none [field-sizing:content]">
        {RANGES.map((d) => (
          <option key={d} value={d}>
            Last {d} days
          </option>
        ))}
      </select>
      {range && <span className="hidden text-ink-2 lg:inline">· {range}</span>}
    </label>
  );
}

function Trend({ value, unit = "%", suffix = "", good = true }) {
  if (value === null || value === undefined) return <span className="text-ink-3">{suffix || "Nothing to compare yet"}</span>;
  const up = value >= 0;
  const tone = up === good ? "text-[#17573D]" : "text-danger";
  return (
    <span>
      <span className={`font-bold ${tone}`}>
        {up ? "▲" : "▼"} {Math.abs(value)}
        {unit}
      </span>{" "}
      <span className="text-ink-2">{suffix}</span>
    </span>
  );
}

function Body({ data }) {
  const c = data.cards;
  const n = (v) => (v ?? 0).toLocaleString();
  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Stat label="Registered members" value={n(c.registered.value)}>
          <span className="font-bold text-[#17573D]">▲ {n(c.registered.new)} new</span> <span className="text-ink-2">last {data.days} days</span>
          {c.registered.invited > 0 && <span className="block text-ink-2">{n(c.registered.invited)} through invites</span>}
        </Stat>
        <Stat label="Daily active" value={n(c.daily_active.value)}>
          <Trend value={c.daily_active.change} suffix={`vs previous ${data.days} days`} />
        </Stat>
        <Stat label="Weekly active" value={n(c.weekly_active.value)} phone={false}>
          <Trend value={c.weekly_active.change} suffix="vs the week before" />
        </Stat>
        <Stat label="Monthly active" value={n(c.monthly_active.value)} phone={false}>
          <span className="font-bold text-navy">{c.monthly_active.share}% of members</span>
        </Stat>
        <Stat label="Onboarding completed" value={`${c.onboarding.value}%`}>
          <span className="text-ink-2">of everyone who joined</span>
        </Stat>
        <Stat label="30-day retention" value={c.retention.value === null ? "—" : `${c.retention.value}%`} phone={false}>
          <span className="text-ink-2">{c.retention.cohort ? `of ${c.retention.cohort} who joined 30–60 days ago` : "No one joined 30–60 days ago"}</span>
        </Stat>
        <Stat label="Inactive 14+ days" value={n(c.inactive.value)}>
          <span className="text-ink-2">no activity for two weeks</span>
        </Stat>
        <Stat label="Came back" value={n(c.came_back.value)} phone={false}>
          <span className="text-ink-2">after a week or more away</span>
        </Stat>
      </section>

      <div className="grid items-start gap-4 md:gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4 md:gap-5">
          {data.attention > 0 && <Attention count={data.attention} className="xl:hidden" />}
          <section aria-labelledby="active-title" className={`${CARD} flex flex-col gap-3 p-5`}>
            <h2 id="active-title" className={H2}>
              Active members per day
            </h2>
            <LineChart
              title="Active members per day"
              data={data.series}
              lines={[
                { key: "active", label: "Daily active", color: "#E8553A" },
                { key: "before", label: `Same day, ${data.days} days earlier`, color: "#9C98A6", dashed: true },
              ]}
            />
          </section>
          <div className="hidden gap-4 md:grid md:grid-cols-2 md:gap-5">
            <section aria-labelledby="signups-title" className={`${CARD} flex flex-col gap-3 p-5`}>
              <h2 id="signups-title" className={H2}>
                New registrations
              </h2>
              <p className="m-0 text-meta text-ink-2">Sign-ups per day</p>
              <LineChart title="New registrations per day" data={data.series} height={190} lines={[{ key: "signups", label: "Sign-ups", color: "#14213D" }]} />
            </section>
            <Activity rows={data.activity} />
          </div>
        </div>
        <div className="flex flex-col gap-4 md:gap-5">
          {data.attention > 0 && <Attention count={data.attention} className="hidden xl:flex" />}
          <States states={data.states} total={data.state_total} />
          {data.funnel && <Funnel steps={data.funnel} />}
        </div>
      </div>
    </div>
  );
}

function Attention({ count, className = "" }) {
  return (
    <section aria-labelledby="attention-title" className={`flex flex-col gap-3 rounded-[22px] bg-navy p-5 text-cream ${className}`}>
      <span className="text-xs font-bold uppercase tracking-[0.06em] text-[#F2A93B]">Needs your attention</span>
      <h2 id="attention-title" className="m-0 font-display text-[22px] font-extrabold leading-tight text-white">
        {count.toLocaleString()} {count === 1 ? "member has" : "members have"} gone quiet for 7–13 days.
      </h2>
      <p className="m-0 text-sm text-cream/85">This is the best moment to reach them, before they count as inactive.</p>
      <div>
        <Link to="/admin/members?state=needs_engagement" className="inline-flex min-h-11 items-center rounded-full bg-coral px-5 text-sm font-bold text-white no-underline hover:brightness-95">
          Review who they are
        </Link>
      </div>
    </section>
  );
}

function Activity({ rows }) {
  const most = Math.max(1, ...rows.map((r) => r.total));
  return (
    <section aria-labelledby="activity-title" className={`${CARD} flex flex-col gap-3 p-5`}>
      <h2 id="activity-title" className={H2}>
        Activity
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-meta">
              <span className="font-semibold text-navy">{r.label}</span>
              <span className="text-right text-ink-2">
                {r.total.toLocaleString()}
                {r.recent !== null && r.recent !== undefined ? ` · ${r.recent.toLocaleString()} this period` : ""}
                {r.note ? ` · ${r.note}` : ""}
              </span>
            </div>
            <span className="block h-2 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
              <span className="block h-full rounded-full bg-navy" style={{ width: `${Math.max(r.total ? 2 : 0, Math.round((r.total / most) * 100))}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Step 51: how many members reached each step, and where people stop. */
function Funnel({ steps }) {
  const total = steps[0]?.count || 0;
  // The biggest drop between two steps in a row (not counting "active this week").
  let drop = null;
  for (let i = 1; i < steps.length - 1; i++) {
    const lost = steps[i - 1].count - steps[i].count;
    if (lost > 0 && (!drop || lost > drop.lost)) drop = { lost, from: steps[i - 1].label, to: steps[i].label };
  }
  return (
    <section aria-labelledby="funnel-title" className={`${CARD} flex flex-col gap-3 p-5`}>
      <div className="flex flex-col gap-0.5">
        <h2 id="funnel-title" className={H2}>
          Where members got to
        </h2>
        <span className="text-meta text-ink-2">All {total.toLocaleString()} members, since launch</span>
      </div>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
        {steps.map((s) => (
          <li key={s.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-meta">
              <span className="font-semibold text-navy">{s.label}</span>
              <span className="text-ink-2">
                <strong className="text-navy">{s.count.toLocaleString()}</strong> · {s.share}%
              </span>
            </div>
            <span className="block h-2 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
              <span
                className={`block h-full rounded-full ${s.key === "active" ? "bg-[#2F6B4F]" : "bg-coral"}`}
                style={{ width: `${Math.max(s.count ? 2 : 0, s.share)}%` }}
              />
            </span>
          </li>
        ))}
      </ol>
      {drop && (
        <p className="m-0 rounded-2xl bg-[#FFF4EA] px-3.5 py-2.5 text-meta text-navy">
          Most people stop between <strong>{drop.from.toLowerCase()}</strong> and <strong>{drop.to.toLowerCase()}</strong>: {drop.lost.toLocaleString()}{" "}
          {drop.lost === 1 ? "member" : "members"}.
        </p>
      )}
    </section>
  );
}

function States({ states, total }) {
  const pct = (count) => (total ? Math.round((count / total) * 100) : 0);
  return (
    <section aria-labelledby="states-title" className={`${CARD} flex flex-col gap-3 p-5`}>
      <div className="flex flex-col gap-0.5">
        <h2 id="states-title" className={H2}>
          Engagement states
        </h2>
        <span className="text-meta text-ink-2">{total.toLocaleString()} members</span>
      </div>
      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
        {states
          .filter((s) => s.count)
          .map((s) => (
            <span key={s.key} style={{ width: `${(s.count / Math.max(1, total)) * 100}%`, background: STATE_STYLE[s.key].bar }} />
          ))}
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {states.map((s) => (
          <li key={s.key} className="border-t border-divider first:border-t-0">
            <Link to={`/admin/members?state=${s.key}`} className="flex min-h-11 items-center justify-between gap-2 py-1.5 no-underline">
              <StateChip state={s.key} />
              <span className="text-sm">
                <strong className="text-navy">{s.count.toLocaleString()}</strong> <span className="text-ink-2">· {pct(s.count)}%</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
