/**
 * Installing Becoming as an app (design/screens/14 InstallPrompt*).
 * The prompt shows only after a habit tick in this browser, never on a first
 * visit, and "Not now" hides it for 30 days.
 */
const TICKED = "becoming_ticked";
const SNOOZE = "becoming_install_snooze";
const SNOOZE_DAYS = 30;

let deferred = null; // Chrome and Edge's install offer, kept for our own button
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

export function startInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    tell();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
}

export function onInstallChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function store(get, key, value) {
  try {
    return get ? localStorage.getItem(key) : localStorage.setItem(key, value);
  } catch {
    return null;
  }
}

/** Called after a habit is ticked; passes the result through. */
export function markTicked(result) {
  if (!store(true, TICKED)) {
    store(false, TICKED, "1");
    tell();
  }
  return result;
}

export const isInstalled = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** "chrome" (we can show the browser's install), "ios" (show the steps) or null. */
export function installKind() {
  if (isInstalled() || !store(true, TICKED)) return null;
  const until = Number(store(true, SNOOZE) || 0);
  if (until > Date.now()) return null;
  if (deferred) return "chrome";
  if (isIOS()) return "ios";
  return null;
}

export function snoozeInstall() {
  store(false, SNOOZE, String(Date.now() + SNOOZE_DAYS * 86400000));
  tell();
}

/** Opens the browser's own install question. Resolves true if installed. */
export async function runInstall() {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome !== "accepted") snoozeInstall();
  tell();
  return outcome === "accepted";
}
