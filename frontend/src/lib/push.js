/**
 * Push notifications on this device (Step 33). The browser asks "Allow
 * notifications?" the first time; the subscription it gives us goes to the
 * server, which sends through it (backend services/push.py).
 */
import { apiRequest } from "../services/api";
import { isInstalled, isIOS } from "./install";

const json = (method, body) => ({ method, body: JSON.stringify(body) });

function keyBytes(base64) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function deviceName() {
  const ua = navigator.userAgent;
  const os = /iphone|ipad/i.test(ua) ? "iPhone" : /android/i.test(ua) ? "Android" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "Computer";
  const browser = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

/**
 * Where this device stands:
 * "unsupported" | "ios-install" (iPhone: add to home screen first) |
 * "blocked" | "off" | "on".
 */
export async function pushState() {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIOS() && !isInstalled() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Asks permission and subscribes. Resolves to the new state. */
export async function turnOnPush() {
  const { key } = await apiRequest("/api/push/key");
  if (!key) throw new Error("Push notifications aren't set up yet.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const { endpoint, keys } = sub.toJSON();
  await apiRequest("/api/push/devices", json("POST", { endpoint, keys, device: deviceName() }));
  return "on";
}

export async function turnOffPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return "off";
  await apiRequest("/api/push/devices/remove", json("POST", { endpoint: sub.endpoint })).catch(() => {});
  await sub.unsubscribe();
  return "off";
}

export const getPushDevices = () => apiRequest("/api/push/devices");
export const sendTestPush = () => apiRequest("/api/push/test", { method: "POST" });
