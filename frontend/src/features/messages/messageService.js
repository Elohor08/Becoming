import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const base = "/api/messages";

export function getConversations({ filter = "all", q } = {}) {
  const query = new URLSearchParams({ filter });
  if (q) query.set("q", q);
  return apiRequest(`${base}/conversations?${query}`);
}
export const getMessageUnread = () => apiRequest(`${base}/unread-count`);
export const getPeopleToMessage = (q) => apiRequest(`${base}/people${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const getReach = (username) => apiRequest(`${base}/reach/${encodeURIComponent(username)}`);
export const startConversation = (body) => apiRequest(`${base}/conversations`, json("POST", body));
export const openConversation = (id, before) => apiRequest(`${base}/conversations/${id}${before ? `?before=${encodeURIComponent(before)}` : ""}`);
export const getNewMessages = (id, after) => apiRequest(`${base}/conversations/${id}/new?after=${encodeURIComponent(after)}`);
export const sendMessage = (id, body) => apiRequest(`${base}/conversations/${id}/messages`, json("POST", body));
export const acceptRequest = (id) => apiRequest(`${base}/conversations/${id}/accept`, { method: "POST" });
export const declineRequest = (id) => apiRequest(`${base}/conversations/${id}/decline`, { method: "POST" });
export const setChatState = (id, state) => apiRequest(`${base}/conversations/${id}/state`, json("PUT", state));
export const deleteChat = (id) => apiRequest(`${base}/conversations/${id}`, { method: "DELETE" });
export const bulkChats = (ids, action) => apiRequest(`${base}/conversations/bulk`, json("POST", { ids, action }));
export const getReportable = (id) => apiRequest(`${base}/conversations/${id}/reportable`);
export const reportChat = (id, body) => apiRequest(`${base}/conversations/${id}/report`, json("POST", body));
