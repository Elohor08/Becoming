import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Ban, Bell, ChevronRight, CircleHelp, Download, FileText, LogOut, Shield, Sheet, Users } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Avatar, Button, Dialog, Input, Select, Skeleton, Switch, useToast } from "../../components/ui";
import { downloadFile } from "../../lib/download";
import useIsDesktop from "../../lib/useIsDesktop";
import { getToken, setToken } from "../../services/session";
import { useAccount } from "../auth/AccountContext";
import { getBlocked, unblockPerson } from "../safety/safetyService";
import { cancelEmailChange, requestEmailChange, resendEmailChange } from "../auth/authService";
import { addBirthDate, changePassword, deleteAccount, logoutEverywhere, downloadSpreadsheet, exportData, getSettings, saveSettings } from "./settingsService";

/**
 * design/screens/07-timeline-profile-settings/Settings.html and SettingsM.html.
 * Accountability comes with partners (Phase 3). Changing your email
 * (EmailRow) waits for a link sent to the new address (Step 36).
 */
const CARD = "rounded-dialog border border-edge bg-white p-5 shadow-[0_6px_22px_rgba(20,33,61,.05)]";

const SECTIONS = [
  { key: "account", label: "Account", icon: Users },
  { key: "privacy", label: "Privacy and visibility", icon: Shield },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "blocked", label: "Blocked users", icon: Ban },
  { key: "data", label: "Your data", icon: Download },
];

/** Settings → Blocked users. */
function BlockedSection() {
  const toast = useToast();
  const [people, setPeople] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    getBlocked()
      .then(setPeople)
      .catch(() => setFailed(true));
  }, []);

  async function unblock(person) {
    try {
      await unblockPerson(person.username);
      setPeople((list) => list.filter((p) => p.username !== person.username));
      toast.show(`${person.name} is unblocked. They won't be told.`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  if (failed) return <p className="m-0 text-sm text-danger">We couldn't load the people you blocked. Refresh to try again.</p>;
  if (!people) return <Skeleton className="h-12 w-full" />;
  if (!people.length) return <p className="m-0 text-sm text-ink-2">You haven't blocked anyone. To block someone, open their profile and choose Block from the menu.</p>;
  return (
    <ul className="m-0 list-none divide-y divide-divider p-0">
      {people.map((person) => (
        <li key={person.username} className="flex items-center gap-3 py-3">
          <Avatar name={person.name} photoId={person.photo_id} size="sm" tone="amber" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold text-navy">{person.name}</span>
            <span className="truncate text-xs text-ink-3">@{person.username}</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => unblock(person)}>
            Unblock
          </Button>
        </li>
      ))}
    </ul>
  );
}

const PRIVACY = [
  { key: "public_profile", label: "Public profile", short: "Public profile", description: "Turn off to hide your profile and remove you from community discovery." },
  { key: "journeys_public", label: "New journeys are public by default", short: "New journeys public by default" },
  { key: "boards_public", label: "New vision boards are public by default", short: "New vision boards public by default", description: "Vision boards are private unless you share them." },
  { key: "discoverable", label: "Let people find me by journey and interests", short: "Find me by journey and interests" },
  { key: "partner_requests", label: "Allow accountability partner requests", short: "Allow accountability requests", description: "Let other members invite you. You always choose whether to accept." },
  {
    key: "show_online",
    label: "Show when I'm online",
    short: "Show when I'm online",
    description: "People you chat with see a dot while you have Becoming open, and when you're typing. If you turn this off, you won't see theirs either.",
  },
];

const NOTIFICATIONS = [
  ["reminders", "Habit and task reminders"],
  ["deadlines", "Upcoming goal deadlines"],
  ["milestones", "Milestone achievements"],
  ["comments", "Comments and replies"],
  ["encouragements", "Encouragements and likes"],
  ["followers", "New followers"],
  ["circles", "Growth Circle invitations and discussions"],
  ["challenges", "Challenge reminders and check-ins"],
  ["accountability", "Accountability requests"],
  ["weekly_summary", "Weekly summary"],
];

function SectionHead({ title, description }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h2 className="m-0 text-base font-bold text-navy">{title}</h2>
      {description && <p className="m-0 text-meta text-ink-2">{description}</p>}
    </div>
  );
}

function PrivacySection({ settings, update, compact }) {
  return (
    <div className="flex flex-col divide-y divide-divider border-t border-divider">
      {PRIVACY.map((row) => (
        <div key={row.key} className="py-1.5">
          <Switch
            label={compact ? row.short : row.label}
            description={compact ? undefined : row.description}
            checked={settings.privacy[row.key]}
            onChange={(value) => update({ ...settings, privacy: { ...settings.privacy, [row.key]: value } })}
          />
        </div>
      ))}
      <div className="py-3">
        <Select
          label="Who can message me"
          hint={
            settings.under_18
              ? "Because you're under 18, only people you follow can start a conversation with you or invite you to be partners."
              : compact
                ? undefined
                : "Anyone else can't start a conversation. People you've already talked with can still reply."
          }
          disabled={settings.under_18}
          value={settings.privacy.messages_from ?? "everyone"}
          onChange={(e) => update({ ...settings, privacy: { ...settings.privacy, messages_from: e.target.value } })}
        >
          <option value="everyone">Everyone (people I'm not connected with arrive as requests)</option>
          <option value="connected">People I follow, share a circle with, or partner with</option>
          <option value="following">Only people I follow</option>
        </Select>
      </div>
    </div>
  );
}

/** The full choices live on their own page (NotificationPrefs.html). */
function NotificationsSection({ settings }) {
  const on = Object.values(settings.notifications ?? {}).filter((c) => c.in_app || c.email).length;
  const general = settings.general ?? {};
  return (
    <div className="flex flex-col items-start gap-3 rounded-row border border-divider p-4">
      <p className="m-0 text-sm text-navy">
        {general.paused_until
          ? "Reminders are paused."
          : `${on} kinds of reminders and updates are on${general.email_off ? ", in the app only (non-essential email is off)" : ""}.`}{" "}
        Choose what reaches you, when, and whether it comes in the app or by email. Set quiet hours or pause everything.
      </p>
      <Button to="/settings/notifications" variant="secondary" size="sm">
        Reminders and notifications
      </Button>
    </div>
  );
}

/**
 * Settings → Account → Date of birth (Step 43). Members who joined before it
 * was asked can add it once; after that it's fixed (mistakes: write to us),
 * so the protections for under-18s can't be switched off here.
 */
function BirthRow({ saved: initial }) {
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = saved ? new Date(`${saved}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;

  async function save(event) {
    event.preventDefault();
    if (!value) {
      setError("Enter your date of birth.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await addBirthDate(value);
      setSaved(result.birth_date);
      toast.show("Date of birth saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-divider pt-4">
      <span className="text-sm font-semibold text-navy">Date of birth</span>
      {saved ? (
        <p className="m-0 text-sm text-ink-2">
          {shown}. Private: never shown on your profile. To correct it,{" "}
          <Link to="/privacy#your-choices-and-rights" className="font-semibold text-coral">
            write to us
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-2" noValidate>
          <p className="m-0 text-sm text-ink-2">Private: never shown on your profile. It helps keep younger members safe. Once saved, it can't be changed here.</p>
          <div className="flex flex-wrap items-start gap-2">
            <Input id="birth-date" type="date" label="Date of birth" className="min-w-[200px]" value={value} onChange={(e) => (setValue(e.target.value), setError(""))} error={error} />
            <Button type="submit" size="sm" disabled={busy} className="md:mt-[26px]">
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Settings → Account → Email: change it, or see a change waiting for confirmation. */
function EmailRow({ email, pending: initialPending }) {
  const toast = useToast();
  const [pending, setPending] = useState(initialPending ?? null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  function start() {
    setForm({ email: "", password: "" });
    setErrors({});
    setOpen(true);
  }

  async function send() {
    const problems = {};
    const next = form.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(next)) problems.email = "Enter an email address like name@example.com.";
    else if (next === email) problems.email = "That's already your email.";
    if (!form.password) problems.password = "Enter your password to confirm it's you.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const data = await requestEmailChange(next, form.password);
      setPending(data.pending_email);
      setOpen(false);
      toast.show(`We sent a link to ${data.pending_email}.`);
    } catch (err) {
      if (err.status === 403) setErrors({ password: err.message });
      else setErrors({ email: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try {
      await resendEmailChange();
      toast.show(`We sent a new link to ${pending}.`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function cancel() {
    try {
      await cancelEmailChange();
      setPending(null);
      toast.show("Email change cancelled.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const link = "font-semibold text-coral hover:underline";
  return (
    <div className="flex flex-col gap-1 border-t border-divider pt-3">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium text-navy">Email</span>
          <span className="break-all text-meta text-ink-2">{email}</span>
        </span>
        {!pending && (
          <Button variant="secondary" size="sm" onClick={start}>
            Change
          </Button>
        )}
      </div>
      {pending && (
        <div role="status" className="mt-1.5 rounded-xl border border-[#EEDDB8] bg-[#FFFBF2] px-3.5 py-2.5 text-meta text-[#6E4210]">
          Waiting for you to confirm <strong className="break-all">{pending}</strong>. Open the link we sent there; check your spam folder if it
          isn&rsquo;t in your inbox. Until then you keep signing in with your current email.
          <span className="mt-1.5 flex gap-4">
            <button type="button" onClick={resend} className={link}>
              Resend link
            </button>
            <button type="button" onClick={cancel} className={link}>
              Cancel change
            </button>
          </span>
        </div>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Change your email"
        description="We'll send a link to your new address. Your email only changes once you open it."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={send} disabled={busy}>
              {busy ? "Sending…" : "Send link"}
            </Button>
          </div>
        }
      >
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <Input id="new-email" type="email" label="New email" autoComplete="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} error={errors.email} />
          <Input
            id="email-password"
            type="password"
            label="Your password"
            autoComplete="current-password"
            hint="So nobody else can change it from your phone or computer."
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            error={errors.password}
          />
          <p className="m-0 text-xs text-ink-3">We&rsquo;ll also let your current address know. If the email doesn&rsquo;t arrive, check your spam folder.</p>
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      </Dialog>
    </div>
  );
}

function AccountSection({ settings }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { signOut } = useAccount();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // Step 60: end every other sign-in (a lost phone, a shared computer).
  async function leaveEverywhere() {
    setLeaving(true);
    try {
      const remember = Boolean(localStorage.getItem("becoming_token")) || !getToken();
      const result = await logoutEverywhere();
      setToken(result.access_token, { remember });
      toast.show("Done. Every other device has been logged out.");
    } catch (err) {
      toast.show(err.message || "That didn't work. Please try again.", { tone: "error" });
    } finally {
      setLeaving(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const problems = {};
    if (!form.current) problems.current = "Enter your current password.";
    if (form.next.length < 8) problems.next = "Your new password needs at least 8 characters.";
    else if (form.next === form.current) problems.next = "Choose a password you haven't used here.";
    if (form.confirm !== form.next) problems.confirm = "Your passwords don't match.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      const remember = Boolean(localStorage.getItem("becoming_token")) || !getToken();
      const result = await changePassword(form.current, form.next);
      setToken(result.access_token, { remember });
      setForm({ current: "", next: "", confirm: "" });
      toast.show("Password changed. Other devices have been signed out.");
    } catch (err) {
      setErrors(err.status === 403 ? { current: "That isn't your current password." } : { next: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function removeAccount() {
    if (!deletePassword) {
      setDeleteError("Enter your password to confirm.");
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount(deletePassword);
      signOut();
      navigate("/", { replace: true });
    } catch (err) {
      setDeleteError(err.status === 403 ? "That password isn't right." : err.message);
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <EmailRow email={settings.email} pending={settings.pending_email} />
      <BirthRow saved={settings.birth_date} />
      <form onSubmit={submit} className="flex flex-col gap-3 border-t border-divider pt-4" noValidate>
        <span className="text-sm font-semibold text-navy">Change password</span>
        <Input id="current-password" type="password" label="Current password" autoComplete="current-password" value={form.current} onChange={set("current")} error={errors.current} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input id="new-password" type="password" label="New password" autoComplete="new-password" hint="At least 8 characters." value={form.next} onChange={set("next")} error={errors.next} />
          <Input id="confirm-password" type="password" label="Confirm new password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} error={errors.confirm} />
        </div>
        <div>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Changing…" : "Change password"}
          </Button>
        </div>
      </form>
      <div className="flex flex-col gap-2 border-t border-divider pt-4">
        <span className="text-sm font-semibold text-navy">Log out of all devices</span>
        <p className="m-0 text-meta text-ink-2">
          Signed in on a phone you lost, or a computer you shared? This logs out everywhere except here. We also email you when your account signs in on a new device.
        </p>
        <div>
          <Button variant="secondary" size="sm" onClick={leaveEverywhere} disabled={leaving}>
            {leaving ? "Logging out…" : "Log out of all devices"}
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-divider pt-4">
        <span className="text-sm font-semibold text-navy">Delete account</span>
        <p className="m-0 text-meta text-ink-2">
          This permanently removes your account, journeys, habits, journal and everything else. It can&rsquo;t be undone. You may want to download your data first.
        </p>
        <div>
          <Button variant="danger" size="sm" onClick={() => (setDeleteOpen(true), setDeleteError(""), setDeletePassword(""))}>
            Delete account
          </Button>
        </div>
      </div>
      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        size="sm"
        title="Delete your account?"
        description="Everything you've written and tracked in Becoming will be gone for good."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Keep my account
            </Button>
            <Button variant="danger" onClick={removeAccount} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete for good"}
            </Button>
          </div>
        }
      >
        <Input
          id="delete-password"
          type="password"
          label="Your password"
          autoComplete="current-password"
          value={deletePassword}
          onChange={(e) => setDeletePassword(e.target.value)}
          error={deleteError}
        />
      </Dialog>
    </div>
  );
}

function DataSection() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  async function spreadsheet() {
    setSheetBusy(true);
    try {
      await downloadSpreadsheet();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setSheetBusy(false);
    }
  }
  async function download() {
    setBusy(true);
    try {
      const data = await exportData();
      downloadFile(`becoming-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-3 border-t border-divider pt-3">
      <p className="m-0 text-meta text-ink-2">
        Your progress in a form you can read: journeys, goals, milestones, habit streaks and tasks. Journal entries and notes stay out.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button to="/settings/report" size="sm">
          <FileText size={16} strokeWidth={1.7} aria-hidden="true" />
          Printable report (PDF)
        </Button>
        <Button variant="secondary" size="sm" onClick={spreadsheet} disabled={sheetBusy}>
          <Sheet size={16} strokeWidth={1.7} aria-hidden="true" />
          {sheetBusy ? "Preparing…" : "Spreadsheet (Excel)"}
        </Button>
      </div>
      <p className="m-0 mt-1 text-meta text-ink-2">
        Or a full copy for safekeeping: one file with your profile, identities, journeys, goals, milestones, habits, tasks and journal. Your password is never included.
      </p>
      <div>
        <Button variant="secondary" size="sm" onClick={download} disabled={busy}>
          <Download size={16} strokeWidth={1.7} aria-hidden="true" />
          {busy ? "Preparing…" : "Download all your data"}
        </Button>
      </div>
    </div>
  );
}

const SECTION_COPY = {
  account: { title: "Account", description: "Your sign-in details." },
  privacy: { title: "Privacy and visibility", description: "Defaults for new things you create. You can change each item individually." },
  notifications: { title: "Notifications", description: "Useful, never overwhelming. Choose what reaches you." },
  blocked: { title: "Blocked users", description: "People you blocked can't see your profile, posts or replies, and you won't see theirs. They aren't told." },
  data: { title: "Your data", description: "Your progress as a report or spreadsheet, or a full copy of everything." },
};

export default function SettingsPage() {
  const desktop = useIsDesktop();
  const toast = useToast();
  const navigate = useNavigate();
  const { user, signOut } = useAccount();
  const [params, setParams] = useSearchParams();
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState("privacy");
  const saveTimer = useRef(null);
  const section = params.get("section");

  // Desktop: ?section=notifications scrolls to that section once it's there.
  useEffect(() => {
    if (!desktop || !settings || !section) return;
    setActive(section);
    document.getElementById(`settings-${section}`)?.scrollIntoView({ block: "start" });
  }, [desktop, settings, section]);

  useEffect(() => {
    getSettings()
      .then(setSettings)
      .catch((err) => setError(err.message));
    return () => clearTimeout(saveTimer.current);
  }, []);

  function update(next) {
    const before = settings;
    setSettings(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveSettings({ privacy: next.privacy, notifications: next.notifications })
        .then(() => toast.show("Saved."))
        .catch((err) => {
          setSettings(before);
          toast.show(err.message, { tone: "error" });
        });
    }, 400);
  }

  const body = (key, compact = false) => {
    if (key === "account") return <AccountSection settings={settings} />;
    if (key === "privacy") return <PrivacySection settings={settings} update={update} compact={compact} />;
    if (key === "notifications") return <NotificationsSection settings={settings} />;
    if (key === "blocked") return <BlockedSection />;
    return <DataSection />;
  };

  const loading = (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : (
        <>
          <Skeleton className="h-[260px] w-full" rounded="rounded-dialog" />
          <Skeleton className="h-[200px] w-full" rounded="rounded-dialog" />
        </>
      )}
    </div>
  );

  if (!desktop) {
    const current = SECTIONS.find((s) => s.key === section);
    if (current) {
      return (
        <>
          <PhoneBackBar title={current.label} fallback="/settings" />
          <div className="flex flex-col gap-3 bg-white px-4 py-4">
            {!settings ? loading : (
              <>
                <p className="m-0 text-meta text-ink-2">{SECTION_COPY[current.key].description}</p>
                {body(current.key)}
              </>
            )}
          </div>
        </>
      );
    }
    return (
      <>
        <PhoneBackBar title="Settings" fallback="/profile" />
        <div className="flex flex-col gap-2 pb-8">
          <div className="bg-white px-4">
            <div className="flex items-center gap-3 border-b border-divider py-3.5">
              <Avatar name={user?.name} photoId={user?.photo_id} size="lg" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[15px] font-semibold text-navy">{user?.name}</span>
                <span className="truncate text-meta text-ink-3">{user?.email}</span>
              </span>
            </div>
            <ul className="m-0 list-none p-0">
              {SECTIONS.map(({ key, label, icon: Icon }) => (
                <li key={key} className="border-b border-divider last:border-b-0">
                  <button type="button" onClick={() => setParams({ section: key })} className="flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] text-navy">
                    <Icon size={18} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    {key === "privacy" && settings && <span className="text-meta text-ink-3">{settings.privacy.public_profile ? "Public" : "Private"}</span>}
                    <ChevronRight size={16} strokeWidth={1.7} className="text-ink-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
              <li>
                <Link to="/guide" className="flex min-h-[52px] w-full items-center gap-3 text-[15px] text-navy no-underline">
                  <CircleHelp size={18} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
                  <span className="flex-1">How to use Becoming</span>
                  <ChevronRight size={16} strokeWidth={1.7} className="text-ink-3" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </div>
          {settings ? (
            <div className="bg-white px-4 pb-2 pt-4">
              <h2 className="m-0 pb-2 text-[15px] font-semibold text-navy">Privacy and visibility</h2>
              {body("privacy", true)}
            </div>
          ) : (
            <div className="px-4">{loading}</div>
          )}
          <div className="px-4 pt-2">
            <Button variant="outline" className="w-full text-danger" onClick={() => (signOut(), navigate("/login", { replace: true }))}>
              Log out
            </Button>
          </div>
        </div>
      </>
    );
  }

  const jump = (key) => {
    if (section) setParams({}, { replace: true });
    setActive(key);
    document.getElementById(`settings-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mx-auto flex max-w-[1176px] flex-col gap-4 px-6 pb-16 pt-5">
      <nav aria-label="Breadcrumb" className="text-meta text-navy">
        <Link to="/profile" className="text-ink-3">Profile</Link>
        <ChevronRight size={14} strokeWidth={1.7} className="mx-1.5 inline text-ink-3" aria-hidden="true" />
        <span aria-current="page">Settings</span>
      </nav>
      <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Settings</h1>
      <div className="flex items-start gap-4">
        <nav aria-label="Settings sections" className="sticky top-6 flex w-[218px] flex-none flex-col gap-0.5 rounded-dialog border border-edge bg-white p-1.5 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
          {SECTIONS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => jump(key)}
              aria-current={active === key ? "true" : undefined}
              className={`flex h-10 items-center gap-2.5 rounded-row px-3 text-left text-sm ${active === key ? "bg-sand font-semibold text-navy" : "text-navy hover:bg-hover"}`}
            >
              <Icon size={16} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
              {label}
            </button>
          ))}
          <Link to="/guide" className="mt-1 flex h-10 items-center gap-2.5 rounded-row border-t border-divider px-3 text-sm text-navy no-underline hover:bg-hover">
            <CircleHelp size={16} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
            How to use Becoming
          </Link>
          <button
            type="button"
            onClick={() => (signOut(), navigate("/login", { replace: true }))}
            className="flex h-10 items-center gap-2.5 rounded-row border-t border-divider px-3 text-left text-sm font-semibold text-danger hover:bg-hover"
          >
            <LogOut size={16} strokeWidth={1.7} aria-hidden="true" />
            Log out
          </button>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {!settings
            ? loading
            : ["privacy", "notifications", "blocked", "account", "data"].map((key) => (
                <section key={key} id={`settings-${key}`} className={`flex scroll-mt-6 flex-col gap-3 ${CARD}`}>
                  <SectionHead title={SECTION_COPY[key].title} description={SECTION_COPY[key].description} />
                  {body(key)}
                </section>
              ))}
        </div>
      </div>
    </div>
  );
}
