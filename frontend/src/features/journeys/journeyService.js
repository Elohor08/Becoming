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
export const listAspirations = () => apiRequest("/api/onboarding").then((data) => data.aspirations ?? []);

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
