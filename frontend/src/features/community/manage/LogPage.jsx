import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { EmptyState, LoadError, Skeleton } from "../../../components/ui";
import { getActivityLog, getLogPeople } from "../../safety/safetyService";
import { CARD, PillSelect, RoleChip } from "./manageParts";

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const when = (value) => WHEN.format(new Date(value)).replace(" at", ",");

const KINDS = [
  ["", "Any action"],
  ["content", "Removed posts and replies"],
  ["members", "Warnings, mutes and bans"],
  ["roles", "Role changes"],
  ["reports", "Reports"],
  ["settings", "Settings"],
];
const PERIODS = [
  [7, "Last 7 days"],
  [30, "Last 30 days"],
  [90, "Last 90 days"],
  [365, "Last year"],
  [0, "All time"],
];

/** "Member or content": who it was about, or what was taken down or changed. */
function subject(a) {
  if (a.action === "settings") return a.changed ?? "Community settings";
  const quote = a.content?.body ? `“${a.content.body.length > 60 ? `${a.content.body.slice(0, 59)}…` : a.content.body}”` : null;
  return [a.target, quote].filter(Boolean).join(" · ") || "—";
}
const why = (a) => [a.reason, a.note].filter(Boolean).join(" · ") || "—";

/** The community's activity log, for its admins (CommLog.html). */
export default function LogPage() {
  const { circle } = useOutletContext();
  const [actor, setActor] = useState("");
  const [kind, setKind] = useState("");
  const [days, setDays] = useState(30);
  const [people, setPeople] = useState([]);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getLogPeople(circle.id)
      .then(setPeople)
      .catch(() => setPeople([]));
  }, [circle.id]);
  const load = useCallback(() => {
    setError(null);
    return getActivityLog(circle.id, { actor, kind, days }).then(setRows).catch(setError);
  }, [circle.id, actor, kind, days]);
  useEffect(() => {
    setRows(null);
    load();
  }, [load]);

  let body;
  if (error) body = <LoadError what="the activity log" onRetry={load} />;
  else if (!rows)
    body = (
      <div className="flex flex-col gap-3 p-5" aria-hidden="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  else if (!rows.length)
    body = (
      <EmptyState title="Nothing here">
        {actor || kind || days ? "No actions match these filters. Try a longer period." : "Every action admins and moderators take in this community is recorded here."}
      </EmptyState>
    );

  return (
    <div className="flex flex-col gap-4 px-4 md:px-0">
      <div className="flex flex-wrap gap-2">
        <PillSelect label="Who" value={actor} onChange={setActor}>
          <option value="">Anyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </PillSelect>
        <PillSelect label="Action" value={kind} onChange={setKind}>
          {KINDS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </PillSelect>
        <PillSelect label="Period" value={days} onChange={(v) => setDays(Number(v))}>
          {PERIODS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </PillSelect>
      </div>

      {body ? (
        <div className={CARD}>{body}</div>
      ) : (
        <>
          <div className={`hidden overflow-hidden p-2 md:block ${CARD}`}>
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Activity log for {circle.name}</caption>
              <thead>
                <tr className="text-xs font-semibold text-navy">
                  {["When", "Who", "Action", "Member or content", "Reason"].map((h) => (
                    <th key={h} scope="col" className="border-y border-divider bg-[#FAFAF9] px-3 py-2.5 font-semibold first:rounded-tl-[12px] last:rounded-tr-[12px]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="align-middle">
                    <td className="whitespace-nowrap border-b border-divider px-3 py-3.5 text-ink-2">{when(a.created_at)}</td>
                    <td className="border-b border-divider px-3 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <span className="font-semibold text-navy">{a.moderator}</span>
                        <RoleChip role={a.moderator_role} />
                      </div>
                    </td>
                    <td className="border-b border-divider px-3 py-3.5 font-semibold text-navy">{a.title}</td>
                    <td className="max-w-[360px] border-b border-divider px-3 py-3.5 text-navy">{subject(a)}</td>
                    <td className="max-w-[300px] border-b border-divider px-3 py-3.5 text-ink-2">{why(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
            {rows.map((a) => (
              <li key={a.id} className={`flex flex-col gap-2 p-4 ${CARD}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[15px] font-semibold text-navy">{a.title}</span>
                  <time dateTime={a.created_at} className="flex-none text-xs text-ink-2">
                    {when(a.created_at)}
                  </time>
                </div>
                <span className="text-sm text-navy">{subject(a)}</span>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
                  <RoleChip role={a.moderator_role} />
                  <span>
                    {a.moderator} · {why(a)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="m-0 text-[13px] text-ink-2">Shows actions in {circle.name} only. Entries can't be edited or deleted.</p>
    </div>
  );
}
