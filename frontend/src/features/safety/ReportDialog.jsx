import { useEffect, useState } from "react";
import { Button, Dialog, Textarea, useToast } from "../../components/ui";
import { sendReport } from "./safetyService";

export const REASONS = [
  { key: "spam", label: "Spam or selling" },
  { key: "harassment", label: "Harassment or bullying" },
  { key: "hate", label: "Hate or discrimination" },
  { key: "false_info", label: "False or misleading" },
  { key: "off_topic", label: "Off-topic" },
  { key: "fake_account", label: "Fake account" },
  { key: "self_harm", label: "Someone may be at risk" },
  { key: "other", label: "Something else" },
];

const WHAT = { post: "post", comment: "reply", member: "person", circle: "circle" };

/**
 * Report a post, reply, member or circle (PRD 21.3). `target`:
 * { type, id, circleId?, name? }. The person reported never sees who
 * reported them.
 */
export default function ReportDialog({ target, onClose }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setReason("");
    setDetails("");
    setError("");
  }, [target]);

  const what = WHAT[target?.type] ?? "post";
  const reasons = REASONS.filter((r) => r.key !== "fake_account" || target?.type === "member");

  async function submit(event) {
    event.preventDefault();
    if (!reason) return setError("Choose what's wrong.");
    setSending(true);
    setError("");
    try {
      const result = await sendReport({
        target_type: target.type,
        target_id: target.id,
        reason,
        details: details.trim() || null,
        circle_id: target.circleId ?? null,
      });
      toast.show(result.message);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={Boolean(target)}
      onClose={onClose}
      size="sm"
      title={target?.name ? `Report ${target.name}` : `Report this ${what}`}
      description={`Tell us what's wrong. ${target?.circleId || target?.inCircle ? "The circle's moderators" : "The Becoming team"} will review it, and won't share who reported it.`}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" type="submit" form="report-form" disabled={sending}>
            {sending ? "Sending…" : "Send report"}
          </Button>
        </div>
      }
    >
      <form id="report-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-2 p-0 text-sm font-medium text-navy">What's wrong?</legend>
          {reasons.map((r) => (
            <label key={r.key} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-[12px] px-2 hover:bg-hover">
              <input type="radio" name="reason" value={r.key} checked={reason === r.key} onChange={() => (setReason(r.key), setError(""))} className="h-[18px] w-[18px] accent-navy" />
              <span className="text-sm text-navy">{r.label}</span>
            </label>
          ))}
        </fieldset>
        {reason === "self_harm" && (
          <p className="m-0 rounded-[12px] bg-coral-tint px-3 py-2 text-[13px] text-navy">
            If someone is in immediate danger, contact local emergency services now. Reports are reviewed by people, not instantly.
          </p>
        )}
        <Textarea label="Anything else we should know? (optional)" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
