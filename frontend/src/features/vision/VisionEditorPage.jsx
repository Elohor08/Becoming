import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toPng } from "html-to-image";
import {
  ChevronLeft,
  Download,
  Eye,
  Globe,
  Heart,
  ImageIcon,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Plus,
  Quote,
  Route,
  Type,
} from "lucide-react";
import { Button, Dialog, Input, Skeleton, useToast } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import BoardCanvas from "./BoardCanvas";
import BoardDetailsDialog, { BackgroundPicker, LayoutPicker } from "./BoardDetailsDialog";
import ItemInspector from "./ItemInspector";
import CompanionIcon from "../../components/brand/CompanionIcon";
import VisionAssist from "../ai/VisionAssist";
import { LinkJourneyDialog, TurnIntoJourneyDialog } from "./JourneyLinkDialogs";
import UploadPanel from "./UploadPanel";
import { arrange, forSave, KIND_LABELS, newItem } from "./boardLook";
import { deleteBoard, duplicateBoard, getBoard, markAchieved, linkJourney, saveBoard } from "./visionService";

/**
 * design/screens/05-vision-boards/VisionEditor.html, VisionEditorM.html and
 * VisionAI.html. Full screen, with its own top bar. Saves as you go.
 */
const ADD_COPY = {
  aspiration: { title: "Add an aspiration", label: "I want to…", placeholder: "e.g. Speak at a dev meetup", detail: "Details (optional)" },
  text: { title: "Add text", label: "Words", placeholder: "e.g. 2027" },
  affirmation: { title: "Add an affirmation", label: "Affirmation", placeholder: "e.g. I finish what I start." },
  quote: { title: "Add a quote", label: "Quote", placeholder: "e.g. Small steps, every single day.", detail: "Who said it (optional)" },
};

function AddTextDialog({ kind, onClose, onAdd }) {
  const [text, setText] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setText("");
    setDetail("");
    setError("");
  }, [kind]);
  const copy = ADD_COPY[kind];
  const submit = (event) => {
    event?.preventDefault();
    if (!text.trim()) {
      setError("Write something first.");
      return;
    }
    onAdd(kind, { text: text.trim(), detail: detail.trim() || null });
  };
  return (
    <Dialog
      open={Boolean(kind)}
      onClose={onClose}
      size="sm"
      title={copy?.title ?? ""}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>Add to board</Button>
        </div>
      }
    >
      {copy && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Input id="add-text" label={copy.label} placeholder={copy.placeholder} value={text} onChange={(e) => setText(e.target.value)} error={error} maxLength={200} autoFocus />
          {copy.detail && <Input id="add-detail" label={copy.detail} value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={200} />}
        </form>
      )}
    </Dialog>
  );
}

function SaveStatus({ state }) {
  const text = { saving: "Saving…", saved: "Saved just now", error: "Couldn't save. We'll keep trying.", idle: "" }[state];
  return (
    <span aria-live="polite" className={`text-xs ${state === "error" ? "text-danger" : "text-ink-3"}`}>
      {text}
    </span>
  );
}

function VisibilityPill({ visibility }) {
  const Icon = visibility === "public" ? Globe : Lock;
  return (
    <span className="inline-flex flex-none items-center gap-1 rounded-lg bg-sand px-2 py-0.5 text-xs text-ink-2">
      <Icon size={11} strokeWidth={2} aria-hidden="true" />
      {visibility === "public" ? "Public" : "Private"}
    </span>
  );
}

/** Someone else's public board: look, don't touch. */
function BoardViewer({ board }) {
  return (
    <div className="min-h-screen bg-cream">
      <header className="flex items-center gap-3 border-b border-line bg-cream px-4 py-3">
        <button type="button" onClick={() => window.history.back()} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-hover">
          <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-col">
          <h1 className="m-0 truncate font-display text-lg font-bold text-navy">{board.title}</h1>
          <span className="text-xs text-ink-3">
            Vision board by{" "}
            {board.owner.username ? <Link to={`/u/${board.owner.username}`}>{board.owner.name}</Link> : board.owner.name}
          </span>
        </div>
      </header>
      <main className="mx-auto flex max-w-[960px] flex-col gap-4 p-4 md:p-8">
        {board.description && <p className="m-0 text-sm text-ink-2">{board.description}</p>}
        <div className="rounded-dialog bg-white p-3 shadow-[0_6px_22px_rgba(20,33,61,.05)] md:p-4">
          <BoardCanvas board={board} journeys={board.journeys} imageBoard={board.id} />
        </div>
      </main>
    </div>
  );
}

export default function VisionEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const desktop = useIsDesktop();
  const toast = useToast();
  const exportRef = useRef(null);
  const [board, setBoard] = useState(null);
  const [journeys, setJourneys] = useState({});
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  const [panel, setPanel] = useState("tools"); // desktop left panel: tools | images
  const [sheet, setSheet] = useState(null); // phone: images | text | layout | edit | more | assist
  const [assisting, setAssisting] = useState(false); // desktop: Becoming AI in the side panel
  const [adding, setAdding] = useState(null);
  const [turning, setTurning] = useState(false);
  const [linking, setLinking] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dirty = useRef(false);
  const timer = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    getBoard(id)
      .then((data) => {
        latest.current = data;
        setBoard(data);
        setJourneys(data.journeys ?? {});
      })
      .catch((err) => setLoadError(err.message));
  }, [id]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current || !latest.current) return;
    dirty.current = false;
    setSaveState("saving");
    try {
      const saved = await saveBoard(id, forSave(latest.current));
      setJourneys(saved.journeys ?? {});
      setSaveState(dirty.current ? "saving" : "saved");
    } catch {
      dirty.current = true;
      setSaveState("error");
      timer.current = setTimeout(flush, 4000);
    }
  }, [id]);

  // Save shortly after the last change, and before leaving.
  const change = useCallback(
    (updater) => {
      const next = typeof updater === "function" ? updater(latest.current) : updater;
      latest.current = next;
      setBoard(next);
      dirty.current = true;
      setSaveState("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 700);
    },
    [flush],
  );

  useEffect(() => {
    const beforeUnload = (event) => {
      if (dirty.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      flush();
    };
  }, [flush]);

  const selected = board?.items.find((i) => i.id === selectedId) ?? null;
  const canAssist = selected?.kind === "aspiration" && Boolean(selected.text?.trim());

  const updateItem = useCallback(
    (itemId, fields) => change((b) => ({ ...b, items: b.items.map((i) => (i.id === itemId ? { ...i, ...fields } : i)) })),
    [change],
  );

  // stay: keep the current selection and panel (adding from Becoming AI).
  function addItem(kind, fields = {}, { stay = false } = {}) {
    const item = newItem(kind, latest.current.items, fields);
    change((b) => ({ ...b, items: b.layout === "freeform" ? [...b.items, item] : arrange([...b.items, item], b.layout) }));
    setAdding(null);
    if (stay) return;
    setSelectedId(item.id);
    if (!desktop) setSheet(null);
  }

  function removeItem(itemId) {
    change((b) => ({ ...b, items: b.items.filter((i) => i.id !== itemId) }));
    setSelectedId(null);
    setSheet(null);
  }

  function reorder(itemId, direction) {
    change((b) => {
      const zs = b.items.map((i) => i.z ?? 0);
      const z = direction === "forward" ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
      const items = b.items.map((i) => (i.id === itemId ? { ...i, z } : i));
      const lowest = Math.min(...items.map((i) => i.z));
      return { ...b, items: lowest < 0 ? items.map((i) => ({ ...i, z: i.z - lowest })) : items };
    });
  }

  function setLayout(layout) {
    change((b) => ({ ...b, layout, items: arrange(b.items, layout) }));
  }

  // Link and achieved are saved straight away; keep the rest of the board as it is here.
  async function afterServerItem(saved) {
    setJourneys(saved.journeys ?? {});
    const fresh = new Map(saved.items.map((i) => [i.id, i]));
    const b = latest.current;
    const next = { ...b, items: b.items.map((i) => (fresh.has(i.id) ? { ...i, journey_id: fresh.get(i.id).journey_id, achieved_on: fresh.get(i.id).achieved_on } : i)) };
    latest.current = next;
    setBoard(next);
  }

  async function ensureSaved() {
    if (dirty.current) await flush();
  }

  async function onAchieved(value) {
    try {
      await ensureSaved();
      await afterServerItem(await markAchieved(id, selected.id, value));
      toast.show(value ? "Marked achieved. Well done." : "Marked not achieved.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function onUnlink() {
    try {
      await afterServerItem(await linkJourney(id, selected.id, null));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function exportImage() {
    const node = exportRef.current;
    if (!node) return;
    try {
      const url = await toPng(node, { width: node.offsetWidth, height: node.offsetHeight, pixelRatio: 2, style: { transform: "none" } });
      const link = document.createElement("a");
      link.href = url;
      link.download = `${board.title.replace(/[^\w\- ]+/g, "").trim() || "vision-board"}.png`;
      link.click();
    } catch {
      toast.show("We couldn't make the picture. Try again.", { tone: "error" });
    }
  }

  async function saveDetails(details) {
    change((b) => ({ ...b, ...details }));
    await flush();
    setDetailsOpen(false);
  }

  async function duplicate() {
    setMenuOpen(false);
    setSheet(null);
    try {
      await ensureSaved();
      const copy = await duplicateBoard(id);
      toast.show("Board duplicated.");
      navigate(`/vision/${copy.id}`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function remove() {
    try {
      dirty.current = false;
      clearTimeout(timer.current);
      await deleteBoard(id);
      toast.show("Board deleted.");
      navigate("/vision", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function done() {
    await ensureSaved();
    navigate("/vision");
  }

  // Delete key removes the selected item (not while typing).
  useEffect(() => {
    const onKey = (event) => {
      if (!selectedId || !["Delete", "Backspace"].includes(event.key)) return;
      const tag = document.activeElement?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || document.querySelector("[role=dialog]")) return;
      event.preventDefault();
      removeItem(selectedId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-cream p-6 text-center">
        <p className="m-0 text-sm text-ink-2">{loadError}</p>
        <Button variant="secondary" to="/vision">
          Back to vision boards
        </Button>
      </div>
    );
  }
  if (!board) {
    return (
      <div className="flex min-h-screen flex-col gap-4 bg-cream p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mx-auto aspect-[720/440] w-full max-w-[720px]" rounded="rounded-lg" />
      </div>
    );
  }
  if (!board.is_owner) return <BoardViewer board={board} />;

  const assistant = canAssist && (
    <VisionAssist
      key={selected.id}
      boardId={id}
      item={selected}
      compact={!desktop}
      beforeAsk={ensureSaved}
      onAddAffirmation={(text) => {
        addItem("affirmation", { text }, { stay: true });
        toast.show("Added to your board");
      }}
    />
  );

  const inspector = selected && (
    <ItemInspector
      item={selected}
      journeys={journeys}
      onChange={(fields) => updateItem(selected.id, fields)}
      onDelete={() => removeItem(selected.id)}
      onForward={() => reorder(selected.id, "forward")}
      onBack={() => reorder(selected.id, "back")}
      onTurnIntoJourney={async () => (await ensureSaved(), setTurning(true))}
      onLinkExisting={async () => (await ensureSaved(), setLinking(true))}
      onUnlink={onUnlink}
      onAchieved={onAchieved}
    />
  );

  const addImage = (imageId) => addItem("image", { image_id: imageId });
  const addScene = (scene) => addItem("image", { scene });
  const addLibrary = (library) => addItem("image", { library });
  const dropImage = (imageId) => change((b) => ({ ...b, items: b.items.filter((i) => i.image_id !== imageId) }));

  const tools = [
    { kind: "aspiration", label: "Aspiration", icon: Route, action: () => setAdding("aspiration") },
    { kind: "images", label: "Add pictures", icon: ImageIcon, action: () => setPanel("images") },
    { kind: "text", label: "Text", icon: Type, action: () => setAdding("text") },
    { kind: "affirmation", label: "Affirmation", icon: Heart, action: () => setAdding("affirmation") },
    { kind: "quote", label: "Quote", icon: Quote, action: () => setAdding("quote") },
  ];

  const dialogs = (
    <>
      <AddTextDialog kind={adding} onClose={() => setAdding(null)} onAdd={addItem} />
      <TurnIntoJourneyDialog
        open={turning}
        onClose={() => setTurning(false)}
        boardId={id}
        item={selected}
        defaultCategory={board.category}
        onLinked={(saved, journey) => {
          afterServerItem(saved);
          setTurning(false);
          toast.show("Journey created from your aspiration.", {
            action: { label: "Open", onClick: async () => (await ensureSaved(), navigate(`/journeys/${journey.id}`)) },
          });
        }}
      />
      <LinkJourneyDialog
        open={linking}
        onClose={() => setLinking(false)}
        boardId={id}
        item={selected}
        onLinked={(saved) => {
          afterServerItem(saved);
          setLinking(false);
          toast.show("Journey linked.");
        }}
      />
      <BoardDetailsDialog open={detailsOpen} onClose={() => setDetailsOpen(false)} board={board} onSubmit={saveDetails} />
      <Dialog open={previewOpen} onClose={() => setPreviewOpen(false)} size="lg" title={board.title} description={board.description ?? undefined}>
        <BoardCanvas board={board} journeys={journeys} />
      </Dialog>
      <Dialog
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        size="sm"
        title="Delete this board?"
        description="The board goes for good. Journeys you made from it stay, and so do your uploaded pictures."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoveOpen(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete board
            </Button>
          </div>
        }
      />
    </>
  );

  const moreItems = [
    { label: "Board details", action: () => (setMenuOpen(false), setSheet(null), setDetailsOpen(true)) },
    { label: "Review aspirations", action: async () => (await ensureSaved(), navigate(`/vision/${id}/review`)) },
    { label: "Duplicate board", action: duplicate },
    { label: "Delete board", danger: true, action: () => (setMenuOpen(false), setSheet(null), setRemoveOpen(true)) },
  ];

  const canvas = (
    <BoardCanvas
      ref={exportRef}
      board={board}
      journeys={journeys}
      editable
      selectedId={selectedId}
      onSelect={setSelectedId}
      onMove={updateItem}
      label={`Vision board: ${board.title}. Select an item to edit it; arrow keys move it.`}
    />
  );

  if (!desktop) {
    const sheetTitle = { images: "Add an image", text: "Add words", layout: "Layout and background", edit: selected ? KIND_LABELS[selected.kind] : "", more: "Board", assist: selected?.text ?? "" }[sheet];
    return (
      <div className="flex min-h-screen flex-col bg-[#ECE8E1]">
        <header className="flex items-center gap-2 border-b border-line bg-cream px-2 py-2.5">
          <button type="button" onClick={done} aria-label="Back to vision boards" className="flex h-10 w-10 flex-none items-center justify-center rounded-full hover:bg-hover">
            <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <h1 className="m-0 min-w-0 flex-1 truncate font-display text-[17px] font-bold text-navy">{board.title}</h1>
          <VisibilityPill visibility={board.visibility} />
          <button type="button" aria-label="Board options" onClick={() => setSheet("more")} className="flex h-10 w-10 flex-none items-center justify-center rounded-full hover:bg-hover">
            <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <Button size="sm" onClick={done}>
            Done
          </Button>
        </header>
        <div className="px-4 pt-1 text-right">
          <SaveStatus state={saveState} />
        </div>
        <main className="flex-1 px-4 pb-4 pt-1">
          <div className="rounded-dialog bg-white/60 p-2 shadow-[0_6px_22px_rgba(20,33,61,.05)]">{canvas}</div>
          {board.items.length === 0 && <p className="mt-4 text-center text-sm text-ink-2">Start with an aspiration: something you want for your future.</p>}
        </main>
        <div className="sticky bottom-0 border-t border-line bg-white">
          {selected && (
            <div className="flex flex-col gap-2.5 border-b border-line px-4 py-3">
              <div className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-xs text-ink-3">
                    Selected {KIND_LABELS[selected.kind].toLowerCase()}
                    {selected.kind === "aspiration" && (selected.journey_id && journeys[selected.journey_id] ? " · linked" : " · not linked")}
                  </span>
                  <span className="truncate text-[15px] font-semibold text-navy">{selected.text || selected.detail || KIND_LABELS[selected.kind]}</span>
                </div>
                {canAssist && (
                  <Button variant="secondary" size="sm" aria-label="Ask Becoming AI" onClick={() => setSheet("assist")} className="!border-ai-border !bg-ai-tint !px-3 !text-ai">
                    <CompanionIcon size={15} strokeWidth={2} />
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => setSheet("edit")}>
                  Edit
                </Button>
              </div>
              {selected.kind === "aspiration" && !(selected.journey_id && journeys[selected.journey_id]) && (
                <Button className="w-full" onClick={async () => (await ensureSaved(), setTurning(true))}>
                  <Route size={16} strokeWidth={1.8} aria-hidden="true" />
                  Turn into a journey
                </Button>
              )}
            </div>
          )}
          <nav aria-label="Add to board" className="pb-safe grid grid-cols-4">
            {[
              ["Aspiration", Route, () => setAdding("aspiration")],
              ["Pictures", ImageIcon, () => setSheet("images")],
              ["Text", Type, () => setSheet("text")],
              ["Layout", LayoutGrid, () => setSheet("layout")],
            ].map(([label, Icon, action]) => (
              <button key={label} type="button" onClick={action} className="flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs text-ink-2">
                <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        <Dialog open={Boolean(sheet)} onClose={() => setSheet(null)} title={sheetTitle ?? ""}>
          {sheet === "images" && <UploadPanel onAddImage={addImage} onAddScene={addScene} onAddLibrary={addLibrary} onDeleted={dropImage} />}
          {sheet === "text" && (
            <div className="flex flex-col">
              {[
                ["text", "Text", Type],
                ["affirmation", "Affirmation", Heart],
                ["quote", "Quote", Quote],
              ].map(([kind, label, Icon]) => (
                <button key={kind} type="button" onClick={() => (setSheet(null), setAdding(kind))} className="flex min-h-[52px] items-center gap-3 border-b border-divider text-left text-[15px] text-navy last:border-0">
                  <Icon size={18} strokeWidth={1.7} className="text-ink-2" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          )}
          {sheet === "layout" && (
            <div className="flex flex-col gap-4">
              <LayoutPicker value={board.layout} onChange={setLayout} compact />
              <BackgroundPicker value={board.background} onChange={(background) => change((b) => ({ ...b, background }))} />
            </div>
          )}
          {sheet === "edit" && inspector}
          {sheet === "assist" && assistant}
          {sheet === "more" && (
            <div className="flex flex-col">
              <button type="button" onClick={() => (setSheet(null), setPreviewOpen(true))} className="flex min-h-[52px] items-center border-b border-divider text-left text-[15px] text-navy">
                Preview
              </button>
              <button type="button" onClick={() => (setSheet(null), exportImage())} className="flex min-h-[52px] items-center border-b border-divider text-left text-[15px] text-navy">
                Download board
              </button>
              {moreItems.map((entry) => (
                <button key={entry.label} type="button" onClick={entry.action} className={`flex min-h-[52px] items-center border-b border-divider text-left text-[15px] last:border-0 ${entry.danger ? "text-danger" : "text-navy"}`}>
                  {entry.label}
                </button>
              ))}
            </div>
          )}
        </Dialog>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-cream">
      <header className="flex flex-none items-center gap-3 border-b border-line bg-white px-5 py-2.5">
        <button type="button" onClick={done} className="inline-flex items-center gap-1 text-meta text-ink-3 hover:text-navy">
          <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          Vision boards
        </button>
        <span className="h-5 w-px bg-line" aria-hidden="true" />
        <button type="button" onClick={() => setDetailsOpen(true)} className="min-w-0 truncate font-display text-base font-bold text-navy hover:underline" title="Edit board details">
          {board.title}
        </button>
        <VisibilityPill visibility={board.visibility} />
        <SaveStatus state={saveState} />
        <div className="ml-auto flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>
            <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
            Preview
          </Button>
          <Button variant="secondary" size="sm" onClick={exportImage}>
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
            {panel === "images" ? "Download board" : "Export"}
          </Button>
          <div className="relative">
            <Button variant="secondary" size="sm" aria-label="More board options" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              <MoreHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
            </Button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 top-11 z-30 flex w-48 flex-col rounded-row border border-edge bg-white py-1 shadow-[0_10px_30px_rgba(20,33,61,.12)]">
                {moreItems.map((entry) => (
                  <button key={entry.label} role="menuitem" type="button" onClick={entry.action} className={`px-4 py-2 text-left text-sm hover:bg-hover ${entry.danger ? "text-danger" : "text-navy"}`}>
                    {entry.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {canAssist && (
            <Button variant="secondary" size="sm" aria-pressed={assisting} onClick={() => setAssisting((on) => !on)} className="!border-ai-border !bg-ai-tint !text-ai">
              <CompanionIcon size={15} strokeWidth={2} />
              Ask about this aspiration
            </Button>
          )}
          <Button size="sm" onClick={done}>
            Done
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside aria-label="Add to board" className="w-[220px] flex-none overflow-y-auto border-r border-line bg-white p-4">
          {panel === "images" ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold text-navy">Images</span>
                <button type="button" onClick={() => setPanel("tools")} className="text-xs text-ink-3 hover:text-navy">
                  All tools
                </button>
              </div>
              <UploadPanel onAddImage={addImage} onAddScene={addScene} onAddLibrary={addLibrary} onDeleted={dropImage} />
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-0.5">
                <span className="mb-1 text-xs font-semibold text-ink-3">Add</span>
                {tools.map(({ kind, label, icon: Icon, action }) => (
                  <button key={kind} type="button" onClick={action} className="flex h-10 items-center gap-3 rounded-row px-1 text-left text-sm text-navy hover:bg-hover">
                    <Icon size={16} strokeWidth={1.7} className="text-coral" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
              <LayoutPicker value={board.layout} onChange={setLayout} compact />
              <BackgroundPicker value={board.background} onChange={(background) => change((b) => ({ ...b, background }))} />
              <p className="m-0 text-xs leading-relaxed text-ink-3">Tip: select an aspiration on the board to link it to a journey.</p>
            </div>
          )}
        </aside>

        <main className="flex min-w-0 flex-1 items-start justify-center overflow-auto p-8">
          <div className="w-full max-w-[860px]">
            <div className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_24px_rgba(0,0,0,.06)]">{canvas}</div>
            {board.items.length === 0 && (
              <div className="mt-6 flex flex-col items-center gap-3 text-center">
                <p className="m-0 text-sm text-ink-2">Start with an aspiration: something you want for your future.</p>
                <Button size="sm" onClick={() => setAdding("aspiration")}>
                  <Plus size={15} strokeWidth={2} aria-hidden="true" />
                  Add an aspiration
                </Button>
              </div>
            )}
          </div>
        </main>

        <aside aria-label={assisting && canAssist ? "Becoming AI" : "Selected item"} className={`${assisting && canAssist ? "w-[320px]" : "w-[280px]"} flex-none overflow-y-auto border-l border-line bg-white p-4`}>
          {assisting && canAssist ? (
            <div className="flex flex-col gap-3">
              {assistant}
              <button type="button" onClick={() => setAssisting(false)} className="self-start text-xs text-ink-3 hover:text-navy">
                Back to editing this item
              </button>
            </div>
          ) : inspector ?? (
            <div className="flex flex-col gap-2 pt-2">
              <span className="text-xs font-semibold text-ink-3">Nothing selected</span>
              <p className="m-0 text-sm text-ink-2">Click something on the board to edit it, link it to a journey, or change its size.</p>
              <p className="m-0 text-xs text-ink-3">Drag to move. Drag the blue corner to resize. Arrow keys nudge.</p>
            </div>
          )}
        </aside>
      </div>
      {dialogs}
    </div>
  );
}
