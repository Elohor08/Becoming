import { clearToken, getToken } from "./session";

// What the API says when a sign-in has run out or been ended elsewhere.
const SESSION_ENDED = [
  "Authentication required.",
  "Invalid or expired access token.",
  "Your session has ended. Please log in again.",
  "User account not found.",
];
export const SESSION_ENDED_EVENT = "becoming:session-ended";
export const SESSION_ENDED_FLAG = "becoming_session_ended";
// The account was suspended by the Becoming team (deps.get_current_user).
export const ACCOUNT_SUSPENDED = "ACCOUNT_SUSPENDED";
export const SUSPENDED_EVENT = "becoming:suspended";

export const API_URL = (
  import.meta.env.VITE_API_URL || "https://becoming-zjo8.onrender.com"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// The member's own time zone, so "today" on the server matches their day.
function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

export async function apiRequest(endpoint, options = {}) {
  const token = getToken();
  const zone = timeZone();
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(zone ? { "X-Timezone": zone } : {}),
      ...options.headers,
    },
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = data.detail;

    // The sign-in has ended: go back to the login page instead of failing quietly.
    if (response.status === 401 && token && SESSION_ENDED.includes(detail)) {
      clearToken();
      sessionStorage.setItem(SESSION_ENDED_FLAG, "1");
      window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
    }

    if (response.status === 403 && detail === ACCOUNT_SUSPENDED) {
      window.dispatchEvent(new Event(SUSPENDED_EVENT));
      throw new ApiError("Your account is suspended.", 403);
    }

    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((error) => error.msg.replace(/^Value error, /, "")).join(", ")
          : "Something went wrong. Please try again.";

    throw new ApiError(message, response.status);
  }

  return data;
}
