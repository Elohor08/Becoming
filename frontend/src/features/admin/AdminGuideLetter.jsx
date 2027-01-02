import { useEffect, useState } from "react";
import { Button, Dialog, Input, SegmentedControl, Textarea, useToast } from "../../components/ui";
import { previewGuideLetter, resetGuideLetter, saveGuideLetter } from "./adminService";

const VIEWS = [
  { value: "write", label: "Write" },
  { value: "preview", label: "Preview" },
];

/**
 * Step 67: reword the "How to use Becoming" email for earlier members, see
 * exactly what they'll get, then save. Sending stays a separate button.
 */
export default function AdminGuideLetter({ open, onClose, letter, original, onSaved }) {
  const toast = useToast();
  const [draft, setDraft] = useState(letter);
  const [view, setView] = useState("write");
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft({ subject: letter.subject, heading: letter.heading, message: letter.message });
      setView("write");
      setPreview(null);
    }
  }, [open, letter]);

  const empty = ["subject", "heading", "message"].filter((key) => !draft[key]?.trim());
  const isOriginal = ["subject", "heading", "message"].every((key) => draft[key] === original[key]);
  const set = (key) => (event) => setDraft((d) => ({ ...d, [key]: event.target.value }));

  async function showPreview() {
    setView("preview");
    if (empty.length) return;
    setPreviewing(true);
    try {
      setPreview(await previewGuideLetter(draft));
    } catch (err) {
      toast.show(err.message || "Couldn't show the preview. Please try again.", { tone: "error" });
      setView("write");
    } finally {
      setPreviewing(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      onSaved(isOriginal ? await resetGuideLetter() : await saveGuideLetter(draft));
      toast.show("Email saved. It hasn't been sent.");
      onClose();
    } catch (err) {
      toast.show(err.message || "That didn't save. Please try again.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Edit the guide email"
      description="This is what earlier members will get. Saving doesn't send it."
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            className="mr-auto"
            disabled={isOriginal}
            onClick={() => {
              setDraft({ subject: original.subject, heading: original.heading, message: original.message });
              setPreview(null);
              setView("write");
            }}
          >
            Back to original
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} disabled={saving || empty.length > 0}>
            {saving ? "Saving…" : "Save email"}
          </Button>
        </>
      }
    >
      <SegmentedControl
        label="Write or preview"
        options={VIEWS}
        value={view}
        onChange={(next) => (next === "preview" ? showPreview() : setView("write"))}
        className="mb-4"
      />
      {view === "write" ? (
        <div className="flex flex-col gap-4">
          <Input
            label="Subject"
            value={draft.subject}
            onChange={set("subject")}
            maxLength={150}
            error={empty.includes("subject") ? "Add a subject." : undefined}
          />
          <Input
            label="Heading"
            hint="The big title at the top of the email."
            value={draft.heading}
            onChange={set("heading")}
            maxLength={120}
            error={empty.includes("heading") ? "Add a heading." : undefined}
          />
          <Textarea
            label="Message"
            hint="Write {name} for their first name. Leave an empty line between paragraphs. A paragraph starting like “1. Title.” shows the title in bold. A “Read the full guide” button and a “Start a journey” link are added at the end."
            value={draft.message}
            onChange={set("message")}
            rows={14}
            maxLength={5000}
            error={empty.includes("message") ? "Add a message." : undefined}
          />
        </div>
      ) : empty.length ? (
        <p className="m-0 text-sm text-ink-2">Fill in the subject, heading and message to see the preview.</p>
      ) : previewing || !preview ? (
        <p className="m-0 text-sm text-ink-3">Getting the preview…</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-ink-2">
            <span className="font-semibold text-navy">Subject:</span> {preview.subject}
          </p>
          <iframe
            title="Email preview"
            srcDoc={preview.html}
            sandbox=""
            className="h-[560px] w-full rounded-card border border-line bg-[#FFF7EE]"
          />
          <p className="m-0 text-meta text-ink-3">Shown with your first name. Each member sees their own.</p>
        </div>
      )}
    </Dialog>
  );
}
