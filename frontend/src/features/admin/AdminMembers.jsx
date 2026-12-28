import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, Download, Search } from "lucide-react";
import { Avatar, Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, PageHeader, PrivacyNote, StateChip, shortDate } from "./adminParts";
import { downloadCsv, getMembers } from "./adminService";

const FILTERS = [
  { key: "joined", label: "Joined", options: [["", "any time"], ["7", "last 7 days"], ["30", "last 30 days"], ["90", "last 90 days"]] },
  { key: "active", label: "Last active", options: [["", "any time"], ["week", "this week"], ["month", "this month"], ["over_month", "over a month ago"]] },
  { key: "onboarding", label: "Onboarding", options: [["", "any"], ["done", "done"], ["not_done", "not finished"]] },
  { key: "circle", label: "Circle", options: [["", "any"], ["in", "in a circle"], ["none", "no circle"]] },
  { key: "sort", label: "Sort", options: [["last_active", "last active"], ["joined", "newest"], ["name", "name"]] },
];
const KEYS = ["state", "q", "joined", "active", "onboarding", "circle", "sort", "page"];
const TONES = ["blue", "amber", "green", "rose"];

/** AdminUsers.html (desktop) and AdminUsersM.html (phone). */
export default function AdminMembers() {
  const { relock, can } = useAdmin();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(params.get("q") || "");
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined]));
  const key = KEYS.map((k) => params.get(k) || "").join("|");

  const load = useCallback(() => {
    setError("");
    getMembers(Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined])))
      .then(setData)
      .catch((err) => (relock(err), setError(err.message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, relock]);
  useEffect(() => {
    load();
  }, [load]);

  function set(changes) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  }

  // Search as you type, after a short pause.
  useEffect(() => {
    const timer = setTimeout(() => {
      if ((params.get("q") || "") !== search.trim()) set({ q: search.trim() });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function exportCsv() {
    try {
      const { page, ...rest } = filters;
      await downloadCsv("/api/admin/members.csv", rest, "becoming-members.csv");
      toast.show("Exported. This is recorded in the audit log.");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }

  const page = data?.page ?? 1;
  return (
    <>
      <PageHeader
        title="Members"
        intro="Everyone on Becoming, with their activity at a glance. Select a member to see their activity summary."
        actions={
          can("export") && (
            <Button variant="secondary" size="sm" onClick={exportCsv} className="hidden md:inline-flex">
              <Download size={15} strokeWidth={1.8} aria-hidden="true" />
              Export CSV
            </Button>
          )
        }
      />

      <label className="relative mb-3 block md:hidden">
        <span className="sr-only">Search members</span>
        <Search size={16} strokeWidth={1.8} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search members" className="h-12 w-full rounded-full border border-line bg-white pl-11 pr-4 text-sm text-navy outline-none focus:border-navy" />
      </label>

      <div role="group" aria-label="Engagement state" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        <Pill on={!filters.state} onClick={() => set({ state: "" })} label="All" count={data?.all} />
        {(data?.states ?? []).map((s) => (
          <Pill key={s.key} on={filters.state === s.key} onClick={() => set({ state: s.key })} label={s.label} count={s.count} />
        ))}
      </div>

      <div className="mb-4 hidden flex-wrap gap-2 md:flex">
        <label className="relative min-w-[260px] flex-1 lg:max-w-[280px]">
          <span className="sr-only">Search by name or email</span>
          <Search size={16} strokeWidth={1.8} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email" className="h-11 w-full rounded-full border border-line bg-white pl-11 pr-4 text-sm text-navy outline-none focus:border-navy" />
        </label>
        {FILTERS.map((f) => (
          <label key={f.key} className="relative flex h-11 items-center rounded-full border border-line bg-white pl-4 pr-9 text-sm font-semibold text-navy">
            <span aria-hidden="true">{f.label}:&nbsp;</span>
            <select
              aria-label={f.label}
              value={filters[f.key] ?? f.options[0][0]}
              onChange={(e) => set({ [f.key]: e.target.value === f.options[0][0] && f.key !== "sort" ? "" : e.target.value })}
              className="cursor-pointer appearance-none bg-transparent font-semibold outline-none [field-sizing:content]"
            >
              {f.options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <ChevronDown size={14} strokeWidth={1.8} className="pointer-events-none absolute right-3.5" aria-hidden="true" />
          </label>
        ))}
      </div>

      {error && !data ? (
        <LoadError what="members" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-[420px] rounded-[22px]" />
      ) : (
        <>
          <section aria-label="Members" className={`${CARD} overflow-hidden`}>
            {data.members.length === 0 ? (
              <p className="m-0 p-8 text-center text-sm text-ink-2">No members match these filters.</p>
            ) : (
              <>
                <Table rows={data.members} />
                <PhoneList rows={data.members} />
              </>
            )}
          </section>
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-meta text-ink-2">
              {data.total === 0
                ? "Showing 0"
                : `Showing ${(page - 1) * data.per_page + 1}–${Math.min(page * data.per_page, data.total)} of ${data.total.toLocaleString()}`}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => set({ page: String(page + 1) })}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
      <PrivacyNote className="mt-5" />
    </>
  );
}

function Pill({ on, onClick, label, count }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-bold ${on ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:bg-hover"}`}
    >
      {label}
      {count !== undefined && <span className={on ? "text-white/75" : "text-ink-2"}>{count.toLocaleString()}</span>}
    </button>
  );
}

function Table({ rows }) {
  const th = "px-3 py-3 text-left text-xs font-semibold text-ink-2";
  const td = "px-3 py-3 text-sm text-navy";
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse">
        <thead className="bg-[#FBF5EE]">
          <tr>
            <th scope="col" className={`${th} pl-5`}>Member</th>
            <th scope="col" className={th}>Joined</th>
            <th scope="col" className={th}>Last active</th>
            <th scope="col" className={th}>Onboarding</th>
            <th scope="col" className={`${th} text-right`}>Journeys</th>
            <th scope="col" className={`${th} text-right`}>Goals</th>
            <th scope="col" className={`${th} text-right`}>Habit check-ins (30d)</th>
            <th scope="col" className={`${th} text-right`}>Circles</th>
            <th scope="col" className={`${th} pr-5`}>State</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, i) => (
            <tr key={m.id} className="border-t border-divider hover:bg-[#FFFBF6]">
              <td className={`${td} pl-5`}>
                <Link to={`/admin/members/${m.id}`} className="flex items-center gap-3 font-bold text-navy no-underline hover:underline">
                  <Avatar name={m.name} photoId={m.photo_id} size="md" tone={TONES[i % TONES.length]} />
                  {m.name}
                </Link>
              </td>
              <td className={td}>{shortDate(m.joined)}</td>
              <td className={td}>{shortDate(m.last_active)}</td>
              <td className={td}>{m.onboarding === "done" ? "Done" : <span className="rounded-full bg-[#FDF0D5] px-2.5 py-1 text-xs font-bold text-[#6E4210]">{m.onboarding}</span>}</td>
              <td className={`${td} text-right`}>{m.journeys}</td>
              <td className={`${td} text-right`}>{m.goals}</td>
              <td className={`${td} text-right`}>{m.checkins}</td>
              <td className={`${td} text-right`}>{m.circles}</td>
              <td className={`${td} pr-5`}>
                <StateChip state={m.state} small />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PhoneList({ rows }) {
  return (
    <ul className="m-0 list-none px-4 py-1 md:hidden">
      {rows.map((m, i) => (
        <li key={m.id} className="border-t border-divider first:border-t-0">
          <Link to={`/admin/members/${m.id}`} className="flex items-center gap-3 py-3.5 no-underline">
            <Avatar name={m.name} photoId={m.photo_id} size="md" tone={TONES[i % TONES.length]} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-bold text-navy">{m.name}</span>
              <span className="text-xs text-ink-2">
                {m.last_active ? `Last active ${shortDate(m.last_active)}` : "Not active yet"} · {m.journeys} {m.journeys === 1 ? "journey" : "journeys"} · {m.checkins} check-ins
              </span>
            </span>
            <StateChip state={m.state} small />
          </Link>
        </li>
      ))}
    </ul>
  );
}
