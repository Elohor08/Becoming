import { apiRequest } from "../../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const base = "/api/partners";

export const getPartners = () => apiRequest(base);
export const getSuggestedPartners = () => apiRequest(`${base}/suggested`);
export const canInvite = (username) => apiRequest(`${base}/can-invite/${encodeURIComponent(username)}`);
export const invitePartner = (body) => apiRequest(`${base}/invite`, json("POST", body));
export const acceptPartner = (id) => apiRequest(`${base}/${id}/accept`, { method: "POST" });
export const declinePartner = (id) => apiRequest(`${base}/${id}/decline`, { method: "POST" });
export const endPartnership = (id) => apiRequest(`${base}/${id}`, { method: "DELETE" });
export const getPartnerPage = (id) => apiRequest(`${base}/${id}`);
export const setPartnerShare = (id, share) => apiRequest(`${base}/${id}/share`, json("PUT", share));
export const addPartnerCheckin = (id, body) => apiRequest(`${base}/${id}/checkins`, json("POST", { body }));
export const getPartnerCheckins = (id, after) => apiRequest(`${base}/${id}/checkins${after ? `?after=${encodeURIComponent(after)}` : ""}`);
export const sendNudge = (id, preset, note) => apiRequest(`${base}/${id}/nudge`, json("POST", { preset, note: note || null }));
export const setNudgePrefs = (id, prefs) => apiRequest(`${base}/${id}/nudges`, json("PUT", prefs));
export const replyToNudge = (nudgeId, reply) => apiRequest(`${base}/nudges/${nudgeId}/reply`, json("POST", { reply }));
