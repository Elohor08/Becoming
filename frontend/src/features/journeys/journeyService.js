import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const listJourneys = () => apiRequest("/api/journeys");
export const getJourney = (id) => apiRequest(`/api/journeys/${id}`);
export const createJourney = (journey) => apiRequest("/api/journeys", json("POST", journey));
export const updateJourney = (id, journey) => apiRequest(`/api/journeys/${id}`, json("PUT", journey));
export const deleteJourney = (id) => apiRequest(`/api/journeys/${id}`, { method: "DELETE" });

export const listIdentities = () => apiRequest("/api/identities");
export const createIdentity = (identity) => apiRequest("/api/identities", json("POST", identity));

export const listHabits = () => apiRequest("/api/habits");

/** The aspirations written during onboarding (until vision boards arrive). */
// Aspirations from onboarding and from vision boards, without repeats.
export const listAspirations = () =>
  Promise.all([
    apiRequest("/api/onboarding").then((data) => data.aspirations ?? []),
    apiRequest("/api/vision/aspirations").catch(() => []),
  ]).then(([fromOnboarding, fromBoards]) => [...new Set([...fromBoards, ...fromOnboarding])].map((a) => a.slice(0, 80)));

export const STATUS_OPTIONS = [
  { value: "not_started", label: "Not started" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export const SCENE_OPTIONS = [
  { value: "sunrise", label: "Sunrise" },
  { value: "day", label: "Day" },
  { value: "dusk", label: "Dusk" },
  { value: "night", label: "Night" },
];

// Drafts (Step 65): a half-filled New journey form, saved to finish later.
export const listDrafts = () => apiRequest("/api/journey-drafts");
export const getDraft = (id) => apiRequest(`/api/journey-drafts/${id}`);
export const saveDraft = (id, data) => (id ? apiRequest(`/api/journey-drafts/${id}`, json("PUT", { data })) : apiRequest("/api/journey-drafts", json("POST", { data })));
export const deleteDraft = (id) => apiRequest(`/api/journey-drafts/${id}`, { method: "DELETE" });
