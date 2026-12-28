import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown, Download } from "lucide-react";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, PageHeader } from "./adminParts";
import { downloadCsv, getAudit } from "./adminService";

const KEYS = ["actor", "role", "action", "community", "days", "page"];
const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const PERIODS = [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last year"]];

const ROLE_STYLE = {
  super_admin: "bg-navy text-white",
  analyst: "bg-[#E3F0E6] text-[#17573D]",
  community_admin: "bg-[#FBDCCB] text-[#8A2F0A]",
  moderator: "bg-[#EEE6F7] text-[#4B2A86]",
  system: "bg-sand text-navy",
};

/** AdminAudit.html (desktop) and AdminAuditM.html (phone). */
export default function AdminAudit() {
  const { relock } = useAdmin();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || (k === "days" ? "7" : undefined)]));
  const key = KEYS.map((k) => params.get(k) || "").join("|");

  const load = useCallback(() => {
    setError("");
    getAudit(filters)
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

  async function exportCsv() {
    try {
      const { page, ...rest } = filters;
      await downloadCsv("/api/admin/audit.csv", rest, "becoming-audit-log.csv");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }

  const f = data?.filters;
  const selects = [
    { key: "actor", label: "Any admin", options: (f?.actors ?? []).map((a) => [a.id, a.name]) },
    { key: "role", label: "Any role", options: (f?.roles ?? []).map((r) => [r.key, r.label]) },
    { key: "action", label: "Any action", options: (f?.actions ?? []).map((a) => [a, a]) },
    { key: "community", label: "All communities", options: (f?.communities ?? []).map((c) => [c.id, c.name]) },
  ];
  const page = data?.page ?? 1;

  return (
    <>
      <PageHeader
        title="Audit log"
        intro="Every important admin action across Becoming: who did it, to whom, when and why."
        actions={
          <Button variant="secondary" size="sm" onClick={exportCsv}>
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
            Export
          </Button>
        }
      />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        {selects.map((s) => (
          <Select key={s.key} label={s.label} value={filters[s.key] || ""} onChange={(v) => set({ [s.key]: v })} options={[["", s.label], ...s.options]} />
        ))}
        <Select label="Period" value={filters.days} onChange={(v) => set({ days: v })} options={PERIODS} />
      </div>

      {error && !data ? (
        <LoadError what="the audit log" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-[420px] rounded-[22px]" />
      ) : (
        <>
          <section aria-label="Audit log entries" className={`${CARD} overflow-hidden`}>
            {data.entries.length === 0 ? (
              <p className="m-0 p-8 text-center text-sm text-ink-2">Nothing recorded for these filters.</p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse">
                    <thead className="bg-[#FBF5EE]">
                      <tr>
                        {["When", "Who", "Action", "Affected", "Reason"].map((h) => (
                          <th key={h} scope="col" className="px-4 py-3 text-left text-xs font-semibold text-ink-2 first:pl-5">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.entries.map((e) => (
                        <tr key={e.id} className="border-t border-divider align-top">
                          <td className="whitespace-nowrap py-4 pl-5 pr-4 text-sm text-ink-2">{WHEN.format(new Date(e.at))}</td>
                          <td className="px-4 py-4">
                            <span className="flex flex-col items-start gap-1">
                              <span className="text-sm font-bold text-navy">{e.actor}</span>
                              <RoleChip role={e.role} label={e.role_label} />
                            </span>
                          </td>
                          <td className="px-4 py-4 text-sm font-bold text-navy">{e.action}</td>
                          <td className="px-4 py-4 text-sm text-navy">{e.affected}</td>
                          <td className="px-4 py-4 pr-5 text-sm text-ink-2">{e.reason || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="m-0 list-none px-4 md:hidden">
                  {data.entries.map((e) => (
                    <li key={e.id} className="flex flex-col gap-1 border-t border-divider py-3.5 first:border-t-0">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-navy">{e.action}</span>
                        <span className="text-xs text-ink-2">{WHEN.format(new Date(e.at))}</span>
                      </span>
                      <span className="text-sm text-navy">{e.affected}</span>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
                        {e.actor} <RoleChip role={e.role} label={e.role_label} />
                      </span>
                      {e.reason && <span className="text-xs text-ink-2">Reason: {e.reason}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {data.pages > 1 && (
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => set({ page: String(page + 1) })}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
      <p className="m-0 mt-4 text-meta text-ink-2">Records can&rsquo;t be edited or deleted.</p>
    </>
  );
}

function RoleChip({ role, label }) {
  return <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${ROLE_STYLE[role] ?? "bg-sand text-navy"}`}>{label}</span>;
}

function Select({ label, value, onChange, options }) {
  return (
    <label className="relative flex h-11 flex-none items-center rounded-full border border-line bg-white pl-4 pr-9 text-sm font-semibold text-navy">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-[220px] cursor-pointer appearance-none truncate bg-transparent font-semibold outline-none [field-sizing:content]">
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={14} strokeWidth={1.8} className="pointer-events-none absolute right-3.5" aria-hidden="true" />
    </label>
  );
}
