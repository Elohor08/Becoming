import { markTicked } from "../../lib/install";
import { apiRequest } from "../../services/api";

export const getToday = () => apiRequest("/api/today");

// The day is sent so a tick lands on the day Today showed, even just after midnight.
export const tickHabit = (id, date) =>
  apiRequest(`/api/habits/${id}/log`, { method: "POST", body: JSON.stringify(date ? { date } : {}) }).then(markTicked);

export const untickHabit = (id, date) => apiRequest(`/api/habits/${id}/log/${date}`, { method: "DELETE" });

export const setTaskDone = (id, done) =>
  apiRequest(`/api/tasks/${id}/done`, { method: "PATCH", body: JSON.stringify({ done }) });

export const getJournalLine = () => apiRequest("/api/journal/today");

export const saveJournalLine = (body) =>
  apiRequest("/api/journal/today", { method: "PUT", body: JSON.stringify({ body }) });
