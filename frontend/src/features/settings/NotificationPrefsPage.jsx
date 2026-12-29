import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, Lock, UsersRound } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { LoadError, Skeleton, useToast } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import { getSettings, saveSettings } from "./settingsService";
import { getPushDevices, pushState, sendTestPush, turnOffPush, turnOnPush } from "../../lib/push";

/**
 * Settings → Reminders and notifications (NotificationPrefs.html,
 * NotificationPrefsM.html). Every change saves on its own.
 */

const ROWS = [
  {
    key: "reminders",
    title: "Daily habits",
    description: "A nudge for habits not done yet",
    when: { both: "7:30 AM and 8 PM", morning: "7:30 AM only", evening: "8 PM only" },
  },
  {
    key: "deadlines",
    title: "Upcoming goals and milestone deadlines",
    description: "Before something you planned is due",
    when: { "3_and_1": "3 days and 1 day before", 1: "The day before" },
  },
  { key: "milestones", title: "Journey activities", description: "When a next step is ready", fixed: "As needed" },
  {
    key: "weekly_summary",
    title: "Weekly reflection",
    description: "A short look back at your week",
    when: { sun_18: "Sunday 6 PM", sun_20: "Sunday 8 PM", mon_08: "Monday 8 AM" },
  },
  { key: "monthly_review", title: "Monthly growth review", description: "Your month in one page", fixed: "1st of the month" },
  { key: "circles", title: "Growth Circle discussions", description: "Replies and new check-ins", fixed: "Daily digest" },
  { key: "accountability", title: "Accountability check-ins", description: "From your partner", fixed: "As they happen" },
  { key: "challenges", title: "Challenges", description: "Daily check-in prompts", fixed: "9 AM" },
  { key: "events", title: "Workshops and events", description: "Registration and reminders", fixed: "Day before and 1 hour before" },
  { key: "plan", title: "Year plan", description: "Monthly check-in and end of quarter", fixed: "First Saturday · 9 AM" },
  {
    key: "becoming",
    title: "Encouragement from Becoming",
    description: "Check-ins if you've been away, and celebrations",
    fixed: "At most 2 a week",
  },
  { key: "comments", title: "Replies to you", description: "On your posts and comments", fixed: "As they happen", people: true },
  { key: "encouragements", title: "Encouragements from people", description: "When someone encourages your post", fixed: "As they happen" },
  { key: "followers", title: "New followers", description: "When someone follows you", fixed: "As they happen" },
  // Messages have their own inbox and unread count, so they only add push.
  { key: "messages", title: "Messages", description: "New messages and message requests", fixed: "As they happen", pushOnly: true },
];

const PAUSES = [
  ["", "Not paused"],
  ["7", "For 1 week"],
  ["14", "For 2 weeks"],
  ["always", "Until I turn it back on"],
];

function clock(value) {
  const [h, m] = value.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

function laterDay(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function pausedLabel(until) {
  if (!until) return "";
  if (until === "always") return "Paused until you turn it back on";
  const [y, m, d] = until.split("-").map(Number);
  return `Paused until ${new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "long" })}`;
}

/** A small on/off switch (the design's coral toggle). */
function Toggle({ on, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-[42px] flex-none rounded-full transition-colors disabled:cursor-not-allowed ${on ? "bg-coral" : "bg-[#E9E1D7]"} ${disabled ? "opacity-50" : ""}`}
    >
      <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-toggle transition-transform ${on ? "translate-x-[21px]" : "translate-x-[3px]"}`} />
    </button>
  );
}

/** Phone: "In-app", "Email", "Push" chips that switch on and off. */
function Chip({ on, onChange, label, children, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold ${
        on ? "bg-navy text-white" : "bg-sand text-ink-2"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      {on && <Check size={12} strokeWidth={2.4} aria-hidden="true" />}
      {children}
    </button>
  );
}

function When({ row, value, onChange, small = false }) {
  if (!row.when) {
    return <span className={`inline-flex items-center rounded-full border border-line bg-white text-navy ${small ? "h-7 px-0 border-0 bg-transparent text-xs text-ink-2" : "h-9 px-3.5 text-[13px]"}`}>{row.fixed}</span>;
  }
  return (
    <span className="relative inline-flex">
      <select
        aria-label={`${row.title}: how often`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`appearance-none rounded-full border border-line bg-white pr-8 text-navy ${small ? "h-8 pl-3 text-xs" : "h-9 pl-3.5 text-[13px]"}`}
      >
        {Object.entries(row.when).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden="true" />
    </span>
  );
}

const CARD = "rounded-[22px] border border-line bg-white";

function WhatReachesYou({ settings, setChannel, desktop, pushReady }) {
  const n = settings.notifications;
  const pushLabel = (row) => (pushReady ? `${row.title}: push` : `${row.title}: push, not set up yet`);
  if (!desktop) {
    return (
      <section className={`mx-4 px-4 ${CARD}`} aria-label="What reaches you">
        <ul className="m-0 list-none p-0">
          {ROWS.map((row) => (
            <li key={row.key} className="border-b border-divider py-3.5 last:border-b-0">
              {row.people && <p className="m-0 mb-3 text-xs font-semibold uppercase tracking-[0.04em] text-ink-3">From people</p>}
              <p className="m-0 text-[15px] font-semibold text-navy">{row.title}</p>
              <div className="mt-0.5">
                <When row={row} value={n[row.key].when} onChange={(v) => setChannel(row.key, "when", v)} small />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {!row.pushOnly && (
                  <>
                    <Chip on={n[row.key].in_app} onChange={(v) => setChannel(row.key, "in_app", v)} label={`${row.title}: in-app`}>
                      In-app
                    </Chip>
                    <Chip on={n[row.key].email && !settings.general.email_off} disabled={settings.general.email_off} onChange={(v) => setChannel(row.key, "email", v)} label={`${row.title}: email`}>
                      Email
                    </Chip>
                  </>
                )}
                <Chip on={pushReady && n[row.key].push} disabled={!pushReady} onChange={(v) => setChannel(row.key, "push", v)} label={pushLabel(row)}>
                  Push
                </Chip>
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section className={`p-5 ${CARD}`} aria-labelledby="what-reaches-you">
      <h2 id="what-reaches-you" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
        What reaches you
      </h2>
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-y border-divider bg-cream text-left text-xs font-semibold text-ink-2">
            <th scope="col" className="px-3 py-2.5 font-semibold">What</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">How often</th>
            <th scope="col" className="w-[66px] px-2 py-2.5 text-center font-semibold">In-app</th>
            <th scope="col" className="w-[66px] px-2 py-2.5 text-center font-semibold">Email</th>
            <th scope="col" className="w-[66px] px-2 py-2.5 text-center font-semibold">Push</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className={`border-b border-divider last:border-b-0 ${row.people ? "border-t-[6px] border-t-cream" : ""}`}>
              <th scope="row" className="px-3 py-3.5 text-left font-normal">
                <span className="block text-sm font-semibold text-navy">{row.title}</span>
                <span className="block text-xs text-ink-2">{row.description}</span>
              </th>
              <td className="px-3 py-3.5">
                <When row={row} value={n[row.key].when} onChange={(v) => setChannel(row.key, "when", v)} />
              </td>
              {row.pushOnly ? (
                <td colSpan={2} className="px-2 py-3.5 text-center text-xs text-ink-3">
                  In your inbox
                </td>
              ) : (
                <>
                  <td className="px-2 py-3.5 text-center">
                    <Toggle on={n[row.key].in_app} onChange={(v) => setChannel(row.key, "in_app", v)} label={`${row.title}: in-app`} />
                  </td>
                  <td className="px-2 py-3.5 text-center">
                    <Toggle
                      on={n[row.key].email && !settings.general.email_off}
                      disabled={settings.general.email_off}
                      onChange={(v) => setChannel(row.key, "email", v)}
                      label={`${row.title}: email`}
                    />
                  </td>
                </>
              )}
              <td className="px-2 py-3.5 text-center">
                <Toggle on={pushReady && n[row.key].push} disabled={!pushReady} onChange={(v) => setChannel(row.key, "push", v)} label={pushLabel(row)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mb-0 mt-3 text-xs text-ink-3">
        {pushReady ? "Push reaches the phones and computers you turn it on for, under General." : "Push notifications aren't switched on for Becoming yet."}
      </p>
    </section>
  );
}

const PUSH_NOTES = {
  "ios-install": "On iPhone, add Becoming to your home screen first, then open it from there",
  unsupported: "This browser can't show notifications",
  blocked: "Notifications are blocked for Becoming in this browser's settings",
};

/** "Push on this device": asks the browser, then tells the server. */
function PushDevice({ pushInfo, onChange }) {
  const toast = useToast();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);
  const configured = pushInfo?.configured;

  async function flip(on) {
    setBusy(true);
    try {
      const next = on ? await turnOnPush() : await turnOffPush();
      setState(next);
      onChange();
      if (on && next === "on") toast.show("Push is on for this device.");
    } catch (err) {
      toast.show(err.message || "Couldn't change push for this device.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    try {
      await sendTestPush();
      toast.show("Sent. It should arrive in a moment.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const others = Math.max(0, (pushInfo?.devices ?? 0) - (state === "on" ? 1 : 0));
  const note = !configured
    ? "Not set up for Becoming yet"
    : PUSH_NOTES[state] ?? (state === "on" ? "Reminders and messages arrive even when Becoming is closed" : "Get reminders even when Becoming is closed");
  return (
    <div className="flex items-start justify-between gap-3 pt-4">
      <span>
        <span className="block text-sm font-semibold text-navy">Push on this device</span>
        <span className="block text-xs text-ink-2">
          {note}
          {configured && others > 0 ? ` · On for ${others} other ${others === 1 ? "device" : "devices"}` : ""}
        </span>
        {state === "on" && (
          <button type="button" onClick={test} className="mt-1 text-xs font-semibold text-coral">
            Send a test
          </button>
        )}
      </span>
      {configured && (state === "on" || state === "off") ? (
        <Toggle on={state === "on"} disabled={busy} onChange={flip} label="Push on this device" />
      ) : (
        <span className="flex-none rounded-full bg-sand px-2.5 py-1 text-xs font-semibold text-ink-2">{state === "blocked" ? "Blocked" : "Not available"}</span>
      )}
    </div>
  );
}

function General({ settings, setGeneral, pushInfo, onPushChange }) {
  const g = settings.general;
  const [editing, setEditing] = useState(false);
  const pauseValue = !g.paused_until ? "" : g.paused_until === "always" ? "always" : "until";
  return (
    <section className={`p-5 ${CARD}`} aria-labelledby="general">
      <h2 id="general" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
        General
      </h2>
      <div className="mt-3 divide-y divide-divider border-t border-divider">
        <div className="py-4">
          <div className="flex items-start justify-between gap-3">
            <span>
              <span className="block text-sm font-semibold text-navy">Quiet hours</span>
              <span className="block text-xs text-ink-2">No email or push in this window. Email waits until the morning.</span>
            </span>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-expanded={editing}
              className="flex-none rounded-full bg-[#FBE3D3] px-2.5 py-1 text-xs font-semibold text-[#8A2F0A] hover:brightness-95"
            >
              {g.quiet_on ? `${clock(g.quiet_start)} – ${clock(g.quiet_end)}` : "Off"}
            </button>
          </div>
          {editing && (
            <div className="mt-3 flex flex-col gap-3 rounded-[14px] bg-cream p-3">
              <label className="flex items-center justify-between gap-3 text-sm text-navy">
                Use quiet hours
                <Toggle on={g.quiet_on} onChange={(v) => setGeneral({ quiet_on: v })} label="Use quiet hours" />
              </label>
              {g.quiet_on && (
                <div className="flex items-center gap-2 text-sm text-navy">
                  <label className="flex flex-col gap-1 text-xs text-ink-2">
                    From
                    <input type="time" value={g.quiet_start} onChange={(e) => e.target.value && setGeneral({ quiet_start: e.target.value })} className="h-9 rounded-field border border-line bg-white px-2 text-sm text-navy" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-ink-2">
                    Until
                    <input type="time" value={g.quiet_end} onChange={(e) => e.target.value && setGeneral({ quiet_end: e.target.value })} className="h-9 rounded-field border border-line bg-white px-2 text-sm text-navy" />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex items-start justify-between gap-3 py-4">
          <span>
            <span className="block text-sm font-semibold text-navy">Pause everything</span>
            <span className="block text-xs text-ink-2">{pausedLabel(g.paused_until) || "For a holiday or a hard week. Important account emails still arrive."}</span>
          </span>
          <span className="relative inline-flex flex-none">
            <select
              aria-label="Pause everything"
              value={pauseValue}
              onChange={(e) => {
                const v = e.target.value;
                setGeneral({ paused_until: v === "" ? null : v === "always" ? "always" : v === "until" ? g.paused_until : laterDay(Number(v)) });
              }}
              className="h-10 w-[150px] appearance-none rounded-field border border-line bg-white pl-3 pr-8 text-sm text-navy"
            >
              {PAUSES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {pauseValue === "until" && <option value="until">{pausedLabel(g.paused_until).replace("Paused until", "Until")}</option>}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-start justify-between gap-3 py-4">
          <span>
            <span className="block text-sm font-semibold text-navy">Bundle into one daily summary</span>
            <span className="block text-xs text-ink-2">One email at 6 PM instead of separate ones</span>
          </span>
          <Toggle on={g.bundle} onChange={(v) => setGeneral({ bundle: v })} label="Bundle into one daily summary" />
        </div>
        <PushDevice pushInfo={pushInfo} onChange={onPushChange} />
      </div>
    </section>
  );
}

function Email({ settings, setGeneral }) {
  const off = settings.general.email_off;
  return (
    <section className={`p-5 ${CARD}`} aria-labelledby="email-prefs">
      <h2 id="email-prefs" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
        Email
      </h2>
      <p className="mb-0 mt-3 text-sm leading-relaxed text-navy">
        {off
          ? "You've unsubscribed from all non-essential email. You'll still get security and account emails."
          : "You'll always get security and account emails. Everything else is your choice."}
      </p>
      <button
        type="button"
        onClick={() => setGeneral({ email_off: !off })}
        className={`mt-4 inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold ${
          off ? "border-line text-navy hover:bg-hover" : "border-[#F3B8A8] text-danger hover:bg-[#FDF1EC]"
        }`}
      >
        {off ? "Turn non-essential email back on" : "Unsubscribe from all non-essential email"}
      </button>
    </section>
  );
}

function HowWeUse() {
  const items = [
    [Check, "We notice what you do, like completing a habit or joining a discussion, to send reminders that fit, and to stop them when you're active."],
    [UsersRound, "The Becoming team sees activity counts and dates (for example, \u201clast active 3 days ago\u201d) to understand how the app is used and to check in with people who've gone quiet."],
    [Lock, "Your journal, private vision boards, private journeys and messages are never read for reminders, analytics or follow-ups."],
  ];
  return (
    <section className={`p-5 ${CARD}`} aria-labelledby="how-we-use">
      <h2 id="how-we-use" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
        How Becoming uses your activity
      </h2>
      <ul className="m-0 mt-4 flex list-none flex-col gap-5 p-0">
        {items.map(([Icon, text]) => (
          <li key={text} className="flex gap-3 text-sm leading-relaxed text-navy">
            <Icon size={15} className="mt-1 flex-none text-ink-2" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
      <Link to="/privacy" className="mt-5 inline-block text-sm font-semibold text-coral">
        Read the privacy policy
      </Link>
    </section>
  );
}

export default function NotificationPrefsPage() {
  const desktop = useIsDesktop();
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState("");
  const [pushInfo, setPushInfo] = useState(null);
  const timer = useRef(null);
  const loadPush = useCallback(() => {
    getPushDevices().then(setPushInfo).catch(() => setPushInfo({ configured: false, devices: 0 }));
  }, []);
  useEffect(loadPush, [loadPush]);

  const load = useCallback(() => {
    setError(null);
    getSettings().then(setSettings).catch(setError);
  }, []);
  useEffect(() => {
    load();
    return () => clearTimeout(timer.current);
  }, [load]);

  function change(next) {
    setSettings(next);
    setSaved("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveSettings({ privacy: next.privacy, notifications: next.notifications, general: next.general })
        .then(() => setSaved("Saved"))
        .catch((err) => {
          setSaved("");
          toast.show(`Couldn't save. ${err.message}`, { tone: "error" });
        });
    }, 400);
  }

  const setChannel = (key, field, value) =>
    change({ ...settings, notifications: { ...settings.notifications, [key]: { ...settings.notifications[key], [field]: value } } });
  const setGeneral = (values) => change({ ...settings, general: { ...settings.general, ...values } });

  let body;
  if (error) body = <LoadError what="your notification choices" onRetry={load} className="m-4 md:m-0" />;
  else if (!settings) body = <Skeleton className="m-4 h-[520px] rounded-card md:m-0" />;
  else
    body = (
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_392px] md:items-start md:gap-5">
        <WhatReachesYou settings={settings} setChannel={setChannel} desktop={desktop} pushReady={Boolean(pushInfo?.configured)} />
        <div className="flex flex-col gap-3 px-4 md:gap-5 md:px-0">
          <General settings={settings} setGeneral={setGeneral} pushInfo={pushInfo} onPushChange={loadPush} />
          <Email settings={settings} setGeneral={setGeneral} />
          <HowWeUse />
        </div>
      </div>
    );

  return (
    <>
      <PhoneBackBar title="Reminders and notifications" fallback="/settings" />
      <div className="mx-auto w-full max-w-[1208px] pb-12 pt-3 md:px-6 md:pb-16 md:pt-7">
        <div className="hidden md:block">
          <Link to="/settings?section=notifications" className="text-[13px] font-semibold text-ink-2 no-underline hover:text-navy">
            Settings
          </Link>
          <div className="flex items-end justify-between gap-4">
            <h1 className="mb-0 mt-3 font-display text-[40px] font-bold leading-tight tracking-[-0.03em] text-navy">Reminders and notifications</h1>
            <span role="status" className="pb-2 text-xs text-ink-3">{saved}</span>
          </div>
          <p className="mb-6 mt-2 text-base text-ink-2">Useful, never overwhelming. Choose what reaches you, where and how often.</p>
        </div>
        {body}
      </div>
    </>
  );
}
