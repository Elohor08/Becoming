// Post types (PRD 20.2). Same keys as backend/app/routers/posts.py.
// Classes are written out in full so Tailwind keeps them.
export const POST_TYPES = [
  { key: "progress", label: "My progress", chip: "bg-progress-tint text-progress" },
  { key: "advice", label: "I need advice", chip: "bg-[#FDF0D5] text-[#8A4B0F]" },
  { key: "lesson", label: "Lessons learned", chip: "bg-[#F0EAFB] text-[#6D28D9]" },
  { key: "win", label: "Celebrating a win", chip: "bg-coral-tint text-coral" },
  { key: "resource", label: "Resources to share", chip: "bg-[#E3F0E6] text-[#17573D]" },
  { key: "question", label: "Question", chip: "bg-sand text-ink-2" },
  { key: "new_journey", label: "Starting a new journey", chip: "bg-[#E0F2FE] text-[#0369A1]" },
];

// Posts only a circle's admins make (Step 28). Not offered when writing a post.
const SYSTEM_TYPES = [
  { key: "announcement", label: "Announcement", chip: "bg-coral-tint text-coral" },
  { key: "introductions", label: "Introductions", chip: "bg-[#F0EAFB] text-[#6D28D9]" },
];

export const postType = (key) => [...POST_TYPES, ...SYSTEM_TYPES].find((t) => t.key === key) ?? POST_TYPES[0];

/** "3h", "Yesterday", "4d", "12 Dec" for a post's time. */
export function postTime(timestamp, now = new Date()) {
  const then = new Date(timestamp);
  const minutes = Math.max(0, Math.floor((now - then) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d`;
  return then.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** "12 days in a row", "1 week in a row". `unit` comes plural from the server. */
export function streakWords(count, unit = "days") {
  const word = count === 1 ? unit.replace(/s$/, "") : unit;
  return `${count} ${word} in a row`;
}
