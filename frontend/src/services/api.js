import { getToken } from "./session";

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
