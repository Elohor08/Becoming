import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Clock, MessageSquare, Repeat, Shield, Target, Trash2 } from "lucide-react";
import { Button, Input, LoadError, Select, Skeleton, Switch, Textarea, useToast } from "../../components/ui";
import { TARGETS, TokenChips } from "./AdminCampaign";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader, shortDate } from "./adminParts";
import { createAutomation, deleteAutomation, getAutomation, getAutomationOptions, testAutomation, updateAutomation } from "./adminService";

const EVERY = [
  [null, "Each time it applies"],
  [7, "At most once every 7 days"],
  [14, "At most once every 14 days"],
  [30, "At most once every 30 days"],
  [90, "At most once every 90 days"],
  [0, "Only once"],
];
const TOKENS = ["first_name", "journey_name", "next_milestone", "circle_name", "days", "count"];
const BLANK = {
  key: null,
  builtin: false,
  fixed: false,
  name: "",
  trigger: "away",
  days: [3],
  title: "",
  body: "",
  button: "",
  target: "today",
  channels: { in_app: true, email: true },
  every_days: 30,
  on: false,
  results: null,
  next: null,
  stops_when_back: true,
};
const clock = (v) => {
  const [h, m] = v.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

function Step({ icon: Icon, tone, title, children, last = false }) {
  return (
    <div className="relative">
      <section className={`${CARD} flex gap-4 p-4 md:p-5`}>
        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl text-white ${tone}`} aria-hidden="true">
          <Icon size={18} strokeWidth={1.8} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="m-0 font-display text-base font-bold text-navy">{title}</h2>
          {children}
        </div>
      </section>
      {!last && <span className="ml-9 block h-6 w-0.5 bg-line" aria-hidden="true" />}
    </div>
  );
}

/** AdminAutomationEdit.html: one automation, step by step. */
export default function AdminAutomationEdit() {
  const { key } = useParams();
  const isNew = !key;
  const navigate = useNavigate();
  const { relock } = useAdmin();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [options, setOptions] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const body = useRef(null);

  const load = useCallback(() => {
    setError(false);
    Promise.all([isNew ? Promise.resolve(BLANK) : getAutomation(key), getAutomationOptions()])
      .then(([a, opts]) => {
        setData(a);
        setForm({ ...a, daysText: (a.days || []).join(", ") });
        setOptions(opts);
      })
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [key, isNew, relock]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <LoadError onRetry={load} />;
  if (!form || !options) return <Skeleton className="h-[600px] rounded-[22px]" />;

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const trigger = options.triggers.find((t) => t.key === form.trigger);
  const editableDays = isNew || trigger || form.trigger === "habits";
  const days = form.daysText
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);

  function payload() {
    return {
      name: form.name,
      trigger: form.trigger,
      days,
      title: form.title,
      body: form.body,
      button: form.button,
      target: form.target,
      in_app: form.channels.in_app,
      email: form.channels.email,
      every_days: form.every_days,
      on: form.on,
    };
  }

  async function save() {
    setBusy("save");
    setProblem("");
    try {
      if (isNew) {
        const made = await createAutomation(payload());
        toast.show(made.on ? "Automation saved and running." : "Automation saved. It's paused until you turn it on.");
        navigate(`/admin/automations/${made.key}`, { replace: true });
      } else {
        const saved = await updateAutomation(key, payload());
        setData(saved);
        setForm({ ...saved, daysText: saved.days.join(", ") });
        toast.show("Changes saved.");
      }
    } catch (err) {
      relock(err);
      setProblem(err.message);
    } finally {
      setBusy("");
    }
  }

  async function test() {
    setBusy("test");
    try {
      const r = await testAutomation(key || "away7", { title: form.title, body: form.body, button: form.button, target: form.target });
      toast.show(r.email ? "Test sent to you in the app and by email." : "Test sent to you in the app.");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!window.confirm(`Remove "${data.name}"? It stops straight away.`)) return;
    try {
      await deleteAutomation(key);
      toast.show("Automation removed.");
      navigate("/admin/automations");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    }
  }

  const limits = data.limits || options.limits;
  const res = data.results;
  const channelText = [form.channels.in_app && "In the app", form.channels.email && "email"].filter(Boolean).join(" and by ") || "No channel";
  const canTest = !form.fixed && form.title.trim() && form.body.trim();
  const title = isNew ? "New automation" : data.name;

  const settings = (
    <section aria-labelledby="settings-h" className={`${CARD} flex flex-col gap-4 p-5`}>
      <h2 id="settings-h" className={H2}>
        Settings
      </h2>
      <Input label="Name" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <div className="flex flex-col gap-1">
        <Switch
          label="Status"
          description={form.on ? (data.on_since ? `Running since ${shortDate(data.on_since)}` : "Running") : data.paused_by_name ? `Paused by ${data.paused_by_name} on ${shortDate(data.paused_at)}` : "Paused"}
          checked={form.on}
          onChange={(on) => set({ on })}
        />
      </div>
      {!["returned", "monthly", "habits"].includes(form.trigger) && (
        <Select label="Each member gets this" value={form.every_days ?? ""} onChange={(e) => set({ every_days: e.target.value === "" ? null : Number(e.target.value) })}>
          {EVERY.map(([v, text]) => (
            <option key={String(v)} value={v ?? ""}>
              {text}
            </option>
          ))}
        </Select>
      )}
      {problem && (
        <p role="alert" className="m-0 text-sm font-semibold text-danger">
          {problem}
        </p>
      )}
      <Button onClick={save} disabled={Boolean(busy) || !form.name.trim()} className="w-full">
        {busy === "save" ? "Saving…" : isNew ? "Save automation" : "Save changes"}
      </Button>
      {!isNew && !data.builtin && (
        <Button variant="ghost" size="sm" onClick={remove} className="self-start text-danger">
          <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
          Remove automation
        </Button>
      )}
    </section>
  );

  return (
    <>
      <PageHeader
        title={title}
        intro={isNew ? "Pick when it goes out and write the message. It starts paused, so you can check it first." : data.about}
        crumb={
          <span className="hidden text-sm text-ink-2 md:block">
            <Link to="/admin/automations" className="text-ink-2 no-underline hover:underline">
              Automations
            </Link>{" "}
            / {title}
          </span>
        }
        actions={
          !form.fixed && (
            <Button variant="secondary" size="sm" onClick={test} disabled={Boolean(busy) || !canTest}>
              {busy === "test" ? "Sending…" : "Send a test to myself"}
            </Button>
          )
        }
      />
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col">
          <Step icon={Target} tone="bg-navy" title="When">
            {isNew ? (
              <Select label="It goes out when a member…" value={form.trigger} onChange={(e) => set({ trigger: e.target.value })}>
                {options.triggers.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="m-0 text-sm text-navy">{data.when}.</p>
            )}
            {editableDays && !form.fixed && form.trigger !== "monthly" && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-navy">
                <label htmlFor="days" className="font-semibold">
                  {form.trigger === "habits" ? "Habit days needed" : "Send on day"}
                </label>
                <input
                  id="days"
                  value={form.daysText}
                  onChange={(e) => set({ daysText: e.target.value })}
                  className="h-10 w-28 rounded-xl border border-line bg-white px-3 font-bold text-navy outline-none focus:border-navy"
                  aria-describedby="days-hint"
                />
                <span id="days-hint" className="text-xs text-ink-2">
                  {form.trigger === "habits" ? "of the last 28 days" : `${trigger?.unit ?? "days"}. Up to 3, like "2, 5". 0 means the same day.`}
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#F1E7DC] px-2.5 py-1 text-xs font-bold text-navy">Audience: all members</span>
              <span className="rounded-full bg-[#F1E7DC] px-2.5 py-1 text-xs font-bold text-navy">Not in: suspended or paused accounts</span>
            </div>
          </Step>

          <Step icon={Shield} tone="bg-[#2E5E4E]" title="Check first">
            <p className="m-0 text-sm text-navy">
              They allow messages from Becoming · they've had fewer than {limits.per_week} this week and none today · it isn't quiet hours ({clock(limits.quiet_start)} – {clock(limits.quiet_end)}) · they
              haven't ignored the last {limits.stop_after}
            </p>
          </Step>

          <Step icon={MessageSquare} tone="bg-coral" title={form.fixed ? `Show "${form.name}"` : `Send "${form.name || "this message"}"`}>
            {form.fixed ? (
              <p className="m-0 text-sm text-navy">A card on their Today screen with three easy ways back in. Its words are part of the app.</p>
            ) : (
              <>
                <p className="m-0 text-sm text-ink-2">{channelText}, as their own settings allow.</p>
                <div className="flex flex-wrap gap-x-6">
                  <Switch label="In the app" checked={form.channels.in_app} onChange={(v) => set({ channels: { ...form.channels, in_app: v } })} />
                  <Switch label="Email" checked={form.channels.email} onChange={(v) => set({ channels: { ...form.channels, email: v } })} />
                </div>
                <Input label="Title" maxLength={140} value={form.title} onChange={(e) => set({ title: e.target.value })} />
                <Textarea ref={body} label="Message" rows={3} maxLength={600} value={form.body} onChange={(e) => set({ body: e.target.value })} />
                <TokenChips field={body} value={form.body} onChange={(v) => set({ body: v })} tokens={form.trigger === "monthly" ? ["first_name", "month"] : TOKENS} />
                {data.builtin && !isNew && (
                  <p className="m-0 text-xs text-ink-2">
                    {data.own_words ? "Your own words." : "Becoming's own words. Some fill in from the member's journey or circle."} Private journey names only ever go to their owner.
                  </p>
                )}
                {form.trigger !== "monthly" && (
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input label="Button" maxLength={40} placeholder="Open Becoming" value={form.button} onChange={(e) => set({ button: e.target.value })} />
                    <Select label="Button opens" value={form.target ?? ""} onChange={(e) => set({ target: e.target.value || null })}>
                      {data.builtin && <option value="">Where it fits best</option>}
                      {TARGETS.map(([k, text]) => (
                        <option key={k} value={k}>
                          {text}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </>
            )}
          </Step>

          {data.stops_when_back && (
            <Step icon={Clock} tone="bg-navy" title="Wait" last={!data.next}>
              <p className="m-0 text-sm text-navy">Stops straight away if they come back.</p>
            </Step>
          )}
          {data.next && (
            <Step icon={Repeat} tone="bg-[#5B3A9C]" title="Still away?" last>
              <p className="m-0 text-sm text-navy">
                Then{" "}
                <Link to={`/admin/automations/${data.next.key}`} className="font-bold text-navy">
                  "{data.next.name}"
                </Link>{" "}
                (day {data.next.days?.[0]}).
              </p>
            </Step>
          )}
        </div>

        <aside className="flex flex-col gap-5">
          {settings}
          {res && (
            <section aria-labelledby="last30-h" className={`${CARD} p-5`}>
              <h2 id="last30-h" className={H2}>
                Last 30 days
              </h2>
              <Bars sent={res.sent} opened={res.opened} back={res.came_back} result={res.result} fixed={form.fixed} />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function Bars({ sent, opened, back, result, fixed }) {
  const rows = fixed
    ? [["Shown", sent, null]]
    : [
        ["Sent", sent, null],
        ["Opened", opened, sent],
        ["Came back within 3 days", back, sent],
      ];
  return (
    <div className="mt-3 flex flex-col gap-3">
      {rows.map(([text, value, of]) => {
        const pct = of ? Math.round(((value ?? 0) / of) * 100) : value ? 100 : 0;
        return (
          <div key={text}>
            <div className="mb-1.5 flex justify-between text-sm">
              <span className="text-navy">{text}</span>
              <span className="text-ink-2">
                {(value ?? 0).toLocaleString()}
                {of ? ` · ${pct}%` : ""}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#F1E7DC]">
              <div className="h-2.5 rounded-full bg-coral" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      {!fixed && result && result !== "—" && <p className="m-0 text-sm font-semibold text-[#17573D]">{result}</p>}
      {!sent && <p className="m-0 text-sm text-ink-2">Nothing sent in the last 30 days.</p>}
    </div>
  );
}
