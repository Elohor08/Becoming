import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, Globe, Lock, Plus } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, EmptyState, LoadError, Skeleton, useToast } from "../../components/ui";
import { CATEGORIES, categoryLabel } from "../../lib/categories";
import { updatedAgo } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import Landscape from "../../components/brand/Landscape";
import { getSettings } from "../settings/settingsService";
import { BoardImage } from "./BoardCanvas";
import BoardDetailsDialog from "./BoardDetailsDialog";
import { COLOURS } from "./boardLook";
import { libraryUrl } from "./library";
import { createBoard, listBoards } from "./visionService";

/** design/screens/05-vision-boards/VisionBoards.html and VisionBoardsM.html */
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const categoryColour = (key) => CATEGORIES.find((c) => c.key === key)?.color ?? "#5B5866";

/** A small mosaic of what's on the board: aspirations first, then pictures. */
function BoardThumb({ board }) {
  const order = { aspiration: 0, image: 1, affirmation: 2, text: 3, quote: 4 };
  const tiles = [...board.items].sort((a, b) => order[a.kind] - order[b.kind] || (b.w * b.h) - (a.w * a.h)).slice(0, 5);
  const shapes = ["row-span-2", "", "", "", ""];
  return (
    <div className="rounded-2xl bg-[#F4EFE6] p-2.5">
      {tiles.length === 0 ? (
        <div className="flex h-[88px] items-center justify-center text-xs text-ink-3">Empty board</div>
      ) : (
        <div className={`grid h-[88px] gap-1.5 ${tiles.length === 1 ? "grid-cols-1" : "grid-cols-[2fr_1fr_1fr] grid-rows-2"}`}>
          {tiles.map((item, index) => {
            const colour = COLOURS[item.colour] ?? COLOURS.white;
            const shape = tiles.length === 1 ? "" : tiles.length === 2 && index === 1 ? "col-span-2 row-span-2" : shapes[index];
            if (item.kind === "image") {
              return (
                <span key={item.id} className={`overflow-hidden rounded-lg ${shape}`}>
                  {item.scene ? (
                    <Landscape variant={item.scene} className="h-full" />
                  ) : item.library ? (
                    <img src={libraryUrl(item.library)} alt="" className="block h-full w-full object-cover" />
                  ) : (
                    <BoardImage imageId={item.image_id} size="thumb" className="h-full w-full" />
                  )}
                </span>
              );
            }
            return (
              <span
                key={item.id}
                className={`overflow-hidden rounded-lg p-1.5 text-[10px] font-semibold leading-tight ${shape}`}
                style={item.kind === "aspiration" ? { background: colour.bg, color: colour.fg } : { background: "#FFFFFF", color: "#14213D" }}
              >
                {item.text}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Visibility({ visibility }) {
  const Icon = visibility === "public" ? Globe : Lock;
  return (
    <span className="inline-flex flex-none items-center gap-1 text-xs text-ink-3">
      <Icon size={12} strokeWidth={1.8} aria-hidden="true" />
      {visibility === "public" ? "Public" : "Only you"}
    </span>
  );
}

function BoardCard({ board, desktop }) {
  const meta = `${board.aspirations} aspiration${board.aspirations === 1 ? "" : "s"} · ${board.linked} linked${desktop ? " to journeys" : ""} · ${
    desktop ? "Updated " : ""
  }${updatedAgo(board.updated_at)}`;
  return (
    <Link
      to={`/vision/${board.id}`}
      className={`flex flex-col gap-2.5 text-navy no-underline hover:no-underline ${desktop ? `${CARD} p-2.5 pb-4 hover:shadow-[0_10px_28px_rgba(20,33,61,.09)]` : "border-b border-line bg-white px-4 py-4"}`}
    >
      <BoardThumb board={board} />
      <div className={`flex flex-col gap-1 ${desktop ? "px-1.5" : ""}`}>
        <div className="flex items-start justify-between gap-2">
          <span className="text-[15px] font-semibold">{board.title}</span>
          <Visibility visibility={board.visibility} />
        </div>
        {desktop && board.category && (
          <span className="inline-flex items-center gap-1.5 text-meta text-ink-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: categoryColour(board.category) }} />
            {categoryLabel(board.category)}
          </span>
        )}
        <span className="text-xs text-ink-3">{meta}</span>
      </div>
    </Link>
  );
}

export default function VisionBoardsPage() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [defaultPublic, setDefaultPublic] = useState(false);

  const load = () => {
    setError("");
    listBoards()
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
    getSettings()
      .then((s) => setDefaultPublic(Boolean(s.privacy.boards_public)))
      .catch(() => {});
  }, []);

  async function create(details) {
    const board = await createBoard(details);
    toast.show("Board created.");
    navigate(`/vision/${board.id}`);
  }

  const due = data?.review_due;

  return (
    <>
      <PhoneBackBar
        title="Vision boards"
        fallback="/home"
        action={
          <button type="button" aria-label="New vision board" onClick={() => setCreating(true)} className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover">
            <Plus size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        }
      />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-0 pb-10 md:gap-4 md:px-6 md:pb-16 md:pt-5">
        {desktop && (
          <>
            <nav aria-label="Breadcrumb" className="text-meta text-navy">
              Vision boards
            </nav>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Vision boards</h1>
                <p className="mb-0 mt-1 text-sm text-ink-2">Picture the future, then connect it to action.</p>
              </div>
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                New board
              </Button>
            </div>
          </>
        )}

        {due && (
          <section className={`flex items-center gap-3 border-[#EEDDB8] bg-[#FFFBF2] px-4 py-3.5 ${desktop ? "rounded-dialog border px-4 py-4" : "border-b"}`}>
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[#F6EBD5] text-[#A16207]">
              <Eye size={16} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold text-navy">{desktop ? "Time for your monthly vision review" : "Monthly vision review"}</span>
              <span className="truncate text-meta text-ink-2">
                {desktop ? `Look back at ${due.title}. Mark what you've achieved and link anything still waiting.` : due.title}
              </span>
            </div>
            <Button size="sm" to={`/vision/${due.id}/review`}>
              {desktop ? "Start review" : "Start"}
            </Button>
          </section>
        )}

        {error && !data && <LoadError what="your vision boards" onRetry={load} className="m-4 md:m-0" />}

        {data && data.boards.length === 0 && (
          <EmptyState
            title="No vision board yet"
            className="m-4 rounded-dialog bg-white md:m-0"
            action={
              <Button size="sm" onClick={() => setCreating(true)}>
                Start a vision board
              </Button>
            }
          >
            Picture the future you want to create. Start building your vision board.
          </EmptyState>
        )}

        {!data && !error && (
          <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3 md:p-0">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-[210px] w-full" rounded="rounded-dialog" />
            ))}
          </div>
        )}

        {data && data.boards.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 md:items-start md:gap-3">
            {data.boards.map((board) => (
              <BoardCard key={board.id} board={board} desktop={desktop} />
            ))}
            {desktop && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className={`flex flex-col items-center justify-center gap-1.5 text-navy ${
                  desktop ? "min-h-[240px] rounded-dialog border border-dashed border-field hover:bg-hover" : "m-4 min-h-[200px] rounded-dialog border border-dashed border-field bg-white"
                }`}
              >
                <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
                <span className="text-[15px] font-medium">New vision board</span>
                <span className="text-meta text-ink-3">Picture the future you want to create</span>
              </button>
            )}
          </div>
        )}
      </div>
      <BoardDetailsDialog open={creating} onClose={() => setCreating(false)} defaultPublic={defaultPublic} onSubmit={create} />
    </>
  );
}
