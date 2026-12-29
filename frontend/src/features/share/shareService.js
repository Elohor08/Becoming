import { API_URL, apiRequest } from "../../services/api";
import { getToken } from "../../services/session";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getShare = (milestoneId) => apiRequest(`/api/shares/milestone/${milestoneId}`);
export const saveShare = (milestoneId, settings) => apiRequest(`/api/shares/milestone/${milestoneId}`, json("PUT", settings));
export const stopSharing = (slug) => apiRequest(`/api/shares/${slug}`, { method: "DELETE" });
export const getPublicShare = (slug) => apiRequest(`/api/shares/public/${slug}`);
export const cheerShare = (slug) => apiRequest(`/api/shares/public/${slug}/cheer`, { method: "POST" });
export const evidenceUrl = (slug, id) => `${API_URL}/api/shares/public/${slug}/evidence/${id}`;
export const shareUrl = (slug) => `${window.location.origin}/m/${slug}`;

/** Sends the PNG the browser drew; returns { image_url }. */
export async function uploadShareImage(slug, blob) {
  const token = getToken();
  const response = await fetch(`${API_URL}/api/shares/${slug}/image`, {
    method: "POST",
    headers: { "Content-Type": "image/png", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: blob,
  });
  if (!response.ok) throw new Error("We couldn't save your share picture. Try again.");
  return response.json();
}
