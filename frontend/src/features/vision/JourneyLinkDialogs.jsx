import { useEffect, useState } from "react";
import { Globe, ImageIcon, Lock } from "lucide-react";
import { Button, Dialog, Input, Select } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { localToday } from "../../lib/dates";
import { identityHeading } from "../../lib/identity";
import { createJourney, listIdentities, listJourneys } from "../journeys/journeyService";
import { linkJourney } from "./visionService";

/**
 * design/screens/05-vision-boards/VisionEditor.html: "Turn into a journey".
 * Creates the journey (with any first goals) and links the aspiration to it.
 */
export function TurnIntoJourneyDialog({ open, onClose, boardId, item, defaultCategory, onLinked }) {
  const [form, setForm] = useState(null);
  const [identities, setIdentities] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !item) return;
    setErrors({});
    setForm({
      title: item.text ?? "",
      category: item.category || defaultCategory || "",
      identity_id: "",
      start_date: localToday(),
      target_date: "",
      goals: ["", "", ""],
      visibility: "private",
    });
    listIdentities().then(setIdentities).catch(() => setIdentities([]));
  }, [open, item, defaultCategory]);

  const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function submit() {
    const problems = {};
    if (form.title.trim().length < 3) problems.title = "Give your journey a name of at least 3 characters.";
    if (!form.category) problems.category = "Choose a category.";
    if (form.target_date && form.target_date < form.start_date) problems.target_date = "The target can't be before the start.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      const journey = await createJourney({
        title: form.title.trim(),
        category: form.category,
        identity_id: form.identity_id || null,
        start_date: form.start_date || null,
        target_date: form.target_date || null,
        visibility: form.visibility,
        aspiration: item.text.slice(0, 80),
        goals: form.goals.map((g) => g.trim()).filter((g) => g.length >= 2).map((title) => ({ title })),
      });
      const board = await linkJourney(boardId, item.id, journey.id);
      onLinked(board, journey);
    } catch (err) {
      setErrors({ form: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open && Boolean(form)}
      onClose={onClose}
      size="md"
      eyebrow={
        item && (
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon size={13} strokeWidth={1.8} aria-hidden="true" />
            From aspiration: {item.text}
          </span>
        )
      }
      title="Turn into a journey"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Creating…" : "Create journey"}
          </Button>
        </div>
      }
    >
      {form && (
        <div className="flex flex-col gap-4">
          {errors.form && (
            <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
              {errors.form}
            </p>
          )}
          <Input id="tj-title" label="Journey title" value={form.title} onChange={set("title")} error={errors.title} maxLength={120} />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Select id="tj-category" label="Category" value={form.category} onChange={set("category")} error={errors.category}>
              <option value="">Choose a category</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Select id="tj-identity" label="Identity" value={form.identity_id} onChange={set("identity_id")}>
              <option value="">None</option>
              {identities.map((identity) => (
                <option key={identity.id} value={identity.id}>
                  {identityHeading(identity.title)}
                </option>
              ))}
            </Select>
            <Input id="tj-start" type="date" label="Start" value={form.start_date} onChange={set("start_date")} />
            <Input id="tj-target" type="date" label="Target (optional)" value={form.target_date} onChange={set("target_date")} error={errors.target_date} />
          </div>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1.5 text-sm font-medium text-navy">First goals (optional)</legend>
            {form.goals.map((goal, index) => (
              <input
                key={index}
                aria-label={`Goal ${index + 1}`}
                value={goal}
                maxLength={120}
                placeholder={index === 0 ? "e.g. Give a 5-minute talk at a local meetup" : ""}
                onChange={(e) => setForm((f) => ({ ...f, goals: f.goals.map((g, i) => (i === index ? e.target.value : g)) }))}
                className="h-11 w-full rounded-field border border-field bg-white px-3 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
              />
            ))}
            <span className="text-xs text-ink-3">You can add milestones and habits after it&rsquo;s created.</span>
          </fieldset>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 text-sm font-medium text-navy">Visibility</legend>
            <div className="flex flex-wrap gap-5">
              {[
                ["private", "Only you", Lock],
                ["public", "Public", Globe],
              ].map(([value, label, Icon]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2 text-sm text-navy">
                  <input
                    type="radio"
                    name="tj-visibility"
                    checked={form.visibility === value}
                    onChange={() => setForm((f) => ({ ...f, visibility: value }))}
                    className="h-[18px] w-[18px] accent-coral"
                  />
                  <Icon size={14} strokeWidth={1.8} className="text-ink-3" aria-hidden="true" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </Dialog>
  );
}

/** Links an aspiration to a journey that already exists. */
export function LinkJourneyDialog({ open, onClose, boardId, item, onLinked }) {
  const [journeys, setJourneys] = useState(null);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChoice(item?.journey_id ?? "");
    setError("");
    listJourneys()
      .then(setJourneys)
      .catch((err) => setError(err.message));
  }, [open, item]);

  async function submit() {
    if (!choice) {
      setError("Choose a journey.");
      return;
    }
    setSaving(true);
    try {
      onLinked(await linkJourney(boardId, item.id, choice));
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
      size="sm"
      title="Link an existing journey"
      description={item ? `For "${item.text}"` : ""}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || !journeys?.length}>
            {saving ? "Linking…" : "Link journey"}
          </Button>
        </div>
      }
    >
      {error && (
        <p role="alert" className="mb-3 mt-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {journeys?.length === 0 && <p className="m-0 text-sm text-ink-2">You don&rsquo;t have any journeys yet. Turn this aspiration into one instead.</p>}
      {journeys?.length > 0 && (
        <div role="radiogroup" aria-label="Journeys" className="flex max-h-[320px] flex-col gap-2 overflow-y-auto">
          {journeys.map((journey) => (
            <label key={journey.id} className={`flex cursor-pointer items-center gap-3 rounded-row border px-3 py-2.5 ${choice === journey.id ? "border-navy" : "border-edge"}`}>
              <input type="radio" name="link-journey" checked={choice === journey.id} onChange={() => setChoice(journey.id)} className="h-[18px] w-[18px] accent-coral" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold text-navy">{journey.title}</span>
                <span className="text-xs text-ink-3">
                  {journey.stops_reached} of {journey.stops_total} stops
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </Dialog>
  );
}
