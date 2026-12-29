import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Calendar, Download, Info } from "lucide-react";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import LineChart from "./LineChart";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader } from "./adminParts";
import { downloadCsv, getAnalytics } from "./adminService";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short" });
const MONTH_LONG = new Intl.DateTimeFormat("en-GB", { month: "long" });
const monthOf = (iso) => MONTH.format(new Date(`${iso}T00:00:00`));
const PERIODS = [
  [3, "Last 3 months"],
  [6, "Last 6 months"],
  [12, "Last 12 months"],
];
const n = (v) => (v ?? 0).toLocaleString();

// "Jul – Dec 2026": the months shown, ending with this one.
function span(months) {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth() - (months - 1), 1);
  const year = (d) => d.getFullYear();
  return year(start) === year(end)
    ? `${MONTH.format(start)} – ${MONTH.format(end)} ${year(end)}`
    : `${MONTH.format(start)} ${year(start)} – ${MONTH.format(end)} ${year(end)}`;
}

function Bar({ label, right, pct, tone = "bg-coral", note }) {
  return (
    <li>
      <div className="mb-1.5 flex items-start justify-between gap-3 text-sm">
        <span className="text-navy">{label}</span>
        <span className="flex-none text-right text-ink-2">
          {right}
          {note && <span className="font-semibold text-[#9A3412]"> · {note}</span>}
        </span>
      </div>
      <div className="h-2.5 rounded-full bg-[#F1E7DC]" aria-hidden="true">
        <div className={`h-2.5 rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </li>
  );
}

// Retention cells: deeper coral for a higher share (one hue, light to dark).
function cellTone(pct, first) {
  if (first) return "bg-coral text-white";
  if (pct >= 60) return "bg-[#EE7F5C] text-white";
  if (pct >= 45) return "bg-[#F29B7E] text-navy";
  if (pct >= 30) return "bg-[#F6B7A1] text-navy";
  if (pct >= 15) return "bg-[#F9D3C4] text-navy";
  return "bg-[#FCE8E0] text-navy";
}

/** AdminAnalytics.html: how people use Becoming over time. */
export default function AdminAnalytics() {
  const { relock } = useAdmin();
  const toast = useToast();
  const { hash } = useLocation();
  const [months, setMonths] = useState(6);
  const [compare, setCompare] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getAnalytics({ months, compare: compare ? "true" : undefined })
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [months, compare, relock]);
  useEffect(() => {
    load();
  }, [load]);

  // "See the data" on AI insights links to a section here.
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [data, hash]);

  async function exportReport() {
    setBusy(true);
    try {
      await downloadCsv("/api/admin/analytics.csv", { months }, "becoming-analytics.csv");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <LoadError what="analytics" onRetry={load} />;

  const active = data
    ? data.active.map((row, i) => ({ ...row, before: compare ? data.active_before[i]?.monthly : undefined }))
    : [];
  const regs = data ? data.registrations.map((row, i) => ({ ...row, before: compare ? data.registrations_before[i]?.count : undefined })) : [];
  const lines = [
    { key: "monthly", label: "Monthly active", color: "#14213D" },
    { key: "weekly", label: "Weekly active", color: "#E8573A" },
    { key: "daily", label: "Daily active", color: "#F2A93B" },
    ...(compare ? [{ key: "before", label: "Monthly active, period before", color: "#9A96A6", dashed: true }] : []),
  ];
  const funnelTotal = data?.funnel[0]?.count ?? 0;
  const c = data?.community;

  return (
    <>
      <PageHeader
        title="Analytics"
        intro="How people use Becoming over time. Built from activity dates and counts, never from what people write."
        actions={
          <Button variant="secondary" size="sm" onClick={exportReport} disabled={busy || !data} className="hidden md:inline-flex">
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
            {busy ? "Exporting…" : "Export report"}
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <label className="relative inline-flex min-h-11 w-full items-center gap-2 rounded-full border border-line bg-white pl-4 pr-3 text-sm font-bold text-navy md:w-auto">
          <Calendar size={15} strokeWidth={1.8} aria-hidden="true" />
          <span className="sr-only">Period</span>
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="flex-1 bg-transparent font-bold outline-none">
            {PERIODS.map(([v, text]) => (
              <option key={v} value={v}>
                {text} · {span(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="relative hidden min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-bold text-navy md:inline-flex">
          <span className="sr-only">Compare</span>
          <select value={compare ? "previous" : "none"} onChange={(e) => setCompare(e.target.value === "previous")} className="bg-transparent font-bold outline-none">
            <option value="none">Compare to: nothing</option>
            <option value="previous">Compare to: previous period</option>
          </select>
        </label>
      </div>

      {!data ? (
        <Skeleton className="h-[600px] rounded-[22px]" />
      ) : (
        <div className="flex flex-col gap-5">
          <section id="active" aria-labelledby="active-h" className={`${CARD} scroll-mt-4 p-5`}>
            <h2 id="active-h" className={H2}>
              Active members
            </h2>
            <p className="m-0 mb-3 mt-1 text-sm text-ink-2">
              Daily, weekly and monthly active members. "Active" means doing something, like ticking a habit or writing in the journal, not just opening the app.
              {compare && data.totals.monthly_active_before !== null && ` Last month: ${n(data.totals.monthly_active)} monthly active, against ${n(data.totals.monthly_active_before)} a period before.`}
            </p>
            <LineChart title="Active members by month" lines={lines} data={active} labelOf={monthOf} height={300} />
          </section>

          <div className="grid items-start gap-5 md:grid-cols-2">
            <section aria-labelledby="regs-h" className={`${CARD} hidden p-5 md:block`}>
              <h2 id="regs-h" className={H2}>
                Registrations
              </h2>
              <p className="m-0 mb-3 mt-1 text-sm text-ink-2">
                {n(data.totals.registrations)} joined in the last {months} months
                {compare && data.totals.registrations_before !== null ? `, against ${n(data.totals.registrations_before)} the period before` : ""}.
              </p>
              <LineChart
                title="Registrations by month"
                lines={[{ key: "count", label: "Registrations", color: "#14213D" }, ...(compare ? [{ key: "before", label: "Period before", color: "#9A96A6", dashed: true }] : [])]}
                data={regs}
                labelOf={monthOf}
                height={240}
              />
            </section>

            <section id="adoption" aria-labelledby="adopt-h" className={`${CARD} order-last scroll-mt-4 p-5 md:order-none`}>
              <h2 id="adopt-h" className={H2}>
                Feature adoption
              </h2>
              <p className="m-0 mb-4 mt-1 text-sm text-ink-2">Share of the {n(data.active_30)} members active in the last 30 days who used each feature</p>
              <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                {data.adoption.map((a) => (
                  <Bar key={a.key} label={a.label} right={`${a.pct}% of monthly active`} pct={a.pct} tone="bg-navy" />
                ))}
              </ul>
            </section>

            <section id="onboarding" aria-labelledby="onb-h" className={`${CARD} scroll-mt-4 p-5`}>
              <h2 id="onb-h" className={H2}>
                <span className="hidden md:inline">Onboarding: where people drop off</span>
                <span className="md:hidden">Onboarding drop-off</span>
              </h2>
              <p className="m-0 mb-4 mt-1 text-sm text-ink-2">
                {MONTH_LONG.format(new Date(`${data.funnel_month}T00:00:00`))} sign-ups so far{funnelTotal === 0 ? ": nobody yet" : ""}
              </p>
              <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                {data.funnel.map((row) => (
                  <Bar key={row.label} label={row.label} right={`${n(row.count)} · ${row.pct}%`} pct={row.pct} note={row.biggest ? "biggest drop" : null} />
                ))}
              </ul>
            </section>

            <section id="retention" aria-labelledby="ret-h" className={`${CARD} hidden scroll-mt-4 p-5 md:block`}>
              <h2 id="ret-h" className={H2}>
                Retention by month joined
              </h2>
              <p className="m-0 mb-4 mt-1 text-sm text-ink-2">Share of each month's sign-ups who were active in each month after joining</p>
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-sm">
                  <thead>
                    <tr className="text-xs font-semibold text-ink-2">
                      <th scope="col" className="px-2 py-2 text-left">
                        Joined
                      </th>
                      {data.retention.map((_, i) => (
                        <th key={i} scope="col" className="px-1 py-2 font-semibold">
                          Month {i}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.retention.map((row) => (
                      <tr key={row.date}>
                        <th scope="row" className="px-2 py-2 text-left font-bold text-navy">
                          {monthOf(row.date)}
                          <span className="block text-[11px] font-normal text-ink-2">{n(row.joined)} joined</span>
                        </th>
                        {data.retention.map((_, i) => {
                          const pct = row.months[i];
                          return (
                            <td key={i} className="p-0">
                              {pct !== undefined && (
                                <span className={`flex h-10 min-w-[54px] items-center justify-center rounded-lg text-xs font-bold ${cellTone(pct, i === 0)}`}>{pct}%</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section id="community" aria-labelledby="com-h" className={`${CARD} hidden scroll-mt-4 p-5 md:block`}>
            <h2 id="com-h" className={`${H2} mb-4`}>
              Community and programmes
            </h2>
            <div className="grid grid-cols-4 gap-4">
              <Tile label="Circle posts and replies" value={n(c.posts)} note={`${n(c.posts_month)} this month${c.posts_change !== null ? ` (${c.posts_change >= 0 ? "+" : ""}${c.posts_change}% on last month)` : ""}`} />
              <Tile label="Challenge participants" value={n(c.challenge_joins)} note={`${n(c.live_challenges)} live ${c.live_challenges === 1 ? "challenge" : "challenges"}`} />
              <Tile label="30 Days of Becoming" value={n(c.thirty_started)} note={`started · ${n(c.thirty_finished)} finished`} />
              <Tile label="Journeys completed" value={n(c.journeys_completed)} note={`${n(c.journeys_completed_month)} this month`} />
            </div>
          </section>

          <p className="m-0 flex items-start gap-2 text-xs text-ink-2">
            <Info size={14} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            Counted from dates only, never from what anyone wrote. Updated {new Date(data.computed_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}; numbers refresh every hour.
          </p>
        </div>
      )}
    </>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className="rounded-[18px] border border-line p-4">
      <div className="text-sm text-ink-2">{label}</div>
      <div className="mt-1 font-display text-[30px] font-extrabold leading-tight text-navy">{value}</div>
      <div className="text-xs text-ink-2">{note}</div>
    </div>
  );
}
