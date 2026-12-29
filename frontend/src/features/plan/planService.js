import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const getPlanStatus = () => apiRequest("/api/plan/status");
export const getPlanSetup = () => apiRequest("/api/plan/setup");
export const savePlanDraft = (draft) => apiRequest("/api/plan/draft", json("PUT", draft));
export const savePlan = (plan) => apiRequest("/api/plan", json("POST", plan));
export const getPlan = () => apiRequest("/api/plan");
export const getCheckin = (month) => apiRequest(`/api/plan/checkin${month ? `?month=${month}` : ""}`);
export const saveCheckin = (checkin) => apiRequest("/api/plan/checkin", json("POST", checkin));
export const getPlanWeek = () => apiRequest("/api/plan/week");
export const savePlanWeek = (week) => apiRequest("/api/plan/week", json("POST", week));
export const getQuarter = (q) => apiRequest(`/api/plan/quarter${q ? `?q=${q}` : ""}`);
export const closeQuarter = (q, carry) => apiRequest(`/api/plan/quarter/${q}/close`, json("POST", { carry }));
