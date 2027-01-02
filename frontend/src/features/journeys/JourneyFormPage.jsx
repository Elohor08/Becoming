import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronRight, Flag, Globe, Lock, Target, Trash2, X } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Checkbox, Dialog, Input, ProgressSegments, Select, Textarea, UploadButton, useToast } from "../../components/ui";
import JourneyLandscape from "./JourneyLandscape";
import JourneyDraft, { ModeSwitch } from "../ai/JourneyDraft";
import { CATEGORIES } from "../../lib/categories";
import { localToday } from "../../lib/dates";
import {
  SCENE_OPTIONS,
  STATUS_OPTIONS,
  createIdentity,
  createJourney,
  deleteDraft,
  deleteJourney,
  getDraft,
  getJourney,
  listAspirations,
  listHabits,
  listIdentities,
  saveDraft,
  updateJourney,
} from "./journeyService";

/**
 * Create a journey (CreateJourney.html / CreateJourneyM.html), and edit one
 * at /journeys/:id/edit. The cover is one of the four landscape scenes or an
 * uploaded picture. "Save as draft" (Step 65) keeps the form to finish later
 * (?draft=<id> opens it again). "With Becoming AI" (?ai=1) opens the AI draft instead.
 */
const EMPTY = {
  title: "",
  description: "",
  category: "",
  status: "active",
  scene: "sunrise",
  cover_id: null,
  why: "",
  identity_id: "",
  aspiration: "",
  start_date: "",
  target_date: "",
  visibility: "private",
};

const SECTION = "flex flex-col gap-3.5 border-y border-line bg-white px-4 py-3.5 md:rounded-dialog md:border md:border-edge md:p-5 md:shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const NEW_IDENTITY = "__new";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function Section({ title, intro, children }) {
  return (
    <section className={SECTION} aria-label={title}>
      <h2 className="m-0 font-display text-[15px] font-semibold tracking-[-0.02em] text-navy">{title}</h2>
      {intro && <p className="-mt-1.5 mb-0 text-meta text-ink-3">{intro}</p>}
      {children}
    </section>
  );
}

function CoverPicker({ value, coverId, onChange, onCover }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-navy" id="cover-label">
        Cover
      </span>
      <div role="radiogroup" aria-labelledby="cover-label" className="flex flex-wrap gap-2">
        {SCENE_OPTIONS.map((scene) => (
          <button
            key={scene.value}
            type="button"
            role="radio"
            aria-checked={!coverId && value === scene.value}
            aria-label={`Cover: ${scene.label}`}
            onClick={() => onChange(scene.value)}
            className={`h-7 w-10 overflow-hidden rounded-[12px] ${
              !coverId && value === scene.value ? "outline outline-2 outline-offset-1 outline-navy" : "outline outline-1 outline-field"
            }`}
          >
            <Landscape variant={scene.value} className="h-7" />
          </button>
        ))}
        {coverId && (
          <span className="relative h-7 w-10 overflow-hidden rounded-[12px] outline outline-2 outline-offset-1 outline-navy" role="img" aria-label="Cover: your picture (chosen)">
            <JourneyLandscape coverId={coverId} className="h-7" />
          </span>
        )}
        <UploadButton
          purpose="journey_cover"
          onUploaded={(upload) => onCover(upload.id)}
          className="h-7 rounded-[12px] border border-field bg-white px-2.5 text-xs text-navy hover:bg-hover disabled:opacity-60"
        >
          {coverId ? "Change picture" : "Upload image"}
        </UploadButton>
        {coverId && (
          <button type="button" onClick={() => onCover(null)} className="h-7 rounded-[12px] px-2 text-xs text-ink-3 hover:bg-hover hover:text-navy">
            Remove picture
          </button>
        )}
      </div>
    </div>
  );
}

function GoalEditor({ goal, index, onChange, onRemove, error }) {
  const setMilestone = (m, value) => onChange({ ...goal, milestones: goal.milestones.map((item, i) => (i === m ? value : item)) });
  return (
    <div className="flex flex-col gap-2 rounded-dialog border border-edge px-3.5 py-3 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
      <div className="flex items-center gap-2">
        <Target size={16} strokeWidth={1.7} className="flex-none text-coral" aria-hidden="true" />
        <input
          aria-label={`Goal ${index + 1}`}
          placeholder="A goal, e.g. Ship my portfolio site"
          value={goal.title}
          maxLength={120}
          onChange={(event) => onChange({ ...goal, title: event.target.value })}
          aria-invalid={error ? true : undefined}
          className={`h-9 min-w-0 flex-1 rounded-field border bg-white px-2.5 text-sm font-semibold text-navy placeholder:font-normal placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral ${
            error ? "border-danger" : "border-transparent hover:border-field"
          }`}
        />
        <button
          type="button"
          aria-label={`Remove goal ${index + 1}`}
          onClick={onRemove}
          className="flex h-8 w-8 flex-none items-center justify-center rounded-field text-ink-3 hover:bg-hover"
        >
          <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <span role="alert" className="ml-6 text-xs font-medium text-danger">
          {error}
        </span>
      )}
      {goal.milestones.map((value, m) => (
        <div key={m} className="ml-6 flex items-center gap-2">
          <Flag size={14} strokeWidth={1.7} className="flex-none text-ink-3" aria-hidden="true" />
          <input
            aria-label={`Goal ${index + 1}, milestone ${m + 1}`}
            placeholder="A milestone"
            value={value}
            maxLength={120}
            onChange={(event) => setMilestone(m, event.target.value)}
            className="h-9 min-w-0 flex-1 rounded-field border border-transparent bg-white px-2 text-meta text-ink-2 placeholder:text-ink-3/70 hover:border-field focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
          />
          <button
            type="button"
            aria-label={`Remove milestone ${m + 1}`}
            onClick={() => onChange({ ...goal, milestones: goal.milestones.filter((_, i) => i !== m) })}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-field text-ink-3 hover:bg-hover"
          >
            <X size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange({ ...goal, milestones: [...goal.milestones, ""] })}
        className="ml-[18px] h-8 self-start rounded-field px-2 text-xs font-semibold text-coral hover:bg-hover"
      >
        + Add milestone
      </button>
    </div>
  );
}

function Preview({ form, milestoneCount }) {
  const category = CATEGORIES.find((c) => c.key === form.category);
  const VisibilityIcon = form.visibility === "public" ? Globe : Lock;
  return (
    <section aria-label="Preview" className="flex flex-col gap-2.5 rounded-dialog border border-edge bg-white p-3 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
      <div className="h-16 overflow-hidden rounded-[12px]">
        <JourneyLandscape coverId={form.cover_id} variant={form.scene} path stops={[]} className="h-16" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-meta text-navy">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: category?.color ?? "#C9BBAE" }} aria-hidden="true" />
          {category ? category.label : "No category yet"}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-ink-3">
          <VisibilityIcon size={13} strokeWidth={1.7} aria-hidden="true" />
          {form.visibility === "public" ? "Public" : "Only you"}
        </span>
      </div>
      <span className="text-base font-semibold text-navy">{form.title.trim() || "Your journey title"}</span>
      {form.aspiration && <span className="text-xs text-ink-3">From vision: {form.aspiration}</span>}
      {milestoneCount > 0 && (
        <div className="flex flex-col gap-1.5">
          <ProgressSegments done={0} total={milestoneCount} className="[&>span]:h-1.5" />
          <span className="text-xs text-ink-2">0 of {milestoneCount} milestones</span>
        </div>
      )}
    </section>
  );
}

export default function JourneyFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  if (!id && params.get("ai")) return <JourneyDraft />;
  return <JourneyForm />;
}

function JourneyForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState({
    ...EMPTY,
    start_date: localToday(),
    aspiration: params.get("aspiration") ?? "",
    // A journey idea from Becoming AI opens the form with its title filled in.
    title: params.get("title") ?? "",
  });
  const [goals, setGoals] = useState([]);
  const [parts, setParts] = useState({ goals: 0, milestones: 0 });
  const [habitIds, setHabitIds] = useState([]);
  const [habits, setHabits] = useState([]);
  const [identities, setIdentities] = useState([]);
  const [aspirations, setAspirations] = useState([]);
  const [newIdentity, setNewIdentity] = useState(null); // null, or the title being typed
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [draftId, setDraftId] = useState(editing ? null : params.get("draft"));
  const [loaded, setLoaded] = useState(!editing && !params.get("draft"));
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (editing || !draftId || loaded) return;
    getDraft(draftId)
      .then(({ data }) => {
        const { goals: savedGoals, habit_ids: savedHabits, ...fields } = data || {};
        setForm((current) => ({ ...current, ...fields }));
        if (Array.isArray(savedGoals)) setGoals(savedGoals.map((goal, index) => ({ key: Date.now() + index, title: goal.title ?? "", milestones: goal.milestones?.length ? goal.milestones : [""] })));
        if (Array.isArray(savedHabits)) setHabitIds(savedHabits);
        setLoaded(true);
      })
      .catch((err) => {
        setDraftId(null);
        setLoaded(true);
        toast.show(err.status === 404 ? "That draft was deleted. You're starting fresh." : err.message, { tone: "error" });
      });
  }, [editing, draftId, loaded, toast]);

  async function keepDraft() {
    setSaving(true);
    try {
      const data = { ...form, goals: goals.map(({ title, milestones }) => ({ title, milestones })), habit_ids: habitIds };
      await saveDraft(draftId, data);
      toast.show("Draft saved. Find it on your Journeys page.");
      navigate("/journeys", { replace: true });
    } catch (err) {
      setErrors({ form: err.message });
      setSaving(false);
    }
  }

  useEffect(() => {
    listIdentities().then(setIdentities).catch(() => {});
    listAspirations().then(setAspirations).catch(() => {});
    if (!editing) listHabits().then((list) => setHabits(list.filter((h) => !h.journey_id))).catch(() => {});
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    getJourney(id)
      .then((journey) => {
        setForm({
          title: journey.title,
          description: journey.description ?? "",
          category: journey.category,
          status: journey.status,
          scene: journey.scene,
          cover_id: journey.cover_id ?? null,
          why: journey.why ?? "",
          identity_id: journey.identity_id ?? "",
          aspiration: journey.aspiration ?? "",
          start_date: journey.start_date ?? "",
          target_date: journey.target_date ?? "",
          target_month: journey.target_month,
          visibility: journey.visibility,
        });
        setParts({ goals: journey.goals?.length ?? 0, milestones: journey.stops_total ?? 0, visibility: journey.visibility });
        setLoaded(true);
      })
      .catch((err) => setErrors({ form: err.status === 404 ? "We couldn't find that journey." : err.message }));
  }, [editing, id]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const milestoneCount = useMemo(() => goals.reduce((sum, g) => sum + g.milestones.filter((m) => m.trim()).length, 0), [goals]);
  const aspirationChoices = form.aspiration && !aspirations.includes(form.aspiration) ? [form.aspiration, ...aspirations] : aspirations;

  function chooseIdentity(event) {
    if (event.target.value === NEW_IDENTITY) {
      setNewIdentity("");
      return;
    }
    setForm((current) => ({ ...current, identity_id: event.target.value }));
  }

  async function saveIdentity() {
    if ((newIdentity ?? "").trim().length < 3) {
      setErrors((current) => ({ ...current, identity: "Give it at least 3 characters." }));
      return;
    }
    try {
      const identity = await createIdentity({ title: newIdentity, category: form.category || null });
      setIdentities((current) => [...current, identity]);
      setForm((current) => ({ ...current, identity_id: identity.id }));
      setNewIdentity(null);
      setErrors((current) => ({ ...current, identity: undefined }));
    } catch (err) {
      setErrors((current) => ({ ...current, identity: err.message }));
    }
  }

  function validate() {
    const found = {};
    if (form.title.trim().length < 3) found.title = "Give your journey a title of at least 3 characters.";
    if (!form.category) found.category = "Choose a category.";
    if (form.start_date && form.target_date && form.target_date < form.start_date) found.target_date = "The target date can't be before the start date.";
    goals.forEach((goal, index) => {
      const hasMilestones = goal.milestones.some((m) => m.trim());
      if ((goal.title.trim() || hasMilestones) && goal.title.trim().length < 2) found[`goal-${index}`] = "Give this goal a name.";
    });
    return found;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      const first = found.title ? "journey-title" : found.category ? "journey-category" : found.target_date ? "journey-target" : null;
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setSaving(true);
    const fields = {
      title: form.title,
      category: form.category,
      description: form.description || null,
      why: form.why || null,
      status: form.status,
      scene: form.scene,
      cover_upload_id: form.cover_id || null,
      identity_id: form.identity_id || null,
      aspiration: form.aspiration || null,
      start_date: form.start_date || null,
      target_date: form.target_date || null,
      target_month: form.target_date ? null : form.target_month ?? null,
      visibility: form.visibility,
    };
    try {
      if (editing) {
        await updateJourney(id, fields);
        const moved = parts.visibility && parts.visibility !== form.visibility;
        toast.show(
          !moved
            ? "Journey saved."
            : form.visibility === "private"
              ? "Journey is now private. Hidden from your profile."
              : "Journey is now public. It shows on your profile.",
        );
        navigate(`/journeys/${id}`);
      } else {
        const journey = await createJourney({
          ...fields,
          goals: goals
            .filter((goal) => goal.title.trim())
            .map((goal) => ({ title: goal.title, milestones: goal.milestones.filter((m) => m.trim()).map((title) => ({ title })) })),
          habit_ids: habitIds,
        });
        if (draftId) deleteDraft(draftId).catch(() => {}); // It's a journey now.
        toast.show("Journey created. The path is yours.");
        navigate(`/journeys/${journey.id}`, { replace: true });
      }
    } catch (err) {
      setErrors({ form: err.message });
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deleteJourney(id);
      toast.show("Journey deleted.");
      navigate("/journeys", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setSaving(false);
    }
  }

  const heading = editing ? "Edit journey" : "New journey";
  const statusOptions = editing ? STATUS_OPTIONS : STATUS_OPTIONS.filter((o) => o.value === "active" || o.value === "not_started");
  const cancelTo = editing ? `/journeys/${id}` : "/journeys";

  return (
    <>
      <PhoneBackBar title={heading} fallback={cancelTo} />
      <form onSubmit={handleSubmit} noValidate className="mx-auto flex max-w-[1000px] flex-col gap-3 pb-8 md:px-6 md:pb-14 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/journeys" className="text-ink-3">
            Journeys
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          {editing && (
            <>
              <Link to={`/journeys/${id}`} className="text-ink-3">
                {form.title || "Journey"}
              </Link>
              <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
            </>
          )}
          <span className="text-navy" aria-current="page">
            {editing ? "Edit" : "New journey"}
          </span>
        </nav>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:py-1">
          <div className="hidden md:block">
            <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">{heading}</h1>
            {form.aspiration && <p className="m-0 mt-1 text-sm text-ink-2">From aspiration: {form.aspiration}</p>}
          </div>
          {!editing && (
            <div className="px-4 pt-3 md:px-0 md:pt-0">
              <ModeSwitch ai={false} />
            </div>
          )}
        </div>

        {errors.form && (
          <p role="alert" className="mx-4 my-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger md:mx-0">
            {errors.form}
          </p>
        )}

        {loaded && (
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start">
            <div className="flex min-w-0 flex-col gap-3 md:flex-[2_1_560px]">
              <Section title="Basics">
                {form.aspiration && <span className="-mt-1.5 text-xs text-ink-3 md:hidden">From aspiration: {form.aspiration}</span>}
                <Input id="journey-title" label="Journey title" placeholder="e.g. Become a Frontend Developer" value={form.title} onChange={set("title")} error={errors.title} maxLength={120} />
                <Textarea id="journey-description" label="Description" rows={3} value={form.description} onChange={set("description")} maxLength={1000} />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Select id="journey-category" label="Category" value={form.category} onChange={set("category")} error={errors.category}>
                    <option value="">Choose a category</option>
                    {CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <Select id="journey-status" label="Status" value={form.status} onChange={set("status")}>
                    {statusOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <CoverPicker
                  value={form.scene}
                  coverId={form.cover_id}
                  onChange={(scene) => setForm((current) => ({ ...current, scene, cover_id: null }))}
                  onCover={(cover_id) => setForm((current) => ({ ...current, cover_id }))}
                />
                <Textarea
                  id="journey-why"
                  label="Why this matters to you"
                  rows={2}
                  value={form.why}
                  onChange={set("why")}
                  maxLength={1000}
                  hint="Only you see this unless the journey is public."
                />
              </Section>

              <Section title="Connect it" intro="Link this journey to who you are becoming and the future you pictured.">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Select id="journey-identity" label="Identity" value={newIdentity !== null ? NEW_IDENTITY : form.identity_id} onChange={chooseIdentity}>
                      <option value="">None</option>
                      {identities.map((identity) => (
                        <option key={identity.id} value={identity.id}>
                          {identity.title}
                        </option>
                      ))}
                      <option value={NEW_IDENTITY}>+ New identity</option>
                    </Select>
                    {newIdentity !== null && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex gap-2">
                          <input
                            aria-label="New identity"
                            placeholder="e.g. Becoming a Better Communicator"
                            value={newIdentity}
                            maxLength={80}
                            autoFocus
                            onChange={(event) => setNewIdentity(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                saveIdentity();
                              }
                            }}
                            className="h-10 min-w-0 flex-1 rounded-field border border-field bg-white px-2.5 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-coral"
                          />
                          <Button size="sm" onClick={saveIdentity} className="!h-10">
                            Add
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setNewIdentity(null)} className="!h-10 !px-2.5">
                            Cancel
                          </Button>
                        </div>
                        {errors.identity && (
                          <span role="alert" className="text-xs font-medium text-danger">
                            {errors.identity}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <Select
                    id="journey-aspiration"
                    label="Vision board aspiration"
                    value={form.aspiration}
                    onChange={set("aspiration")}
                    hint={aspirationChoices.length ? undefined : "Aspirations you add to your vision show up here."}
                  >
                    <option value="">None</option>
                    {aspirationChoices.map((aspiration) => (
                      <option key={aspiration} value={aspiration}>
                        {aspiration}
                      </option>
                    ))}
                  </Select>
                </div>
              </Section>

              <Section title="Timing">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Input id="journey-start" label="Start date" type="date" value={form.start_date} onChange={set("start_date")} />
                  <Input
                    id="journey-target"
                    label="Target date (optional)"
                    type="date"
                    value={form.target_date}
                    min={form.start_date || undefined}
                    onChange={set("target_date")}
                    error={errors.target_date}
                    hint="Leave empty for an open-ended journey."
                  />
                </div>
              </Section>

              {!editing && (
                <Section title="Goals and milestones" intro="Break the journey into outcomes. You can always add more later.">
                  <div className="flex flex-col gap-2.5">
                    {goals.map((goal, index) => (
                      <GoalEditor
                        key={goal.key}
                        goal={goal}
                        index={index}
                        error={errors[`goal-${index}`]}
                        onChange={(next) => setGoals((current) => current.map((g, i) => (i === index ? next : g)))}
                        onRemove={() => setGoals((current) => current.filter((_, i) => i !== index))}
                      />
                    ))}
                    {goals.length < 20 && (
                      <button
                        type="button"
                        onClick={() => setGoals((current) => [...current, { key: Date.now(), title: "", milestones: [""] }])}
                        className="h-10 rounded-2xl border border-dashed border-[#E3D5C7] bg-white text-meta font-semibold text-navy hover:bg-hover"
                      >
                        + Add goal
                      </button>
                    )}
                  </div>
                </Section>
              )}

              {!editing && habits.length > 0 && (
                <Section title="Habits" intro="Attach habits you already track.">
                  <div className="flex flex-col">
                    {habits.map((habit) => (
                      <Checkbox
                        key={habit.id}
                        checked={habitIds.includes(habit.id)}
                        onChange={(event) =>
                          setHabitIds((current) => (event.target.checked ? [...current, habit.id] : current.filter((h) => h !== habit.id)))
                        }
                      >
                        {habit.title}
                      </Checkbox>
                    ))}
                  </div>
                </Section>
              )}

              <Section title="Visibility">
                <div role="radiogroup" aria-label="Visibility" className="flex flex-col">
                  {[
                    ["private", "Only you", "Hidden from your profile and community discovery."],
                    ["public", "Public", "Goals and milestones appear on your profile. Reflections stay private."],
                  ].map(([value, label, hint]) => (
                    <label key={value} className="flex min-h-9 items-start gap-2.5 py-1.5 text-sm text-navy">
                      <input
                        type="radio"
                        name="visibility"
                        value={value}
                        checked={form.visibility === value}
                        onChange={set("visibility")}
                        className="mt-0.5 h-[18px] w-[18px] flex-none accent-coral"
                      />
                      <span>
                        {label}
                        <span className="block text-xs text-ink-3">{hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </Section>

              {editing && (
                <Section title="Delete journey">
                  <p className="-mt-1.5 mb-0 text-meta text-ink-3">Its goals and milestones are deleted too. Habits and tasks stay.</p>
                  <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(true)} className="self-start !text-danger">
                    Delete this journey
                  </Button>
                </Section>
              )}
            </div>

            <aside className="hidden min-w-0 flex-col gap-2.5 md:sticky md:top-4 md:flex md:flex-[1_1_280px]">
              <span className="text-xs font-semibold text-ink-3">Preview</span>
              <Preview form={form} milestoneCount={milestoneCount} />
              {!editing && (
                <section aria-label="What happens next" className="flex flex-col gap-2 rounded-dialog border border-edge bg-white px-4 py-3.5 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
                  <span className="text-meta font-semibold text-navy">What happens next</span>
                  <ul className="m-0 flex flex-col gap-1.5 pl-[18px] text-meta text-ink-2">
                    <li>Its goals and habits show up in Today.</li>
                    <li>Each milestone becomes a stop on the path.</li>
                    <li>You can change any of this later.</li>
                  </ul>
                </section>
              )}
            </aside>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EADFD3] px-4 pt-4 md:px-0">
          <Button to={cancelTo} variant="ghost" size="sm" className="max-md:flex-1">
            Cancel
          </Button>
          {!editing && (
            <Button type="button" variant="secondary" size="sm" onClick={keepDraft} disabled={saving || !loaded} className="max-md:!h-11 max-md:flex-1">
              {draftId ? "Update draft" : "Save as draft"}
            </Button>
          )}
          <Button type="submit" size="sm" disabled={saving || !loaded} className="max-md:!h-11 max-md:flex-[2]">
            {saving ? "Saving…" : editing ? "Save changes" : "Create journey"}
          </Button>
        </div>
      </form>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Delete this journey?"
        description={`"${form.title}", its ${plural(parts.goals, "goal")} and ${plural(parts.milestones, "milestone")} will be deleted, with their timeline entries and evidence. Habits and tasks stay. This can't be undone.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Keep it
            </Button>
            <Button variant="danger" size="sm" onClick={handleDelete} disabled={saving} className="!h-11 flex-1 md:!h-10 md:flex-none">
              Delete journey
            </Button>
          </>
        }
      />
    </>
  );
}
