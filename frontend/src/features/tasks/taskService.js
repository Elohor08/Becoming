import { apiRequest } from "../../services/api";

export const createTask = (task) => apiRequest("/api/tasks", { method: "POST", body: JSON.stringify(task) });
