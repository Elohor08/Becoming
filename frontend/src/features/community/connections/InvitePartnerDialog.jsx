import { useEffect, useState } from "react";
import { Avatar, Button, Dialog, Select, Textarea, useToast } from "../../../components/ui";
import { listJourneys } from "../../journeys/journeyService";
import { invitePartner } from "./partnerService";

/**
 * "Invite as partner". Optionally names the journey it's about and adds a
 * short note. Nothing is shared until you both choose what to share.
 */
export default function InvitePartnerDialog({ person, onClose, onSent }) {
  const toast = useToast();
  const [journeys, setJourneys] = useState([]);
  const [journeyId, setJourneyId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!person) return;
    setJourneyId("");
    setNote("");
    listJourneys()
      .then((list) => setJourneys((Array.isArray(list) ? list : list.journeys ?? []).filter((j) => j.status !== "completed")))
      .catch(() => setJourneys([]));
  }, [person]);

  const first = person?.name.split(" ")[0] ?? "";

  async function send() {
    setBusy(true);
    try {
      const result = await invitePartner({ username: person.username, journey_id: journeyId || null, note: note.trim() || null });
      toast.show(`Invitation sent to ${first}.`);
      onSent?.(result);
      onClose();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={Boolean(person)}
      onClose={onClose}
      size="sm"
      title="Invite as accountability partner"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} disabled={busy}>
            {busy ? "Sending…" : "Send invitation"}
          </Button>
        </div>
      }
    >
      {person && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={person.name} photoId={person.photo_id} />
            <span className="text-[15px] font-semibold text-navy">{person.name}</span>
          </div>
          <Select label="Which journey is it for? (optional)" value={journeyId} onChange={(e) => setJourneyId(e.target.value)}>
            <option value="">Not one journey in particular</option>
            {journeys.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
          <Textarea
            label={`Note to ${first} (optional)`}
            rows={3}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Let's keep each other honest about…"
          />
          <p className="m-0 text-xs text-ink-3">If {first} accepts, you each choose what to share: weekly goals, habits, milestones or journal entries. Either of you can end it at any time.</p>
        </div>
      )}
    </Dialog>
  );
}
