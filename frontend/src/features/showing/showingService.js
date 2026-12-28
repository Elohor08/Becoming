import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body ?? {}) });

export const getShowingUp = () => apiRequest("/api/showing-up");
export const setShowingPrefs = (prefs) => apiRequest("/api/showing-up/prefs", json("PUT", prefs));
export const pinBadge = (key, onProfile) => apiRequest(`/api/showing-up/badges/${key}`, json("PUT", { on_profile: onProfile }));
export const getNewBadge = () => apiRequest("/api/showing-up/new");
export const markBadgeSeen = (key) => apiRequest(`/api/showing-up/badges/${key}/seen`, json("POST"));
