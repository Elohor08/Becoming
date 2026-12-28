import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body ?? {}) });

export const getProgramme = () => apiRequest("/api/programme");
export const startProgramme = (pace = "steady") => apiRequest("/api/programme/start", json("POST", { pace }));
export const laterProgramme = () => apiRequest("/api/programme/later", json("POST"));
export const hideProgramme = () => apiRequest("/api/programme/hide", json("POST"));
export const updateProgramme = (changes) => apiRequest("/api/programme/settings", json("PUT", changes));
export const tickStep = (key, done = true, note = null) => apiRequest(`/api/programme/steps/${key}`, json("POST", { done, note }));
export const lighterWeek = () => apiRequest("/api/engagement/lighter", json("POST"));
