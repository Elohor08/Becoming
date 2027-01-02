import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Route } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { BACKGROUNDS, BOARD_H, BOARD_W, COLOURS, TEXT_SIZES, portraitLayout } from "./boardLook";
import { imageUrl } from "./visionService";
import { libraryLabel, libraryUrl } from "./library";

/** A private photo: fetched with the sign-in token, then shown. */
export function BoardImage({ imageId, board, size = "full", alt = "", className = "" }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    imageUrl(imageId, { size, board })
      .then((url) => live && setSrc(url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [imageId, size, board]);
  if (!src) {
    return (
      <span className={`flex items-center justify-center bg-[#E9E2D6] text-[11px] text-ink-3 ${className}`}>
        {failed ? "Couldn't load picture" : ""}
      </span>
    );
  }
  return <img src={src} alt={alt} className={`object-cover ${className}`} draggable={false} />;
}

function Chip({ children, tone = "coral" }) {
  const look = { coral: "text-coral", green: "text-[#0F7A4A]", dark: "text-navy" }[tone];
  return (
    <span className={`absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-white/[.92] px-1.5 py-0.5 text-[10px] font-semibold ${look}`}>
      {children}
    </span>
  );
}

function ItemBody({ item, board, linked, imageBoard }) {
  const background = BACKGROUNDS[board.background] ?? BACKGROUNDS.paper;
  if (item.kind === "aspiration") {
    const colour = COLOURS[item.colour] ?? COLOURS.navy;
    const big = (item.w >= 260 && item.h >= 160) || (item.w >= 190 && item.h >= 120);
    return (
      <span className="absolute inset-0 overflow-hidden rounded-xl" style={{ background: colour.bg, border: item.colour === "white" ? "1px solid #EADFD3" : 0 }}>
        <span
          className={`absolute left-3.5 right-3.5 font-semibold leading-tight ${big ? "bottom-10 text-[22px]" : "top-3 text-[17px]"}`}
          style={{ color: colour.fg }}
        >
          {item.text}
          {item.detail && (
            <span className="mt-1 block text-xs font-normal" style={{ color: colour.soft }}>
              {item.detail}
            </span>
          )}
        </span>
        {item.achieved_on ? (
          <Chip tone="green">
            <Check size={10} strokeWidth={2.4} aria-hidden="true" />
            Achieved
          </Chip>
        ) : (
          linked && (
            <Chip>
              <Route size={10} strokeWidth={2.2} aria-hidden="true" />
              Linked
            </Chip>
          )
        )}
      </span>
    );
  }
  if (item.kind === "text") {
    const size = TEXT_SIZES[item.size] ?? TEXT_SIZES.lg;
    return (
      <span
        className="absolute inset-0 overflow-hidden leading-none"
        style={{
          fontSize: size,
          fontWeight: size >= 28 ? 700 : 400,
          letterSpacing: size >= 60 ? "-0.04em" : size >= 28 ? "-0.02em" : 0,
          color: size >= 28 ? background.ink : background.soft,
          lineHeight: size >= 28 ? 1 : 1.35,
        }}
      >
        {item.text}
      </span>
    );
  }
  if (item.kind === "affirmation") {
    return (
      <span className="absolute inset-0 overflow-hidden rounded-xl border border-line bg-white p-3 text-[15px] italic leading-snug text-navy">
        &ldquo;{item.text}&rdquo;
      </span>
    );
  }
  if (item.kind === "quote") {
    return (
      <span className="absolute inset-0 flex justify-between gap-4 overflow-hidden border-t pt-3.5 text-[13px]" style={{ borderColor: background.line, color: background.soft }}>
        <span className="truncate">{item.text}</span>
        {item.detail && <span className="flex-none">{item.detail}</span>}
      </span>
    );
  }
  return (
    <span className="absolute inset-0 overflow-hidden rounded-xl">
      {item.scene ? (
        <Landscape variant={item.scene} className="h-full" />
      ) : item.library ? (
        <img src={libraryUrl(item.library)} alt={item.detail || libraryLabel(item.library)} className="block h-full w-full object-cover" draggable={false} />
      ) : (
        <BoardImage imageId={item.image_id} board={imageBoard} alt={item.detail || ""} className="h-full w-full" />
      )}
      {item.detail && <Chip tone="dark">{item.detail}</Chip>}
    </span>
  );
}

/**
 * The board, scaled to the width it's given.
 * Editable: tap or click to select, drag to move, drag the corner to resize,
 * arrow keys to nudge the selected item.
 * Under 520px wide it shows the phone layout: two columns, tap to select.
 */
const BoardCanvas = forwardRef(function BoardCanvas(
  { board, journeys = {}, editable = false, selectedId = null, onSelect, onMove, imageBoard, className = "", label },
  exportRef,
) {
  const outer = useRef(null);
  const [room, setRoom] = useState(BOARD_W);
  const drag = useRef(null);

  useLayoutEffect(() => {
    const node = outer.current;
    if (!node) return undefined;
    const update = () => setRoom(node.clientWidth || BOARD_W);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const background = BACKGROUNDS[board.background] ?? BACKGROUNDS.paper;
  const items = [...board.items].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  const portrait = room < 520 ? portraitLayout(board.items) : null;
  const width = portrait ? portrait.width : BOARD_W;
  const height = portrait ? portrait.height : BOARD_H;
  const scale = room / width;
  const canDrag = editable && !portrait;

  function start(event, item, mode) {
    if (!editable) return;
    event.stopPropagation();
    onSelect?.(item.id);
    if (!canDrag || (event.button !== undefined && event.button !== 0)) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Some pointers (or synthetic events) can't be captured; dragging still works without it.
    }
    drag.current = { id: item.id, mode, x: event.clientX, y: event.clientY, item: { ...item }, moved: false };
  }

  function move(event) {
    const current = drag.current;
    if (!current) return;
    const dx = (event.clientX - current.x) / scale;
    const dy = (event.clientY - current.y) / scale;
    if (!current.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    current.moved = true;
    const { item } = current;
    if (current.mode === "move") {
      onMove?.(item.id, {
        x: Math.min(BOARD_W - 20, Math.max(20 - item.w, item.x + dx)),
        y: Math.min(BOARD_H - 16, Math.max(16 - item.h, item.y + dy)),
      });
    } else {
      onMove?.(item.id, { w: Math.max(40, Math.min(BOARD_W, item.w + dx)), h: Math.max(24, Math.min(BOARD_H, item.h + dy)) });
    }
  }

  function end() {
    drag.current = null;
  }

  function onKeyDown(event, item) {
    if (!canDrag) return;
    const step = event.shiftKey ? 16 : 4;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!moves[event.key]) return;
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    onMove?.(item.id, { x: item.x + dx, y: item.y + dy });
  }

  return (
    <div ref={outer} className={`relative w-full ${className}`} style={{ height: height * scale }}>
      <div
        ref={exportRef}
        role={editable ? "application" : "img"}
        aria-label={label ?? `Vision board: ${board.title}`}
        className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-lg"
        style={{ width, height, transform: `scale(${scale})`, background: background.fill }}
        onPointerDown={() => editable && onSelect?.(null)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {items.map((item) => {
          const linked = Boolean(item.journey_id && journeys[item.journey_id]);
          const selected = editable && item.id === selectedId;
          const spot = portrait?.spots.get(item.id) ?? item;
          const style = { left: spot.x, top: spot.y, width: spot.w, height: spot.h };
          const shown = portrait ? { ...item, ...spot } : item;
          if (!editable) {
            return (
              <div key={item.id} className="absolute" style={style}>
                <ItemBody item={shown} board={board} linked={linked} imageBoard={imageBoard} />
              </div>
            );
          }
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={`${item.kind === "image" ? "Picture" : item.text ?? item.kind}${selected ? ", selected" : ""}`}
              aria-pressed={selected}
              className={`absolute select-none ${canDrag ? "touch-none" : ""} ${selected && canDrag ? "cursor-move" : "cursor-pointer"}`}
              style={style}
              onPointerDown={(event) => start(event, item, "move")}
              onKeyDown={(event) => onKeyDown(event, item)}
              onFocus={() => onSelect?.(item.id)}
            >
              <ItemBody item={shown} board={board} linked={linked} imageBoard={imageBoard} />
              {selected && (
                <>
                  <span className="pointer-events-none absolute -inset-1 rounded-[14px] border-2 border-progress" aria-hidden="true" />
                  {canDrag && <span
                    aria-hidden="true"
                    className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-progress shadow"
                    style={{ transform: `scale(${Math.min(2.4, 1 / scale)})` }}
                    onPointerDown={(event) => start(event, item, "resize")}
                  />}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default BoardCanvas;
