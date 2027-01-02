import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronRight, Lock, MoreHorizontal, Quote, Route, Share2, Trash2, X } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import CompanionIcon from "../../components/brand/CompanionIcon";
import ReflectPanel from "../ai/ReflectPanel";
import CreatePostDialog from "../community/CreatePostDialog";
import { Button, Checkbox, Dialog, Select, Skeleton, useToast } from "../../components/ui";
import { localToday } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import { createEntry, deleteEntry, getEntry, listJourneys, updateEntry } from "./journalService";
import { shortJourney } from "../journeys/journeyLabels";
import { fullDate, savedTime, toHtml, toMarkdown } from "./journalText";

/**
 * design/screens/06-habits-tasks-journal/JournalEntry.html and JournalEntryM.html.
 * /journal/new starts a blank entry; it is created on the server once something
 * is written, then saved as you type. Lines about today get a one-line editor.
 */
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const MAX_TAGS = 8;
const LINE_LIMIT = 280;

function cleanTag(value) {
  return value.trim().replace(/^#+/, "").toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 30);
}

function TagsInput({ id, tags, onChange }) {
  const [draft, setDraft] = useState("");
  function add(value) {
    const tag = cleanTag(value);
    if (tag && !tags.includes(tag) && tags.length < MAX_TAGS) onChange([...tags, tag]);
    setDraft("");
  }
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-field border border-field bg-white px-2 py-1.5 focus-within:border-navy">
      {tags.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-[8px] bg-sand py-0.5 pl-[7px] pr-1 text-xs text-ink-2">
          #{tag}
          <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => onChange(tags.filter((t) => t !== tag))} className="rounded p-0.5 text-ink-3 hover:text-navy">
            <X size={11} strokeWidth={2} aria-hidden="true" />
          </button>
        </span>
      ))}
      {tags.length < MAX_TAGS && (
        <input
          id={id}
          value={draft}
          onChange={(event) => {
            const value = event.target.value;
            if (/[,\s]$/.test(value)) add(value);
            else setDraft(value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(draft);
            } else if (event.key === "Backspace" && !draft && tags.length) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => draft && add(draft)}
          placeholder="Add tag"
          className="h-7 min-w-[80px] flex-1 border-0 bg-transparent px-1 text-meta text-navy outline-none placeholder:text-ink-3"
        />
      )}
    </div>
  );
}

const TOOLS = [
  { key: "bold", label: "Bold", text: "B", className: "font-bold" },
  { key: "italic", label: "Italic", text: "I", className: "italic font-normal" },
  { key: "heading", label: "Heading", text: "H", className: "font-semibold", desktopOnly: true },
  { key: "list", label: "List", text: "•", className: "font-semibold" },
  { key: "quote", label: "Quote", text: "\u201C", className: "font-semibold" },
];

function format(key) {
  // execCommand is old but still the simplest way to format inside contenteditable.
  if (key === "bold" || key === "italic") document.execCommand(key);
  else if (key === "list") document.execCommand("insertUnorderedList");
  else {
    const tag = key === "heading" ? "h2" : "blockquote";
    const current = String(document.queryCommandValue("formatBlock")).toLowerCase();
    document.execCommand("formatBlock", false, current === tag ? "p" : tag);
  }
}

function Toolbar({ desktop, onFormat, disabled }) {
  return (
    <div role="toolbar" aria-label="Formatting" className="flex items-center gap-1">
      {TOOLS.filter((tool) => desktop || !tool.desktopOnly).map((tool) => (
        <button
          key={tool.key}
          type="button"
          aria-label={tool.label}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onFormat(tool.key)}
          className={`flex items-center justify-center rounded-row text-[15px] text-ink-2 hover:bg-hover disabled:opacity-40 ${desktop ? "h-9 w-9" : "h-11 w-11 text-base"} ${tool.className}`}
        >
          {tool.text}
        </button>
      ))}
    </div>
  );
}

export default function JournalEntryPage() {
  const { id: routeId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const desktop = useIsDesktop();
  const editorRef = useRef(null);
  const titleRef = useRef(null);
  const idRef = useRef(routeId === "new" ? null : routeId);
  const timer = useRef(null);
  const saving = useRef(false);
  const again = useRef(false);
  const dirty = useRef(false);
  const latest = useRef({});

  const [entry, setEntry] = useState(routeId === "new" ? null : undefined);
  const [form, setForm] = useState({
    kind: "entry",
    title: "",
    line: "",
    prompt: routeId === "new" ? params.get("prompt") || "" : "",
    tags: [],
    journey_id: "",
    highlight: false,
    date: localToday(),
  });
  const [journeys, setJourneys] = useState([]);
  const [status, setStatus] = useState({ state: "idle", at: null });
  const [loadError, setLoadError] = useState("");
  const [reflecting, setReflecting] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareBody, setShareBody] = useState("");
  latest.current = form;

  useEffect(() => {
    listJourneys()
      .then(setJourneys)
      .catch(() => setJourneys([]));
  }, []);

  // Load the entry, unless the id just came from creating it here.
  useEffect(() => {
    if (routeId === "new" || routeId === idRef.current && entry !== undefined) return;
    idRef.current = routeId;
    setEntry(undefined);
    getEntry(routeId)
      .then((doc) => {
        setEntry(doc);
        setForm({
          kind: doc.kind,
          title: doc.title || "",
          line: doc.kind === "line" ? doc.body : "",
          prompt: doc.prompt || "",
          tags: doc.tags,
          journey_id: doc.journey_id || "",
          highlight: doc.highlight,
          date: doc.date,
        });
        setStatus({ state: "saved", at: doc.updated_at });
      })
      .catch((err) => setLoadError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId]);

  // Fill the editor once, when the entry is ready (it is not a controlled input).
  const ready = entry !== undefined;
  useEffect(() => {
    if (ready && editorRef.current && form.kind === "entry") {
      editorRef.current.innerHTML = toHtml(entry?.body || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, form.kind, desktop]);

  // The title wraps onto more lines rather than scrolling out of sight.
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [form.title, ready, desktop]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current) {
      again.current = true;
      return;
    }
    const current = latest.current;
    const body = current.kind === "line" ? current.line : editorRef.current ? toMarkdown(editorRef.current) : "";
    if (!idRef.current && !current.title.trim() && !body.trim()) return;
    if (current.kind === "line" && !body.trim()) {
      setStatus({ state: "error", message: "Write a few words first." });
      return;
    }
    saving.current = true;
    dirty.current = false;
    setStatus((s) => ({ ...s, state: "saving" }));
    const payload = {
      title: current.title || null,
      body,
      prompt: current.prompt || null,
      tags: current.tags,
      journey_id: current.journey_id || null,
      highlight: current.highlight,
      date: current.date,
    };
    try {
      const doc = idRef.current ? await updateEntry(idRef.current, payload) : await createEntry(payload);
      if (!idRef.current) {
        idRef.current = doc.id;
        setEntry((e) => e ?? { ...doc });
        navigate(`/journal/${doc.id}`, { replace: true });
      }
      setStatus({ state: "saved", at: doc.updated_at });
    } catch (err) {
      dirty.current = true;
      setStatus({ state: "error", message: err.message });
    } finally {
      saving.current = false;
      if (again.current) {
        again.current = false;
        save();
      }
    }
  }, [navigate]);

  const changed = useCallback(() => {
    dirty.current = true;
    setStatus((s) => (s.state === "saving" ? s : { ...s, state: "editing" }));
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 900);
  }, [save]);

  // Save what's left when leaving the page.
  useEffect(
    () => () => {
      if (dirty.current) save();
    },
    [save],
  );

  const setField = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    latest.current = { ...latest.current, [field]: value };
    changed();
  };

  async function remove() {
    setDialog(null);
    clearTimeout(timer.current);
    dirty.current = false;
    try {
      if (idRef.current) await deleteEntry(idRef.current);
      toast.show("Entry deleted.");
      navigate("/journal", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  function onPaste(event) {
    // Paste words only, never someone else's formatting or code.
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  }

  const isLine = form.kind === "line";
  const canReflect = !isLine && Boolean(idRef.current);
  const canShare = Boolean(idRef.current);

  // Journal entries are private; sharing copies the words into a new public
  // post that the member can trim first. The entry itself stays private.
  function startShare() {
    const raw = isLine ? form.line : editorRef.current ? toMarkdown(editorRef.current) : entry?.body || "";
    const plain = raw
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/(^|\W)[*_](.+?)[*_](?=\W|$)/g, "$1$2")
      .replace(/^\s*[-*]\s+\[[ x]\]\s+/gim, "- ")
      .trim();
    const heading = !isLine && form.title.trim() ? `${form.title.trim()}\n\n` : "";
    setShareBody((heading + plain).slice(0, 2000));
    setDialog("share");
  }

  const shareDialog = (
    <CreatePostDialog
      open={dialog === "share"}
      onClose={() => setDialog(null)}
      initialType="lesson"
      initialBody={shareBody}
      title="Share to community"
      note="This copies your words into a public post. Change anything you'd rather keep to yourself before posting. Your journal entry stays private."
    />
  );
  const reflectPanel = reflecting && canReflect && <ReflectPanel entryId={idRef.current} beforeAsk={save} onStop={() => setReflecting(false)} />;
  const statusText =
    status.state === "saving"
      ? "Saving…"
      : status.state === "error"
        ? status.message || "Not saved"
        : status.state === "saved" && status.at
          ? `Saved · ${savedTime(status.at)}`
          : status.state === "editing"
            ? "Editing…"
            : "";

  if (loadError) {
    return (
      <>
        <PhoneBackBar title="Entry" fallback="/journal" />
        <div className="mx-auto max-w-md px-6 py-16 text-center">
          <p className="m-0 font-display text-lg font-bold text-navy">We couldn&rsquo;t open this entry</p>
          <p className="mb-4 mt-1 text-sm text-ink-2">{loadError}</p>
          <Button variant="secondary" onClick={() => navigate("/journal")}>
            Back to journal
          </Button>
        </div>
      </>
    );
  }

  const journeyTitle = journeys.find((j) => j.id === form.journey_id)?.title || entry?.journey_title;
  const titleText = isLine ? "A line about today" : form.title.trim() || (routeId === "new" && !idRef.current ? "New entry" : "Untitled entry");

  const promptChip = form.prompt && (
    <span className="inline-flex items-start gap-1.5 self-start rounded-[8px] bg-sand px-2 py-[3px] text-xs leading-snug text-ink-2">
      <Quote size={11} strokeWidth={2} className="mt-0.5 flex-none" aria-hidden="true" />
      <span>Prompt: {form.prompt}</span>
      {!idRef.current && (
        <button type="button" aria-label="Remove prompt" onClick={() => setForm((f) => ({ ...f, prompt: "" }))} className="ml-0.5 text-ink-3 hover:text-navy">
          <X size={11} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </span>
  );

  const titleInput = isLine ? (
    <h1 className={`m-0 font-display font-bold tracking-[-0.02em] text-navy ${desktop ? "text-[30px]" : "text-2xl"}`}>A line about today</h1>
  ) : (
    <textarea
      ref={titleRef}
      rows={1}
      aria-label="Entry title"
      value={form.title}
      maxLength={120}
      onChange={(event) => setField("title", event.target.value.replace(/\n/g, " "))}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          editorRef.current?.focus();
        }
      }}
      placeholder="Give it a title"
      className={`block w-full resize-none overflow-hidden border-0 bg-transparent p-0 font-display leading-tight font-bold tracking-[-0.02em] text-navy outline-none placeholder:text-cream-dim ${
        desktop ? "text-[30px]" : "text-2xl"
      }`}
    />
  );

  const body = isLine ? (
    <div className="flex flex-col gap-1">
      <textarea
        aria-label="Your line"
        value={form.line}
        maxLength={LINE_LIMIT}
        rows={3}
        onChange={(event) => setField("line", event.target.value.replace(/\n/g, " "))}
        className="w-full resize-none border-0 bg-transparent p-0 text-base leading-[1.7] text-ink outline-none"
      />
      <span className="self-end text-xs text-ink-3">
        {form.line.length}/{LINE_LIMIT}
      </span>
    </div>
  ) : (
    <div
      ref={editorRef}
      role="textbox"
      aria-multiline="true"
      aria-label="Entry"
      contentEditable={ready}
      suppressContentEditableWarning
      data-placeholder="Write freely. Only you can read this."
      onFocus={() => document.execCommand("defaultParagraphSeparator", false, "p")}
      onInput={changed}
      onPaste={onPaste}
      className={`journal-editor min-h-[260px] text-base leading-[1.7] text-ink outline-none ${desktop ? "" : "min-h-[320px]"}`}
    />
  );

  const applyFormat = (key) => {
    editorRef.current?.focus();
    format(key);
    changed();
  };

  const linkFields = (
    <>
      {!isLine && (
        <>
          <Select id="entry-journey" label="Linked journey" value={form.journey_id} onChange={(event) => setField("journey_id", event.target.value)}>
            <option value="">None</option>
            {journeys.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="entry-tags" className="text-sm font-medium text-navy">
              Tags
            </label>
            <TagsInput id="entry-tags" tags={form.tags} onChange={(tags) => setField("tags", tags)} />
          </div>
          <Checkbox
            id="entry-highlight"
            checked={form.highlight}
            onChange={(event) => setField("highlight", event.target.checked)}
          >
            <span className="flex flex-col gap-0.5">
              Highlight on my timeline
              <span className="text-xs leading-snug text-ink-3">Shows the title only, to you. Nothing is made public.</span>
            </span>
          </Checkbox>
        </>
      )}
    </>
  );

  const deleteDialog = (
    <Dialog
      open={dialog === "delete"}
      onClose={() => setDialog(null)}
      size="sm"
      title="Delete this entry?"
      description="It will be gone for good. There is no copy anywhere else."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => setDialog(null)} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Keep it
          </Button>
          <Button variant="danger" size="sm" onClick={remove} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Delete entry
          </Button>
        </>
      }
    />
  );

  if (!desktop) {
    return (
      <>
        <PhoneBackBar
          title="Entry"
          fallback="/journal"
          action={
            <div className="relative">
              <button
                type="button"
                aria-label="Entry options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
              >
                <MoreHorizontal size={20} strokeWidth={1.8} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-1 top-11 z-30 w-48 rounded-row border border-edge bg-white p-1 shadow-[0_12px_32px_rgba(20,33,61,.12)]">
                  {!isLine && (
                    <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setDialog("details"))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-navy hover:bg-hover">
                      Journey and tags
                    </button>
                  )}
                  {canReflect && (
                    <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setReflecting(true))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-ai hover:bg-hover">
                      Reflect with Becoming AI
                    </button>
                  )}
                  {canShare && (
                    <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), startShare())} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-navy hover:bg-hover">
                      Share to community
                    </button>
                  )}
                  <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), setDialog("delete"))} className="flex w-full rounded-[10px] px-3 py-2.5 text-left text-sm text-danger hover:bg-hover">
                    Delete entry
                  </button>
                </div>
              )}
            </div>
          }
        />
        {!ready ? (
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="flex min-h-[calc(100vh-57px-56px)] flex-col gap-3 bg-white px-5 pb-20 pt-5">
            <p className="m-0 text-meta text-ink-3" aria-live="polite">
              {fullDate(form.date)}
              {statusText && ` · ${statusText.replace(/ · .*$/, "")}`}
            </p>
            {titleInput}
            {promptChip}
            {body}
            {(form.tags.length > 0 || journeyTitle) && (
              <button type="button" onClick={() => setDialog("details")} className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-divider pt-3 text-left text-xs text-ink-3">
                {form.tags.map((tag) => (
                  <span key={tag} className="rounded-[8px] bg-sand px-[7px] py-0.5 text-ink-2">
                    #{tag}
                  </span>
                ))}
                {journeyTitle && (
                  <span className="inline-flex items-center gap-1">
                    <Route size={12} strokeWidth={1.8} aria-hidden="true" />
                    {shortJourney(journeyTitle)}
                  </span>
                )}
              </button>
            )}
          </div>
        )}
        <div className="pb-safe fixed inset-x-0 bottom-0 z-40 flex items-center justify-between border-t border-line bg-white px-2">
          {isLine ? <span /> : <Toolbar desktop={false} onFormat={applyFormat} disabled={!ready} />}
          <span className="flex items-center gap-1 pr-2 text-xs text-ink-3">
            <Lock size={11} strokeWidth={1.8} aria-hidden="true" />
            Private
          </span>
        </div>
        <Dialog open={dialog === "details"} onClose={() => setDialog(null)} title="Journey and tags" footer={<Button size="sm" onClick={() => setDialog(null)} className="!h-11 flex-1">Done</Button>}>
          <div className="flex flex-col gap-4 pt-2">{linkFields}</div>
        </Dialog>
        <Dialog open={Boolean(reflectPanel)} onClose={() => setReflecting(false)} title="Reflect">
          {reflectPanel}
        </Dialog>
        {deleteDialog}
        {shareDialog}
      </>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1128px] flex-col gap-4 px-6 pb-14 pt-5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-meta text-ink-3">
        <Link to="/home" className="text-ink-3">
          Home
        </Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
        <Link to="/journal" className="text-ink-3">
          Journal
        </Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
        <span className="max-w-[420px] truncate text-navy" aria-current="page">
          {titleText}
        </span>
      </nav>
      <div className="grid grid-cols-[minmax(0,1fr)_336px] items-start gap-3.5">
        <section aria-label="Entry" className={`overflow-hidden ${CARD}`}>
          <div className="flex items-center justify-between border-b border-divider px-4 py-1.5">
            {isLine ? <span className="text-xs text-ink-3">One line, up to {LINE_LIMIT} characters</span> : <Toolbar desktop onFormat={applyFormat} disabled={!ready} />}
            <span className={`text-xs ${status.state === "error" ? "text-danger" : "text-ink-3"}`} aria-live="polite">
              {statusText}
            </span>
          </div>
          {!ready ? (
            <div className="flex flex-col gap-3 px-12 py-10">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-9 w-2/3" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : (
            <div className="flex flex-col gap-4 px-12 pb-12 pt-9">
              <span className="text-meta text-ink-3">{fullDate(form.date)}</span>
              {titleInput}
              {promptChip}
              {body}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-3.5">
          {reflectPanel ? (
            <section aria-label="Reflect with Becoming AI" className={`border border-ai-border p-4 ${CARD}`}>
              {reflectPanel}
            </section>
          ) : (
            canReflect && (
              <section aria-labelledby="reflect-card" className={`flex flex-col items-start gap-2 p-4 ${CARD}`}>
                <span id="reflect-card" className="flex items-center gap-2 text-meta font-semibold text-ai">
                  <CompanionIcon size={14} strokeWidth={2} />
                  Reflect with Becoming AI
                </span>
                <p className="m-0 text-meta leading-relaxed text-ink-2">Share this one entry with Becoming AI for prompts, a summary or lessons. It stays private.</p>
                <Button variant="secondary" size="sm" onClick={() => setReflecting(true)} className="!border-ai-border !bg-ai-tint !text-ai">
                  Reflect on this entry
                </Button>
              </section>
            )
          )}
          <section aria-labelledby="private-card" className={`flex flex-col gap-2 p-4 ${CARD}`}>
            <span id="private-card" className="flex items-center gap-2 text-meta font-semibold text-navy">
              <Lock size={14} strokeWidth={1.8} aria-hidden="true" />
              Private
            </span>
            <p className="m-0 text-meta leading-relaxed text-ink-2">Only you can read this entry. It never appears on your profile or in the community unless you share a copy.</p>
            {canShare && (
              <Button variant="secondary" size="sm" onClick={startShare} className="self-start">
                <Share2 size={14} strokeWidth={2} aria-hidden="true" />
                Share to community
              </Button>
            )}
          </section>
          {!isLine && <section className={`flex flex-col gap-4 p-4 ${CARD}`}>{linkFields}</section>}
          {(idRef.current || routeId !== "new") && (
            <button type="button" onClick={() => setDialog("delete")} className="flex items-center gap-2 self-start px-4 py-1 text-meta font-semibold text-danger hover:underline">
              <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
              Delete entry
            </button>
          )}
        </aside>
      </div>
      {deleteDialog}
      {shareDialog}
    </div>
  );
}
