import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, MessageSquare, Plus } from "lucide-react";
import { Avatar, Button, Dialog, LoadError, Skeleton, Textarea, useToast } from "../../components/ui";
import { toneFor } from "./AdminRoles";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, shortDate } from "./adminParts";
import { getEngagement, messageMember } from "./adminService";
import AdminGuideEmail from "./AdminGuideEmail";

const DOT = {
  coral: "bg-[#C2410C]",
  grey: "bg-[#6B6776]",
  amber: "bg-[#B7791F]",
  violet: "bg-[#5B3A9C]",
  navy: "bg-navy",
};
const ONE_BY_ONE_LIMIT = 20;

export const whenLabel = (c) => {
  if (c.send_mode !== "at" || !c.send_date) return c.status === "sending" ? "Sending now" : "Now";
  const day = new Date(`${c.send_date}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((day - today) / 86400000);
  const time = { "07:30": "7:30", "10:00": "10:00", "12:00": "12:00", "18:00": "18:00", "20:00": "20:00" }[c.send_time] ?? "";
  const date = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : shortDate(c.send_date);
  return `${date} ${time}`.trim();
};

/** AdminEngagement.html: who may need a nudge, a welcome back or a thank you. */
export default function AdminEngagement() {
  const { relock } = useAdmin();
  const [params, setParams] = useSearchParams();
  const group = params.get("group") || "gone_quiet";
  const [sort, setSort] = useState("quiet");
  const [data, setData] = useState(null);
  const [more, setMore] = useState([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  // Everyone in the group, or only the members ticked by hand.
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState(() => new Set());
  const [oneByOne, setOneByOne] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(() => {
    setError(false);
    setLoading(true);
    getEngagement({ group, sort })
      .then((d) => {
        setData(d);
        setMore([]);
        setAll(true);
        setPicked(new Set());
      })
      .catch((err) => {
        relock(err);
        setError(true);
      })
      .finally(() => setLoading(false));
  }, [group, sort, relock]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => [...(data?.rows ?? []), ...more], [data, more]);
  const reachable = rows.filter((r) => !r.opted_out);

  function showMore() {
    getEngagement({ group, sort, offset: rows.length })
      .then((d) => setMore((m) => [...m, ...d.rows]))
      .catch(relock);
  }

  const isPicked = (r) => (all ? !r.opted_out : picked.has(r.id));
  function toggle(r) {
    const next = new Set(all ? reachable.map((x) => x.id) : picked);
    if (next.has(r.id)) next.delete(r.id);
    else next.add(r.id);
    setAll(false);
    setPicked(next);
  }
  function toggleAll() {
    if (all) {
      setAll(false);
      setPicked(new Set());
    } else {
      setAll(true);
      setPicked(new Set());
    }
  }

  const s = data?.summary;
  const selectedCount = all ? s?.total ?? 0 : picked.size;
  const selectedRows = all ? reachable : rows.filter((r) => picked.has(r.id));
  const canReach = all ? s?.reachable ?? 0 : selectedRows.filter((r) => !r.opted_out).length;
  const optedOut = all ? s?.opted_out ?? 0 : 0;

  function startCampaign() {
    navigate("/admin/engagement/campaigns/new", { state: { audience: { key: group, user_ids: all ? null : [...picked] } } });
  }

  return (
    <>
      <PageHeader
        title="Engagement and follow-up"
        intro="People who may need a nudge, a welcome back or a thank you. Pick a group, choose who to reach, then send a message or start a campaign."
        actions={
          <Button to={`/admin/engagement/campaigns/new?group=${group}`} size="sm" className="hidden md:inline-flex">
            <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
            New campaign
          </Button>
        }
      />
      <AdminGuideEmail />

      {error && !data ? (
        <LoadError what="engagement groups" onRetry={load} />
      ) : !data ? (
        <div className="grid gap-3 md:grid-cols-7">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-36 rounded-[22px]" />
          ))}
        </div>
      ) : (
        <>
          <div role="group" aria-label="Groups" className="-mx-4 mb-5 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-7 md:overflow-visible md:px-0 md:pb-0">
            {data.cards.map((c) => {
              const on = c.key === group;
              const hint = c.key === "inactive" && data.inactive_recent && on ? `14+ days. ${data.inactive_recent.toLocaleString()} of them for 14–30 days` : c.hint;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParams({ group: c.key })}
                  className={`relative flex w-[150px] flex-none flex-col gap-2 rounded-[20px] bg-white p-4 text-left md:w-auto ${on ? "border-2 border-navy" : "border border-line hover:bg-hover"}`}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FBE3D3]" aria-hidden="true">
                    <span className={`h-2 w-2 rounded-full ${DOT[c.tone]}`} />
                  </span>
                  {on && <Check size={16} strokeWidth={2} className="absolute right-4 top-4 text-navy" aria-hidden="true" />}
                  <span className="text-[15px] font-bold leading-snug text-navy">{c.label}</span>
                  <span className="font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] text-navy">{c.count.toLocaleString()}</span>
                  <span className="text-xs leading-snug text-ink-2">{hint}</span>
                </button>
              );
            })}
          </div>

          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex min-w-0 flex-col gap-4">
              <section aria-labelledby="group-h" className={`${CARD} p-4 md:p-5`}>
                <div className="mb-1 flex items-start justify-between gap-3">
                  <h2 id="group-h" className={H2}>
                    {data.group.label} · {data.total.toLocaleString()} {data.total === 1 ? "member" : "members"}
                  </h2>
                  <label className="hidden items-center gap-2 rounded-full border border-line px-3.5 py-2 text-sm font-bold text-navy md:flex">
                    <span className="sr-only">Sort by</span>
                    <select value={sort} onChange={(e) => setSort(e.target.value)} className="bg-transparent font-bold outline-none [field-sizing:content]">
                      <option value="quiet">Sort: days quiet</option>
                      <option value="name">Sort: name</option>
                    </select>
                  </label>
                  {data.total > 0 && (
                    <input type="checkbox" checked={all} onChange={toggleAll} aria-label={`Select all ${data.total} members`} className="h-6 w-6 accent-navy md:hidden" />
                  )}
                </div>
                <p className="m-0 mb-3 hidden text-sm text-ink-2 md:block">{data.group.about}</p>

                {rows.length === 0 ? (
                  <p className="m-0 py-6 text-sm text-ink-2">Nobody is in this group right now.</p>
                ) : (
                  <>
                    <Table rows={rows} all={all} toggleAll={toggleAll} isPicked={isPicked} toggle={toggle} total={data.total} />
                    <PhoneList rows={rows} isPicked={isPicked} toggle={toggle} />
                    <div className="mt-3 flex items-center justify-between gap-3 text-meta text-ink-2">
                      <span>
                        Showing {rows.length.toLocaleString()} of {data.total.toLocaleString()} · sorted by {sort === "quiet" ? "days quiet" : "name"}
                      </span>
                      {rows.length < data.total && (
                        <Button variant="ghost" size="sm" onClick={showMore} disabled={loading}>
                          Show more
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </section>

              {data.total > 0 && (
                <div className="flex flex-col gap-3 rounded-[22px] bg-navy p-4 text-cream md:p-5">
                  <p className="m-0 text-sm" aria-live="polite">
                    <b className="text-white">{selectedCount.toLocaleString()} selected</b> · {canReach.toLocaleString()} can receive messages
                    {optedOut > 0 && <span className="hidden md:inline">, {optedOut.toLocaleString()} have opted out of follow-ups</span>}
                  </p>
                  <div className="flex flex-col gap-2 md:flex-row">
                    <Button
                      variant="secondary"
                      className="hidden md:inline-flex"
                      disabled={all || picked.size === 0 || picked.size > ONE_BY_ONE_LIMIT}
                      title={all || picked.size > ONE_BY_ONE_LIMIT ? `Tick up to ${ONE_BY_ONE_LIMIT} members to message them one by one` : undefined}
                      onClick={() => setOneByOne(true)}
                    >
                      <MessageSquare size={16} strokeWidth={1.8} aria-hidden="true" />
                      Message one by one
                    </Button>
                    <Button variant="accent" disabled={selectedCount === 0} onClick={startCampaign}>
                      Create follow-up campaign
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <aside className="flex flex-col gap-4">
              <LastFollowUp item={data.last_follow_up} />
              <Scheduled items={data.scheduled} />
            </aside>
          </div>
        </>
      )}
      {oneByOne && <OneByOne people={selectedRows} onClose={() => setOneByOne(false)} />}
    </>
  );
}

function Table({ rows, all, toggleAll, isPicked, toggle, total }) {
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="bg-cream text-meta text-ink-2">
            <th scope="col" className="w-12 rounded-l-xl px-3 py-3">
              <input type="checkbox" checked={all} onChange={toggleAll} aria-label={`Select all ${total} members`} className="h-5 w-5 accent-navy" />
            </th>
            <th scope="col" className="px-3 py-3 font-semibold">
              Member
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">
              Last active
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">
              Quiet for
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">
              Main journey
            </th>
            <th scope="col" className="rounded-r-xl px-3 py-3 font-semibold">
              What we know
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-divider last:border-0">
              <td className="px-3 py-3.5">
                <input type="checkbox" checked={isPicked(r)} onChange={() => toggle(r)} aria-label={`Select ${r.name}`} className="h-5 w-5 accent-navy" />
              </td>
              <td className="px-3 py-3.5">
                <Link to={`/admin/members/${r.id}`} className="flex items-center gap-3 font-bold text-navy no-underline hover:underline">
                  <Avatar name={r.name} tone={toneFor(r.name)} />
                  {r.name}
                </Link>
              </td>
              <td className="whitespace-nowrap px-3 py-3.5 text-ink-2">{shortDate(r.last_active)}</td>
              <td className="whitespace-nowrap px-3 py-3.5 text-ink-2">{r.quiet_days === null ? "—" : `${r.quiet_days} ${r.quiet_days === 1 ? "day" : "days"}`}</td>
              <td className="px-3 py-3.5 text-navy">{r.journey ?? <span className="text-ink-3">—</span>}</td>
              <td className={`px-3 py-3.5 text-meta ${r.fact_tone === "danger" ? "font-semibold text-danger" : "text-ink-2"}`}>{r.fact}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PhoneList({ rows, isPicked, toggle }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0 md:hidden">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 border-t border-divider py-3.5">
          <input type="checkbox" checked={isPicked(r)} onChange={() => toggle(r)} aria-label={`Select ${r.name}`} className="h-6 w-6 flex-none accent-navy" />
          <Avatar name={r.name} tone={toneFor(r.name)} />
          <Link to={`/admin/members/${r.id}`} className="flex min-w-0 flex-col no-underline">
            <span className="font-bold text-navy">{r.name}</span>
            <span className="text-meta text-ink-2">
              {r.quiet_days === null ? "" : `Quiet ${r.quiet_days} ${r.quiet_days === 1 ? "day" : "days"} · `}
              <span className={r.fact_tone === "danger" ? "font-semibold text-danger" : ""}>{r.fact}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function LastFollowUp({ item }) {
  return (
    <section aria-labelledby="last-h" className={`${CARD} p-5`}>
      <h2 id="last-h" className={`${H2} mb-3`}>
        Last time you followed up
      </h2>
      {item ? (
        <>
          <p className="m-0 mb-4 text-[15px] leading-relaxed text-navy">
            <b>“{item.name}”</b> went to {item.sent.toLocaleString()} {item.audience ? item.audience.toLowerCase() : "members"} on {shortDate(item.at)}.{" "}
            {item.came_back !== null && (
              <>
                <b>{item.came_back}%</b> came back within 7 days.
              </>
            )}
          </p>
          <Button to={`/admin/engagement/campaigns/${item.id}`} variant="secondary" size="sm">
            See results
          </Button>
        </>
      ) : (
        <p className="m-0 text-sm text-ink-2">No follow-up campaigns yet. When you send one, how it went shows here.</p>
      )}
    </section>
  );
}

function Scheduled({ items }) {
  return (
    <section aria-labelledby="sched-h" className={`${CARD} p-5`}>
      <h2 id="sched-h" className={`${H2} mb-2`}>
        Scheduled follow-ups
      </h2>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Nothing scheduled.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((c) => (
            <li key={c.id} className="border-t border-divider py-3.5 first:border-0">
              <Link to={`/admin/engagement/campaigns/${c.id}/edit`} className="flex items-start justify-between gap-3 text-sm no-underline">
                <span className="font-bold text-navy">{c.name}</span>
                <span className="whitespace-nowrap text-ink-2">{whenLabel(c)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/admin/comms" className="mt-2 inline-block text-sm font-semibold text-coral">
        Communication centre
      </Link>
    </section>
  );
}

/** The same short message to a few members, each as their own direct message. */
function OneByOne({ people, onClose }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    let sent = 0;
    for (const p of people) {
      const first = p.name.split(" ")[0];
      try {
        await messageMember(p.id, body.replaceAll("{first_name}", first));
        sent += 1;
      } catch (err) {
        relock(err);
        setError(`Sent to ${sent} of ${people.length}. ${p.name}: ${err.message}`);
        setBusy(false);
        return;
      }
    }
    toast.show(`Sent to ${sent} ${sent === 1 ? "member" : "members"} in Messages.`);
    onClose();
  }

  return (
    <Dialog open onClose={onClose} title={`Message ${people.length} ${people.length === 1 ? "member" : "members"} one by one`} description="Each gets their own direct message from you in Messages, so they can reply. {first_name} becomes each person's first name.">
      <form onSubmit={send} className="flex flex-col gap-4">
        <p className="m-0 text-meta text-ink-2">{people.map((p) => p.name).join(", ")}</p>
        <Textarea label="Message" rows={5} maxLength={2000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi {first_name}, …" />
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !body.trim()}>
            {busy ? "Sending…" : "Send messages"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
