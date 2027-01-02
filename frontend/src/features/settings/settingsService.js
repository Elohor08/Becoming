import { API_URL, ApiError, apiRequest } from "../../services/api";
import { getToken } from "../../services/session";
import { downloadFile } from "../../lib/download";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getSettings = () => apiRequest("/api/settings");
export const saveSettings = (settings) => apiRequest("/api/settings", json("PUT", settings));
export const exportData = () => apiRequest("/api/settings/export");
export const getReport = () => apiRequest("/api/settings/report");

/** The progress spreadsheet (Step 50): a file, so it's fetched as one. */
export async function downloadSpreadsheet() {
  let zone = "";
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    zone = "";
  }
  const response = await fetch(`${API_URL}/api/settings/export.xlsx`, {
    headers: { Authorization: `Bearer ${getToken()}`, ...(zone ? { "X-Timezone": zone } : {}) },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(typeof data.detail === "string" ? data.detail : "The spreadsheet didn't download. Please try again.", response.status);
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "")?.[1] || "becoming-progress.xlsx";
  downloadFile(name, await response.blob(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
export const addBirthDate = (birth_date) => apiRequest("/api/settings/birth-date", json("PUT", { birth_date }));
export const logoutEverywhere = () => apiRequest("/auth/logout-all", { method: "POST" });
export const deleteAccount = (password) => apiRequest("/api/settings/delete-account", json("POST", { password }));
export const changePassword = (current_password, new_password) =>
  apiRequest("/auth/password/change", json("POST", { current_password, new_password }));
export const unsubscribe = (u, t, email_off = true) => apiRequest("/api/unsubscribe", json("POST", { u, t, email_off }));
