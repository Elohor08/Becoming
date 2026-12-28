import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Avatar, Button, Input, LoadError, Select, Skeleton, Textarea, useToast } from "../../components/ui";
import { SendPicker, TARGETS, TIMES, TokenChips } from "./AdminCampaign";
import { whenLabel } from "./AdminEngagement";
import { toneFor } from "./AdminRoles";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, shortDate } from "./adminParts";
import {
  cancelCampaign,
  createCampaign,
  deleteTemplate,
  getAudience,
  getComms,
  getHistory,
  getMembers,
  getSegments,
  messageMember,
  saveTemplate,
} from "./adminService";

const TYPES = [
  { key: "individual", label: "Individual message", hint: "One member, from you" },
  { key: "announcement", label: "Announcement", hint: "A group or everyone" },
  { key: "programme", label: "Programme update", hint: "30 Days of Becoming" },
  { key: "campaign", label: "Re-engagement", hint: "Opens the campaign builder", wide: true },
];
const CHIPS = ["everyone", "new", "no_journey", "inactive", "gone_quiet", "came_back", "thirty_days"];
const KIND_CHIP = "rounded-full bg-[#FBE3D3] px-2.5 py-1 text-xs font-bold text-[#8A2F0A]";

/** AdminComms.html: talk to one member, a group or everyone. */
export default function AdminComms() {
  const { relock } = useAdmin();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "compose";
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [prefill, setPrefill] = useState(null); // From Templates or Segments.

  const load = useCallback(() => {
    setError(false);
    getComms()
      .then(setData)
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock]);
  useEffect(() => {
    load();
  }, [load]);

  const go = (next, fill = null) => {
    setPrefill(fill);
    setParams(next === "compose" ? {} : { tab: next });
  };
  const tabs = [
    ["compose", "Compose"],
    ["scheduled", `Scheduled${data ? ` ${data.scheduled.length}` : ""}`],
    ["history", "History"],
    ["templates", `Templates${data ? ` ${data.templates.length}` : ""}`],
    ["segments", "Segments"],
  ];

  return (
    <>
      <PageHeader
        title="Communication centre"
        intro="Talk to one member, a group or everyone. Every message respects people's communication preferences."
        actions={
          <Button size="sm" onClick={() => go("compose")} className="hidden md:inline-flex">
            <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
            New message
          </Button>
        }
      />
      <div role="tablist" aria-label="Communication centre" className="mb-4 flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => go(key)}
            className={`min-h-11 rounded-full px-4 text-sm font-bold ${tab === key ? "bg-navy text-white" : "bg-white text-navy shadow-[0_4px_14px_rgba(20,33,61,.05)] hover:bg-hover"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && !data ? (
        <LoadError what="the communication centre" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-96 rounded-[22px]" />
      ) : tab === "compose" ? (
        <>
          {prefill === null && (
            <Button onClick={() => setPrefill({})} variant="accent" className="mb-4 w-full md:hidden">
              <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
              New message
            </Button>
          )}
          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-5">
              <div className={prefill === null ? "hidden md:block" : ""}>
                <Composer key={JSON.stringify(prefill)} prefill={prefill ?? {}} templates={data.templates} onDone={load} />
              </div>
              <History rows={data.history} total={data.history_total} compact onAll={() => go("history")} />
            </div>
            <aside className="flex flex-col gap-5">
              <ScheduledCard items={data.scheduled} />
              <TemplatesCard templates={data.templates.slice(0, 6)} onUse={(t) => go("compose", { template: t })} />
            </aside>
          </div>
        </>
      ) : tab === "scheduled" ? (
        <ScheduledTab data={data} onChange={load} />
      ) : tab === "history" ? (
        <HistoryTab />
      ) : tab === "templates" ? (
        <TemplatesTab templates={data.templates} onUse={(t) => go("compose", { template: t })} onChange={load} />
      ) : (
        <SegmentsTab onUse={(audience) => go("compose", { audience })} />
      )}
    </>
  );
}

/** Writing a message: one member, or a group (an announcement). */
function Composer({ prefill, templates, onDone }) {
  const { relock } = useAdmin();
  const toast = useToast();
  const navigate = useNavigate();
  const field = useRef(null);
  const start = prefill.template;
  const [type, setType] = useState(prefill.audience?.key === "thirty_days" ? "programme" : "announcement");
  const [audience, setAudience] = useState(prefill.audience ?? { key: "everyone", ref: null });
  const [reach, setReach] = useState(null);
  const [segments, setSegments] = useState(null);
  const [form, setForm] = useState({
    name: start?.name ?? "",
    subject: start?.subject ?? "",
    body: start?.body ?? "",
    button: start?.button ?? "Open Becoming",
    target: start?.target ?? "today",
    template: start?.key ?? null,
    channels: "both",
    send_mode: "now",
    send_date: null,
    send_time: "10:00",
  });
  const [person, setPerson] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const set = (c) => setForm((f) => ({ ...f, ...c }));

  useEffect(() => {
    getSegments().then(setSegments).catch(relock);
  }, [relock]);
  useEffect(() => {
    if (type === "individual") return;
    setReach(null);
    getAudience(audience)
      .then(setReach)
      .catch(relock);
  }, [audience, type, relock]);

  function pickType(key) {
    if (key === "campaign") return navigate("/admin/engagement/campaigns/new");
    setType(key);
    setError("");
    if (key === "programme") {
      setAudience({ key: "thirty_days", ref: null });
      const t = templates.find((x) => x.key === "programme");
      if (t && !form.body) set({ subject: t.subject, body: t.body, button: t.button, target: t.target, template: t.key });
    } else if (key === "announcement" && audience.key === "thirty_days") {
      setAudience({ key: "everyone", ref: null });
    }
  }

  async function send() {
    setBusy("send");
    setError("");
    try {
      if (type === "individual") {
        const r = await messageMember(person.id, form.body);
        toast.show(`Sent to ${person.name} in Messages.`);
        navigate(`/messages/${r.conversation_id}`);
        return;
      }
      const saved = await createCampaign({
        kind: "announcement",
        name: form.name || form.subject || "Announcement",
        audience,
        subject: form.subject,
        body: form.body,
        button: form.button,
        target: form.target,
        template: form.template,
        in_app: form.channels !== "email",
        email: form.channels !== "in_app",
        send_mode: form.send_mode,
        send_date: form.send_mode === "at" ? form.send_date : null,
        send_time: form.send_time,
        action: "schedule",
      });
      toast.show(form.send_mode === "now" ? "Sent." : "Scheduled.");
      onDone();
      navigate(`/admin/engagement/campaigns/${saved.id}`);
    } catch (err) {
      relock(err);
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function asTemplate() {
    setBusy("template");
    try {
      await saveTemplate({ name: form.name || form.subject.slice(0, 80), category: type === "programme" ? "Programme" : "Announcement", subject: form.subject, body: form.body, button: form.button, target: form.target });
      toast.show("Saved as a template.");
      onDone();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  const s = reach?.summary;
  const chipLabel = (key) => segments?.groups.find((g) => g.key === key)?.label ?? key;
  const individual = type === "individual";
  const ready = individual ? person && form.body.trim() : form.subject.trim() && form.body.trim() && (form.send_mode === "now" || form.send_date);

  return (
    <section aria-labelledby="compose-h" className={`${CARD} flex flex-col gap-4 p-5`}>
      <h2 id="compose-h" className={H2}>
        {individual ? "New message" : type === "programme" ? "New programme update" : "New announcement"}
      </h2>
      <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            role="radio"
            aria-checked={type === t.key}
            onClick={() => pickType(t.key)}
            className={`flex flex-col gap-0.5 rounded-2xl px-3.5 py-3 text-left ${t.wide ? "col-span-2 md:col-span-4" : ""} ${type === t.key ? "border-2 border-navy" : "border border-line hover:bg-hover"}`}
          >
            <span className="text-sm font-bold text-navy">{t.label}</span>
            <span className="text-xs text-ink-2">{t.hint}</span>
          </button>
        ))}
      </div>

      {individual ? (
        <PersonPicker person={person} onPick={setPerson} />
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold text-navy">To</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="To">
            {(type === "programme" ? ["thirty_days"] : CHIPS.filter((k) => k !== "thirty_days")).map((key) => {
              const on = audience.key === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setAudience({ key, ref: null })}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${on ? "bg-navy text-white" : "border border-line bg-white text-navy hover:bg-hover"}`}
                >
                  {on && <Check size={14} strokeWidth={2.2} aria-hidden="true" />}
                  {chipLabel(key)}
                </button>
              );
            })}
            {type !== "programme" && segments && segments.circles.length > 0 && (
              <label className={`inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-bold ${audience.key === "circle" ? "bg-navy text-white" : "border border-line bg-white text-navy"}`}>
                <span className="sr-only">Members of a circle</span>
                <select
                  value={audience.key === "circle" ? audience.ref : ""}
                  onChange={(e) => e.target.value && setAudience({ key: "circle", ref: e.target.value })}
                  className="bg-transparent font-bold outline-none [field-sizing:content]"
                >
                  <option value="">Circle members…</option>
                  {segments.circles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {type !== "programme" && segments && segments.challenges.length > 0 && (
              <label className={`inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-bold ${audience.key === "challenge" ? "bg-navy text-white" : "border border-line bg-white text-navy"}`}>
                <span className="sr-only">People in a challenge</span>
                <select
                  value={audience.key === "challenge" ? audience.ref : ""}
                  onChange={(e) => e.target.value && setAudience({ key: "challenge", ref: e.target.value })}
                  className="bg-transparent font-bold outline-none [field-sizing:content]"
                >
                  <option value="">Challenge…</option>
                  {segments.challenges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="m-0 text-xs text-ink-2" aria-live="polite">
            {s
              ? `${s.total.toLocaleString()} ${s.total === 1 ? "member" : "members"} · ${s.email.toLocaleString()} can receive email · ${s.email_off.toLocaleString()} have email off and will see it in-app${s.opted_out ? ` · ${s.opted_out} opted out` : ""}`
              : "Counting…"}
          </p>
        </div>
      )}

      {!individual && <Input label="Subject" maxLength={140} value={form.subject} onChange={(e) => set({ subject: e.target.value })} />}
      <div className="flex flex-col gap-2">
        <Textarea
          ref={field}
          label="Message"
          rows={4}
          maxLength={individual ? 2000 : 1200}
          value={form.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder={individual ? "Write it as you'd say it. They can reply in Messages." : ""}
        />
        {!individual && <TokenChips field={field} value={form.body} onChange={(v) => set({ body: v })} />}
      </div>

      {!individual && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Select label="Channels" value={form.channels} onChange={(e) => set({ channels: e.target.value })}>
              <option value="both">In-app and email</option>
              <option value="in_app">In-app only</option>
              <option value="email">Email only</option>
            </Select>
            <SendPicker mode={form.send_mode} date={form.send_date} onChange={set} idPrefix="compose" />
            {form.send_mode === "at" ? (
              <Select label="Time" value={form.send_time} onChange={(e) => set({ send_time: e.target.value })}>
                {TIMES.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            ) : (
              <Select label="Button opens" value={form.target} onChange={(e) => set({ target: e.target.value })}>
                {TARGETS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Button" maxLength={40} value={form.button} onChange={(e) => set({ button: e.target.value })} />
            <Input label="Name (only admins see this)" maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={form.subject} />
          </div>
          <p className="m-0 flex items-start gap-2 border-t border-divider pt-3 text-meta text-ink-2">
            <ShieldCheck size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            Includes unsubscribe. Members who turned these emails off get it in-app only. Opens and button taps are counted; there&apos;s no hidden tracking in emails.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!individual && (
          <Button variant="secondary" onClick={asTemplate} disabled={Boolean(busy) || !form.subject.trim() || !form.body.trim()}>
            {busy === "template" ? "Saving…" : "Save as template"}
          </Button>
        )}
        <Button variant="accent" onClick={send} disabled={Boolean(busy) || !ready || (!individual && !s?.total)}>
          {busy === "send" ? "Sending…" : individual ? "Send message" : form.send_mode === "now" ? "Send" : "Schedule"}
        </Button>
      </div>
    </section>
  );
}

function PersonPicker({ person, onPick }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const { relock } = useAdmin();
  useEffect(() => {
    if (q.trim().length < 2) {
      setFound([]);
      return undefined;
    }
    const t = setTimeout(() => {
      getMembers({ q: q.trim() })
        .then((r) => setFound(r.members.slice(0, 6)))
        .catch(relock);
    }, 250);
    return () => clearTimeout(t);
  }, [q, relock]);

  if (person) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <Avatar name={person.name} photoId={person.photo_id} tone={toneFor(person.name)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-bold text-navy">{person.name}</span>
          {person.username && <span className="text-meta text-ink-2">@{person.username}</span>}
        </span>
        <Button variant="ghost" size="sm" onClick={() => onPick(null)}>
          Change
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Input label="To" placeholder="Search by name or username" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.length > 0 && (
        <ul className="m-0 flex list-none flex-col rounded-2xl border border-line p-1">
          {found.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-hover">
                <Avatar name={m.name} photoId={m.photo_id} size="sm" tone={toneFor(m.name)} />
                <span className="font-semibold text-navy">{m.name}</span>
                {m.username && <span className="text-meta text-ink-2">@{m.username}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScheduledCard({ items }) {
  return (
    <section aria-labelledby="sch-h" className={`${CARD} p-5`}>
      <h2 id="sch-h" className={`${H2} mb-2`}>
        Scheduled
      </h2>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Nothing scheduled.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((c) => (
            <li key={c.id} className="border-t border-divider py-3.5 first:border-0">
              <Link to={`/admin/engagement/campaigns/${c.id}`} className="flex items-start justify-between gap-3 text-sm no-underline">
                <span className="font-bold text-navy">{c.name}</span>
                <span className="whitespace-nowrap text-ink-2">{whenLabel(c)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TemplatesCard({ templates, onUse }) {
  return (
    <section aria-labelledby="tpl-h" className={`${CARD} hidden p-5 md:block`}>
      <h2 id="tpl-h" className={`${H2} mb-2`}>
        Templates
      </h2>
      <ul className="m-0 flex list-none flex-col p-0">
        {templates.map((t) => (
          <li key={t.key} className="flex items-start justify-between gap-3 border-t border-divider py-3.5 first:border-0">
            <span className="flex flex-col">
              <span className="text-sm font-bold text-navy">{t.name}</span>
              <span className="text-xs text-ink-2">
                {t.category} · used {t.used} {t.used === 1 ? "time" : "times"}
              </span>
            </span>
            <button type="button" onClick={() => onUse(t)} className="text-sm font-semibold text-coral hover:underline">
              Use
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function History({ rows, total, compact = false, onAll, onMore }) {
  return (
    <section aria-labelledby="hist-h" className={`${CARD} p-4 md:p-5`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="hist-h" className={H2}>
          {compact ? "Recent communication" : "History"}
        </h2>
        {compact && total > rows.length && (
          <button type="button" onClick={onAll} className="text-sm font-semibold text-coral hover:underline">
            All history
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Nothing sent yet. Messages and campaigns you send show up here with how they did.</p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="bg-cream text-meta text-ink-2">
                  {["Message", "Type", "Sent to", "Date", "Delivered", "Opened", "Clicked or result"].map((h, i) => (
                    <th key={h} scope="col" className={`whitespace-nowrap px-3 py-3 font-semibold ${i === 0 ? "rounded-l-xl" : ""} ${i === 6 ? "rounded-r-xl text-right" : ""} ${i === 4 || i === 5 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-divider last:border-0">
                    <td className="px-3 py-3.5 font-bold text-navy">
                      {r.kind === "individual" ? r.name : <Link to={`/admin/engagement/campaigns/${r.id}`} className="text-navy no-underline hover:underline">{r.name}</Link>}
                    </td>
                    <td className="px-3 py-3.5">
                      <span className={KIND_CHIP}>{r.kind_label}</span>
                    </td>
                    <td className="px-3 py-3.5 text-ink-2">{r.audience}</td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-ink-2">{shortDate(r.at)}</td>
                    <td className="px-3 py-3.5 text-right text-navy">{r.delivered.toLocaleString()}</td>
                    <td className="px-3 py-3.5 text-right text-navy">{r.opened}</td>
                    <td className="px-3 py-3.5 text-right text-navy">{r.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="m-0 flex list-none flex-col p-0 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="border-t border-divider py-3.5 first:border-0">
                <Link to={r.kind === "individual" ? "#" : `/admin/engagement/campaigns/${r.id}`} className="flex flex-col gap-1 no-underline">
                  <span className="flex justify-between gap-3">
                    <span className="font-bold text-navy">{r.name}</span>
                    <span className="whitespace-nowrap text-meta text-ink-2">{shortDate(r.at)}</span>
                  </span>
                  <span className="text-meta text-ink-2">
                    {r.kind_label} · {r.audience} · {r.delivered.toLocaleString()} delivered · {r.opened} {r.kind === "individual" ? "" : "opened"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {onMore && total > rows.length && (
            <Button variant="ghost" size="sm" onClick={onMore} className="mt-2">
              Show more
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function HistoryTab() {
  const { relock } = useAdmin();
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    getHistory(0)
      .then((r) => {
        setRows(r.rows);
        setTotal(r.total);
      })
      .catch(relock);
  }, [relock]);
  if (!rows) return <Skeleton className="h-64 rounded-[22px]" />;
  return <History rows={rows} total={total} onMore={() => getHistory(rows.length).then((r) => setRows((x) => [...x, ...r.rows])).catch(relock)} />;
}

function ScheduledTab({ data, onChange }) {
  const { relock } = useAdmin();
  const toast = useToast();
  async function cancel(c) {
    try {
      await cancelCampaign(c.id);
      toast.show(`${c.name} is cancelled.`);
      onChange();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }
  const list = (items, empty, draft) =>
    items.length === 0 ? (
      <p className="m-0 text-sm text-ink-2">{empty}</p>
    ) : (
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-divider py-3.5 first:border-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-bold text-navy">{c.name}</span>
              <span className="text-meta text-ink-2">
                {c.kind === "announcement" ? "Announcement" : "Campaign"} · {c.audience?.label}
                {!draft && ` · ${whenLabel(c)}`}
              </span>
            </span>
            <Button to={`/admin/engagement/campaigns/${c.id}/edit`} variant="secondary" size="sm">
              {draft ? "Finish" : "Edit"}
            </Button>
            {!draft && (
              <Button variant="ghost" size="sm" onClick={() => cancel(c)}>
                Cancel
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <section aria-labelledby="s1" className={`${CARD} p-5`}>
        <h2 id="s1" className={`${H2} mb-2`}>
          Scheduled
        </h2>
        {list(data.scheduled, "Nothing scheduled.", false)}
      </section>
      <section aria-labelledby="s2" className={`${CARD} p-5`}>
        <h2 id="s2" className={`${H2} mb-2`}>
          Drafts
        </h2>
        {list(data.drafts, "No drafts.", true)}
      </section>
    </div>
  );
}

function TemplatesTab({ templates, onUse, onChange }) {
  const { relock } = useAdmin();
  const toast = useToast();
  async function remove(t) {
    try {
      await deleteTemplate(t.key);
      toast.show(`${t.name} is deleted.`);
      onChange();
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {templates.map((t) => (
        <article key={t.key} className={`${CARD} flex flex-col gap-2 p-5`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col">
              <h2 className="m-0 text-[17px] font-bold text-navy">{t.name}</h2>
              <span className="text-xs text-ink-2">
                {t.category} · used {t.used} {t.used === 1 ? "time" : "times"}
                {t.custom ? " · saved by your team" : ""}
              </span>
            </div>
            {t.custom && (
              <button type="button" onClick={() => remove(t)} aria-label={`Delete ${t.name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-2 hover:bg-hover">
                <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="m-0 text-sm font-semibold text-navy">{t.subject}</p>
          <p className="m-0 text-sm text-ink-2">{t.body}</p>
          <div className="mt-1 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => onUse(t)}>
              Use in an announcement
            </Button>
            <Button size="sm" variant="ghost" to={`/admin/engagement/campaigns/new${t.groups?.[0] ? `?group=${t.groups[0]}` : ""}`}>
              Use in a campaign
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}

function SegmentsTab({ onUse }) {
  const { relock } = useAdmin();
  const [data, setData] = useState(null);
  useEffect(() => {
    getSegments().then(setData).catch(relock);
  }, [relock]);
  if (!data) return <Skeleton className="h-64 rounded-[22px]" />;
  const row = (key, label, count, hint, ref = null) => (
    <li key={`${key}:${ref}`} className="flex items-center gap-3 border-t border-divider py-3.5 first:border-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold text-navy">{label}</span>
        {hint && <span className="text-meta text-ink-2">{hint}</span>}
      </span>
      {count !== null && <span className="text-sm font-semibold text-navy">{count.toLocaleString()}</span>}
      <Button size="sm" variant="secondary" onClick={() => onUse({ key, ref })}>
        Message
      </Button>
    </li>
  );
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <section aria-labelledby="g1" className={`${CARD} p-5`}>
        <h2 id="g1" className={`${H2} mb-1`}>
          Groups
        </h2>
        <p className="m-0 mb-2 text-meta text-ink-2">Worked out from activity dates and settings, refreshed through the day.</p>
        <ul className="m-0 flex list-none flex-col p-0">{data.groups.map((g) => row(g.key, g.label, g.count, g.hint))}</ul>
      </section>
      <div className="flex flex-col gap-5">
        <section aria-labelledby="g2" className={`${CARD} p-5`}>
          <h2 id="g2" className={`${H2} mb-2`}>
            Circles
          </h2>
          {data.circles.length === 0 ? <p className="m-0 text-sm text-ink-2">No circles yet.</p> : <ul className="m-0 flex list-none flex-col p-0">{data.circles.map((c) => row("circle", c.name, c.count, null, c.id))}</ul>}
        </section>
        <section aria-labelledby="g3" className={`${CARD} p-5`}>
          <h2 id="g3" className={`${H2} mb-2`}>
            Challenges
          </h2>
          {data.challenges.length === 0 ? (
            <p className="m-0 text-sm text-ink-2">No challenges yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">{data.challenges.map((c) => row("challenge", c.name, null, null, c.id))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
