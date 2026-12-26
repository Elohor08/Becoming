import { apiRequest } from "../../services/api";

export function getTimeline({ category = "", journey = "", types = [], range = "all" } = {}) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (journey) params.set("journey_id", journey);
  if (types.length) params.set("types", types.join(","));
  if (range !== "all") params.set("range", range);
  const query = params.toString();
  return apiRequest(`/api/timeline${query ? `?${query}` : ""}`);
}
