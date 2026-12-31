// src/features/auth/authService.js

import { apiRequest } from "../../services/api";
import { visitorInfo } from "../../lib/visits";

const post = (endpoint, body) =>
  apiRequest(endpoint, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Creates the account. Returns a session: { access_token, user }. */
export async function registerUser({ name, username, email, password, birthDate, invitedBy }) {
  return post("/auth/register", {
    name: name.trim(),
    username: username.trim(),
    email: email.trim().toLowerCase(),
    password,
    birth_date: birthDate,
    invited_by: invitedBy || null,
    ...visitorInfo(),
  });
}

/** `identifier` is an email address or a username. */
export async function loginUser({ identifier, password }) {
  const value = identifier.trim().toLowerCase();
  // The backend reads "identifier". "email" is also sent so a backend that
  // hasn't been redeployed with username support yet still accepts emails.
  // It can be removed once the new backend is live.
  return post("/auth/login", { identifier: value, email: value, password });
}

/** Asks the backend whether a username is free. Returns null if it can't tell. */
export async function checkUsername(username, name, { signal } = {}) {
  const params = new URLSearchParams({ username: username.trim() });
  if (name?.trim()) params.set("name", name.trim());
  try {
    return await apiRequest(`/auth/username-available?${params}`, { signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    return null;
  }
}

export const getCurrentUser = () => apiRequest("/auth/me");
export const resendVerification = () => post("/auth/verification/resend");
export const confirmVerification = (token) => post("/auth/verification/confirm", { token });
export const changeEmail = (email) => post("/auth/change-email", { email: email.trim().toLowerCase() });
export const requestPasswordReset = (email) => post("/auth/password/forgot", { email: email.trim().toLowerCase() });
export const resetPassword = (token, password) => post("/auth/password/reset", { token, password });

// Changing a verified email (Settings → Account). Nothing changes until the
// link sent to the new address is opened.
export const requestEmailChange = (email, password) => post("/auth/email/change", { email: email.trim().toLowerCase(), password });
export const resendEmailChange = () => post("/auth/email/change/resend");
export const cancelEmailChange = () => post("/auth/email/change/cancel");
export const confirmEmailChange = (token) => post("/auth/email/change/confirm", { token });
