import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button, Checkbox, Dialog, Input, Select, Textarea } from "../../components/ui";
import { localToday } from "../../lib/dates";
import { deleteFile } from "../../services/files";
import { EvidenceField } from "./Evidence";
import { setMilestoneStatus } from "./goalService";
import ShareDialog from "../share/ShareDialog";

/**
 * Complete a milestone (MilestoneDialog.html / MilestoneDialogM.html).
 * Evidence files upload as they are picked and stay attached when you save;
 * cancelling deletes any you just added. "Share as a public update" waits
 * for the community.
 */
export default function MilestoneDialog({ open, onClose, onSaved, milestone, goalTitle }) {
  const [form, setForm] = useState({ completed: "yes", completed_on: "", note: "", on_timeline: true });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState([]);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open || !milestone) return;
    setForm({
      completed: "yes",
      completed_on: milestone.completed_on ?? localToday(),
      note: milestone.note ?? "",
      on_timeline: milestone.done ? milestone.on_timeline : true,
    });
    setFiles((milestone.evidence ?? []).map((file) => ({ ...file, fresh: false })));
    setUploading([]);
    setErrors({});
  }, [open, milestone]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const completed = form.completed === "yes";

  function cancel() {
    // Files added in this dialog but not saved would otherwise linger.
    files.filter((file) => file.fresh).forEach((file) => deleteFile(file.id).catch(() => {}));
    onClose();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (completed && form.completed_on > localToday()) {
      setErrors({ completed_on: "Pick today or a day before." });
      document.getElementById("milestone-date")?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = await setMilestoneStatus(milestone.id, {
        completed,
        completed_on: completed ? form.completed_on || null : null,
        note: completed ? form.note || null : null,
        on_timeline: completed && form.on_timeline,
        ...(completed ? { evidence_ids: files.map((file) => file.id) } : {}),
      });
      onSaved?.(saved);
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    <ShareDialog open={open && sharing} milestone={milestone} eyebrow="Share your milestone" onClose={() => (setSharing(false), onClose())} />
    <Dialog
      open={open && !sharing}
      onClose={cancel}
      eyebrow={goalTitle ? `Goal: ${goalTitle}` : undefined}
      title="Complete milestone"
      footer={
        <>
          {milestone?.completed_on && (
            <Button variant="secondary" size="sm" onClick={() => setSharing(true)} className="!h-11 md:mr-auto md:!h-10">
              <Share2 size={15} strokeWidth={2} aria-hidden="true" />
              Share
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={cancel} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="milestone-form" variant="accent" size="sm" disabled={saving || uploading.length > 0} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            <Check size={16} strokeWidth={2.2} aria-hidden="true" />
            {saving ? "Saving…" : "Save milestone"}
          </Button>
        </>
      }
    >
      <form id="milestone-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 pt-2">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="milestone-title" label="Milestone" value={milestone?.title ?? ""} readOnly />
        <div className="grid grid-cols-2 gap-3">
          <Input
            id="milestone-date"
            label="Completed on"
            type="date"
            max={localToday()}
            value={form.completed_on}
            onChange={set("completed_on")}
            disabled={!completed}
            error={errors.completed_on}
          />
          <Select id="milestone-status" label="Status" value={form.completed} onChange={set("completed")}>
            <option value="yes">Completed</option>
            <option value="no">Not completed</option>
          </Select>
        </div>
        {completed && (
          <>
            <EvidenceField files={files} onChange={setFiles} uploading={uploading} setUploading={setUploading} />
            <Textarea
              id="milestone-note"
              label="What did it take? (optional)"
              rows={2}
              value={form.note}
              onChange={set("note")}
              maxLength={1000}
              hint="Only you see this."
            />
            <Checkbox
              checked={form.on_timeline}
              onChange={(event) => setForm((current) => ({ ...current, on_timeline: event.target.checked }))}
            >
              Add to my Becoming Timeline
            </Checkbox>
          </>
        )}
      </form>
    </Dialog>
    </>
  );
}
