import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Check, Plus, Repeat, Shield, Trash2, UsersRound } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, EmptyState, LoadError, Select, Skeleton, Textarea, useToast } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import { addMemory, clearMemory, confirmMemory, deleteMemory, getMemory, updateAISettings, updateMemory, when } from "./aiService";
import { CARD } from "./parts";

const SOURCES = {
  you: { label: "You told me", icon: UsersRound, className: "bg-progress-tint text-progress" },
  activity: { label: "From your activity", icon: Repeat, className: "bg-[#E7F4EC] text-[#1E6B3A]" },
  ai: { label: "AI observation", icon: CompanionIcon, className: "bg-ai-tint text-ai" },
};

export function SourceChip({ source, short = false }) {
  const { label, icon: Icon, className } = SOURCES[source] ?? SOURCES.you;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${className}`}>
      <Icon size={11} strokeWidth={2} aria-hidden="true" />
      {short && source === "activity" ? "From activity" : label}
    </span>
  );
}

function Tile({ memory, selected, onOpen, onConfirm, onReject }) {
  const unconfirmed = !memory.confirmed;
  return (
    <div
      className={`flex flex-col gap-2 rounded-[16px] border p-3.5 text-left ${
        unconfirmed ? "border-dashed border-ai-border bg-ai-wash" : "border-line bg-white"
      } ${selected ? "ring-2 ring-progress" : ""} ${memory.use ? "" : "opacity-60"}`}
    >
      <button type="button" onClick={onOpen} className="text-left text-sm text-navy hover:underline" aria-label={`Edit memory: ${memory.text}`}>
        {memory.text}
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <SourceChip source={memory.source} short />
        {!memory.use && <span className="text-[11px] text-ink-3">Not used</span>}
        {unconfirmed && (
          <span className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={onConfirm}
              className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-[13px] text-navy hover:bg-hover"
            >
              <Check size={13} aria-hidden="true" /> Confirm
            </button>
            <button type="button" onClick={onReject} className="inline-flex h-8 items-center rounded-full px-2 text-[13px] text-ink-2 hover:bg-hover">
              Not right
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/** Edit one memory, or write a new one (AIMemory.html side panel, AIMemoryDetailM.html). */
function Editor({ editing, sections, onSaved, onDeleted, onCancel, inSheet = false }) {
  const isNew = !editing.memory;
  const [text, setText] = useState(editing.memory?.text ?? "");
  const [section, setSection] = useState(editing.memory?.section ?? editing.section ?? "becoming");
  const [use, setUse] = useState(editing.memory?.use ?? true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const info = sections.find((s) => s.key === section);
  const origin = editing.memory?.origin ?? {};

  async function save() {
    if (text.trim().length < 2) {
      setError("Write what Becoming AI should remember.");
      return;
    }
    setSaving(true);
    try {
      const saved = isNew ? await addMemory({ section, text }) : await updateMemory(editing.memory.id, { text, use });
      toast.show(isNew ? "Added to your memory" : "Memory updated");
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      await deleteMemory(editing.memory.id);
      toast.show("Memory deleted");
      onDeleted(editing.memory);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {!inSheet && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-ink-3">{isNew ? "New memory" : "Memory"}</span>
          {!isNew && (
            <button
              type="button"
              onClick={remove}
              aria-label="Delete this memory"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-2 hover:bg-hover"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {isNew && (
        <Select label="Section" value={section} onChange={(e) => setSection(e.target.value)}>
          {sections.map((s) => (
            <option key={s.key} value={s.key}>
              {s.title}
            </option>
          ))}
        </Select>
      )}
      <Textarea
        label="What AI remembers"
        rows={3}
        maxLength={200}
        value={text}
        placeholder={editing.question ?? ""}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        error={error}
      />
      {editing.question && <p className="-mt-1 mb-0 text-xs text-ink-3">{editing.question}</p>}
      {!isNew && (
        <div>
          <p className="m-0 text-xs font-medium text-ink-3">Where it came from</p>
          <p className="mb-0 mt-1 text-[13px] text-navy">
            {origin.link ? (
              <Link to={origin.conversation_id ? `/companion/c/${origin.conversation_id}` : origin.link} className="text-navy">
                {origin.label}
              </Link>
            ) : origin.conversation_id ? (
              <Link to={`/companion/c/${origin.conversation_id}`} className="text-navy">
                {origin.label}
              </Link>
            ) : (
              (origin.label ?? SOURCES[editing.memory.source]?.label)
            )}
          </p>
          <p className="mb-0 mt-0.5 text-xs text-ink-3">{when(editing.memory.created_at)}</p>
          {editing.memory.source === "activity" && (
            <p className="mb-0 mt-1 text-xs text-ink-3">Kept in step with the app. If you edit it, it becomes yours and won&rsquo;t change.</p>
          )}
          {editing.memory.source === "ai" && !editing.memory.confirmed && (
            <p className="mb-0 mt-1 text-xs text-ink-3">A guess by Becoming AI. It isn&rsquo;t used until you confirm it.</p>
          )}
        </div>
      )}
      {info && (
        <div>
          <p className="m-0 text-xs font-medium text-ink-3">How it&rsquo;s used</p>
          <p className="mb-0 mt-1 text-[13px] text-navy">{info.used_for}</p>
        </div>
      )}
      {!isNew && (
        <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-divider pt-3 text-sm text-navy">
          Use this in recommendations
          <input type="checkbox" className="h-[18px] w-[18px] accent-coral" checked={use} onChange={(e) => setUse(e.target.checked)} />
        </label>
      )}
      <div className="flex gap-2 pt-1">
        <Button onClick={save} disabled={saving} className="flex-1">
          {isNew ? "Add to memory" : "Save changes"}
        </Button>
        {!inSheet && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {inSheet && !isNew && (
        <button type="button" onClick={remove} className="mx-auto mt-1 inline-flex h-10 items-center gap-1.5 text-sm text-danger">
          <Trash2 size={15} aria-hidden="true" /> Delete this memory
        </button>
      )}
    </div>
  );
}

/** "What Becoming AI knows about me" (AIMemory.html, AIMemoryM.html). */
export default function MemoryPage() {
  const { status, reload } = useOutletContext();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null); // {memory} | {section, question?}
  const [confirmClear, setConfirmClear] = useState(false);
  const isDesktop = useIsDesktop();
  const toast = useToast();

  const load = useCallback(() => {
    setFailed(false);
    return getMemory()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function replace(memory) {
    setData((current) => ({
      ...current,
      sections: current.sections.map((s) => ({ ...s, items: s.items.map((m) => (m.id === memory.id ? memory : m)) })),
    }));
  }

  async function confirm(memory) {
    try {
      replace(await confirmMemory(memory.id));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function reject(memory) {
    try {
      await deleteMemory(memory.id);
      toast.show("Removed. Becoming AI won't suggest that again.");
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function clearAll() {
    try {
      await clearMemory();
      toast.show("Memory cleared");
      setEditing(null);
      load();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
    setConfirmClear(false);
  }

  async function turnOn() {
    try {
      await updateAISettings({ permissions: { ...status.permissions, memory: true }, keep_history: status.keep_history });
      await reload();
      load();
      toast.show("Becoming AI will remember what you tell it");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const done = () => {
    setEditing(null);
    load();
  };

  if (failed) return <LoadError what="your memory" onRetry={load} className="m-4 md:m-0" />;
  if (!data) return <Skeleton className="m-4 h-[480px] rounded-card md:m-0" />;

  const sections = data.sections;
  const filled = sections.filter((s) => s.items.length);
  const selectedId = editing?.memory?.id;

  const editor = editing && (
    <Editor
      key={editing.memory?.id ?? `new-${editing.section}-${editing.question ?? ""}`}
      editing={editing}
      sections={sections}
      onSaved={done}
      onDeleted={done}
      onCancel={() => setEditing(null)}
      inSheet={!isDesktop}
    />
  );

  return (
    <>
      <PhoneBackBar
        title="Memory"
        fallback="/companion"
        action={
          <button
            type="button"
            aria-label="Add a memory"
            onClick={() => setEditing({ section: "becoming" })}
            className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        }
      />
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_296px] md:items-start md:gap-[18px]">
        <div className="flex flex-col gap-2 md:gap-3.5">
          <section className={`px-4 py-4 md:px-5 md:py-5 ${CARD} max-md:rounded-none max-md:shadow-none`}>
            <h1 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy md:text-[26px]">What Becoming AI knows about me</h1>
            <p className="mb-0 mt-1.5 text-[13px] text-ink-2 md:text-sm">
              {data.count} {data.count === 1 ? "memory" : "memories"}
              <span className="hidden md:inline">. These shape your recommendations. You can correct or delete anything.</span>
              {data.count > 0 && <span className="md:hidden"> · tap one to edit or delete</span>}
            </p>
            <div className="mt-4 hidden items-center gap-3 md:flex">
              <Button to="/companion/settings" variant="secondary" size="sm">
                <Shield size={14} aria-hidden="true" /> Permissions
              </Button>
              {data.count > 0 && (
                <button type="button" onClick={() => setConfirmClear(true)} className="text-[13px] font-medium text-danger hover:underline">
                  Clear all memory
                </button>
              )}
            </div>
          </section>

          {!data.enabled && (
            <section
              className={`flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5 ${CARD} max-md:rounded-none max-md:shadow-none`}
            >
              <p className="m-0 text-[13px] text-ink-2">
                <strong className="font-semibold text-navy">Memory is off.</strong> Becoming AI won&rsquo;t learn anything new from your conversations
                or activity. What&rsquo;s here is still yours to edit.
              </p>
              <Button size="sm" onClick={turnOn}>
                Turn on
              </Button>
            </section>
          )}

          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <SourceChip source="you" />
            <SourceChip source="activity" />
            <SourceChip source="ai" />
            <p className="m-0 basis-full text-xs text-ink-3">AI observations stay unconfirmed, and aren&rsquo;t used, until you confirm them.</p>
          </div>

          {data.count === 0 ? (
            <section className={`${CARD} max-md:rounded-none max-md:shadow-none`}>
              <EmptyState
                title="Becoming AI doesn't know you yet"
                action={
                  <Button onClick={() => setEditing({ section: "becoming", question: "Who do you want to become in the next year?" })}>
                    Tell Becoming AI about me
                  </Button>
                }
              >
                Tell it about your aspirations, or let it use your journeys and habits. You stay in control of everything it remembers.
              </EmptyState>
            </section>
          ) : (
            (isDesktop ? sections : filled).map((s) => (
              <section key={s.key} className={`px-4 pb-4 pt-3.5 ${CARD} max-md:rounded-none max-md:shadow-none`}>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="m-0 text-[15px] font-semibold text-navy">{s.title}</h2>
                  <button
                    type="button"
                    onClick={() => setEditing({ section: s.key })}
                    className="hidden h-9 items-center gap-1 rounded-full px-3 text-[13px] text-ink-2 hover:bg-hover md:inline-flex"
                  >
                    <Plus size={14} aria-hidden="true" /> Add
                  </button>
                </div>
                {s.items.length === 0 ? (
                  <p className="m-0 text-[13px] text-ink-3">Nothing here yet.</p>
                ) : (
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {s.items.map((m) => (
                      <Tile
                        key={m.id}
                        memory={m}
                        selected={m.id === selectedId}
                        onOpen={() => setEditing({ memory: m })}
                        onConfirm={() => confirm(m)}
                        onReject={() => reject(m)}
                      />
                    ))}
                  </div>
                )}
              </section>
            ))
          )}

          {data.questions.length > 0 && (
            <section className={`px-4 py-3.5 ${CARD} max-md:rounded-none max-md:shadow-none`}>
              <h2 className="m-0 text-[15px] font-semibold text-navy">
                Still learning about you <span className="ml-1 text-xs font-normal text-ink-3">Answer if you like. Skipping is fine.</span>
              </h2>
              <ul className="m-0 mt-2 list-none p-0">
                {data.questions.map((q) => (
                  <li key={q.section} className="flex items-center justify-between gap-3 border-t border-divider py-3">
                    <span className="text-sm text-navy">{q.text}</span>
                    <Button variant="secondary" size="sm" onClick={() => setEditing({ section: q.section, question: q.text })}>
                      Answer
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-col items-center gap-2 px-4 pb-6 pt-2 md:hidden">
            <Button to="/companion/settings" variant="secondary" fullWidth>
              <Shield size={15} aria-hidden="true" /> Permissions
            </Button>
            {data.count > 0 && (
              <button type="button" onClick={() => setConfirmClear(true)} className="h-11 text-sm font-medium text-danger">
                Clear all memory
              </button>
            )}
          </div>
        </div>

        {isDesktop && (
          <aside className={`sticky top-5 hidden p-4 md:block ${CARD}`}>
            {editor ?? (
              <div className="py-6 text-center">
                <p className="m-0 text-sm font-semibold text-navy">Choose a memory</p>
                <p className="mb-3 mt-1 text-[13px] text-ink-2">See where it came from, correct it, or stop it being used.</p>
                <Button variant="secondary" size="sm" onClick={() => setEditing({ section: "becoming" })}>
                  <Plus size={14} aria-hidden="true" /> Add a memory
                </Button>
              </div>
            )}
          </aside>
        )}
      </div>

      {!isDesktop && (
        <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.memory ? "Memory" : "New memory"}>
          {editor}
        </Dialog>
      )}

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        size="sm"
        title="Clear all of Becoming AI's memory?"
        description={`All ${data.count} memories will be deleted. Your journeys, goals and habits stay exactly as they are. Recommendations will be less personal until it learns again.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={clearAll}>
              Clear memory
            </Button>
          </>
        }
      />
    </>
  );
}
