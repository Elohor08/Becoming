import { useEffect, useState } from "react";
import { Button, Dialog, Input, Select, Switch } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { BACKGROUNDS, LAYOUTS } from "./boardLook";

/** Little picture of each layout for the layout buttons. */
function LayoutGlyph({ layout }) {
  const block = "rounded-[3px] bg-[#E4D6C6]";
  if (layout === "grid") {
    return (
      <span className="grid h-9 w-14 grid-cols-3 grid-rows-2 gap-1" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={block} />
        ))}
      </span>
    );
  }
  if (layout === "collage") {
    return (
      <span className="grid h-9 w-14 grid-cols-[1.4fr_1fr_1fr] grid-rows-2 gap-1" aria-hidden="true">
        <span className={`${block} row-span-2`} />
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className={block} />
        ))}
      </span>
    );
  }
  return (
    <span className="relative h-9 w-14" aria-hidden="true">
      <span className={`absolute left-0 top-1 h-5 w-6 ${block}`} />
      <span className={`absolute left-5 top-3 h-6 w-5 ${block}`} />
      <span className={`absolute right-0 top-0 h-4 w-5 ${block}`} />
    </span>
  );
}

export function LayoutPicker({ value, onChange, compact = false }) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 text-meta font-medium text-navy">Layout</legend>
      <div className="grid grid-cols-3 gap-2">
        {LAYOUTS.map((layout) => (
          <button
            key={layout.key}
            type="button"
            aria-pressed={value === layout.key}
            onClick={() => onChange(layout.key)}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-row border bg-cream text-xs text-navy ${compact ? "h-[52px]" : "h-[84px]"} ${
              value === layout.key ? "border-2 border-navy" : "border-line hover:bg-hover"
            }`}
          >
            {!compact && <LayoutGlyph layout={layout.key} />}
            {layout.key === "freeform" && !compact ? "Freeform" : layout.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function BackgroundPicker({ value, onChange }) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 text-meta font-medium text-navy">Background</legend>
      <div className="flex gap-2">
        {Object.entries(BACKGROUNDS).map(([key, background]) => (
          <button
            key={key}
            type="button"
            aria-label={background.label}
            aria-pressed={value === key}
            onClick={() => onChange(key)}
            className={`h-9 w-9 rounded-full ${value === key ? "border-2 border-navy" : "border border-line"}`}
            style={{ background: background.fill, boxShadow: value === key ? "inset 0 0 0 2px #fff" : undefined }}
          />
        ))}
      </div>
    </fieldset>
  );
}

const EMPTY = { title: "", description: "", category: "", layout: "freeform", background: "paper", visibility: "private" };

/**
 * design/screens/05-vision-boards/CreateBoard.html. Also edits an existing
 * board's details when given `board`.
 */
export default function BoardDetailsDialog({ open, onClose, board = null, defaultPublic = false, onSubmit }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      board
        ? { title: board.title, description: board.description ?? "", category: board.category ?? "", layout: board.layout, background: board.background, visibility: board.visibility }
        : { ...EMPTY, visibility: defaultPublic ? "public" : "private" },
    );
  }, [open, board, defaultPublic]);

  const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function submit() {
    if (form.title.trim().length < 2) {
      setErrors({ title: "Give your board a title." });
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ ...form, title: form.title.trim(), description: form.description.trim() || null, category: form.category || null });
    } catch (err) {
      setErrors({ form: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={board ? "Board details" : "New vision board"}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saving…" : board ? "Save" : "Create and start editing"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="board-title" label="Board title" placeholder="e.g. 2027: The year I build" value={form.title} onChange={set("title")} error={errors.title} maxLength={80} />
        <Input id="board-description" label="Description (optional)" value={form.description} onChange={set("description")} maxLength={280} />
        <Select id="board-category" label="Category" value={form.category} onChange={set("category")}>
          <option value="">No category</option>
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </Select>
        {!board && (
          <>
            <LayoutPicker value={form.layout} onChange={(layout) => setForm((f) => ({ ...f, layout }))} />
            <BackgroundPicker value={form.background} onChange={(background) => setForm((f) => ({ ...f, background }))} />
          </>
        )}
        <Switch
          label="Private"
          description={form.visibility === "private" ? "Only you can see this board." : "Other members can open this board. Photos on it become visible to them."}
          checked={form.visibility === "private"}
          onChange={(value) => setForm((f) => ({ ...f, visibility: value ? "private" : "public" }))}
        />
      </div>
    </Dialog>
  );
}
