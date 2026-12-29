import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Check, Lock } from "lucide-react";
import { Avatar, Button, LoadError, Skeleton, Textarea, useToast } from "../../../components/ui";
import { identityHeading } from "../../../lib/identity";
import { decideReport, getCircleReports, getModeratorHome } from "../../safety/safetyService";
import { CARD, CardHead } from "./manageParts";

const TYPE = { post: "Post", comment: "Reply", member: "Member" };

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

function joined(value) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  return days < 1 ? "Joined today" : days === 1 ? "Joined yesterday" : `Joined ${days} days ago`;
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** A moderator's own dashboard for one circle (ModeratorHome.html). */
export default function ModeratorHome() {
  const { circle, reload } = useOutletContext();
  const [home, setHome] = useState(null);
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    return Promise.all([getModeratorHome(circle.id), getCircleReports(circle.id, "open")])
      .then(([h, r]) => {
        setHome(h);
        setReports(r);
      })
      .catch(setError);
  }, [circle.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <div className={`mx-4 md:mx-0 ${CARD}`}><LoadError what="your dashboard" onRetry={load} /></div>;
  if (!home || !reports)
    return (
      <div className="flex flex-col gap-3 px-4 md:px-0" aria-hidden="true">
        <Skeleton className="h-[136px] w-full" rounded="rounded-card" />
        <Skeleton className="h-[320px] w-full" rounded="rounded-card" />
      </div>
    );

  const done = () => {
    load();
    reload();
  };
  const summary =
    home.open_reports || home.to_welcome
      ? `${plural(home.open_reports, "report", "reports")} to look at and ${plural(home.to_welcome, "new person", "new people")} to welcome.`
      : "Nothing waiting right now.";

  return (
    <div className="flex flex-col gap-4 px-4 md:gap-5 md:px-0">
      <section className="flex flex-col gap-4 rounded-card bg-navy p-5 text-white md:flex-row md:items-center md:justify-between md:p-7">
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-[#F2A93B]">
            {home.role === "moderator" ? "Moderator" : "Community admin"} · {circle.name}
          </span>
          <h2 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
            {greeting()}, {home.first_name}.
          </h2>
          <p className="m-0 text-sm text-white/85 md:text-[15px]">{summary} Thank you for keeping this a good place to grow.</p>
        </div>
        <dl className="m-0 grid grid-cols-3 gap-2.5 md:flex">
          {[
            [home.open_reports, "Open reports"],
            [home.handled_this_month, "Handled this month"],
            [home.to_welcome, "To welcome"],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col gap-1 rounded-[14px] bg-white/10 px-3.5 py-3 md:min-w-[100px]">
              <dd className="m-0 font-display text-2xl font-bold leading-none tabular">{value}</dd>
              <dt className="text-xs text-white/80">{label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-4 md:grid-cols-[1fr_406px] md:gap-5">
        <div className="flex flex-col gap-4 md:gap-5">
          <section className={`p-5 ${CARD}`}>
            <CardHead
              title="Reports to review"
              action={
                <Link to="moderation" className="text-[13px] font-semibold text-coral">
                  Open moderation
                </Link>
              }
            />
            {reports.length ? (
              <ul className="m-0 list-none p-0">
                {reports.slice(0, 5).map((r) => (
                  <ReportRow key={`${r.target_type}:${r.target_id}`} report={r} circle={circle} onDone={done} />
                ))}
              </ul>
            ) : (
              <p className="m-0 border-t border-divider pt-3.5 text-sm text-ink-2">Nothing to review. When someone reports a post, reply or member, it shows up here.</p>
            )}
          </section>

          <section className={`p-5 ${CARD}`}>
            <CardHead title="New members to welcome" />
            {home.welcome.length ? (
              <ul className="m-0 list-none p-0">
                {home.welcome.map(({ person, joined_at }) => (
                  <li key={person.id} className="flex items-center gap-3 border-t border-divider py-3.5">
                    <Avatar name={person.name} photoId={person.photo_id} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <Link to={`/u/${person.username}`} className="truncate text-sm font-semibold text-navy no-underline">
                        {person.name}
                      </Link>
                      <span className="truncate text-xs text-ink-2">
                        {joined(joined_at)} · {person.headline ? identityHeading(person.headline) : "no introduction yet"}
                      </span>
                    </span>
                    <Button to={`/messages?to=${encodeURIComponent(person.username)}`} variant="secondary" size="sm">
                      Say hello
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 border-t border-divider pt-3.5 text-sm text-ink-2">Everyone who joined this week has said hello already.</p>
            )}
          </section>
        </div>

        <div className="hidden flex-col gap-4 md:flex md:gap-5">
          <section className={`p-5 ${CARD}`}>
            <CardHead title="What you can do here" />
            <ul className="m-0 flex list-none flex-col gap-3.5 p-0 text-sm text-navy">
              {[
                [true, "Review reports, and remove posts and replies"],
                [true, "Warn and mute members, and escalate serious incidents"],
                [true, "Welcome new members and answer join requests"],
                [home.can_announce, `Post announcements${home.owner_name ? ` (allowed by ${home.owner_name.split(" ")[0]})` : ""}`],
                [false, "Change settings, roles or rules"],
                [false, "See other communities or community analytics"],
              ].map(([ok, text]) => (
                <li key={text} className={`flex items-start gap-2.5 ${ok ? "" : "text-ink-2"}`}>
                  {ok ? <Check size={15} strokeWidth={2} className="mt-0.5 flex-none text-[#1F7A4D]" aria-label="You can" /> : <Lock size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-label="You can't" />}
                  {text}
                </li>
              ))}
            </ul>
            {home.owner_name && <p className="m-0 mt-4 text-xs text-ink-2">Your permissions are set by the community admin, {home.owner_name}.</p>}
          </section>
          {home.rules.length > 0 && (
            <section className={`p-5 ${CARD}`}>
              <CardHead title="Guidelines at a glance" />
              <ol className="m-0 flex list-none flex-col gap-3.5 p-0 text-sm text-navy">
                {home.rules.map((rule, i) => (
                  <li key={rule} className="flex gap-3">
                    <span className="font-semibold text-coral">{i + 1}</span>
                    {rule}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportRow({ report, circle, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [escalating, setEscalating] = useState(false);
  const [note, setNote] = useState("");
  const member = report.target_type === "member";

  async function decide(decision) {
    setBusy(decision);
    try {
      await decideReport(circle.id, { target_type: report.target_type, target_id: report.target_id, decision, note: note.trim() || null });
      toast.show(
        {
          remove: member ? `${report.person?.name ?? "The member"} was removed from the circle.` : `The ${TYPE[report.target_type].toLowerCase()} was removed.`,
          warn: `${report.person?.name ?? "The member"} was warned. They'll see why.`,
          escalate: "Passed to the Becoming team. They'll decide what happens next.",
          dismiss: "Report dismissed.",
        }[decision],
      );
      onDone();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(null);
    }
  }

  const chip = "inline-flex items-center rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-navy";
  return (
    <li className="flex flex-col gap-2.5 border-t border-divider py-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={chip}>{TYPE[report.target_type]}</span>
        <span className={chip}>{report.reason_label}</span>
        <span className="text-xs text-ink-2">{plural(report.count, "report", "reports")}</span>
      </div>
      <p className="m-0 text-[15px] text-navy">
        {member ? `${report.person?.name ?? "Unknown member"}${report.details?.[0] ? ` · ${report.details[0]}` : ""}` : `“${report.content}”`}
      </p>
      {escalating ? (
        <div className="flex flex-col gap-2">
          <Textarea label="Note for the Becoming team" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="What happened and what you've done so far" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => decide("escalate")} disabled={!note.trim() || busy}>
              {busy === "escalate" ? "Sending…" : "Send to the Becoming team"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEscalating(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(!member || circle.can_manage) && (
            <Button size="sm" variant="secondary" onClick={() => decide("remove")} disabled={!!busy}>
              {busy === "remove" ? "Removing…" : "Remove"}
            </Button>
          )}
          {report.person && !report.person.is_me && (
            <Button size="sm" variant="secondary" onClick={() => decide("warn")} disabled={!!busy}>
              {busy === "warn" ? "Warning…" : "Warn"}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setEscalating(true)} disabled={!!busy}>
            Escalate
          </Button>
          <Button size="sm" variant="ghost" onClick={() => decide("dismiss")} disabled={!!busy}>
            {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
          </Button>
        </div>
      )}
    </li>
  );
}
