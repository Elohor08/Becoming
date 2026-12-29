import { markTicked } from "../../lib/install";
import { apiRequest } from "../../services/api";

export const getToday = () => apiRequest("/api/today");

export const tickHabit = (id) => apiRequest(`/api/habits/${id}/log`, { method: "POST", body: JSON.stringify({}) }).then(markTicked);

export const untickHabit = (id, date) => apiRequest(`/api/habits/${id}/log/${date}`, { method: "DELETE" });

export const setTaskDone = (id, done) =>
  apiRequest(`/api/tasks/${id}/done`, { method: "PATCH", body: JSON.stringify({ done }) });

export const getJournalLine = () => apiRequest("/api/journal/today");

export const saveJournalLine = (body) =>
  apiRequest("/api/journal/today", { method: "PUT", body: JSON.stringify({ body }) });
