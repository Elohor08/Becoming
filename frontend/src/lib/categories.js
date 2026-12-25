// Development categories (DESIGN-SYSTEM.md). Same keys as backend/app/categories.py.
export const CATEGORIES = [
  { key: "career", label: "Career and Professional Development", color: "#2F5FD0" },
  { key: "education", label: "Education and Learning", color: "#6D28D9" },
  { key: "health", label: "Health and Fitness", color: "#C2410C" },
  { key: "finance", label: "Financial Growth", color: "#A16207" },
  { key: "personal", label: "Personal Development", color: "#0F766E" },
  { key: "spiritual", label: "Spiritual Growth", color: "#7C3AED" },
  { key: "relationships", label: "Relationships and Family", color: "#BE185D" },
  { key: "lifestyle", label: "Lifestyle and Experiences", color: "#0369A1" },
  { key: "creativity", label: "Creativity and Skills", color: "#B45309" },
  { key: "leadership", label: "Leadership and Impact", color: "#0F766E" },
];

export const categoryLabel = (key) => CATEGORIES.find((c) => c.key === key)?.label ?? key;
