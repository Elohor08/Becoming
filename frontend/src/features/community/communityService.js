import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const name = (username) => encodeURIComponent(username);

// Feed and Explore
export const getFeed = (view = "relevant") => apiRequest(`/api/community/feed?view=${view}`);
export const getExplore = (category) => apiRequest(`/api/community/explore${category ? `?category=${category}` : ""}`);

// Posts
export const createPost = (post) => apiRequest("/api/posts", json("POST", post));
export const deletePost = (id) => apiRequest(`/api/posts/${id}`, { method: "DELETE" });
export const editPost = (id, body, link) => apiRequest(`/api/posts/${id}`, json("PATCH", { body, link: link || null }));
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

// Growth Circles
export function getCircles({ tab = "suggested", q, category, topic } = {}) {
  const query = new URLSearchParams({ tab });
  if (q) query.set("q", q);
  if (category) query.set("category", category);
  if (topic) query.set("topic", topic);
  return apiRequest(`/api/circles?${query}`);
}
export const getCircle = (id) => apiRequest(`/api/circles/${id}`);
export const createCircle = (circle) => apiRequest("/api/circles", json("POST", circle));
export const updateCircle = (id, circle) => apiRequest(`/api/circles/${id}`, json("PUT", circle));
export const deleteCircle = (id) => apiRequest(`/api/circles/${id}`, { method: "DELETE" });
export const joinCircle = (id, body = {}) => apiRequest(`/api/circles/${id}/join`, json("POST", body));
export const leaveCircle = (id) => apiRequest(`/api/circles/${id}/join`, { method: "DELETE" });
export const getCircleMembers = (id) => apiRequest(`/api/circles/${id}/members`);
export const getCirclePosts = (id, { tab = "discussions", sort = "newest" } = {}) => apiRequest(`/api/circles/${id}/posts?tab=${tab}&sort=${sort}`);
export const getCheckin = (id) => apiRequest(`/api/circles/${id}/checkin`);
export const getJoinRequests = (id) => apiRequest(`/api/circles/${id}/requests`);
export const decideJoinRequest = (id, requestId, decision) => apiRequest(`/api/circles/${id}/requests/${requestId}`, json("POST", { decision }));
export const getDiscussions = () => apiRequest("/api/community/discussions");

// One post and its replies
export const getPost = (id) => apiRequest(`/api/posts/${id}`);
export const getReplies = (postId) => apiRequest(`/api/posts/${postId}/comments`);
export const addReply = (postId, body, parentId) => apiRequest(`/api/posts/${postId}/comments`, json("POST", { body, parent_id: parentId || null }));
export const deleteReply = (id) => apiRequest(`/api/comments/${id}`, { method: "DELETE" });
export const editReply = (id, body) => apiRequest(`/api/comments/${id}`, json("PATCH", { body }));
export const setReplyEncouraged = (id, on) => apiRequest(`/api/comments/${id}/encourage`, { method: on ? "PUT" : "DELETE" });

// Circle events, for members (Step 28)
export const getCircleEvents = (id) => apiRequest(`/api/circles/${id}/events`);
export const registerForEvent = (id, eventId, answer = null) => apiRequest(`/api/circles/${id}/events/${eventId}/register`, json("POST", { answer }));
export const leaveEvent = (id, eventId) => apiRequest(`/api/circles/${id}/events/${eventId}/register`, { method: "DELETE" });
