import { API_URL, ApiError, apiRequest } from "../../services/api";
import { getToken } from "../../services/session";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const name = (username) => encodeURIComponent(username);

export const sendReport = (report) => apiRequest("/api/reports", json("POST", report));
export const blockPerson = (username) => apiRequest(`/api/people/${name(username)}/block`, { method: "POST" });
export const unblockPerson = (username) => apiRequest(`/api/people/${name(username)}/block`, { method: "DELETE" });
export const getBlocked = () => apiRequest("/api/people/blocked");

// Running a circle
const base = (id) => `/api/circles/${id}/manage`;
export function getManageMembers(id, { q, role, status } = {}) {
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (role) query.set("role", role);
  if (status) query.set("status", status);
  return apiRequest(`${base(id)}/members?${query}`);
}
export const changeRole = (id, userId, role) => apiRequest(`${base(id)}/members/${userId}/role`, json("PUT", { role }));
export const memberAction = (id, userId, body) => apiRequest(`${base(id)}/members/${userId}/action`, json("POST", body));
export const approveAll = (id) => apiRequest(`${base(id)}/requests/approve-all`, { method: "POST" });
export const getCircleReports = (id, status = "open") => apiRequest(`${base(id)}/reports?status=${status}`);
export const decideReport = (id, body) => apiRequest(`${base(id)}/reports/decide`, json("POST", body));
export const removeContent = (id, body) => apiRequest(`${base(id)}/content/remove`, json("POST", body));
export const getModerationLog = (id, removedOnly = false) => apiRequest(`${base(id)}/log${removedOnly ? "?removed_only=true" : ""}`);

// The admin console and the moderator's home (screens/13)
export const getManageOverview = (id) => apiRequest(`${base(id)}/overview`);
export const getManageAnalytics = (id, months = 0) => apiRequest(`${base(id)}/analytics?months=${months}`);
export const getModeratorHome = (id) => apiRequest(`${base(id)}/home`);
export const getLogPeople = (id) => apiRequest(`${base(id)}/log/people`);
export function getActivityLog(id, { actor, kind, days } = {}) {
  const query = new URLSearchParams();
  if (actor) query.set("actor", actor);
  if (kind) query.set("kind", kind);
  if (days) query.set("days", days);
  return apiRequest(`${base(id)}/log?${query}`);
}
export const getManaging = () => apiRequest("/api/circles/managing");

// Activities and events (CommActivities.html)
export const getActivities = (id) => apiRequest(`${base(id)}/activities`);
export const createPinned = (id, body) => apiRequest(`${base(id)}/posts`, json("POST", body));
export const setPinned = (id, postId, pinned) => apiRequest(`${base(id)}/posts/${postId}/pin`, json("PUT", { pinned }));
export const setCheckin = (id, body) => apiRequest(`${base(id)}/checkin`, json("PUT", body));
export const setModsAnnounce = (id, on) => apiRequest(`${base(id)}/mods-announce`, json("PUT", { on }));
export const createEvent = (id, body) => apiRequest(`${base(id)}/events`, json("POST", body));
export const updateEvent = (id, eventId, body) => apiRequest(`${base(id)}/events/${eventId}`, json("PUT", body));
export const getEvent = (id, eventId) => apiRequest(`${base(id)}/events/${eventId}`);
export const cancelEvent = (id, eventId) => apiRequest(`${base(id)}/events/${eventId}/cancel`, { method: "POST" });
export const messageRegistrants = (id, eventId, body) => apiRequest(`${base(id)}/events/${eventId}/message`, json("POST", { body }));
export async function downloadRegistrations(id, eventId, filename) {
  const response = await fetch(`${API_URL}${base(id)}/events/${eventId}/registrations.csv`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!response.ok) throw new ApiError("The export didn't work. Please try again.", response.status);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
