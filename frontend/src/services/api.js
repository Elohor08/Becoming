import { getToken } from "./session";

const API_URL = (
  import.meta.env.VITE_API_URL || "https://becoming-zjo8.onrender.com"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const token = getToken();
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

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
