import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { ChevronRight, Flag, Heart, Pin, Users } from "lucide-react";
import { Button, LoadError, Skeleton } from "../../../components/ui";
import LineChart from "../../admin/LineChart";
import { getManageOverview } from "../../safety/safetyService";
import { CategoryDot } from "../circles/circleStyle";
import ModeratorHome from "./ModeratorHome";
import { CARD, CardHead, Tile, n } from "./manageParts";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" });

function ago(value) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days < 1) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** The first tab: admins see the overview, moderators their dashboard. */
export default function ManageHome() {
  const { circle } = useOutletContext();
  return circle.can_manage ? <OverviewPage /> : <ModeratorHome />;
}

/** The community admin's overview (CommOverview.html). */
function OverviewPage() {
  const { circle } = useOutletContext();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    setError(null);
    return getManageOverview(circle.id).then(setData).catch(setError);
  }, [circle.id]);
  useEffect(() => {
    load();
  }, [load, circle.pending_requests, circle.open_reports]);

  if (error) return <div className={`mx-4 md:mx-0 ${CARD}`}><LoadError what="the overview" onRetry={load} /></div>;
  if (!data)
    return (
      <div className="flex flex-col gap-3 px-4 md:px-0" aria-hidden="true">
        <Skeleton className="hidden h-[190px] w-full md:block" rounded="rounded-card" />
        <Skeleton className="h-[120px] w-full" rounded="rounded-card" />
        <Skeleton className="h-[320px] w-full" rounded="rounded-card" />
      </div>
    );

  const s = data.stats;
  return (
    <div className="flex flex-col gap-4 px-4 md:gap-5 md:px-0">
      <Banner circle={circle} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
        <Tile label="Members" value={n(s.members)} up={s.new_this_month || null} note={s.new_this_month ? "new this month" : null} />
        <Tile label="Active this week" value={n(s.active_week)} up={s.active_change || null} note={s.active_change ? "vs last week" : null} />
        <Tile label={<><span className="md:hidden">Join requests</span><span className="hidden md:inline">Pending requests</span></>} value={n(s.requests)} />
        <Tile label="Posts and comments" value={n(s.posts_comments)} up={s.posts_change} unit="%" note={s.posts_change ? "this month" : null} className="hidden md:flex" />
        <Tile label="Open reports" value={n(s.reports)} />
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_410px] md:gap-5">
        <div className="hidden flex-col gap-4 md:flex md:gap-5">
          <section className={`p-5 ${CARD}`}>
            <CardHead
              title="Growth"
              action={
                <Link to="../analytics" className="text-[13px] font-semibold text-coral">
                  Full analytics
                </Link>
              }
            />
            <LineChart
              title="Members and people active each week"
              lines={[
                { key: "members", label: "Members", color: "#14213D" },
                { key: "active", label: "Active each week", color: "#E8573A" },
              ]}
              data={data.growth}
              height={220}
            />
          </section>
          <section className={`p-5 ${CARD}`}>
            <CardHead title="Most active discussions" />
            {data.discussions.length ? (
              <ul className="m-0 list-none p-0">
                {data.discussions.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 border-t border-divider py-3.5">
                    <Link to={`/community/posts/${d.id}`} className="flex min-w-0 flex-col gap-0.5 text-navy no-underline hover:no-underline">
                      <span className="truncate text-sm font-semibold">{d.title}</span>
                      <span className="text-xs text-ink-2">
                        {d.author} · {d.replies} {d.replies === 1 ? "reply" : "replies"}
                      </span>
                    </Link>
                    {(d.pinned || d.checkin) && (
                      <span className="inline-flex flex-none items-center gap-1 rounded-[10px] bg-cream px-2.5 py-1.5 text-xs font-semibold text-navy">
                        <Pin size={12} strokeWidth={1.8} aria-hidden="true" />
                        {d.pinned ? "Pinned" : "Check-in"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-sm text-ink-2">No posts yet. When members start talking, the busiest threads show here.</p>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-4 md:gap-5">
          <Waiting waiting={data.waiting} />
          <ComingUp items={data.coming_up} />
        </div>
      </div>
    </div>
  );
}

function Banner({ circle }) {
  return (
    <section className="relative hidden overflow-hidden rounded-card bg-[#E36F55] md:block" aria-label="About this community">
      <svg viewBox="0 0 1180 190" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d="M0 120 C 260 60, 520 40, 760 70 S 1080 120, 1180 100 L1180 0 L0 0 Z" fill="#E36F55" />
        <path d="M560 0 C 700 60, 900 70, 1180 40 L1180 0 Z" fill="#F2A27E" opacity=".7" />
        <path d="M0 158 C 300 128, 520 134, 700 152 S 1000 176, 1180 160 L1180 190 L0 190 Z" fill="#14213D" />
      </svg>
      <div className="relative flex min-h-[190px] max-w-[720px] flex-col gap-2 px-7 pb-14 pt-7 text-navy">
        <span className="flex flex-wrap items-center gap-1 text-[13px] font-semibold">
          {circle.visibility === "private" ? "Private" : "Public"} community ·
          <CategoryDot category={circle.category} long />
        </span>
        <p className="m-0 text-[17px] leading-snug">{circle.purpose}</p>
      </div>
    </section>
  );
}

function Waiting({ waiting }) {
  const rows = [
    {
      to: "../requests",
      icon: Users,
      tone: "bg-[#E3ECFA] text-[#2E4F8A]",
      title: `${waiting.requests} join ${waiting.requests === 1 ? "request" : "requests"}`,
      line: waiting.oldest_request ? `Oldest from ${ago(waiting.oldest_request)}` : "Nobody waiting",
    },
    {
      to: "../moderation",
      icon: Flag,
      tone: "bg-[#FCE4E1] text-danger",
      title: `${waiting.reports} ${waiting.reports === 1 ? "report" : "reports"} to review`,
      line: waiting.reports ? "Posts, replies or members people flagged" : "Nothing reported",
    },
    {
      to: "../members?status=new",
      icon: Heart,
      tone: "bg-[#FCE3D9] text-coral",
      title: `${waiting.welcome} new ${waiting.welcome === 1 ? "member" : "members"} to welcome`,
      line: "Joined this week, no introduction yet",
    },
  ];
  return (
    <section className={`p-5 ${CARD}`}>
      <CardHead title="Waiting for you" />
      <ul className="m-0 list-none p-0">
        {rows.map((r) => (
          <li key={r.to} className="border-t border-divider">
            <Link to={r.to} className="flex items-center gap-3 py-3.5 text-navy no-underline hover:no-underline">
              <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-[12px] ${r.tone}`} aria-hidden="true">
                <r.icon size={17} strokeWidth={1.8} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">{r.title}</span>
                <span className="text-xs text-ink-2">{r.line}</span>
              </span>
              <ChevronRight size={16} strokeWidth={1.8} className="text-ink-2" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ComingUp({ items }) {
  return (
    <section className={`p-5 ${CARD}`}>
      <CardHead
        title="Coming up"
        action={
          <Button to="../activities" variant="secondary" size="sm">
            Plan activity
          </Button>
        }
      />
      {items.length ? (
        <ul className="m-0 list-none p-0">
          {items.map((item) => {
            const day = new Date(`${item.date}T00:00:00`);
            const body = (
              <>
                <span className="flex w-12 flex-none flex-col items-center rounded-[12px] bg-cream py-1.5" aria-hidden="true">
                  <span className="text-[11px] font-bold uppercase text-coral">{WEEKDAY.format(day)}</span>
                  <span className="font-display text-xl font-bold leading-none text-navy">{day.getDate()}</span>
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold text-navy">{item.title}</span>
                  <span className="text-xs text-ink-2">{item.detail}</span>
                </span>
              </>
            );
            return (
              <li key={`${item.kind}${item.id ?? ""}`} className="border-t border-divider">
                {item.kind !== "checkin" ? (
                  <Link to={item.kind === "challenge" ? `/community/challenges/${item.id}` : "../activities"} className="flex items-center gap-3.5 py-3.5 no-underline hover:no-underline">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3.5 py-3.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-sm text-ink-2">Nothing planned yet. Plan an event, a weekly check-in or a challenge for this circle.</p>
      )}
    </section>
  );
}
