import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getMyProfile = () => apiRequest("/api/profile/me");
export const saveMyProfile = (profile) => apiRequest("/api/profile/me", json("PUT", profile));
export const getPublicProfile = (username) => apiRequest(`/api/profile/u/${encodeURIComponent(username)}`);
export const listIdentities = () => apiRequest("/api/identities");
export const listJourneys = () => apiRequest("/api/journeys");
