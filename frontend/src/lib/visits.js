import { API_URL } from "../services/api";
import { getToken } from "../services/session";

/**
 * Visitor tracker (Step 56). No cookies and no names: a random code kept on
 * this device, and the first place this browser came from (a share link
 * like /?from=whatsapp). Visits from signed-in members aren't counted.
 */
const CODE = "becoming.visitor";
const FROM = "becoming.from";

function stored(key, make) {
  try {
    let value = localStorage.getItem(key);
    if (!value && make) {
      value = make();
      if (value) localStorage.setItem(key, value);
    }
    return value;
  } catch {
    return null; // Private browsing: nothing is kept, nothing is counted.
  }
}

function newCode() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Remembers ?from= (or ?utm_source=) the first time this browser arrives.
 * A friend's invite link (/join/<username>) counts as "invite", and its page
 * counts as a visit. */
export function startVisits() {
  const params = new URLSearchParams(window.location.search);
  const invite = window.location.pathname.startsWith("/join/");
  const from = (params.get("from") || params.get("utm_source") || (invite ? "invite" : "")).trim().slice(0, 40);
  if (from) stored(FROM, () => from);
  if (invite) trackVisit("landing");
}

/** For sign-up: this browser's code and where it came from. */
export function visitorInfo() {
  return { visitor: stored(CODE), came_from: stored(FROM) };
}

/** landing, signup_open or signup_start. Once per tab; errors are ignored. */
export function trackVisit(event) {
  if (getToken()) return;
  try {
    if (sessionStorage.getItem(`becoming.seen.${event}`)) return;
    sessionStorage.setItem(`becoming.seen.${event}`, "1");
  } catch {
    // Counted again next time; harmless.
  }
  const visitor = stored(CODE, newCode);
  if (!visitor) return;
  fetch(`${API_URL}/api/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitor, event, source: stored(FROM) }),
    keepalive: true,
  }).catch(() => {});
}
