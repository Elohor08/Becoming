import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Search, X } from "lucide-react";
import { Avatar, Button, Select, Textarea, useToast } from "../../components/ui";
import { CircleTile } from "../community/circles/circleStyle";
import { useAdmin } from "./AdminLayout";
import { CARD, PageHeader, shortDate } from "./adminParts";
import { RoleChip } from "./AdminRoles";
import { createInvite, findCommunities, findPeople } from "./adminService";

const ROLES = {
  admin: {
    chip: "community_admin",
    label: "Community admin",
    about: "Runs the community: members, join requests, moderation, roles and its details.",
    can: [
      "Approve and reject join requests",
      "Warn, mute, remove and ban members",
      "Appoint and remove moderators",
      "Moderate posts and replies",
      "Edit the name, purpose, privacy and rules",
      "See how the community is doing",
    ],
  },
  moderator: {
    chip: "moderator",
    label: "Moderator",
    about: "Keeps the community safe and welcoming. Can't change settings or roles.",
    can: ["Review reports and remove posts that break the rules", "Warn or mute members for a while", "Approve and reject join requests", "Pass serious problems to the Becoming team"],
  },
};
const MAX_COMMUNITIES = 5;
const first = (name = "") => name.split(" ")[0];

function useSearch(fn, q) {
  const [results, setResults] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    let live = true;
    const t = setTimeout(() => {
      fn(q.trim())
        .then((r) => live && setResults(r))
        .catch(() => live && setResults([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [fn, q]);
  return results;
}

/** AdminAppoint.html: appoint a community admin or moderator, by invitation. */
export default function AdminAppoint() {
  const { relock } = useAdmin();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [person, setPerson] = useState(null);
  const [communities, setCommunities] = useState([]);
  const [role, setRole] = useState("admin");
  const [written, setWritten] = useState(null); // null until the admin edits the suggestion
  const [expires, setExpires] = useState("7");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  // Arriving from a community's menu, or from a person's Edit.
  useEffect(() => {
    const community = params.get("community");
    const who = params.get("person");
    if (community) findCommunities("", community).then((r) => r[0] && setCommunities([r[0]])).catch(relock);
    if (who) findPeople("", who).then((r) => r[0] && !r[0].blocked && setPerson(r[0])).catch(relock);
  }, [params, relock]);

  const suggested = useMemo(() => {
    if (!person || !communities.length) return "";
    const names = communities.map((c) => c.name);
    const where = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return role === "admin"
      ? `Hi ${first(person.name)}, we'd love you to be the admin of ${where}. You can accept or decline in the app. If you accept, you'll be able to welcome new members, keep discussions safe with moderators you choose, and see how the community is doing.`
      : `Hi ${first(person.name)}, we'd love you to help moderate ${where}. You can accept or decline in the app. If you accept, you'll be able to review reports, keep discussions kind and pass serious problems to the Becoming team.`;
  }, [person, communities, role]);
  const message = written ?? suggested;

  const done = { person: Boolean(person), community: communities.length > 0, role: true, permissions: true };
  const ready = done.person && done.community && message.trim();

  async function submit(send) {
    setBusy(send ? "send" : "save");
    setError("");
    try {
      await createInvite({ user_id: person.id, circle_ids: communities.map((c) => c.id), role, message: message.trim(), expires_days: Number(expires), send });
      toast.show(send ? `Invitation sent to ${person.name}.` : `Invitation saved. Send it from Roles and permissions.`);
      navigate("/admin/roles");
    } catch (err) {
      relock(err);
      setError(err.message);
      setBusy("");
    }
  }

  const title = role === "admin" ? "Appoint a community admin" : "Appoint a moderator";
  return (
    <>
      <PageHeader
        title={title}
        intro="Give a trusted member the tools to run a community. The role starts only when they accept."
        crumb={
          <p className="m-0 text-meta text-ink-2">
            <Link to="/admin/roles" className="text-ink-2">
              Roles and permissions
            </Link>{" "}
            / Appoint
          </p>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col gap-4">
          <Steps done={done} message={Boolean(message.trim())} />

          <Section n="1" title="Person">
            {person ? (
              <Chosen
                leading={<Avatar name={person.name} photoId={person.photo_id} />}
                title={person.name}
                line={personLine(person)}
                action="Change"
                onAction={() => setPerson(null)}
              />
            ) : (
              <PersonPicker onPick={setPerson} />
            )}
            <p className="m-0 text-xs text-ink-2">Only verified members with no warnings in the last 30 days can be appointed.</p>
          </Section>

          <Section n="2" title="Community">
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {communities.map((c) => (
                <li key={c.id}>
                  <Chosen
                    leading={<CircleTile name={c.name} colour={c.colour} filled />}
                    title={c.name}
                    line={`${c.members.toLocaleString()} ${c.members === 1 ? "member" : "members"}${c.has_admin ? "" : " · no admin"}`}
                    action="Remove"
                    onAction={() => setCommunities((list) => list.filter((x) => x.id !== c.id))}
                  />
                </li>
              ))}
            </ul>
            {communities.length < MAX_COMMUNITIES && <CommunityPicker chosen={communities} onPick={(c) => setCommunities((list) => [...list, c])} another={communities.length > 0} />}
            {person && <p className="m-0 text-xs text-ink-2">A person can run more than one community. {person.manages ? `${first(person.name)} already runs ${person.manages}.` : `${first(person.name)} runs none yet.`}</p>}
          </Section>

          <Section n="3" title="Role">
            <div role="radiogroup" aria-label="Role" className="grid gap-3 sm:grid-cols-2">
              {Object.entries(ROLES).map(([key, r]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={role === key}
                  onClick={() => setRole(key)}
                  className={`flex flex-col items-start gap-2 rounded-2xl p-4 text-left ${role === key ? "border-2 border-navy" : "border border-line hover:bg-hover"}`}
                >
                  <span className="flex w-full items-center justify-between">
                    <RoleChip role={r.chip} label={r.label} />
                    {role === key && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                  </span>
                  <span className="text-sm text-navy">{r.about}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section n="4" title="Permissions">
            <p className="m-0 text-meta text-ink-2">What a {ROLES[role].label.toLowerCase()} can do. The server checks these on every action, not just in the app.</p>
            <ul className="m-0 flex list-none flex-col p-0">
              {ROLES[role].can.map((line) => (
                <li key={line} className="flex items-center justify-between gap-3 border-t border-divider py-3 text-sm font-semibold text-navy first:border-t-0">
                  {line}
                  <Check size={16} strokeWidth={2.2} className="flex-none text-[#17573D]" aria-label="Included" />
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <section aria-labelledby="invite-h" className={`${CARD} flex flex-col gap-4 p-5 xl:sticky xl:top-6`}>
          <h2 id="invite-h" className="m-0 font-display text-[22px] font-extrabold tracking-[-0.02em] text-navy">
            5. Invitation
          </h2>
          <Textarea
            label="Message"
            rows={7}
            maxLength={800}
            value={message}
            placeholder="Choose a person and a community, and we'll suggest a message."
            onChange={(e) => setWritten(e.target.value)}
          />
          <Select label="Invitation expires" value={expires} onChange={(e) => setExpires(e.target.value)}>
            <option value="3">In 3 days</option>
            <option value="7">In 7 days</option>
            <option value="14">In 14 days</option>
          </Select>
          {error && (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          )}
          <Button variant="accent" disabled={!ready || Boolean(busy)} onClick={() => submit(true)}>
            {busy === "send" ? "Sending…" : "Send invitation"}
          </Button>
          <Button variant="secondary" disabled={!ready || Boolean(busy)} onClick={() => submit(false)}>
            {busy === "save" ? "Saving…" : "Save without sending"}
          </Button>
          <p className="m-0 text-xs text-ink-2">
            The role starts only when {person ? first(person.name) : "they"} {person ? "accepts" : "accept"}. This appointment is recorded in the audit log
            {expires ? `, and the invitation ends on ${shortDate(new Date(Date.now() + Number(expires) * 86_400_000))} if it isn't answered` : ""}.
          </p>
        </section>
      </div>
    </>
  );
}

function personLine(p) {
  const parts = [p.headline, p.location, p.since && `member since ${shortDate(p.since)}`, `in ${p.circles} ${p.circles === 1 ? "circle" : "circles"}`].filter(Boolean);
  return parts.join(" · ");
}

function Steps({ done, message }) {
  const steps = [
    ["Person", done.person],
    ["Community", done.community],
    ["Role", done.person && done.community],
    ["Permissions", done.person && done.community],
    ["Invite", message && done.person && done.community],
  ];
  const current = steps.findIndex(([, ok]) => !ok);
  return (
    <ol className={`${CARD} m-0 hidden list-none items-center gap-2 p-4 md:flex`}>
      {steps.map(([label, ok], i) => (
        <li key={label} className="flex flex-1 items-center gap-2 last:flex-none">
          <span
            className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold ${
              ok ? "bg-coral text-white" : i === current ? "bg-navy text-white" : "border border-line text-ink-2"
            }`}
          >
            {ok ? <Check size={14} strokeWidth={2.6} aria-label="Done" /> : i + 1}
          </span>
          <span className={`whitespace-nowrap text-sm font-semibold ${ok || i === current ? "text-navy" : "text-ink-2"}`}>{label}</span>
          {i < steps.length - 1 && <span className="h-px min-w-4 flex-1 bg-line" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

function Section({ n, title, children }) {
  return (
    <section className={`${CARD} flex flex-col gap-3 p-5`}>
      <h2 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.02em] text-navy">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}

function Chosen({ leading, title, line, action, onAction }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[#FBF5EE] p-3.5">
      {leading}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold text-navy">{title}</span>
        <span className="text-meta text-ink-2">{line}</span>
      </span>
      <button type="button" onClick={onAction} className="min-h-10 flex-none px-1 text-sm font-bold text-coral hover:underline">
        {action}
        <span className="sr-only"> {title}</span>
      </button>
    </div>
  );
}

function SearchBox({ label, value, onChange, placeholder }) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <Search size={16} strokeWidth={1.8} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-12 w-full rounded-field border border-line bg-white pl-11 pr-10 text-sm text-navy outline-none focus:border-navy" />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-ink-3" aria-label="Clear search">
          <X size={15} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

function PersonPicker({ onPick }) {
  const [q, setQ] = useState("");
  const results = useSearch(findPeople, q);
  return (
    <div className="flex flex-col gap-2">
      <SearchBox label="Search members" value={q} onChange={setQ} placeholder="Search members by name or username" />
      {results.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {results.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={Boolean(p.blocked)}
                onClick={() => onPick(p)}
                className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left enabled:hover:bg-hover disabled:opacity-70"
              >
                <Avatar name={p.name} photoId={p.photo_id} size="sm" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-bold text-navy">
                    {p.name} {p.username && <span className="font-normal text-ink-2">@{p.username}</span>}
                  </span>
                  <span className="text-xs text-ink-2">{p.blocked ? `Can't be appointed: ${p.blocked}` : personLine(p)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && results.length === 0 && <p className="m-0 text-sm text-ink-2">No members match that yet.</p>}
    </div>
  );
}

function CommunityPicker({ chosen, onPick, another }) {
  const [open, setOpen] = useState(!another);
  const [q, setQ] = useState("");
  const results = useSearch(findCommunities, q).filter((c) => !chosen.some((x) => x.id === c.id));
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start text-sm font-bold text-coral hover:underline">
        Add another community
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <SearchBox label="Search communities" value={q} onChange={setQ} placeholder="Search communities" />
      {results.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(c);
                  setQ("");
                  setOpen(false);
                }}
                className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-hover"
              >
                <CircleTile name={c.name} colour={c.colour} size="sm" filled />
                <span className="flex flex-col">
                  <span className="text-sm font-bold text-navy">{c.name}</span>
                  <span className="text-xs text-ink-2">
                    {c.members.toLocaleString()} members{c.has_admin ? "" : " · no admin"}
                    {c.state === "suspended" ? " · suspended" : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
