import { markTicked } from "../../lib/install";
import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const createHabit = (habit) => apiRequest("/api/habits", json("POST", habit));
export const updateHabit = (id, habit) => apiRequest(`/api/habits/${id}`, json("PUT", habit));
export const pauseHabit = (id, paused) => apiRequest(`/api/habits/${id}/pause`, json("PATCH", { paused }));
export const archiveHabit = (id) => apiRequest(`/api/habits/${id}`, { method: "DELETE" });
export const deleteHabit = (id) => apiRequest(`/api/habits/${id}?permanent=true`, { method: "DELETE" });

export const saveHabitOrder = (ids) => apiRequest("/api/habits/order", json("PUT", { ids }));

export const getHabitGrid = (start, end) => apiRequest(`/api/habits/grid?start=${start}&end=${end}`);
export const getHabitStats = (id, month) => apiRequest(`/api/habits/${id}/stats${month ? `?month=${month}` : ""}`);

export const tickHabit = (id, date) => apiRequest(`/api/habits/${id}/log`, json("POST", { date })).then(markTicked);
export const untickHabit = (id, date) => apiRequest(`/api/habits/${id}/log/${date}`, { method: "DELETE" });

export const listWeeklyGoals = (start, end) => apiRequest(`/api/weekly-goals?start=${start}&end=${end}`);
export const addWeeklyGoal = (week_start, title) => apiRequest("/api/weekly-goals", json("POST", { week_start, title }));
export const updateWeeklyGoal = (id, changes) => apiRequest(`/api/weekly-goals/${id}`, json("PATCH", changes));
export const deleteWeeklyGoal = (id) => apiRequest(`/api/weekly-goals/${id}`, { method: "DELETE" });

export const getMonthNote = (month) => apiRequest(`/api/month-notes/${month}`);
export const saveMonthNote = (month, note) => apiRequest(`/api/month-notes/${month}`, json("PUT", note));

export const listJourneys = () => apiRequest("/api/journeys");
