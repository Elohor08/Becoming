import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body ?? {}) });
const base = "/api/ai";

export const getAIStatus = () => apiRequest(`${base}/status`);
export const giveConsent = (body) => apiRequest(`${base}/consent`, json("POST", body));
export const updateAISettings = (body) => apiRequest(`${base}/settings`, json("PUT", body));
export const turnOffAI = () => apiRequest(`${base}/turn-off`, { method: "POST" });

export const getConversations = (q = "") => apiRequest(`${base}/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const getConversation = (id) => apiRequest(`${base}/conversations/${id}`);
export const startConversation = (text) => apiRequest(`${base}/conversations`, json("POST", { text }));
export const sendMessage = (id, text) => apiRequest(`${base}/conversations/${id}/messages`, json("POST", { text }));
export const requestReply = (id, regenerate = false) => apiRequest(`${base}/conversations/${id}/reply`, json("POST", { regenerate }));
export const takeBackMessage = (id) => apiRequest(`${base}/conversations/${id}/pending`, { method: "DELETE" });
export const deleteConversation = (id) => apiRequest(`${base}/conversations/${id}`, { method: "DELETE" });
export const deleteAllConversations = () => apiRequest(`${base}/conversations`, { method: "DELETE" });
export const giveFeedback = (messageId, feedback) => apiRequest(`${base}/messages/${messageId}/feedback`, json("PUT", { feedback }));

export const saveSuggestion = (messageId, suggestionId) =>
  apiRequest(`${base}/messages/${messageId}/suggestions/${suggestionId}/save`, {
    method: "POST",
  });
export const dismissSuggestion = (messageId, suggestionId) =>
  apiRequest(`${base}/messages/${messageId}/suggestions/${suggestionId}/dismiss`, { method: "POST" });
export const markAdded = (body) => apiRequest(`${base}/suggestions/added`, json("POST", body));
export const getSaved = () => apiRequest(`${base}/saved`);
export const removeSaved = (id) => apiRequest(`${base}/saved/${id}`, { method: "DELETE" });

export const getMemory = () => apiRequest(`${base}/memory`);
export const addMemory = (body) => apiRequest(`${base}/memory`, json("POST", body));
export const updateMemory = (id, body) => apiRequest(`${base}/memory/${id}`, json("PUT", body));
export const confirmMemory = (id) => apiRequest(`${base}/memory/${id}/confirm`, { method: "POST" });
export const deleteMemory = (id) => apiRequest(`${base}/memory/${id}`, { method: "DELETE" });
export const clearMemory = () => apiRequest(`${base}/memory`, { method: "DELETE" });

/** The areas of Becoming the AI may use (AIIntro.html, AISettings.html). */
export const AREAS = [
  {
    key: "journeys",
    label: "Journeys, goals and milestones",
    hint: "So advice fits what you're actually working on",
  },
  {
    key: "habits",
    label: "Habits and tasks",
    hint: "To notice consistency and suggest realistic changes",
  },
  {
    key: "timeline",
    label: "Becoming Timeline",
    hint: "For progress reviews and summaries",
  },
  {
    key: "community",
    label: "Your Growth Circles",
    hint: "To suggest relevant discussions",
  },
  {
    key: "memory",
    label: "Remember what I tell you",
    hint: "Builds your Personal Growth Memory, which you can always see and edit",
  },
];

export const NO_PERMISSIONS = {
  journeys: false,
  habits: false,
  timeline: false,
  community: false,
  journal: false,
  vision: false,
  memory: false,
};

export const KIND_LABELS = {
  goal: "Goal",
  habit: "Habit",
  task: "Task",
  journey: "Journey idea",
  reflection: "Reflection",
};

/** "Today", "Thu 10 Dec" (AIHome.html). */
export function when(value) {
  const day = new Date(value);
  const now = new Date();
  if (day.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day
    .toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    })
    .replace(",", "");
}

export function greeting(name) {
  const hour = new Date().getHours();
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}.` : `${part}.`;
}

/* Becoming AI inside other screens (Step 16). */
export const draftJourney = (body) => apiRequest(`${base}/assist/journey-draft`, json("POST", body));
export const buildSystem = (goalId, body) => apiRequest(`${base}/assist/goals/${goalId}/system`, json("POST", body));
export const suggestForJourney = (journeyId, body) => apiRequest(`${base}/assist/journeys/${journeyId}/suggest`, json("POST", body));
export const assistAspiration = (boardId, itemId, mode) => apiRequest(`${base}/assist/vision/${boardId}/items/${itemId}`, json("POST", { mode }));
export const reflectOnEntry = (entryId) => apiRequest(`${base}/assist/journal/${entryId}/reflect`, { method: "POST" });
export const saveLesson = (entryId, text) => apiRequest(`${base}/assist/journal/${entryId}/lessons`, json("POST", { text }));
export const getTodayNote = () => apiRequest(`${base}/assist/today-note`);

/** A habit suggestion in the shape POST /api/habits takes. */
export const habitBody = (habit, extra = {}) => ({
  title: habit.title,
  frequency: habit.frequency,
  days: habit.days ?? [],
  times_per_week: habit.times_per_week ?? null,
  ...extra,
});

/* Growth Insights (Step 17). GET never asks the model; write does, once. */
export const getReview = (kind, start) => apiRequest(`${base}/reviews/${kind}${start ? `?start=${start}` : ""}`);
export const writeReview = (kind, body) => apiRequest(`${base}/reviews/${kind}/write`, json("POST", body));
export const saveReviewStep = (reviewId, stepId) => apiRequest(`${base}/reviews/${reviewId}/steps/${stepId}/save`, { method: "POST" });
