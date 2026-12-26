import { apiRequest } from "../../services/api";

export const createHabit = (habit) => apiRequest("/api/habits", { method: "POST", body: JSON.stringify(habit) });

export const listJourneys = () => apiRequest("/api/journeys");
