import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, EmptyState, Input, Select, Skeleton, Textarea, useToast } from "../../components/ui";
import { CATEGORIES, categoryLabel } from "../../lib/categories";
import { identityHeading } from "../../lib/identity";
import useIsDesktop from "../../lib/useIsDesktop";
import { createIdentity, deleteIdentity, listIdentities, makePrimary, updateIdentity } from "./identityService";

/** design/screens/07-timeline-profile-settings/MyBecoming.html and MyBecomingM.html */
const CARD = "rounded-dialog border border-edge bg-white p-5 shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const EMPTY = { title: "", category: "", description: "", why: "" };

const categoryColour = (key) => CATEGORIES.find((c) => c.key === key)?.color ?? "#5B5866";

function IdentityForm({ value, onChange, errors, idPrefix }) {
  const set = (field) => (event) => onChange({ ...value, [field]: event.target.value });
  return (
    <div className="flex flex-col gap-3">
      <Input
        id={`${idPrefix}-title`}
        label="I am becoming…"
        placeholder="e.g. a Better Communicator"
        value={value.title}
        onChange={set("title")}
        error={errors.title}
        maxLength={80}
      />
      <Select id={`${idPrefix}-category`} label="Category" value={value.category} onChange={set("category")}>
        <option value="">Choose a category</option>
        {CATEGORIES.map((category) => (
          <option key={category.key} value={category.key}>
            {category.label}
          </option>
        ))}
      </Select>
      <Textarea
        id={`${idPrefix}-description`}
        label="Description"
        rows={2}
        placeholder="What does this version of you do?"
        value={value.description}
        onChange={set("description")}
        maxLength={280}
      />
      <Textarea id={`${idPrefix}-why`} label="Why it matters" rows={2} value={value.why} onChange={set("why")} maxLength={280} />
    </div>
  );
}

function validate(form) {
  return form.title.trim().length < 3 ? { title: "Give it at least 3 characters." } : {};
}

function payload(form) {
  return {
    title: form.title.trim(),
    category: form.category || null,
    description: form.description.trim() || null,
    why: form.why.trim() || null,
  };
}

function IdentityMenu({ onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const escape = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Edit or delete identity"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 w-8 flex-none items-center justify-center rounded-full border border-field bg-white text-ink-2 hover:bg-hover"
      >
        <MoreHorizontal size={16} strokeWidth={1.7} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-20 flex w-40 flex-col rounded-row border border-edge bg-white py-1 shadow-[0_10px_30px_rgba(20,33,61,.12)]">
          <button role="menuitem" type="button" className="px-4 py-2 text-left text-sm text-navy hover:bg-hover" onClick={() => { setOpen(false); onEdit(); }}>
            Edit
          </button>
          <button role="menuitem" type="button" className="px-4 py-2 text-left text-sm text-danger hover:bg-hover" onClick={() => { setOpen(false); onDelete(); }}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function IdentityCard({ identity, onPrimary, onEdit, onDelete }) {
  return (
    <section className={CARD}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {identity.category ? (
            <span className="inline-flex items-center gap-1.5 text-meta">
              <span className="inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: categoryColour(identity.category) }} />
              {categoryLabel(identity.category)}
            </span>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-lg bg-sand px-[7px] py-0.5 text-[11px] font-semibold text-ink-2">Active</span>
            {identity.primary ? (
              <span className="rounded-lg bg-coral-tint px-[7px] py-0.5 text-[11px] font-semibold text-coral">Primary</span>
            ) : (
              <button type="button" onClick={onPrimary} className="h-8 rounded-2xl px-3 text-meta font-medium text-ink-2 hover:bg-hover">
                Set as primary
              </button>
            )}
            <IdentityMenu onEdit={onEdit} onDelete={onDelete} />
          </div>
        </div>
        <h2 className="m-0 font-display text-xl font-bold tracking-[-0.01em] text-navy">{identityHeading(identity.title)}</h2>
        {identity.description && <p className="m-0 text-sm text-ink-2">{identity.description}</p>}
        {identity.why && (
          <div className="rounded-2xl bg-cream px-3.5 py-3">
            <span className="text-xs font-semibold text-ink-3">Why this matters</span>
            <p className="mb-0 mt-1 text-meta leading-normal text-navy">{identity.why}</p>
          </div>
        )}
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-ink-3">Journeys</span>
          {identity.journeys?.length ? (
            identity.journeys.map((journey) => {
              const percent = journey.stops_total ? Math.round((journey.stops_reached / journey.stops_total) * 100) : 0;
              return (
                <div key={journey.id} className="flex items-center gap-2.5 border-t border-divider py-2 text-meta first-of-type:mt-1">
                  <Link to={`/journeys/${journey.id}`} className="min-w-0 flex-1 truncate font-medium text-navy">
                    {journey.title}
                  </Link>
                  <span className="flex w-[72px] md:w-[120px]">
                    <span role="img" aria-label={`${percent}% complete`} className="block h-1 flex-1 rounded-sm bg-[#F3E7DB]">
                      <span className="block h-1 rounded-sm bg-coral" style={{ width: `${percent}%` }} />
                    </span>
                  </span>
                  <span className="w-10 text-right text-xs text-ink-3">
                    {journey.stops_reached}/{journey.stops_total}
                  </span>
                </div>
              );
            })
          ) : (
            <p className="m-0 mt-1 border-t border-divider pt-2 text-meta text-ink-3">
              No journeys yet. <Link to="/journeys/new">Start one</Link> and link it to this identity.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default function MyBecomingPage() {
  const desktop = useIsDesktop();
  const toast = useToast();
  const [identities, setIdentities] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState(EMPTY);
  const [draftErrors, setDraftErrors] = useState({});
  const [creating, setCreating] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editErrors, setEditErrors] = useState({});
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listIdentities()
      .then(setIdentities)
      .catch((err) => setLoadError(err.message));
  }, []);
  useEffect(load, [load]);

  async function create() {
    const problems = validate(draft);
    setDraftErrors(problems);
    if (Object.keys(problems).length) return;
    setCreating(true);
    try {
      await createIdentity(payload(draft));
      setDraft(EMPTY);
      setNewOpen(false);
      toast.show("Identity created.");
      load();
    } catch (err) {
      setDraftErrors({ title: err.message });
    } finally {
      setCreating(false);
    }
  }

  async function saveEdit() {
    const problems = validate(editing);
    setEditErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      await updateIdentity(editing.id, payload(editing));
      setEditing(null);
      toast.show("Identity saved.");
      load();
    } catch (err) {
      setEditErrors({ title: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    try {
      await deleteIdentity(removing.id);
      setRemoving(null);
      toast.show("Identity deleted.");
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function primary(identity) {
    try {
      await makePrimary(identity.id);
      setIdentities((list) => list.map((i) => ({ ...i, primary: i.id === identity.id })));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const startEdit = (identity) => {
    setEditErrors({});
    setEditing({
      id: identity.id,
      title: identity.title,
      category: identity.category || "",
      description: identity.description || "",
      why: identity.why || "",
    });
  };

  const newCard = (
    <section className={CARD}>
      <div className="flex flex-col gap-3">
        <h2 className="m-0 text-[15px] font-semibold text-navy">New identity</h2>
        <IdentityForm value={draft} onChange={setDraft} errors={draftErrors} idPrefix="new-identity" />
        <Button size="sm" className="w-full" onClick={create} disabled={creating}>
          {creating ? "Creating…" : "Create identity"}
        </Button>
      </div>
    </section>
  );
  const note = (
    <section className="rounded-dialog border border-edge bg-cream px-4 py-3.5 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
      <p className="m-0 text-meta text-ink-2">
        Growth happens across many areas at once. Your primary identity appears on your dashboard and profile headline.
      </p>
    </section>
  );

  return (
    <>
      <PhoneBackBar
        title="My Becoming"
        fallback="/profile"
        action={
          <button type="button" aria-label="New identity" onClick={() => setNewOpen(true)} className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover">
            <Plus size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        }
      />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-4 px-4 pb-10 pt-3 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/home" className="text-ink-3">
            Home
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            My Becoming
          </span>
        </nav>
        <div className="py-1">
          <h1 className="m-0 hidden font-display text-[26px] font-bold tracking-[-0.02em] text-navy md:block">My Becoming</h1>
          <p className="m-0 text-sm text-ink-2 md:mt-1">The people you are becoming, and the journeys that get you there.</p>
        </div>

        <div className="flex flex-col items-start gap-3 md:flex-row">
          <div className="flex w-full min-w-0 flex-col gap-3 md:flex-[2_1_560px]">
            {loadError && (
              <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
                {loadError}
              </p>
            )}
            {!identities && !loadError && [0, 1].map((n) => <Skeleton key={n} className="h-[260px] w-full" rounded="rounded-dialog" />)}
            {identities?.length === 0 && (
              <div className={CARD}>
                <EmptyState
                  title="Who are you becoming?"
                  action={!desktop && <Button size="sm" onClick={() => setNewOpen(true)}>New identity</Button>}
                >
                  Name the person you're growing into. Journeys you start can link back to it.
                </EmptyState>
              </div>
            )}
            {identities?.map((identity) => (
              <IdentityCard
                key={identity.id}
                identity={identity}
                onPrimary={() => primary(identity)}
                onEdit={() => startEdit(identity)}
                onDelete={() => setRemoving(identity)}
              />
            ))}
            {!desktop && note}
          </div>
          {desktop && (
            <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
              {newCard}
              {note}
            </aside>
          )}
        </div>
      </div>

      <Dialog
        open={!desktop && newOpen}
        onClose={() => setNewOpen(false)}
        title="New identity"
        footer={
          <Button className="w-full" onClick={create} disabled={creating}>
            {creating ? "Creating…" : "Create identity"}
          </Button>
        }
      >
        <IdentityForm value={draft} onChange={setDraft} errors={draftErrors} idPrefix="sheet-identity" />
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit identity"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={saveEdit} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        }
      >
        {editing && <IdentityForm value={editing} onChange={setEditing} errors={editErrors} idPrefix="edit-identity" />}
      </Dialog>

      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        title="Delete this identity?"
        description={
          removing
            ? `"${identityHeading(removing.title)}" will be removed. Its journeys stay, they just won't be linked to it any more.`
            : ""
        }
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={busy}>
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </div>
        }
      />
    </>
  );
}
