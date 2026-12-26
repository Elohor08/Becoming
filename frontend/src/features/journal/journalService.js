import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export function listEntries({ q = "", tag = "" } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (tag) params.set("tag", tag);
  const query = params.toString();
  return apiRequest(`/api/journal${query ? `?${query}` : ""}`);
}
export const getEntry = (id) => apiRequest(`/api/journal/${id}`);
export const createEntry = (entry) => apiRequest("/api/journal", json("POST", entry));
export const updateEntry = (id, entry) => apiRequest(`/api/journal/${id}`, json("PUT", entry));
export const deleteEntry = (id) => apiRequest(`/api/journal/${id}`, { method: "DELETE" });
export const listJourneys = () => apiRequest("/api/journeys");
