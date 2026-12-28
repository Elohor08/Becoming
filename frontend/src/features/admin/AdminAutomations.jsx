import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, StateChip, shortDate } from "./adminParts";
import { getAutomations, saveLimits, saveRules, switchAutomation } from "./adminService";

/** A switch with no visible label (the row's name labels it). */
export function Toggle({ on, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 flex-none rounded-full transition-colors disabled:opacity-40 ${on ? "bg-coral" : "bg-line"}`}
    >
      <span className={`absolute left-0 top-0.5 h-6 w-6 rounded-full bg-white shadow-toggle transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}

const resultLine = (a) => (a.on ? a.result || "—" : a.paused_by_name ? `Paused by ${a.paused_by_name.split(" ")[0]} on ${shortDate(a.paused_at)}` : "Paused");

/** AdminAutomations.html: messages that go out by themselves, and the rules behind them. */
export default function AdminAutomations() {
  const { relock } = useAdmin();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getAutomations()
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock]);
  useEffect(() => {
    load();
  }, [load]);

  async function flip(a, on) {
    setData((d) => ({ ...d, automations: d.automations.map((x) => (x.key === a.key ? { ...x, on } : x)), running: d.running + (on ? 1 : -1) }));
    try {
      await switchAutomation(a.key, on);
      toast.show(on ? `${a.name} is on.` : `${a.name} is paused.`);
      load();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
      load();
    }
  }

  if (error) return <LoadError onRetry={load} />;
  if (!data) return <Skeleton className="h-[600px] rounded-[22px]" />;

  return (
    <>
      <PageHeader
        title="Automations"
        intro="Messages that go out by themselves when someone's activity changes, and the rules that decide each member's engagement state."
      />
      <section aria-labelledby="auto-h" className={`${CARD} mb-5 hidden p-5 md:block`}>
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h2 id="auto-h" className={H2}>
              Automated follow-ups
            </h2>
            <p className="m-0 mt-1 text-sm text-ink-2">
              {data.running} of {data.total} running. Every message checks each member's own choices before it goes.
            </p>
          </div>
          <Button to="/admin/automations/new" size="sm">
            <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
            New automation
          </Button>
        </div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#FBF4EC] text-left text-xs font-semibold text-ink-2">
              <th scope="col" className="rounded-l-xl px-3 py-3">Automation</th>
              <th scope="col" className="px-3 py-3">Timing</th>
              <th scope="col" className="px-3 py-3">Channels</th>
              <th scope="col" className="px-3 py-3 text-right">Sent (30 days)</th>
              <th scope="col" className="px-3 py-3">Result</th>
              <th scope="col" className="rounded-r-xl px-3 py-3">On</th>
            </tr>
          </thead>
          <tbody>
            {data.automations.map((a) => (
              <tr key={a.key} className="border-b border-divider last:border-0">
                <td className="px-3 py-3.5">
                  <Link to={`/admin/automations/${a.key}`} className="font-bold text-navy no-underline hover:underline">
                    {a.name}
                  </Link>
                  <div className="text-xs text-ink-2">When: {a.when}</div>
                </td>
                <td className="px-3 py-3.5 text-navy">{a.timing}</td>
                <td className="px-3 py-3.5 text-navy">{a.channels}</td>
                <td className="px-3 py-3.5 text-right text-navy">{a.sent ? a.sent.toLocaleString() : "–"}</td>
                <td className="px-3 py-3.5 text-navy">{resultLine(a)}</td>
                <td className="px-3 py-3.5">
                  <Toggle on={a.on} onChange={(on) => flip(a, on)} label={`${a.name} on`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Phone: one card each (AdminAutomationsM.html) */}
      <div className="mb-5 flex flex-col gap-3 md:hidden">
        <Button to="/admin/automations/new" variant="accent" className="w-full">
          <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
          New automation
        </Button>
        {data.automations.map((a) => (
          <section key={a.key} className={`${CARD} flex flex-col gap-1 p-4`}>
            <div className="flex items-start justify-between gap-3">
              <Link to={`/admin/automations/${a.key}`} className="font-display text-base font-bold text-navy no-underline">
                {a.name}
              </Link>
              <Toggle on={a.on} onChange={(on) => flip(a, on)} label={`${a.name} on`} />
            </div>
            <p className="m-0 text-sm text-ink-2">
              {a.when} · {a.timing}
            </p>
            <p className={`m-0 text-xs font-bold ${a.on && a.result && a.result !== "—" ? "text-[#17573D]" : "text-ink-2"}`}>{resultLine(a)}</p>
          </section>
        ))}
      </div>

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_430px]">
        <RulesCard rules={data.rules} ranges={data.rule_limits} onSaved={load} />
        <LimitsCard limits={data.limits} onSaved={load} />
      </div>
    </>
  );
}

const RULES = [
  ["new", "Newly registered", [["Joined in the last", "new_days", "days"]]],
  ["onboarding_incomplete", "Onboarding incomplete", [["Setup not finished after", "onboarding_days", "days"]]],
  ["active", "Active", [["Used Becoming within", "active_days", "days"]]],
  ["consistent", "Consistently active", [["Habits done on at least", "consistent_days", "of the last 28 days"]]],
  ["needs_engagement", "Needs engagement", null],
  ["inactive", "Inactive", [["No activity for", "inactive_days", "days or more"]]],
  [
    "returning",
    "Returning",
    [
      ["Back after being away for", "returning_away", "days,"],
      ["shown for", "returning_for", "days"],
    ],
  ],
];

function NumberBox({ value, onChange, label, min, max }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      className="h-10 w-16 rounded-xl border border-line bg-white text-center font-bold text-navy outline-none focus:border-navy"
    />
  );
}

function RulesCard({ rules, ranges, onSaved }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const [form, setForm] = useState(rules);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(form) !== JSON.stringify(rules);

  async function save() {
    setBusy(true);
    try {
      await saveRules(form);
      toast.show("Rules saved. Everyone's state is being worked out again.");
      onSaved();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="rules-h" className={`${CARD} p-5`}>
      <h2 id="rules-h" className={H2}>
        Engagement state rules
      </h2>
      <p className="m-0 mt-1 text-sm text-ink-2">
        "Activity" means using Becoming: the time is noted at most once an hour, never what someone did. These rules decide each member's group on
        Engagement and follow-up.
      </p>
      <Button onClick={save} disabled={busy || !changed} size="sm" className="mt-3">
        {busy ? "Saving…" : "Save rules"}
      </Button>
      <ul className="m-0 mt-4 flex list-none flex-col p-0">
        {RULES.map(([state, label, parts]) => (
          <li key={state} className="flex flex-col gap-2 border-t border-divider py-3 md:flex-row md:items-center md:gap-4">
            <div className="md:w-[190px] md:flex-none">
              <StateChip state={state} small />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-navy">
              {parts ? (
                parts.map(([before, key, after]) => (
                  <span key={key} className="inline-flex items-center gap-2">
                    {before}
                    <NumberBox value={form[key]} min={ranges[key][0]} max={ranges[key][1]} label={`${label}: ${before}`} onChange={(v) => setForm((f) => ({ ...f, [key]: v }))} />
                    {after}
                  </span>
                ))
              ) : (
                <span>
                  No activity for {Number(form.active_days) + 1}–{Number(form.inactive_days) - 1} days <span className="text-ink-2">(between Active and Inactive)</span>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const QUIET = ["20:00", "21:00", "22:00", "23:00"];
const QUIET_END = ["06:00", "07:00", "08:00", "09:00"];
const clock = (v) => {
  const [h, m] = v.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

function LimitsCard({ limits, onSaved }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const [form, setForm] = useState(limits);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(form) !== JSON.stringify(limits);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    try {
      await saveLimits(form);
      toast.show("Message limits saved.");
      onSaved();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const select = "h-9 rounded-full border-0 bg-[#F1E7DC] px-3 text-xs font-bold text-navy outline-none";
  return (
    <section aria-labelledby="limits-h" className={`${CARD} p-5`}>
      <h2 id="limits-h" className={H2}>
        Message limits
      </h2>
      <ul className="m-0 mt-3 flex list-none flex-col p-0">
        <li className="flex items-center justify-between gap-4 border-t border-divider py-3.5">
          <div>
            <div className="text-sm font-bold text-navy">At most</div>
            <div className="text-xs text-ink-2">Messages from Becoming per member, across all automations and follow-up campaigns</div>
          </div>
          <select aria-label="At most, per week" value={form.per_week} onChange={(e) => set("per_week", Number(e.target.value))} className={select}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n} per week
              </option>
            ))}
          </select>
        </li>
        <li className="flex items-center justify-between gap-4 border-t border-divider py-3.5">
          <div>
            <div className="text-sm font-bold text-navy">Quiet hours</div>
            <div className="text-xs text-ink-2">No automated message at night, in each member's own time zone</div>
          </div>
          <span className="flex flex-none items-center gap-1">
            <select aria-label="Quiet hours start" value={form.quiet_start} onChange={(e) => set("quiet_start", e.target.value)} className={select}>
              {[...new Set([...QUIET, form.quiet_start])].map((t) => (
                <option key={t} value={t}>
                  {clock(t)}
                </option>
              ))}
            </select>
            <span aria-hidden="true">–</span>
            <select aria-label="Quiet hours end" value={form.quiet_end} onChange={(e) => set("quiet_end", e.target.value)} className={select}>
              {[...new Set([...QUIET_END, form.quiet_end])].map((t) => (
                <option key={t} value={t}>
                  {clock(t)}
                </option>
              ))}
            </select>
          </span>
        </li>
        <li className="flex items-center justify-between gap-4 border-t border-divider py-3.5">
          <div>
            <div className="text-sm font-bold text-navy">Stop after</div>
            <div className="text-xs text-ink-2">If a member doesn't come back after this many in a row, automations pause for them until they do</div>
          </div>
          <select aria-label="Stop after" value={form.stop_after} onChange={(e) => set("stop_after", Number(e.target.value))} className={select}>
            {[2, 3, 4, 5, 6, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n} messages
              </option>
            ))}
          </select>
        </li>
        <li className="flex items-center justify-between gap-4 border-t border-divider py-3.5">
          <div>
            <div className="text-sm font-bold text-navy">Respect preferences</div>
            <div className="text-xs text-ink-2">Members' own notification settings always win. This can't be turned off.</div>
          </div>
          <Toggle on onChange={() => {}} label="Respect preferences (always on)" disabled />
        </li>
      </ul>
      {changed && (
        <Button onClick={save} disabled={busy} size="sm" className="mt-2">
          {busy ? "Saving…" : "Save limits"}
        </Button>
      )}
    </section>
  );
}
