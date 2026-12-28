import { API_URL, ApiError, apiRequest } from "../../services/api";
import { getToken } from "../../services/session";

// The admin pass (after the emailed code) lives only in this browser tab's
// session, so closing the browser means a new code next time.
const PASS_KEY = "becoming_admin_pass";
export const CODE_NEEDED = "Enter the code we emailed you to open the admin tools.";
export const NOT_ADMIN = "You don't have access to the admin tools.";

export function getPass() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PASS_KEY) || "null");
    if (!saved || new Date(saved.expires_at) < new Date()) return null;
    return saved.pass;
  } catch {
    return null;
  }
}

export function setPass(pass, expiresAt) {
  sessionStorage.setItem(PASS_KEY, JSON.stringify({ pass, expires_at: expiresAt }));
}

export function clearPass() {
  sessionStorage.removeItem(PASS_KEY);
}

export const getAdminMe = () => apiRequest("/api/admin/me");
export const sendAdminCode = () => apiRequest("/api/admin/code", { method: "POST" });
export async function verifyAdminCode(code) {
  const result = await apiRequest("/api/admin/verify", { method: "POST", body: JSON.stringify({ code }) });
  setPass(result.pass, result.expires_at);
  return result;
}

/** Like apiRequest, with the admin pass. A missing or old pass clears it. */
export async function adminRequest(endpoint, options = {}) {
  try {
    return await apiRequest(endpoint, { ...options, headers: { ...(options.headers || {}), "X-Admin-Pass": getPass() || "" } });
  } catch (err) {
    if (err.status === 403 && err.message === CODE_NEEDED) clearPass();
    throw err;
  }
}

const query = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && q.set(k, v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

export const getOverview = (days = 30) => adminRequest(`/api/admin/overview${query({ days })}`);
export const getMembers = (params) => adminRequest(`/api/admin/members${query(params)}`);
export const getMember = (id) => adminRequest(`/api/admin/members/${id}`);
export const getAudit = (params) => adminRequest(`/api/admin/audit${query(params)}`);

/** Downloads a CSV the server makes (it needs the sign-in headers). */
export async function downloadCsv(path, params, filename) {
  const response = await fetch(`${API_URL}${path}${query(params)}`, {
    headers: { Authorization: `Bearer ${getToken()}`, "X-Admin-Pass": getPass() || "" },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(typeof data.detail === "string" ? data.detail : "The export didn't work. Please try again.", response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
