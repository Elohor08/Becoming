import { ApiError, apiRequest, API_URL } from "../../services/api";
import { getToken } from "../../services/session";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const listBoards = () => apiRequest("/api/vision/boards");
export const createBoard = (board) => apiRequest("/api/vision/boards", json("POST", board));
export const getBoard = (id) => apiRequest(`/api/vision/boards/${id}`);
export const saveBoard = (id, board) => apiRequest(`/api/vision/boards/${id}`, json("PUT", board));
export const duplicateBoard = (id) => apiRequest(`/api/vision/boards/${id}/duplicate`, { method: "POST" });
export const deleteBoard = (id) => apiRequest(`/api/vision/boards/${id}`, { method: "DELETE" });
export const finishReview = (id) => apiRequest(`/api/vision/boards/${id}/review`, { method: "POST" });
export const linkJourney = (id, itemId, journeyId) =>
  apiRequest(`/api/vision/boards/${id}/items/${itemId}/link`, json("POST", { journey_id: journeyId }));
export const markAchieved = (id, itemId, achieved) =>
  apiRequest(`/api/vision/boards/${id}/items/${itemId}/achieved`, json("POST", { achieved }));

export const listImages = () => apiRequest("/api/vision/images");
export const deleteImage = (id) => apiRequest(`/api/vision/images/${id}`, { method: "DELETE" });

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = /^image\/(jpeg|png|heic|heif|webp)$|\.(jpe?g|png|heic|heif|webp)$/i;

/** Sends the file itself as the request body. */
export async function uploadImage(file) {
  if (!TYPES.test(file.type) && !TYPES.test(file.name)) throw new ApiError("Choose a JPG, PNG or HEIC picture.", 422);
  if (file.size > MAX_BYTES) throw new ApiError(`"${file.name}" is over 10 MB. Try a smaller one.`, 413);
  return apiRequest("/api/vision/images", {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
}

/**
 * Photos are private, so an <img> can't fetch them directly: we fetch with
 * the sign-in token and hand the browser a local address for the bytes.
 * Kept for the session so each photo downloads once per size.
 */
const cache = new Map();
export function imageUrl(imageId, { size = "full", board } = {}) {
  const key = `${imageId}:${size}:${board ?? ""}`;
  if (!cache.has(key)) {
    const query = new URLSearchParams({ size, ...(board ? { board } : {}) });
    const promise = fetch(`${API_URL}/api/vision/images/${imageId}/file?${query}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error("Couldn't load the picture.");
        return response.blob();
      })
      .then((blob) => URL.createObjectURL(blob))
      .catch((error) => {
        cache.delete(key);
        throw error;
      });
    cache.set(key, promise);
  }
  return cache.get(key);
}
