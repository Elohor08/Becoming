import { useEffect, useState } from "react";
import { Avatar, Button, Checkbox, Dialog, Select, Textarea, useToast } from "../../../components/ui";
import { memberAction } from "../../safety/safetyService";

export const ACTIONS = {
  warn: { label: "Send a warning", description: "A private note citing a circle rule", button: "Send warning", managers: false },
  mute: { label: "Mute", description: "Can read but not post, reply or check in", button: "Mute", managers: false },
  unmute: { label: "Unmute", description: "Can post and reply again", button: "Unmute", managers: false },
  remove: { label: "Remove from circle", description: "Leaves the circle. Can request to join again", button: "Remove", managers: true, danger: true },
  ban: { label: "Ban", description: "Removed and can't see or rejoin this circle", button: "Ban", managers: true, danger: true },
  unban: { label: "Unban", description: "Can find the circle and ask to join again", button: "Unban", managers: true },
};

/** Which actions the viewer may take on this row. */
export function actionsFor(row, canManage) {
  const list = row.status === "banned" ? ["unban"] : ["warn", row.status === "muted" ? "unmute" : "mute", "remove", "ban"];
  return list.filter((key) => canManage || !ACTIONS[key].managers);
}

/**
 * MemberActionDialog.html. Warn, mute, remove or ban, with a reason the
 * member sees (often one of the circle's rules) and an optional note.
 */
export default function MemberActionDialog({ circle, row, initial, onClose, onDone }) {
  const toast = useToast();
  const [action, setAction] = useState(initial);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [recent, setRecent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!row) return;
    setAction(initial);
    setDays(7);
    setReason("");
    setNote("");
    setRecent(false);
  }, [row, initial]);

  if (!row) return <Dialog open={false} onClose={onClose} title="" />;
  const first = row.person.name.split(" ")[0];
  const options = actionsFor(row, circle.can_manage);
  const reasons = [
    ...circle.rules.map((rule, i) => `Broke rule ${i + 1}: ${rule}`),
    "Spam or selling",
    "Harassment or bullying",
    "Off-topic",
  ];
  const chosen = ACTIONS[action];
  const quiet = action === "unmute" || action === "unban";
  const summary = [
    row.open_reports ? `${row.open_reports} ${row.open_reports === 1 ? "report" : "reports"}` : null,
    row.warnings ? `warned ${row.warnings === 1 ? "once" : `${row.warnings} times`}` : null,
  ].filter(Boolean);

  async function submit() {
    setBusy(true);
    try {
      const result = await memberAction(circle.id, row.person.id, {
        action,
        days: action === "mute" ? Number(days) : null,
        reason: quiet ? null : reason || null,
        note: quiet ? null : note.trim() || null,
        remove_recent: !quiet && recent,
      });
      const done = {
        warn: `${first} has been warned.`,
        mute: `${first} is muted for ${days} ${Number(days) === 1 ? "day" : "days"}.`,
        unmute: `${first} can post again.`,
        remove: `${first} was removed from the circle.`,
        ban: `${first} is banned from the circle.`,
        unban: `${first} is unbanned.`,
      }[action];
      toast.show(result.removed ? `${done} ${result.removed} posts and replies removed.` : done);
      onDone(result);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={Boolean(row)}
      onClose={onClose}
      size="sm"
      title="Take action on a member"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={chosen?.danger ? "danger" : "primary"} size="sm" onClick={submit} disabled={busy || !action}>
            {busy ? "Saving…" : `${chosen?.button ?? "Confirm"} ${first}`}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={row.person.name} photoId={row.person.photo_id} tone="rose" />
          <span className="flex flex-col">
            <span className="text-[15px] font-semibold text-navy">{row.person.name}</span>
            {summary.length > 0 && <span className="text-xs text-ink-3">{summary.join(" · ")}</span>}
          </span>
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">Action</legend>
          {options.map((key) => (
            <label
              key={key}
              className={`flex cursor-pointer items-start gap-3 rounded-[16px] border px-4 py-3 ${action === key ? "border-2 border-navy" : "border-line"}`}
            >
              <input type="radio" name="member-action" value={key} checked={action === key} onChange={() => setAction(key)} className="mt-0.5 h-[18px] w-[18px] accent-navy" />
              <span className="flex flex-col">
                <span className={`text-sm font-medium ${ACTIONS[key].danger ? "text-danger" : "text-navy"}`}>{ACTIONS[key].label}</span>
                <span className="text-xs text-ink-3">{ACTIONS[key].description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {action === "mute" && (
          <Select label="How long" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value={1}>1 day</option>
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
          </Select>
        )}
        {!quiet && (
          <>
            <Select label={`Reason (shown to ${first})`} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">No specific reason</option>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
            <Textarea label={`Note to ${first} (optional)`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            <Checkbox checked={recent} onChange={(e) => setRecent(e.target.checked)}>
              Also remove their last 3 posts and replies
            </Checkbox>
          </>
        )}
        <p className="m-0 text-xs text-ink-3">
          {quiet ? "This is recorded in the activity log." : `${first} will be notified. Other members won't be. This is recorded in the activity log.`}
        </p>
      </div>
    </Dialog>
  );
}
