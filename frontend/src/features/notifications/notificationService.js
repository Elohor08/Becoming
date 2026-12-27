import { apiRequest } from "../../services/api";

export const getNotifications = (tab = "all") => apiRequest(`/api/notifications?tab=${tab}`);
export const getUnreadCount = () => apiRequest("/api/notifications/unread-count");
export const markAllRead = () => apiRequest("/api/notifications/read-all", { method: "POST" });
export const markRead = (id) => apiRequest(`/api/notifications/${id}/read`, { method: "POST" });
