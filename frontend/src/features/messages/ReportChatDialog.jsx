import { useEffect, useState } from "react";
import { Button, Checkbox, Dialog, Textarea, useToast } from "../../components/ui";
import { REASONS } from "../safety/ReportDialog";
import { getReportable, reportChat } from "./messageService";

/**
 * Report a conversation. You choose which of their messages to include;
 * only those are shared with the Becoming team.
 */
export default function ReportChatDialog({ conversation, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [messages, setMessages] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [block, setBlock] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!conversation) return;
    setReason("");
    setDetails("");
    setChosen([]);
    setBlock(false);
    setError(null);
    setMessages(null);
    getReportable(conversation.id)
      .then(setMessages)
      .catch(() => setMessages([]));
  }, [conversation]);

  const first = conversation?.person.name.split(" ")[0] ?? "them";

  async function send() {
    if (!reason) return setError("Choose a reason.");
    setBusy(true);
    try {
      const result = await reportChat(conversation.id, { reason, details: details.trim() || null, message_ids: chosen, block });
      toast.show(result.message);
      onDone?.({ blocked: block });
      onClose();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={Boolean(conversation)}
      onClose={onClose}
      title="Report conversation"
      description="Choose which messages to include. Only those are shared with the Becoming team, and they won't tell anyone who reported."
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={send} disabled={busy}>
            {busy ? "Sending…" : "Send report"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-1.5 text-sm font-medium text-navy">Why are you reporting this?</legend>
          {REASONS.filter((r) => r.key !== "off_topic").map((r) => (
            <label key={r.key} className="flex cursor-pointer items-center gap-3 rounded-row px-1 py-1.5 text-sm text-navy hover:bg-hover">
              <input type="radio" name="chat-reason" value={r.key} checked={reason === r.key} onChange={() => (setReason(r.key), setError(null))} className="h-[18px] w-[18px] accent-navy" />
              {r.label}
            </label>
          ))}
          {error && <p className="m-0 text-xs text-danger">{error}</p>}
        </fieldset>
        {reason === "self_harm" && (
          <p className="m-0 rounded-[14px] bg-[#FDF6E7] p-3 text-[13px] text-navy">
            If someone is in immediate danger, contact local emergency services first. We'll review this report as a priority.
          </p>
        )}
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-1.5 text-sm font-medium text-navy">Messages from {first} to include</legend>
          {messages === null && <p className="m-0 text-xs text-ink-3">Loading…</p>}
          {messages?.length === 0 && <p className="m-0 text-xs text-ink-3">{first} hasn't sent you any messages.</p>}
          <div className="flex max-h-[180px] flex-col gap-1 overflow-y-auto">
            {messages?.map((m) => (
              <Checkbox key={m.id} checked={chosen.includes(m.id)} onChange={(e) => setChosen((list) => (e.target.checked ? [...list, m.id] : list.filter((x) => x !== m.id)))}>
                <span className="line-clamp-2 text-[13px] text-ink-2">{m.kind === "photo" ? "A photo" : m.kind === "journey" ? "A shared journey" : m.body}</span>
              </Checkbox>
            ))}
          </div>
        </fieldset>
        <Textarea label="Anything else? (optional)" rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
        <Checkbox checked={block} onChange={(e) => setBlock(e.target.checked)}>
          Also block {first}
        </Checkbox>
      </div>
    </Dialog>
  );
}
