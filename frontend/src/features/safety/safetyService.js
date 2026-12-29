import { apiRequest } from "../../services/api";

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
