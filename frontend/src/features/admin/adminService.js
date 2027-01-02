import { API_URL, ApiError, apiRequest } from "../../services/api";
import { getToken } from "../../services/session";

// The admin pass (after the emailed code) lives only in this browser tab's
// session, so closing the browser means a new code next time.
const PASS_KEY = "becoming_admin_pass";
export const CODE_NEEDED = "Enter the code we emailed you to open the admin tools.";
export const NOT_ADMIN = "You don't have access to the admin tools.";

export function getPass() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PASS_KEY) || "null");
    if (!saved || new Date(saved.expires_at) < new Date()) return null;
    return saved.pass;
  } catch {
    return null;
  }
}

export function setPass(pass, expiresAt) {
  sessionStorage.setItem(PASS_KEY, JSON.stringify({ pass, expires_at: expiresAt }));
}

export function clearPass() {
  sessionStorage.removeItem(PASS_KEY);
}

export const getAdminMe = () => apiRequest("/api/admin/me");
export const sendAdminCode = () => apiRequest("/api/admin/code", { method: "POST" });
export async function verifyAdminCode(code) {
  const result = await apiRequest("/api/admin/verify", { method: "POST", body: JSON.stringify({ code }) });
  setPass(result.pass, result.expires_at);
  return result;
}

/** Like apiRequest, with the admin pass. A missing or old pass clears it. */
export async function adminRequest(endpoint, options = {}) {
  try {
    return await apiRequest(endpoint, { ...options, headers: { ...(options.headers || {}), "X-Admin-Pass": getPass() || "" } });
  } catch (err) {
    if (err.status === 403 && err.message === CODE_NEEDED) clearPass();
    throw err;
  }
}

const query = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && q.set(k, v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

export const getOverview = (days = 30) => adminRequest(`/api/admin/overview${query({ days })}`);
export const getVisitors = (days = 30) => adminRequest(`/api/admin/visitors${query({ days })}`);
export const getMembers = (params) => adminRequest(`/api/admin/members${query(params)}`);
export const getMember = (id) => adminRequest(`/api/admin/members/${id}`);
export const getAudit = (params) => adminRequest(`/api/admin/audit${query(params)}`);

/** Downloads a CSV the server makes (it needs the sign-in headers). */
export async function downloadCsv(path, params, filename) {
  const response = await fetch(`${API_URL}${path}${query(params)}`, {
    headers: { Authorization: `Bearer ${getToken()}`, "X-Admin-Pass": getPass() || "" },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(typeof data.detail === "string" ? data.detail : "The export didn't work. Please try again.", response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const post = (path, body) => adminRequest(path, { method: "POST", body: JSON.stringify(body ?? {}) });

// Communities (Step 23)
export const getCommunities = () => adminRequest("/api/admin/communities");
export const suspendCommunity = (id, body) => post(`/api/admin/communities/${id}/suspend`, body);
export const restoreCommunity = (id) => post(`/api/admin/communities/${id}/restore`);
export const archiveCommunity = (id, reason) => post(`/api/admin/communities/${id}/archive`, { reason });
export const unarchiveCommunity = (id) => post(`/api/admin/communities/${id}/unarchive`);

// Roles, appointing and invitations
export const getRoles = () => adminRequest("/api/admin/roles");
export const changePlatformRole = (id, role) => adminRequest(`/api/admin/roles/${id}/platform`, { method: "PUT", body: JSON.stringify({ role }) });
export const revokeRole = (id, body) => post(`/api/admin/roles/${id}/revoke`, body);
export const findPeople = (q, id) => adminRequest(`/api/admin/appoint/people${query({ q, id })}`);
export const findCommunities = (q, id) => adminRequest(`/api/admin/appoint/communities${query({ q, id })}`);
export const createInvite = (body) => post("/api/admin/invites", body);
export const sendInvite = (id) => post(`/api/admin/invites/${id}/send`);
export const withdrawInvite = (id) => post(`/api/admin/invites/${id}/withdraw`);

// Reports and escalations
export const getReports = (status = "open") => adminRequest(`/api/admin/reports${query({ status })}`);
export const decideCase = (body) => post("/api/admin/reports/decide", body);
export const unsuspendMember = (id) => post(`/api/admin/members/${id}/unsuspend`);

// Engagement, campaigns and the communication centre (Step 24)
export const getEngagement = (params) => adminRequest(`/api/admin/engagement${query(params)}`);
export const getEngagementCount = () => adminRequest("/api/admin/engagement/count");
export const getGuideEmail = () => adminRequest("/api/admin/engagement/guide-email");
export const sendGuideEmail = () => post("/api/admin/engagement/guide-email", { confirm: true });
export const getAudience = (audience) => post("/api/admin/campaigns/audience", audience);
export const getSegments = () => adminRequest("/api/admin/comms/segments");
export const getComms = () => adminRequest("/api/admin/comms");
export const getHistory = (offset = 0) => adminRequest(`/api/admin/comms/history${query({ offset })}`);
export const getCampaign = (id) => adminRequest(`/api/admin/campaigns/${id}`);
export const createCampaign = (body) => post("/api/admin/campaigns", body);
export const updateCampaign = (id, body) => adminRequest(`/api/admin/campaigns/${id}`, { method: "PUT", body: JSON.stringify(body) });
export const cancelCampaign = (id) => post(`/api/admin/campaigns/${id}/cancel`);
export const duplicateCampaign = (id) => post(`/api/admin/campaigns/${id}/duplicate`);
export const previewMessage = (body) => post("/api/admin/campaigns/preview", body);
export const sendTest = (body) => post("/api/admin/campaigns/test", body);
export const draftWithAI = (body) => post("/api/admin/campaigns/draft-ai", body);
export const getResults = (id) => adminRequest(`/api/admin/campaigns/${id}/results`);
export const getTemplates = () => adminRequest("/api/admin/templates");
export const saveTemplate = (body) => post("/api/admin/templates", body);
export const deleteTemplate = (id) => adminRequest(`/api/admin/templates/${id}`, { method: "DELETE" });
export const messageMember = (id, body) => post(`/api/admin/members/${id}/message`, { body });

// Automations, engagement rules and message limits (Step 25)
const put = (path, body) => adminRequest(path, { method: "PUT", body: JSON.stringify(body ?? {}) });
export const getAutomations = () => adminRequest("/api/admin/automations");
export const getAutomation = (key) => adminRequest(`/api/admin/automations/${key}`);
export const getAutomationOptions = () => adminRequest("/api/admin/automations/options");
export const switchAutomation = (key, on) => put(`/api/admin/automations/${key}/on`, { on });
export const updateAutomation = (key, body) => put(`/api/admin/automations/${key}`, body);
export const createAutomation = (body) => post("/api/admin/automations", body);
export const deleteAutomation = (key) => adminRequest(`/api/admin/automations/${key}`, { method: "DELETE" });
export const testAutomation = (key, body) => post(`/api/admin/automations/${key}/test`, body);
export const saveRules = (rules) => put("/api/admin/engagement-rules", rules);
export const saveLimits = (limits) => put("/api/admin/message-limits", limits);
export const saveAsAutomation = (campaignId) => post(`/api/admin/campaigns/${campaignId}/automation`);

// Analytics and AI insights (Step 26)
export const getAnalytics = (params) => adminRequest(`/api/admin/analytics${query(params)}`);
export const getInsights = () => adminRequest("/api/admin/insights");
export const refreshInsights = () => post("/api/admin/insights/refresh");
export const dismissInsight = (id) => post(`/api/admin/insights/${id}/dismiss`);
export const saveGuideLetter = (letter) => put("/api/admin/engagement/guide-email/letter", letter);
export const resetGuideLetter = () => adminRequest("/api/admin/engagement/guide-email/letter", { method: "DELETE" });
export const previewGuideLetter = (letter) => post("/api/admin/engagement/guide-email/preview", letter);
