import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const name = (username) => encodeURIComponent(username);

// Feed and Explore
export const getFeed = (view = "relevant") => apiRequest(`/api/community/feed?view=${view}`);
export const getExplore = (category) => apiRequest(`/api/community/explore${category ? `?category=${category}` : ""}`);

// Posts
export const createPost = (post) => apiRequest("/api/posts", json("POST", post));
export const deletePost = (id) => apiRequest(`/api/posts/${id}`, { method: "DELETE" });
export const setEncouraged = (id, on) => apiRequest(`/api/posts/${id}/encourage`, { method: on ? "PUT" : "DELETE" });
export const setSaved = (id, on) => apiRequest(`/api/posts/${id}/save`, { method: on ? "PUT" : "DELETE" });
export const getSavedPosts = () => apiRequest("/api/posts/saved");

// People
export function searchPeople({ q, interest, topic } = {}) {
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (interest) query.set("interest", interest);
  if (topic) query.set("topic", topic);
  return apiRequest(`/api/people?${query}`);
}
export const suggestedPeople = () => apiRequest("/api/people/suggested");
export const setFollowing = (username, on) => apiRequest(`/api/people/${name(username)}/follow`, { method: on ? "POST" : "DELETE" });
export const getFollowers = (username) => apiRequest(`/api/people/${name(username)}/followers`);
export const getFollowing = (username) => apiRequest(`/api/people/${name(username)}/following`);
