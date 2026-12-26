import { apiRequest } from "../../services/api";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const listIdentities = () => apiRequest("/api/identities");
export const createIdentity = (identity) => apiRequest("/api/identities", json("POST", identity));
export const updateIdentity = (id, identity) => apiRequest(`/api/identities/${id}`, json("PUT", identity));
export const makePrimary = (id) => apiRequest(`/api/identities/${id}/primary`, { method: "POST" });
export const deleteIdentity = (id) => apiRequest(`/api/identities/${id}`, { method: "DELETE" });
