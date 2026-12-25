import { apiRequest } from "../../services/api";

export const getOnboarding = () => apiRequest("/api/onboarding");

/** Saves one step's fields. `step` is the step being saved (1–7). */
export const saveOnboardingStep = (step, fields) =>
  apiRequest("/api/onboarding", { method: "PATCH", body: JSON.stringify({ step, ...fields }) });

/** Finishes onboarding; pass a journey to create the first one. */
export const completeOnboarding = (journey) =>
  apiRequest("/api/onboarding/complete", { method: "POST", body: JSON.stringify(journey ? { journey } : {}) });
