/**
 * The Becoming picture library for vision boards (Step 66): our own
 * illustrations in public/library, drawn by scripts/draw_vision_library.py.
 * The server keeps the same list (backend/app/vision_library.py).
 */
export const LIBRARY = [
  { key: "sunrise-run", label: "Morning run", category: "health" },
  { key: "healthy-plate", label: "Eating well", category: "health" },
  { key: "strength", label: "Getting stronger", category: "health" },
  { key: "calm-lake", label: "Peace and rest", category: "personal" },
  { key: "reading", label: "Reading more", category: "education" },
  { key: "graduation", label: "Graduating", category: "education" },
  { key: "work-desk", label: "Dream job", category: "career" },
  { key: "growth-chart", label: "Business growing", category: "finance" },
  { key: "savings-jar", label: "Saving money", category: "finance" },
  { key: "new-home", label: "A home of my own", category: "lifestyle" },
  { key: "travel", label: "See the world", category: "lifestyle" },
  { key: "beach", label: "Time off", category: "lifestyle" },
  { key: "summit", label: "Reaching the top", category: "personal" },
  { key: "family-table", label: "Time with family", category: "relationships" },
  { key: "love", label: "Love and partnership", category: "relationships" },
  { key: "faith", label: "Growing in faith", category: "spiritual" },
  { key: "garden", label: "Growing things", category: "personal" },
  { key: "music", label: "Making music", category: "creativity" },
  { key: "painting", label: "Creating art", category: "creativity" },
  { key: "city-lights", label: "Big city dreams", category: "career" },
  { key: "speaker", label: "Leading and speaking", category: "leadership" },
  { key: "first-car", label: "My first car", category: "finance" },
  { key: "journal-desk", label: "Writing my story", category: "personal" },
];

export const libraryUrl = (key) => `/library/${key}.svg`;
export const libraryLabel = (key) => LIBRARY.find((p) => p.key === key)?.label ?? "";
