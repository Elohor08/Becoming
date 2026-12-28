import { useState } from "react";
import { Check } from "lucide-react";
import { Avatar, Button, useToast } from "../../components/ui";
import { replyToNudge } from "../community/connections/partnerService";

const TIME = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });

/** NudgeReceived.html: a partner's nudge on Today, with three quick replies. */
export default function NudgeCard({ nudge, onDone }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const first = (nudge.from.name || "Your partner").split(" ")[0];

  async function reply(choice) {
    setBusy(true);
    try {
      await replyToNudge(nudge.id, choice);
      toast.show(`Sent to your check-ins with ${first}.`);
      onDone();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="nudge-title" className="flex flex-col gap-3 rounded-[24px] border-2 border-coral bg-white p-4 md:p-5">
      <div className="flex items-start gap-3">
        <Avatar name={nudge.from.name} photoId={nudge.from.photo_id} size="lg" tone="navy" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-meta font-semibold text-coral">
            {first} nudged you · {TIME.format(new Date(nudge.created_at))}
          </span>
          <h2 id="nudge-title" className="m-0 font-display text-xl font-bold leading-snug tracking-[-0.01em] text-navy md:text-[24px]">
            &ldquo;{nudge.text}&rdquo;
          </h2>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="accent" size="md" onClick={() => reply("on_it")} disabled={busy}>
          <Check size={16} strokeWidth={2.2} aria-hidden="true" />
          On it
        </Button>
        <Button variant="secondary" size="md" className="border-2 border-navy" onClick={() => reply("thanks")} disabled={busy}>
          Thanks, {first}
        </Button>
        <Button variant="secondary" size="md" className="border-2 border-navy" onClick={() => reply("not_today")} disabled={busy}>
          Not today, and that&rsquo;s okay
        </Button>
      </div>
      <p className="m-0 text-xs text-ink-2">Replies go to your shared check-ins with {first}.</p>
    </section>
  );
}
