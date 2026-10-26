const API_URL = (
  import.meta.env.VITE_API_URL || "https://becoming-zjo8.onrender.com"
).replace(/\/$/, "");

export async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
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
          ? detail.map((error) => error.msg).join(", ")
          : "Something went wrong. Please try again.";

    throw new Error(message);
  }

  return data;
}