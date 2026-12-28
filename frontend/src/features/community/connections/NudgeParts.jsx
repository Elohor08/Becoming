import { useState } from "react";
import { Check, Heart, Target, Users } from "lucide-react";
import { Avatar, Button, Switch, useToast } from "../../../components/ui";
import { CARD } from "../CommunityLayout";
import { sendNudge, setNudgePrefs } from "./partnerService";

const ICONS = { got_this: Heart, one_set: Target, together: Users, proud: Check };

/** PartnerNudge.html: the dark line at the top when your partner asked to be told. */
export function MightNeedBanner({ first }) {
  return (
    <p role="status" className="m-0 mx-4 flex items-center gap-3 rounded-2xl bg-navy px-4 py-3.5 text-sm text-cream md:mx-0 md:px-5">
      <Users size={17} strokeWidth={1.8} className="flex-none text-[#F2A93B]" aria-hidden="true" />
      Your partner {first} might need a nudge today.
    </p>
  );
}

/** PartnerNudge.html: pick a kind word and send it, once a day. */
export function SendNudge({ id, person, first, nudge, onSent }) {
  const [preset, setPreset] = useState(nudge.presets[0].key);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const missed = nudge.missed;

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await sendNudge(id, preset, note.trim());
      onSent(result);
      toast.show(`Nudge sent to ${first}.`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const box = `flex flex-col gap-3 p-4 md:p-5 ${CARD} rounded-none md:rounded-[24px]`;
  if (nudge.sent_today) {
    return (
      <section aria-labelledby="nudge-sent" className={box}>
        <h2 id="nudge-sent" className="m-0 font-display text-[17px] font-semibold text-navy">
          You nudged {first} today
        </h2>
        <p className="m-0 text-sm text-navy">&ldquo;{nudge.sent_text}&rdquo;</p>
        <p className="m-0 text-xs text-ink-2">One nudge a day per partner. You can send another tomorrow.</p>
      </section>
    );
  }
  return (
    <form onSubmit={send} aria-labelledby="nudge-title" className={box}>
      <div className="flex items-center gap-3">
        <Avatar name={person.name} photoId={person.photo_id} size="lg" tone="blue" />
        <div className="flex min-w-0 flex-col">
          <h2 id="nudge-title" className="m-0 font-display text-lg font-bold leading-snug text-navy md:text-[21px]">
            {missed ? (
              <>
                {first} hasn&rsquo;t ticked &ldquo;{missed.title}&rdquo; today
              </>
            ) : (
              `Send ${first} a nudge`
            )}
          </h2>
          <span className="text-meta text-ink-2">
            {missed
              ? `${missed.planned} ${missed.planned === 1 ? "time" : "times"} this week · ${missed.done} of ${missed.planned} so far · it's ${nudge.weekday}`
              : "A kind word, any time. One a day."}
          </span>
        </div>
      </div>
      <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2.5 p-0 text-sm font-semibold text-navy">Send a nudge</legend>
        {nudge.presets.map((p) => {
          const Icon = ICONS[p.key] ?? Heart;
          const on = preset === p.key;
          return (
            <label
              key={p.key}
              className={`flex min-h-[50px] cursor-pointer items-center gap-3 rounded-2xl border bg-white px-4 text-[15px] font-semibold text-navy has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${
                on ? "border-2 border-navy" : "border-line"
              }`}
            >
              <input type="radio" name="nudge-preset" value={p.key} checked={on} onChange={() => setPreset(p.key)} className="sr-only" />
              <Icon size={16} strokeWidth={1.9} className="flex-none text-coral" aria-hidden="true" />
              {p.text.replace(/\.$/, "")}
            </label>
          );
        })}
      </fieldset>
      <label>
        <span className="sr-only">Add a note (optional)</span>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={140}
          placeholder="Add a note (optional)"
          className="h-12 w-full rounded-2xl border border-line bg-white px-4 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
        />
      </label>
      <Button type="submit" variant="accent" size="lg" className="w-full" disabled={busy}>
        Send to {first}
      </Button>
      <p className="m-0 text-xs text-ink-2">One nudge a day per partner. {first} sees it in Becoming and as a notification if they allow it.</p>
    </form>
  );
}

/** NudgeReceived.html side card: what your partner may do. */
export function NudgeSwitches({ id, first, prefs, onChange }) {
  const toast = useToast();
  async function set(key, value) {
    const before = prefs;
    onChange({ ...prefs, [key]: value });
    try {
      onChange(await setNudgePrefs(id, { [key]: value }));
    } catch (err) {
      onChange(before);
      toast.show(err.message, { tone: "error" });
    }
  }
  return (
    <section aria-labelledby="nudges-title" className={`flex flex-col p-4 ${CARD} rounded-none md:rounded-card`}>
      <h2 id="nudges-title" className="m-0 border-b border-divider pb-2 text-[15px] font-semibold text-navy">
        Nudges
      </h2>
      <div className="border-b border-divider py-2">
        <Switch checked={prefs.allow} onChange={(v) => set("allow", v)} label={`Let ${first} nudge me`} description="At most once a day" />
      </div>
      <div className="py-2">
        <Switch
          checked={prefs.tell}
          onChange={(v) => set("tell", v)}
          label={`Tell ${first} when I might need one`}
          description="Only after 6 PM on a day with a missed habit you share"
        />
      </div>
    </section>
  );
}
