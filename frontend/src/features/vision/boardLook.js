// Shared look for vision boards (design/screens/05-vision-boards).
// Every board is 720 × 440 "board units"; screens scale it to fit.

export const BOARD_W = 720;
export const BOARD_H = 440;

export const BACKGROUNDS = {
  paper: { label: "Paper", fill: "#F4EFE6", ink: "#1F1E1C", soft: "#4A4656", line: "#D8D3C8" },
  white: { label: "White", fill: "#FFFFFF", ink: "#1F1E1C", soft: "#4A4656", line: "#EADFD3" },
  mist: { label: "Mist", fill: "#E6ECEA", ink: "#1F1E1C", soft: "#4A4656", line: "#CBD5D2" },
  ink: { label: "Ink", fill: "#1F1E1C", ink: "#FFF7EE", soft: "#C9C3BA", line: "#4A4656" },
};

// Aspiration tile colours: background, main text, smaller text.
export const COLOURS = {
  navy: { label: "Navy", bg: "#1F2A44", fg: "#FFFFFF", soft: "#C9D2E6" },
  sand: { label: "Sand", bg: "#F6E6C8", fg: "#6E4210", soft: "#8A5A26" },
  rust: { label: "Rust", bg: "#B8441A", fg: "#FFFFFF", soft: "#FBE3D8" },
  sky: { label: "Sky", bg: "#DCE5F7", fg: "#24396F", soft: "#4A5E8F" },
  forest: { label: "Forest", bg: "#2F4A3F", fg: "#FFFFFF", soft: "#CFE0D6" },
  blush: { label: "Blush", bg: "#FBE3D8", fg: "#8A3A1E", soft: "#A5533A" },
  white: { label: "White", bg: "#FFFFFF", fg: "#14213D", soft: "#5B5866" },
};
const COLOUR_ORDER = ["navy", "sand", "rust", "sky", "forest", "blush"];

export const TEXT_SIZES = { sm: 13, md: 17, lg: 28, xl: 84 };

export const KIND_LABELS = {
  aspiration: "Aspiration",
  text: "Text",
  affirmation: "Affirmation",
  quote: "Quote",
  image: "Picture",
};

export const LAYOUTS = [
  { key: "freeform", label: "Free" },
  { key: "grid", label: "Grid" },
  { key: "collage", label: "Collage" },
];

export const uid = () => Math.random().toString(36).slice(2, 10);

const DEFAULTS = {
  aspiration: { w: 170, h: 130 },
  text: { w: 300, h: 60, size: "lg" },
  affirmation: { w: 180, h: 100 },
  quote: { w: 664, h: 44 },
  image: { w: 200, h: 150 },
};

/** A new item, placed near the middle and nudged so it doesn't hide the last one. */
export function newItem(kind, items, fields = {}) {
  const base = DEFAULTS[kind];
  const nudge = (items.length % 6) * 14;
  const aspirations = items.filter((i) => i.kind === "aspiration").length;
  const z = items.reduce((top, i) => Math.max(top, i.z ?? 0), 0) + 1;
  return {
    id: uid(),
    kind,
    text: null,
    detail: null,
    colour: kind === "aspiration" ? COLOUR_ORDER[aspirations % COLOUR_ORDER.length] : null,
    size: base.size ?? null,
    image_id: null,
    scene: null,
    library: null,
    category: null,
    journey_id: null,
    achieved_on: null,
    x: Math.round((BOARD_W - base.w) / 2 + nudge),
    y: Math.round((BOARD_H - base.h) / 2 + nudge),
    w: base.w,
    h: base.h,
    z,
    ...fields,
  };
}

const PAD = 24;
const GAP = 14;

function cells(count, left, top, width, height) {
  if (!count) return [];
  const cols = Math.max(1, Math.round(Math.sqrt(count * (width / height))));
  const rows = Math.ceil(count / cols);
  const w = (width - GAP * (cols - 1)) / cols;
  const h = (height - GAP * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(left + (i % cols) * (w + GAP)),
    y: Math.round(top + Math.floor(i / cols) * (h + GAP)),
    w: Math.round(w),
    h: Math.round(h),
  }));
}

/**
 * Grid: equal tiles. Collage: the first tile large on the left, the rest
 * beside it. A full-width quote line stays at the bottom in both.
 * Items can still be moved by hand afterwards.
 */
export function arrange(items, layout) {
  if (layout === "freeform" || !items.length) return items;
  const quotes = items.filter((i) => i.kind === "quote");
  const tiles = [...items.filter((i) => i.kind !== "quote")].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  const bottom = quotes.length ? 44 * quotes.length + GAP : 0;
  const width = BOARD_W - PAD * 2;
  const height = BOARD_H - PAD * 2 - bottom;
  let spots;
  if (layout === "collage" && tiles.length > 2) {
    const big = { x: PAD, y: PAD, w: Math.round(width * 0.45), h: Math.round(height) };
    spots = [big, ...cells(tiles.length - 1, PAD + big.w + GAP, PAD, width - big.w - GAP, height)];
  } else {
    spots = cells(tiles.length, PAD, PAD, width, height);
  }
  const placed = new Map(tiles.map((item, i) => [item.id, spots[i]]));
  quotes.forEach((item, i) => placed.set(item.id, { x: PAD, y: BOARD_H - PAD - 44 * (quotes.length - i), w: width, h: 40 }));
  return items.map((item) => ({ ...item, ...placed.get(item.id) }));
}

/** Matches what the server accepts, so a save never fails on a stray value. */
export function forSave(board) {
  return {
    title: board.title,
    description: board.description || null,
    category: board.category || null,
    layout: board.layout,
    background: board.background,
    visibility: board.visibility,
    // An item someone is still typing into (empty for now) waits until it has words.
    items: board.items.filter((item) => item.kind === "image" || item.text?.trim()).map((item) => ({
      ...item,
      x: Math.round(item.x),
      y: Math.round(item.y),
      w: Math.round(Math.max(24, item.w)),
      h: Math.round(Math.max(16, item.h)),
    })),
  };
}

/**
 * Phones get the board in two readable columns instead of the wide board shrunk
 * down. Display only: the saved positions are untouched. Wide items go left,
 * narrow ones right, middle ones wherever there's room; quotes and full-width
 * words run along the bottom.
 */
export const PORTRAIT_W = 360;
export function portraitLayout(items) {
  const pad = 14;
  const gap = 10;
  const leftW = 200;
  const rightW = PORTRAIT_W - pad * 2 - gap - leftW;
  const columns = { left: { x: pad, w: leftW, y: pad }, right: { x: pad + leftW + gap, w: rightW, y: pad } };
  const spots = new Map();
  const wide = (item) => item.kind === "quote" || (item.kind === "text" && item.w > BOARD_W * 0.75);
  const ordered = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const bottom = [];
  for (const item of ordered) {
    if (wide(item)) {
      bottom.push(item);
      continue;
    }
    const centre = item.x + item.w / 2;
    let side;
    if (item.kind === "text" || centre < BOARD_W / 3) side = "left";
    else if (centre > (BOARD_W * 2) / 3) side = "right";
    else side = columns.left.y <= columns.right.y ? "left" : "right";
    const column = columns[side];
    const min = item.kind === "text" ? 20 : item.kind === "affirmation" ? 64 : 80;
    const h = item.kind === "text" ? item.h : Math.max(min, Math.round((item.h * column.w) / Math.max(40, item.w)));
    spots.set(item.id, { x: column.x, y: column.y, w: column.w, h });
    column.y += h + gap;
  }
  let y = Math.max(columns.left.y, columns.right.y);
  for (const item of bottom) {
    const h = item.kind === "quote" ? 40 : item.h;
    spots.set(item.id, { x: pad, y, w: PORTRAIT_W - pad * 2, h });
    y += h + gap;
  }
  return { spots, width: PORTRAIT_W, height: Math.max(200, y - gap + pad) };
}
