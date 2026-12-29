import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getSettings = () => apiRequest("/api/settings");
export const saveSettings = (settings) => apiRequest("/api/settings", json("PUT", settings));
export const exportData = () => apiRequest("/api/settings/export");
export const addBirthDate = (birth_date) => apiRequest("/api/settings/birth-date", json("PUT", { birth_date }));
export const deleteAccount = (password) => apiRequest("/api/settings/delete-account", json("POST", { password }));
export const changePassword = (current_password, new_password) =>
  apiRequest("/auth/password/change", json("POST", { current_password, new_password }));
export const unsubscribe = (u, t, email_off = true) => apiRequest("/api/unsubscribe", json("POST", { u, t, email_off }));
