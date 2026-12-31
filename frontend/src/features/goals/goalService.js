import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getGoal = (id) => apiRequest(`/api/goals/${id}`);
export const createGoal = (goal) => apiRequest("/api/goals", json("POST", goal));
export const updateGoal = (id, goal) => apiRequest(`/api/goals/${id}`, json("PUT", goal));
export const completeGoal = (id, completed) => apiRequest(`/api/goals/${id}/complete`, json("POST", { completed }));
export const deleteGoal = (id) => apiRequest(`/api/goals/${id}`, { method: "DELETE" });

export const createMilestone = (milestone) => apiRequest("/api/milestones", json("POST", milestone));
export const updateMilestone = (id, milestone) => apiRequest(`/api/milestones/${id}`, json("PUT", milestone));
export const deleteMilestone = (id) => apiRequest(`/api/milestones/${id}`, { method: "DELETE" });
export const setMilestoneStatus = (id, status) => apiRequest(`/api/milestones/${id}/status`, json("PUT", status));

export const setTaskDone = (id, done) => apiRequest(`/api/tasks/${id}/done`, json("PATCH", { done }));
