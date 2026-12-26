import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Button, Dialog, Textarea } from "../../components/ui";
import { getJournalLine, saveJournalLine } from "../today/todayService";

const LIMIT = 280;

/** "Write one line about today" from the Today page. Journals are always private. */
export default function JournalLineDialog({ open, onClose, onSaved, initial = "" }) {
  const [body, setBody] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBody(initial ?? "");
    setError("");
    if (!initial) {
      getJournalLine()
        .then((line) => line.body && setBody(line.body))
        .catch(() => {});
    }
  }, [open, initial]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Write a few words first.");
      document.getElementById("journal-line")?.focus();
      return;
    }
    setSaving(true);
    try {
      await saveJournalLine(body);
      onSaved?.(body.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="One line about today"
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="journal-line-form" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <form id="journal-line-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-2 pt-2">
        <Textarea
          id="journal-line"
          label="What happened, or how did it feel?"
          rows={3}
          maxLength={LIMIT}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          error={error}
        />
        <div className="flex items-center justify-between text-xs text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <Lock size={13} strokeWidth={1.7} aria-hidden="true" />
            Only you can see your journal.
          </span>
          <span className="tabular" aria-live="polite">
            {body.length} / {LIMIT}
          </span>
        </div>
      </form>
    </Dialog>
  );
}
