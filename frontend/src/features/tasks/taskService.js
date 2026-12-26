import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const listTasks = () => apiRequest("/api/tasks");
export const createTask = (task) => apiRequest("/api/tasks", json("POST", task));
export const updateTask = (id, task) => apiRequest(`/api/tasks/${id}`, json("PUT", task));
export const setTaskDone = (id, done) => apiRequest(`/api/tasks/${id}/done`, json("PATCH", { done }));
export const deleteTask = (id) => apiRequest(`/api/tasks/${id}`, { method: "DELETE" });
export const listJourneys = () => apiRequest("/api/journeys");
