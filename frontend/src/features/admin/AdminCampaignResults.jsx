import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Copy, Download } from "lucide-react";
import { Avatar, Button, LoadError, Skeleton, useToast } from "../../components/ui";
import LineChart from "./LineChart";
import { toneFor } from "./AdminRoles";
import { whenLabel } from "./AdminEngagement";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, Stat, shortDate } from "./adminParts";
import { cancelCampaign, downloadCsv, duplicateCampaign, getResults, saveAsAutomation } from "./adminService";

// Follow-up groups an automation can find by itself (admin_automations.py FROM_GROUP).
const AUTOMATABLE = ["gone_quiet", "inactive", "onboarding_incomplete", "no_journey"];

const STATUS_CHIP = {
  done: ["Completed", "bg-[#E3F0E6] text-[#17573D]"],
  sending: ["Sending", "bg-[#FDF0D5] text-[#6E4210]"],
  scheduled: ["Scheduled", "bg-[#E3EAF8] text-[#24396F]"],
  draft: ["Draft", "bg-[#EFE8E1] text-[#4A4656]"],
};
const MEMBER_CHIP = {
  "Came back": "bg-[#E3F0E6] text-[#17573D]",
  Opened: "bg-[#FBE3D3] text-[#8A2F0A]",
  Delivered: "bg-[#F1E7DC] text-[#4A4656]",
  Waiting: "bg-[#E3EAF8] text-[#24396F]",
  Skipped: "bg-[#EFE8E1] text-[#6B6776]",
};
const pct = (v) => (v === null || v === undefined ? "—" : `${v}%`);

/** AdminCampaignResults.html: how a campaign or announcement went. */
export default function AdminCampaignResults() {
  const { id } = useParams();
  const { relock } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState("");
  const toast = useToast();
  const navigate = useNavigate();

  const load = useCallback(() => {
    setError(false);
    getResults(id)
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [id, relock]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(kind) {
    setBusy(kind);
    try {
      if (kind === "duplicate") {
        const copy = await duplicateCampaign(id);
        navigate(`/admin/engagement/campaigns/${copy.id}/edit`);
      } else if (kind === "export") {
        await downloadCsv(`/api/admin/campaigns/${id}/results.csv`, {}, `becoming-campaign-results.csv`);
      } else if (kind === "automate") {
        const made = await saveAsAutomation(id);
        toast.show("Saved as an automation. It's paused until you turn it on.");
        navigate(`/admin/automations/${made.key}`);
      } else if (kind === "cancel") {
        await cancelCampaign(id);
        toast.show("Cancelled. Nobody else will get it.");
        load();
      }
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  if (error && !data) return <LoadError what="these results" onRetry={load} />;
  if (!data) return <Skeleton className="h-96 rounded-[22px]" />;

  const c = data.campaign;
  const [chipLabel, chipStyle] = STATUS_CHIP[c.status] ?? STATUS_CHIP.done;
  const isCampaign = c.kind === "campaign";
  const sentOn = c.started_at ? shortDate(c.started_at) : null;
  const intro =
    c.status === "scheduled"
      ? `Goes to ${c.audience.label.toLowerCase()} ${whenLabel(c)}, each person's own time.`
      : `Sent to ${c.audience.label.toLowerCase()}${sentOn ? `, ${sentOn}` : ""}.${isCampaign ? " Results after 7 days." : ""}`;
  const funnel = [
    ["Delivered", data.sent],
    ["Opened or seen", data.seen],
    ["Came back to Becoming", data.came_back],
    ["Took a step (habit, task, journal, post or check-in)", data.stepped],
    ["Still active 14 days later", data.still_active],
  ];

  return (
    <>
      <PageHeader
        crumb={
          <p className="m-0 hidden text-meta text-ink-2 md:block">
            <Link to="/admin/engagement" className="text-ink-2 no-underline hover:underline">
              Engagement and follow-up
            </Link>{" "}
            /{" "}
            <Link to="/admin/comms" className="text-ink-2 no-underline hover:underline">
              Campaigns
            </Link>
          </p>
        }
        title={c.name}
        intro={intro}
        actions={
          <div className="hidden items-center gap-2 md:flex">
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${chipStyle}`}>{chipLabel}</span>
            {(c.status === "scheduled" || c.status === "sending") && (
              <Button variant="secondary" size="sm" onClick={() => act("cancel")} disabled={Boolean(busy)}>
                Cancel the rest
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => act("duplicate")} disabled={Boolean(busy)}>
              <Copy size={15} strokeWidth={1.8} aria-hidden="true" />
              Duplicate
            </Button>
            <Button variant="secondary" size="sm" onClick={() => act("export")} disabled={Boolean(busy)}>
              <Download size={15} strokeWidth={1.8} aria-hidden="true" />
              Export
            </Button>
          </div>
        }
      />

      <section aria-label="Key numbers" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
        <Stat label="Sent" value={data.sent.toLocaleString()}>
          <span className="text-ink-2">
            of {data.group.toLocaleString()} in the group{data.waiting ? ` · ${data.waiting} waiting` : ""}
          </span>
        </Stat>
        <Stat label="Opened or seen" value={pct(data.seen_pct)}>
          <span className="text-ink-2">{data.seen.toLocaleString()} {data.seen === 1 ? "member" : "members"}</span>
        </Stat>
        <Stat label="Came back in 7 days" value={pct(data.came_back_pct)}>
          {data.came_back_change !== null ? (
            <span className="text-ink-2">
              <b className="text-navy">
                {data.came_back_change >= 0 ? "▲" : "▼"} {Math.abs(data.came_back_change)} pts
              </b>{" "}
              vs previous campaign
            </span>
          ) : (
            <span className="text-ink-2">{data.came_back.toLocaleString()} {data.came_back === 1 ? "member" : "members"}</span>
          )}
        </Stat>
        <Stat label="Took a step" value={data.stepped.toLocaleString()}>
          <span className="text-ink-2">within 7 days</span>
        </Stat>
        <Stat label="Unsubscribed" value={data.unsubscribed.toLocaleString()} phone={false}>
          <span className="text-ink-2">from non-essential email</span>
        </Stat>
      </section>

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="back-h" className={`${CARD} p-5`}>
            <h2 id="back-h" className={H2}>
              Who came back
            </h2>
            <p className="m-0 mb-3 text-meta text-ink-2">Share of members who opened Becoming, by days after the message</p>
            {data.sent ? (
              <LineChart
                title="Members who came back, by day"
                lines={[{ key: "value", label: "This campaign", color: "#E8553A" }]}
                data={data.curve.map((p) => ({ date: p.day, value: p.value }))}
                labelOf={(d) => (d === 0 ? "Sent" : `Day ${d}`)}
                max={100}
                unit="%"
              />
            ) : (
              <p className="m-0 py-8 text-sm text-ink-2">Nothing sent yet.</p>
            )}
          </section>

          <div className="grid items-start gap-5 md:grid-cols-2">
            <section aria-labelledby="funnel-h" className={`${CARD} p-5`}>
              <h2 id="funnel-h" className={`${H2} mb-4`}>
                From message to action
              </h2>
              <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                {funnel.map(([label, value]) => {
                  const share = value === null || !data.sent ? null : Math.round((value / data.sent) * 100);
                  return (
                    <li key={label}>
                      <div className="mb-1.5 flex justify-between gap-3 text-sm">
                        <span className="font-semibold text-navy">{label}</span>
                        <span className="whitespace-nowrap text-ink-2">{value === null ? "After 14 days" : `${value.toLocaleString()} · ${share ?? 0}%`}</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[#F1E7DC]" aria-hidden="true">
                        <div className="h-full rounded-full bg-coral" style={{ width: `${share ?? 0}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section aria-labelledby="chan-h" className={`${CARD} p-5`}>
              <h2 id="chan-h" className={`${H2} mb-3`}>
                By channel
              </h2>
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-cream text-meta text-ink-2">
                    <th scope="col" className="rounded-l-xl px-3 py-2.5 font-semibold">
                      Channel
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                      Sent
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                      Opened
                    </th>
                    <th scope="col" className="rounded-r-xl px-3 py-2.5 text-right font-semibold">
                      Came back
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["In-app", data.channels.in_app],
                    ["Email", data.channels.email],
                  ].map(([label, ch]) => (
                    <tr key={label} className="border-b border-divider last:border-0">
                      <th scope="row" className="px-3 py-3 font-bold text-navy">
                        {label}
                      </th>
                      <td className="px-3 py-3 text-right text-navy">{ch.sent.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right text-navy">
                        {ch.opened.toLocaleString()} {ch.opened_pct !== null && <span className="text-ink-2">({ch.opened_pct}%)</span>}
                      </td>
                      <td className="px-3 py-3 text-right text-navy">{ch.came_back.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="m-0 mt-3 text-xs text-ink-2">Email counts as opened when the button is tapped. There&apos;s no hidden tracking in emails.</p>
            </section>
          </div>
        </div>

        <aside className="flex flex-col gap-5">
          {isCampaign && data.sent > 0 && (
            <section className="flex flex-col gap-3 rounded-[22px] bg-navy p-5 text-cream">
              <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-[#F2A93B]">What next</p>
              <p className="m-0 text-[15px] leading-relaxed text-white">
                {data.not_back === 0
                  ? "Everyone who got it has come back. A short thank you in a week or two keeps the momentum."
                  : `${data.not_back.toLocaleString()} ${data.not_back === 1 ? "person hasn't" : "people haven't"} come back yet. A second, more personal message a few days later often helps.`}
              </p>
              <div className="flex flex-wrap gap-2">
                {data.not_back > 0 && (
                  <Button variant="accent" to={`/admin/engagement/campaigns/new?rest=${c.id}`}>
                    Follow up with the {data.not_back.toLocaleString()}
                  </Button>
                )}
                {AUTOMATABLE.includes(c.audience?.key) && (
                  <button
                    type="button"
                    onClick={() => act("automate")}
                    disabled={Boolean(busy)}
                    className="inline-flex min-h-11 items-center rounded-full border border-white/40 px-5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-50"
                  >
                    {busy === "automate" ? "Saving…" : "Save as automation"}
                  </button>
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="mem-h" className={`${CARD} p-5`}>
            <h2 id="mem-h" className={`${H2} mb-2`}>
              Members
            </h2>
            {data.members.length === 0 ? (
              <p className="m-0 text-sm text-ink-2">Nobody yet.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0">
                {data.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 border-t border-divider py-3 first:border-0">
                    <Avatar name={m.name} tone={toneFor(m.name)} />
                    <Link to={`/admin/members/${m.id}`} className="flex min-w-0 flex-1 flex-col no-underline">
                      <span className="truncate font-bold text-navy">{m.name}</span>
                      <span className="text-meta text-ink-2">{m.detail}</span>
                    </Link>
                    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${MEMBER_CHIP[m.status]}`}>{m.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="m-0 mt-2 text-meta text-ink-2">
              Showing {data.members.length} of {data.group.toLocaleString()}
            </p>
          </section>

          {data.skipped.length > 0 && (
            <section aria-labelledby="skip-h" className={`${CARD} p-5`}>
              <h2 id="skip-h" className={`${H2} mb-2`}>
                Skipped
              </h2>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                {data.skipped.map((s) => (
                  <li key={s.reason} className="flex justify-between gap-3">
                    <span className="text-ink-2">{s.reason}</span>
                    <span className="font-semibold text-navy">{s.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="the-h" className={`${CARD} p-5`}>
            <h2 id="the-h" className={`${H2} mb-3`}>
              The message
            </h2>
            <p className="m-0 font-display text-[18px] font-extrabold leading-snug text-navy">{c.subject}</p>
            <p className="m-0 mt-2 whitespace-pre-line text-sm text-ink-2">{c.body}</p>
            <p className="m-0 mt-3 text-meta text-ink-2">
              {sentOn ? `Sent ${sentOn}` : "Not sent yet"} · by {c.created_by ?? "the Becoming team"}
            </p>
          </section>

          <div className="flex flex-wrap gap-2 md:hidden">
            <Button variant="secondary" size="sm" onClick={() => act("duplicate")} disabled={Boolean(busy)}>
              Duplicate
            </Button>
            <Button variant="secondary" size="sm" onClick={() => act("export")} disabled={Boolean(busy)}>
              Export
            </Button>
          </div>
        </aside>
      </div>
    </>
  );
}
