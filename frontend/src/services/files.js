import { useEffect, useState } from "react";
import { ApiError, apiRequest, API_URL } from "./api";
import { getToken } from "./session";

// Profile photos, covers, journey covers and milestone evidence.
// Files are private: the API checks who is asking every time, so the
// browser fetches them with the sign-in token (see backend routers/uploads.py).

export const MAX_BYTES = 10 * 1024 * 1024;
const PICTURE = /^image\/|\.(jpe?g|png|heic|heif|webp)$/i;
const DOCUMENT = /^application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$|\.(pdf|docx?)$/i;

export const PICTURE_TYPES = "image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif";
export const EVIDENCE_TYPES = `${PICTURE_TYPES},application/pdf,.pdf,.doc,.docx`;

/** Uploads a picture (or, for evidence, a PDF or Word document). */
export async function uploadFile(file, purpose, name = file.name) {
  const documentOk = purpose === "evidence";
  const looksRight = PICTURE.test(file.type || "") || PICTURE.test(name || "") || (documentOk && (DOCUMENT.test(file.type || "") || DOCUMENT.test(name || "")));
  if (!looksRight) {
    throw new ApiError(documentOk ? "Choose a picture, a PDF or a Word document." : "Choose a JPG, PNG or HEIC picture.", 422);
  }
  if (file.size > MAX_BYTES) throw new ApiError(`${name ? `"${name}"` : "That file"} is over 10 MB. Choose a smaller one.`, 413);
  const query = new URLSearchParams({ purpose, ...(name ? { name } : {}) });
  return apiRequest(`/api/uploads?${query}`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
}

export const deleteFile = (id) => apiRequest(`/api/uploads/${id}`, { method: "DELETE" });

const cache = new Map();

/** A local address for a private file, fetched once per size per visit. */
export function fileUrl(id, { size = "full" } = {}) {
  const key = `${id}:${size}`;
  if (!cache.has(key)) {
    const promise = fetch(`${API_URL}/api/uploads/${id}/file?size=${size}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error("Couldn't load the file.");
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

/** Keeps a ready-made address, so a just-uploaded picture shows at once. */
export function rememberFile(id, blob, size = "full") {
  cache.set(`${id}:${size}`, Promise.resolve(URL.createObjectURL(blob)));
}

/** React hook: the address of a private picture, or null while loading. */
export function useFileUrl(id, size = "full") {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (id) {
      fileUrl(id, { size })
        .then((value) => live && setUrl(value))
        .catch(() => live && setUrl(null));
    }
    return () => {
      live = false;
    };
  }, [id, size]);
  return url;
}

/** Opens a document (or full-size picture) in a new tab. */
export async function openFile(id) {
  // Open the tab straight away, while the click still counts, then fill it.
  const tab = window.open("", "_blank");
  try {
    const url = await fileUrl(id);
    if (tab) tab.location.href = url;
    else window.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}

export function fileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
