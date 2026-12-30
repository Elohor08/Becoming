import { useEffect, useRef, useSyncExternalStore } from "react";
import { API_URL } from "../services/api";
import { getToken } from "../services/session";

/**
 * Live chat (Step 46): one WebSocket to the server (routers/live.py) while
 * Becoming is open. It only carries signals: "message" / "read" in a chat,
 * "typing", and who is online. Screens refetch through the normal API when a
 * signal comes, and still check now and then on their own, so a dropped
 * connection (the free server restarts sometimes) never loses anything.
 *
 * Every listener also gets { type: "ready" } after each (re)connect, which is
 * the moment to catch up on anything missed.
 */

const PING_EVERY = 25_000;
const HIDDEN_CLOSE = 60_000; // A tab in the background stops showing you online.
const TYPING_EVERY = 2_000;

const listeners = new Set();
const watchers = new Set();
let users = 0;
let socket = null;
let connected = false;
let online = new Set();
let attempts = 0;
let retryTimer = null;
let pingTimer = null;
let hiddenTimer = null;
let stopped = false; // Signed out or not allowed: wait for a fresh start.
const lastTyping = new Map();

const changed = () => watchers.forEach((fn) => fn());

function liveUrl() {
  return `${API_URL.replace(/^http/, "ws")}/api/live`;
}

function connect() {
  clearTimeout(retryTimer);
  if (socket || !users || stopped || !getToken() || typeof WebSocket === "undefined") return;
  if (document.visibilityState === "hidden") return;
  let ws;
  try {
    ws = new WebSocket(liveUrl());
  } catch {
    return;
  }
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ token: getToken() }));
  ws.onmessage = (message) => {
    if (socket !== ws) return; // An old connection we've already let go of.
    let event;
    try {
      event = JSON.parse(message.data);
    } catch {
      return;
    }
    if (event.type === "pong") return;
    if (event.type === "ready") {
      connected = true;
      attempts = 0;
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ type: "ping" }), PING_EVERY);
      changed();
    } else if (event.type === "online") {
      online = new Set(event.ids);
      changed();
    } else if (event.type === "presence") {
      online = new Set(online);
      if (event.online) online.add(event.id);
      else online.delete(event.id);
      changed();
    }
    listeners.forEach((fn) => fn(event));
  };
  ws.onclose = (closed) => {
    if (socket !== ws) return; // Already replaced: leave the new one alone.
    socket = null;
    clearInterval(pingTimer);
    const was = connected || online.size;
    connected = false;
    online = new Set();
    if (was) changed();
    // 4401/4403: signed out or not allowed. 4000: too many open tabs (this
    // was the oldest). 1000: we closed it ourselves.
    if ([4401, 4403, 4000].includes(closed.code)) stopped = true;
    if (stopped || closed.code === 1000 || !users) return;
    const wait = Math.min(30_000, 1000 * 2 ** attempts) + Math.random() * 1000;
    attempts += 1;
    retryTimer = setTimeout(connect, wait);
  };
}

function disconnect() {
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  if (socket) {
    const ws = socket;
    socket = null;
    ws.close(1000);
  }
  if (connected || online.size) {
    connected = false;
    online = new Set();
    changed();
  }
}

function send(event) {
  if (socket && connected && socket.readyState === 1) socket.send(JSON.stringify(event));
}

function onVisibility() {
  clearTimeout(hiddenTimer);
  if (document.visibilityState === "hidden") {
    hiddenTimer = setTimeout(disconnect, HIDDEN_CLOSE);
  } else if (!socket) {
    attempts = 0;
    connect();
  }
}

function onNetwork() {
  attempts = 0;
  connect();
}

/** Opens the connection (signed-in screens). Returns a function that closes it. */
export function startLive() {
  users += 1;
  if (users === 1) {
    stopped = false;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onNetwork);
  }
  connect();
  return () => {
    users -= 1;
    if (users > 0) return;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", onNetwork);
    clearTimeout(hiddenTimer);
    disconnect();
  };
}

/** Calls `handler(event)` for every live event while mounted. */
export function useLive(handler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const fn = (event) => latest.current(event);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
}

function subscribe(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

/** True while this person has Becoming open and shares that with you. */
export function useOnline(personId) {
  return useSyncExternalStore(subscribe, () => Boolean(personId) && online.has(personId));
}

/** True while the live connection is up (screens can check less often). */
export function useLiveConnected() {
  return useSyncExternalStore(subscribe, () => connected);
}

/** Tells the other person you're typing (at most every 2 seconds). */
export function sendTyping(conversationId) {
  const now = Date.now();
  if (now - (lastTyping.get(conversationId) || 0) < TYPING_EVERY) return;
  lastTyping.set(conversationId, now);
  send({ type: "typing", conversation_id: conversationId });
}
