import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Calendar, Lock } from "lucide-react";
import { LoadError, Skeleton } from "../../../components/ui";
import LineChart from "../../admin/LineChart";
import { getManageAnalytics } from "../../safety/safetyService";
import { CARD, CardHead, PillSelect, Tile, n } from "./manageParts";

const LONG = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long" });

/** One community's analytics, for its admins (CommAnalytics.html). */
export default function AnalyticsPage() {
  const { circle } = useOutletContext();
  const [months, setMonths] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return getManageAnalytics(circle.id, months).then(setData).catch(setError);
  }, [circle.id, months]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const started = LONG.format(new Date(circle.created_at));
  const t = data?.tiles;
  const retention = data?.retention;

  return (
    <div className="flex flex-col gap-4 px-4 md:gap-5 md:px-0">
      <PillSelect label="Period" value={months} onChange={(v) => setMonths(Number(v))} icon={<Calendar size={15} strokeWidth={1.8} aria-hidden="true" />} className="w-fit">
        <option value={0}>Since {started}</option>
        <option value={3}>Last 3 months</option>
        <option value={6}>Last 6 months</option>
      </PillSelect>

      {error ? (
        <div className={CARD}>
          <LoadError what="this community's analytics" onRetry={load} />
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-[120px] w-full" rounded="rounded-card" />
          <Skeleton className="h-[420px] w-full" rounded="rounded-card" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
            <Tile label={<><span className="md:hidden">Members</span><span className="hidden md:inline">Total members</span></>} value={n(t.members)} up={t.members_growth} unit="%" note={t.members_growth ? (data.since_start ? "since it started" : "in this period") : null} />
            <Tile label="Monthly active" value={n(t.monthly_active)} note={`${t.monthly_share}% of members`} />
            <Tile label={<><span className="md:hidden">Posts</span><span className="hidden md:inline">Posts and comments</span></>} value={n(t.posts_comments)} up={t.posts_change} unit="%" note={t.posts_change ? "this month" : null} />
            <Tile label="Challenge participation" value={n(t.challenge_people)} note={t.challenge_label ?? "No circle challenges yet"} />
            <Tile label="Weekly check-ins" value={n(t.checkins)} note="last 30 days" className="hidden md:flex" />
          </div>

          <section className={`p-5 ${CARD}`}>
            <CardHead title="Engagement over time" />
            <LineChart
              title="People active each week and new members"
              lines={[
                { key: "active", label: "Weekly active", color: "#E8573A" },
                { key: "new", label: "New members", color: "#14213D" },
              ]}
              data={data.series}
              height={300}
            />
          </section>

          <div className="grid gap-4 md:grid-cols-2 md:gap-5">
            <section className={`hidden p-5 md:block ${CARD}`}>
              <CardHead title="Inactive member trend" intro={'Members with no posts or replies here for 30 days. A good moment for a "come back Saturday" check-in.'} />
              <LineChart title="Members inactive for 30 days or more" lines={[{ key: "inactive", label: "Inactive 30+ days", color: "#8C8A98" }]} data={data.series} height={240} />
            </section>
            <section className={`p-5 ${CARD}`}>
              <CardHead title="Member retention" intro={retention.month ? `Of the ${retention.joined} ${retention.joined === 1 ? "person" : "people"} who joined in ${MONTH.format(new Date(`${retention.month}T00:00:00`))}` : null} />
              {retention.rows.length ? (
                <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                  {retention.rows.map((r) => (
                    <li key={r.after} className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-semibold text-navy">{r.after === 1 ? "Still active after 1 month" : `After ${r.after} months`}</span>
                        <span className="text-ink-2 tabular">{r.pct === null ? "Not yet" : `${r.pct}%`}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#F1E8DE]" aria-hidden="true">
                        <div className="h-full rounded-full bg-coral" style={{ width: `${r.pct ?? 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-sm text-ink-2">This shows once people have been members for a full month.</p>
              )}
            </section>
          </div>

          <p className="m-0 flex items-start gap-2.5 rounded-[14px] border border-dashed border-[#D9C8F0] px-4 py-3 text-[13px] text-ink-2">
            <Lock size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            You see numbers for the communities you manage only. "Active" means posting or replying here. Nothing comes from members' private journeys, journals or messages.
          </p>
        </>
      )}
    </div>
  );
}
