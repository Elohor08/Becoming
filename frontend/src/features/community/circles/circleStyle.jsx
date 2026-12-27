import { Globe, Lock } from "lucide-react";
import { CATEGORIES } from "../../../lib/categories";

/**
 * Circle colours (CirclesDirectory.html). Full class strings, so Tailwind
 * keeps them: a pastel cover and the initials' text colour.
 */
export const CIRCLE_COLOURS = {
  blue: { label: "Blue", cover: "bg-[#DCE5F7]", text: "text-[#24396F]" },
  amber: { label: "Amber", cover: "bg-[#F6E6C8]", text: "text-[#6E4210]" },
  sky: { label: "Sky", cover: "bg-[#E0F2FE]", text: "text-[#075985]" },
  green: { label: "Green", cover: "bg-[#DDEDE4]", text: "text-[#17573D]" },
  lavender: { label: "Lavender", cover: "bg-[#F0EAFB]", text: "text-[#4C1D95]" },
};

export const circleColour = (key) => CIRCLE_COLOURS[key] ?? CIRCLE_COLOURS.blue;

const SMALL_WORDS = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to", "with"]);

/** "Frontend Builders Lagos" → "FB"; "Women in Tech" → "WT"; "30 Days of Reading" → "30". */
export function circleInitials(name = "") {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const words = all.filter((w, i) => i === 0 || !SMALL_WORDS.has(w.toLowerCase()));
  if (!words.length) return "?";
  if (/^\d/.test(words[0])) return words[0].slice(0, 2);
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

const TILE_SIZES = {
  sm: "h-10 w-10 rounded-[12px] text-[13px]",
  md: "h-12 w-12 rounded-2xl text-base",
  lg: "h-[72px] w-[72px] rounded-[18px] text-[22px]",
};

/** The square initials tile. `filled` uses the cover colour as background. */
export function CircleTile({ name, colour, size = "md", filled = false, className = "" }) {
  const c = circleColour(colour);
  return (
    <span
      aria-hidden="true"
      className={`flex flex-none items-center justify-center font-semibold ${TILE_SIZES[size]} ${c.text} ${
        filled ? c.cover : "border border-line bg-white"
      } ${className}`}
    >
      {circleInitials(name)}
    </span>
  );
}

// Short category names, as on the circle cards.
const SHORT = {
  career: "Career",
  education: "Education and learning",
  health: "Health and fitness",
  finance: "Financial growth",
  personal: "Personal development",
  spiritual: "Spiritual growth",
  relationships: "Relationships",
  lifestyle: "Lifestyle",
  creativity: "Creativity and skills",
  leadership: "Leadership",
};

export function CategoryDot({ category, long = false }) {
  const found = CATEGORIES.find((c) => c.key === category);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: found?.color ?? "#5B6478" }} aria-hidden="true" />
      {long ? found?.label ?? category : SHORT[category] ?? category}
    </span>
  );
}

export function VisibilityLabel({ visibility, suffix = "" }) {
  const Icon = visibility === "private" ? Lock : Globe;
  return (
    <span className="inline-flex items-center gap-1 text-ink-3">
      <Icon size={12} strokeWidth={1.8} aria-hidden="true" />
      {visibility === "private" ? "Private" : "Public"}
      {suffix}
    </span>
  );
}

/** "248 members · 31 active this week". */
export function memberLine(circle) {
  const members = `${circle.member_count.toLocaleString()} ${circle.member_count === 1 ? "member" : "members"}`;
  return circle.active_this_week > 0 ? `${members} · ${circle.active_this_week} active this week` : members;
}
