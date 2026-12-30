import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ShieldCheck, Sparkles } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button, Input, LoadError, Select, Skeleton, Switch, Textarea, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader } from "./adminParts";
import { createCampaign, draftWithAI, getAudience, getCampaign, getSegments, getTemplates, previewMessage, sendTest, updateCampaign } from "./adminService";

export const TOKENS = ["first_name", "journey_name", "next_milestone", "circle_name"];
export const TARGETS = [
  ["today", "Today, with one step suggested"],
  ["journeys", "Their journeys"],
  ["habits", "Habits"],
  ["community", "Community"],
  ["thirty_days", "30 Days of Becoming"],
  ["showing_up", "Showing up"],
  ["onboarding", "Finish setting up"],
  ["messages", "Messages"],
];
export const TIMES = [
  ["07:30", "7:30 AM their time"],
  ["10:00", "10 AM their time"],
  ["12:00", "12 noon their time"],
  ["18:00", "6 PM their time"],
  ["20:00", "8 PM their time"],
];
const QUIET = ["gone_quiet", "inactive", "onboarding_incomplete", "no_journey", "stopped_circle", "campaign_rest"];
const STEPS = ["Audience", "Message", "Channels", "Schedule", "Review"];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The day choice: now, today, tomorrow or a date. */
export function SendPicker({ mode, date, onChange, idPrefix = "send" }) {
  const today = addDays(0);
  const tomorrow = addDays(1);
  const choice = mode === "now" ? "now" : date === today ? "today" : date === tomorrow ? "tomorrow" : "date";
  return (
    <div className="flex flex-col gap-2">
      <Select
        label="Send"
        id={`${idPrefix}-day`}
        value={choice}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "now") onChange({ send_mode: "now", send_date: null });
          else if (v === "today") onChange({ send_mode: "at", send_date: today });
          else if (v === "tomorrow") onChange({ send_mode: "at", send_date: tomorrow });
          else onChange({ send_mode: "at", send_date: addDays(2) });
        }}
      >
        <option value="now">Now</option>
        <option value="today">Today, {DAY.format(new Date())}</option>
        <option value="tomorrow">Tomorrow, {DAY.format(new Date(`${tomorrow}T00:00:00`))}</option>
        <option value="date">Another day…</option>
      </Select>
      {choice === "date" && (
        <Input label="Day" type="date" min={today} max={addDays(60)} value={date ?? ""} onChange={(e) => onChange({ send_mode: "at", send_date: e.target.value })} />
      )}
    </div>
  );
}

/** Buttons that add a fill-in where the cursor is. */
export function TokenChips({ field, value, onChange, tokens = TOKENS }) {
  function add(token) {
    const el = field.current;
    const text = `{${token}}`;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  }
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Add a fill-in">
      {tokens.map((t) => (
        <button key={t} type="button" onClick={() => add(t)} className="rounded-full bg-[#FBE3D3] px-2.5 py-1 text-xs font-bold text-[#8A2F0A] hover:bg-[#F8D3BC]">
          + {t}
        </button>
      ))}
    </div>
  );
}

const BLANK = {
  kind: "campaign",
  name: "",
  subject: "",
  body: "",
  button: "Take one small step",
  target: "today",
  template: null,
  in_app: true,
  email: true,
  send_mode: "at",
  send_date: addDays(1),
  send_time: "07:30",
  stop_when: "back",
};

/** AdminCampaignNew.html: write, preview and schedule a follow-up campaign or an announcement. */
export default function AdminCampaign() {
  const { relock } = useAdmin();
  const { id } = useParams();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const body = useRef(null);

  const [form, setForm] = useState(null);
  const [audience, setAudience] = useState(null); // { key, ref, user_ids }
  const [reach, setReach] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [segments, setSegments] = useState(null);
  const [changing, setChanging] = useState(false);
  const [previewAs, setPreviewAs] = useState(0);
  const [preview, setPreview] = useState(null);
  const [channel, setChannel] = useState("in_app");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [savedId, setSavedId] = useState(id ?? null);

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  // Start: an existing campaign, or a new one for a group.
  useEffect(() => {
    let live = true;
    Promise.all([getTemplates(), id ? getCampaign(id) : Promise.resolve(null)])
      .then(([t, c]) => {
        if (!live) return;
        setTemplates(t.templates);
        if (c) {
          setForm({ ...BLANK, ...c, send_date: c.send_date ?? addDays(1) });
          setAudience({ key: c.audience.key, ref: c.audience.ref, user_ids: null });
          return;
        }
        const kind = params.get("kind") === "announcement" ? "announcement" : "campaign";
        const rest = params.get("rest");
        const key = rest ? "campaign_rest" : state?.audience?.key || params.get("group") || (kind === "announcement" ? "everyone" : "gone_quiet");
        const start = t.templates.find((x) => x.groups.includes(key)) ?? t.templates[0];
        setAudience({ key, ref: rest || params.get("ref") || null, user_ids: state?.audience?.user_ids ?? null });
        // A draft from AI insights (AdminAI.html "Use in campaign") starts the message.
        const draft = state?.draft;
        setForm({
          ...BLANK,
          kind,
          name: "",
          subject: draft?.subject ?? start.subject,
          body: draft?.body ?? start.body,
          button: draft?.button ?? start.button,
          target: start.target,
          template: draft ? null : start.key,
          stop_when: QUIET.includes(key) ? "back" : "never",
          send_mode: kind === "announcement" ? "now" : "at",
        });
      })
      .catch((err) => {
        relock(err);
        setLoadError(true);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Who it reaches.
  useEffect(() => {
    if (!audience) return;
    setReach(null);
    getAudience(audience)
      .then((r) => {
        setReach(r);
        setForm((f) => (f && !f.name ? { ...f, name: `${r.audience.label} · ${DAY.format(new Date())}` } : f));
        setPreviewAs(0);
      })
      .catch((err) => {
        relock(err);
        setError(err.message);
      });
  }, [audience, relock]);

  // The preview, filled in for one real member.
  const previewMember = reach?.preview_members?.[previewAs];
  useEffect(() => {
    if (!form) return undefined;
    const t = setTimeout(() => {
      previewMessage({ subject: form.subject, body: form.body, user_id: previewMember?.id ?? null })
        .then(setPreview)
        .catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [form?.subject, form?.body, previewMember?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function openSegments() {
    setChanging(true);
    if (!segments) getSegments().then(setSegments).catch(relock);
  }

  function pickTemplate(key) {
    const t = templates.find((x) => x.key === key);
    if (!t) return set({ template: null });
    set({ template: t.key, subject: t.subject, body: t.body, button: t.button || "Open Becoming", target: t.target || "today" });
  }

  async function draft() {
    setBusy("ai");
    setError("");
    try {
      const d = await draftWithAI({ audience_key: audience.key });
      set({ subject: d.subject, body: d.body, button: d.button, template: null });
      toast.show("Becoming AI wrote a draft. Read it through before you send it.");
    } catch (err) {
      relock(err);
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  const payload = (action) => ({
    ...form,
    audience: { key: audience.key, ref: audience.ref, user_ids: audience.user_ids },
    send_date: form.send_mode === "at" ? form.send_date : null,
    action,
  });

  async function save(action) {
    setBusy(action);
    setError("");
    try {
      const saved = savedId ? await updateCampaign(savedId, payload(action)) : await createCampaign(payload(action));
      setSavedId(saved.id);
      if (action === "draft") {
        toast.show("Draft saved.");
        if (!id) navigate(`/admin/engagement/campaigns/${saved.id}/edit`, { replace: true });
      } else {
        toast.show(form.send_mode === "now" ? "Sent. Results will fill in over the next days." : "Scheduled. It goes out at each person's own time.");
        navigate(form.send_mode === "now" ? `/admin/engagement/campaigns/${saved.id}` : "/admin/comms");
      }
    } catch (err) {
      relock(err);
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function test() {
    setBusy("test");
    try {
      const r = await sendTest({ subject: form.subject, body: form.body, button: form.button, target: form.target });
      toast.show(r.email ? "Sent to you in the app and by email." : "Sent to you in the app. The email didn't go.");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  const steps = useMemo(() => {
    if (!form) return [];
    return [Boolean(reach?.summary.total), Boolean(form.subject && form.body), form.in_app || form.email, form.send_mode === "now" || Boolean(form.send_date), false];
  }, [form, reach]);
  const current = steps.findIndex((done) => !done);

  if (loadError) return <LoadError what="this campaign" onRetry={() => window.location.reload()} />;
  if (!form || !audience) return <Skeleton className="h-96 rounded-[22px]" />;

  const s = reach?.summary;
  const announcement = form.kind === "announcement";
  const quiet = QUIET.includes(audience.key);
  const skipped = s ? s.total - s.will_receive : 0;
  const scheduleLabel = form.send_mode === "now" ? "Send now" : announcement ? "Schedule announcement" : "Schedule campaign";

  return (
    <>
      <PageHeader
        crumb={
          <p className="m-0 hidden text-meta text-ink-2 md:block">
            <Link to={announcement ? "/admin/comms" : "/admin/engagement"} className="text-ink-2 no-underline hover:underline">
              {announcement ? "Communication centre" : "Engagement and follow-up"}
            </Link>{" "}
            / {id ? "Edit" : "New"} {announcement ? "announcement" : "campaign"}
          </p>
        }
        title={announcement ? "New announcement" : "New follow-up campaign"}
        intro={
          s
            ? announcement
              ? `To ${reach.audience.label.toLowerCase()}: ${s.total.toLocaleString()} members. Every message respects people's communication preferences.`
              : `Reach the ${s.total.toLocaleString()} ${s.total === 1 ? "member" : "members"} in “${reach.audience.label}”, in their own words and on their own terms.`
            : ""
        }
        actions={
          <Button variant="secondary" size="sm" onClick={() => save("draft")} disabled={Boolean(busy)} className="hidden md:inline-flex">
            {busy === "draft" ? "Saving…" : "Save draft"}
          </Button>
        }
      />

      <ol className={`${CARD} mb-5 hidden list-none items-center gap-3 px-5 py-4 md:flex`} aria-label="Steps">
        {STEPS.map((label, i) => {
          const done = steps[i];
          const now = i === (current === -1 ? 4 : current);
          return (
            <li key={label} className="flex flex-1 items-center gap-3 last:flex-none" aria-current={now ? "step" : undefined}>
              <span
                className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold ${
                  done ? "bg-coral text-white" : now ? "bg-navy text-white" : "border border-line text-ink-2"
                }`}
              >
                {done ? <Check size={14} strokeWidth={2.5} aria-hidden="true" /> : i + 1}
              </span>
              <span className={`whitespace-nowrap text-sm font-bold ${done || now ? "text-navy" : "text-ink-2"}`}>{label}</span>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-line" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <p className="m-0 mb-3 text-meta font-semibold text-ink-2 md:hidden">
        Step {(current === -1 ? 4 : current) + 1} of 5 · {STEPS[current === -1 ? 4 : current]}
      </p>

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Audience */}
          <section aria-labelledby="aud-h" className={`${CARD} p-5`}>
            <h2 id="aud-h" className={`${H2} mb-3`}>
              Audience
            </h2>
            {!s ? (
              <Skeleton className="h-20 rounded-xl" />
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-navy">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBE3D3] px-3 py-1 text-xs font-bold text-[#8A2F0A]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#C2410C]" aria-hidden="true" />
                    {reach.audience.label}
                  </span>
                  <span>
                    {s.total.toLocaleString()} {s.total === 1 ? "member" : "members"}
                    {reach.audience.picked !== null ? " picked by hand" : ""}
                  </span>
                  {!id && (
                    <button type="button" onClick={openSegments} className="ml-auto text-sm font-semibold text-coral hover:underline">
                      Change
                    </button>
                  )}
                </div>
                {changing && (
                  <div className="mb-4">
                    {!segments ? (
                      <Skeleton className="h-11 rounded-xl" />
                    ) : (
                      <Select
                        label="Send to"
                        value={audience.key === "circle" || audience.key === "challenge" ? `${audience.key}:${audience.ref}` : audience.key}
                        onChange={(e) => {
                          const [key, ref] = e.target.value.split(":");
                          setAudience({ key, ref: ref ?? null, user_ids: null });
                          set({ name: "", stop_when: QUIET.includes(key) ? "back" : "never" });
                          setChanging(false);
                        }}
                      >
                        <optgroup label="Groups">
                          {segments.groups.map((g) => (
                            <option key={g.key} value={g.key}>
                              {g.label} ({g.count.toLocaleString()})
                            </option>
                          ))}
                        </optgroup>
                        {segments.circles.length > 0 && (
                          <optgroup label="Members of a circle">
                            {segments.circles.map((c) => (
                              <option key={c.id} value={`circle:${c.id}`}>
                                {c.name} ({c.count.toLocaleString()})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {segments.challenges.length > 0 && (
                          <optgroup label="People in a challenge">
                            {segments.challenges.map((c) => (
                              <option key={c.id} value={`challenge:${c.id}`}>
                                {c.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </Select>
                    )}
                  </div>
                )}
                <Bar label="Can receive at least one channel" value={s.reachable} total={s.total} />
                <Bar label="Opted out of follow-ups" value={s.opted_out} total={s.total} note={s.opted_out ? `${s.opted_out} · will be skipped` : "0"} />
              </>
            )}
          </section>

          {/* Message */}
          <section aria-labelledby="msg-h" className={`${CARD} flex flex-col gap-4 p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="msg-h" className={H2}>
                Message
              </h2>
              <button
                type="button"
                onClick={draft}
                disabled={Boolean(busy)}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#D9CCF0] bg-[#EEE6F7] px-3.5 text-sm font-bold text-[#4B2A86] hover:bg-[#E6DAF5] disabled:opacity-60"
              >
                <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />
                {busy === "ai" ? "Writing…" : "Draft with AI"}
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Campaign name (only admins see this)" maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
              <Select label="Start from a template" value={form.template ?? ""} onChange={(e) => pickTemplate(e.target.value)}>
                <option value="">No template</option>
                {templates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
            <Input label="Subject (email) and title (in-app)" maxLength={140} value={form.subject} onChange={(e) => set({ subject: e.target.value })} />
            <div className="flex flex-col gap-2">
              <Textarea ref={body} label="Message" rows={4} maxLength={1200} value={form.body} onChange={(e) => set({ body: e.target.value })} />
              <TokenChips field={body} value={form.body} onChange={(v) => set({ body: v })} />
              <p className="m-0 text-xs text-ink-2">Personal details come from public profile and journey titles only. Private journey titles are replaced with “your journey”.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Button" maxLength={40} value={form.button} onChange={(e) => set({ button: e.target.value })} />
              <Select label="Opens" value={form.target} onChange={(e) => set({ target: e.target.value })}>
                {TARGETS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </div>
          </section>

          {/* Channels */}
          <section aria-labelledby="ch-h" className={`${CARD} p-5`}>
            <h2 id="ch-h" className={`${H2} mb-2`}>
              Channels
            </h2>
            <div className="divide-y divide-divider">
              <div className="py-3">
                <Switch
                  label="In-app"
                  description={`Shows on their Today screen and in notifications${s ? ` · ${s.in_app.toLocaleString()} people` : ""}`}
                  checked={form.in_app}
                  onChange={(v) => set({ in_app: v })}
                />
              </div>
              <div className="py-3">
                <Switch
                  label="Email"
                  description={s ? `${s.email.toLocaleString()} people have these emails on` : "For people who have these emails on"}
                  checked={form.email}
                  onChange={(v) => set({ email: v })}
                />
              </div>
            </div>
          </section>

          {/* Schedule */}
          <section aria-labelledby="sch-h" className={`${CARD} flex flex-col gap-4 p-5`}>
            <h2 id="sch-h" className={H2}>
              Schedule
            </h2>
            <div className={`grid gap-4 ${quiet ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
              <SendPicker mode={form.send_mode} date={form.send_date} onChange={set} />
              {form.send_mode === "at" && (
                <Select label="Time" value={form.send_time} onChange={(e) => set({ send_time: e.target.value })}>
                  {TIMES.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              )}
              {quiet && (
                <Select label="Stop when" value={form.stop_when} onChange={(e) => set({ stop_when: e.target.value })}>
                  <option value="back">They come back</option>
                  <option value="never">Send to everyone</option>
                </Select>
              )}
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 rounded-2xl bg-cream p-4 text-meta text-navy">
              <li className="flex gap-2">
                <ShieldCheck size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
                Respects quiet hours and each person&apos;s notification settings.
              </li>
              {!announcement && (
                <li className="flex gap-2">
                  <ShieldCheck size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
                  Skips anyone who got another Becoming message in the last 3 days{s ? ` (${s.recent.toLocaleString()} ${s.recent === 1 ? "person" : "people"} right now)` : ""}.
                </li>
              )}
              <li className="flex gap-2">
                <ShieldCheck size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
                Every email has a one-click unsubscribe link.
              </li>
            </ul>
          </section>
        </div>

        {/* Preview */}
        <aside className={`${CARD} flex flex-col gap-4 p-5 md:sticky md:top-6`} aria-labelledby="prev-h">
          <div className="flex items-center justify-between gap-3">
            <h2 id="prev-h" className={H2}>
              Preview
            </h2>
            <div role="group" aria-label="Preview as" className="flex gap-1.5">
              {[
                ["in_app", "In-app"],
                ["email", "Email"],
              ].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={channel === k}
                  onClick={() => setChannel(k)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${channel === k ? "bg-navy text-white" : "bg-[#FBE3D3] text-navy"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <MessagePreview channel={channel} subject={preview?.subject ?? form.subject} body={preview?.body ?? form.body} button={form.button} />
          <p className="m-0 text-meta text-ink-2">
            Previewing as {preview?.name ?? "you"}
            {reach?.preview_members?.length > 1 && (
              <>
                {" · "}
                <button type="button" onClick={() => setPreviewAs((i) => (i + 1) % reach.preview_members.length)} className="font-semibold text-coral hover:underline">
                  Next member
                </button>
              </>
            )}
          </p>
          {s && (
            <dl className="m-0 flex flex-col gap-2 border-t border-divider pt-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Will receive</dt>
                <dd className="m-0 font-bold text-navy">{s.will_receive.toLocaleString()} members</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Skipped</dt>
                <dd className="m-0 text-right text-navy">
                  {skipped === 0 ? "Nobody" : [s.opted_out ? `${s.opted_out} opted out` : null, s.recent && !announcement ? `${s.recent} messaged recently` : null].filter(Boolean).join(" · ")}
                </dd>
              </div>
            </dl>
          )}
          {error && (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          )}
          <Button variant="accent" size="lg" onClick={() => save("schedule")} disabled={Boolean(busy) || !s?.total}>
            {busy === "schedule" ? (form.send_mode === "now" ? "Sending…" : "Scheduling…") : scheduleLabel}
          </Button>
          <Button variant="secondary" onClick={test} disabled={Boolean(busy) || !form.subject || !form.body}>
            {busy === "test" ? "Sending…" : "Send a test to myself"}
          </Button>
          <Button variant="ghost" onClick={() => save("draft")} disabled={Boolean(busy)} className="md:hidden">
            Save draft
          </Button>
        </aside>
      </div>
    </>
  );
}

function Bar({ label, value, total, note }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1.5 flex justify-between gap-3 text-sm">
        <span className="font-semibold text-navy">{label}</span>
        <span className="text-ink-2">{note ?? value.toLocaleString()}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-[#F1E7DC]" role="img" aria-label={`${value} of ${total}`}>
        <div className="h-full rounded-full bg-navy" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** How the message looks on Today (in-app) or in an inbox (email). */
export function MessagePreview({ channel, subject, body, button }) {
  if (channel === "email") {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4">
        <p className="m-0 border-b border-divider pb-2 text-meta text-ink-2">
          <span className="font-semibold text-navy">Subject:</span> {subject || "—"}
        </p>
        <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-navy">{body || "Your message"}</p>
        <span className="self-start rounded-full bg-coral px-4 py-2 text-sm font-bold text-white">{button || "Open Becoming"}</span>
        <p className="m-0 text-xs text-ink-2">Change what you get · Unsubscribe from all non-essential email</p>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl bg-[#FDF3EA] p-3">
      <div className="overflow-hidden rounded-xl">
        <Landscape variant="sunrise" path className="h-[110px]" />
      </div>
      <div className="flex flex-col gap-2 px-1 pb-1 pt-3">
        <p className="m-0 font-display text-[19px] font-extrabold leading-tight tracking-[-0.01em] text-navy">{subject || "Your title"}</p>
        <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-navy">{body || "Your message"}</p>
        <span className="mt-1 flex h-11 items-center justify-center rounded-full bg-coral text-sm font-bold text-white">{button || "Open Becoming"}</span>
        <p className="m-0 text-xs text-ink-2">Change how often Becoming checks in · Unsubscribe</p>
      </div>
    </div>
  );
}

