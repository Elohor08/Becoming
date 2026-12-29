// Where the sign-in token lives.
// "Keep me signed in" ticked: localStorage (survives closing the browser).
// Not ticked: sessionStorage (cleared when the browser session ends).
const TOKEN_KEY = "becoming_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token, { remember = true } = {}) {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  // Offline ticks and the saved Today belong to whoever was signed in (lib/offline.js).
  localStorage.removeItem("becoming_offline_ticks");
  localStorage.removeItem("becoming_offline_today");
  localStorage.removeItem("becoming_offline_me");
}
