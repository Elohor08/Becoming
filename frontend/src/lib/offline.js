import { ApiError, apiRequest } from "../services/api";

/**
 * Ticking off habits and tasks without a connection (Step 35).
 *
 * A tick that can't reach the server is kept on this device with its day,
 * and sent when the connection comes back ("online", app start, or the next
 * page load). Ticking and unticking the same thing cancels out. A tick the
 * server refuses (habit deleted, more than 7 days old) is dropped, and the
 * member is told once. Today keeps a copy of its last answer so it can open
 * offline. Signing out clears both (services/session.clearToken).
 */

const QUEUE = "becoming_offline_ticks";
const TODAY = "becoming_offline_today";
export const SYNCED_EVENT = "becoming:offline-synced";
export const QUEUE_EVENT = "becoming:offline-queue";

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the tick just isn't kept.
  }
}

/** True when the request never reached the server (no connection). */
export function isOffline(err) {
  return !(err instanceof ApiError) || (typeof navigator !== "undefined" && navigator.onLine === false);
}

export function pendingTicks() {
  return read(QUEUE, []);
}

const keyOf = (item) => (item.kind === "task" ? `task:${item.id}` : `habit:${item.id}:${item.date}`);

/**
 * Keeps a change to send later. `was` is what the server last knew, so
 * changing your mind back removes the change instead of sending two.
 */
export function queueTick({ kind, id, date, done, was }) {
  const item = { kind, id, date, done };
  const queue = pendingTicks();
  const key = keyOf(item);
  const existing = queue.find((q) => keyOf(q) === key);
  const base = existing ? existing.was : was;
  const rest = queue.filter((q) => keyOf(q) !== key);
  write(QUEUE, done === base ? rest : [...rest, { ...item, was: base }]);
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

/** Puts waiting changes on top of a (saved or fresh) Today answer. */
export function withPending(today) {
  if (!today) return today;
  const queue = pendingTicks();
  if (!queue.length) return today;
  return {
    ...today,
    steps: today.steps.map((step) => {
      const change = queue.find(
        (q) => q.kind === step.kind && q.id === step.id && (q.kind === "task" || q.date === today.date),
      );
      return change ? { ...step, done: change.done } : step;
    }),
  };
}

/** Saved online just now: nothing about this one is waiting any more. */
export function settledTick({ kind, id, date }) {
  const key = keyOf({ kind, id, date });
  const queue = pendingTicks();
  if (queue.some((q) => keyOf(q) === key)) write(QUEUE, queue.filter((q) => keyOf(q) !== key));
}

export function saveToday(userId, data) {
  write(TODAY, { userId, at: new Date().toISOString(), data });
}

/** The last Today this account saw on this device, or null. */
export function savedToday(userId) {
  const saved = read(TODAY, null);
  return saved && saved.userId === userId ? saved : null;
}

export function forgetOfflineData() {
  localStorage.removeItem(QUEUE);
  localStorage.removeItem(TODAY);
}

function send(item) {
  if (item.kind === "task") {
    return apiRequest(`/api/tasks/${item.id}/done`, { method: "PATCH", body: JSON.stringify({ done: item.done }) });
  }
  return item.done
    ? apiRequest(`/api/habits/${item.id}/log`, { method: "POST", body: JSON.stringify({ date: item.date }) })
    : apiRequest(`/api/habits/${item.id}/log/${item.date}`, { method: "DELETE" });
}

let running = null;

/** Sends what's waiting. Stops at the first sign the connection is still down. */
export function syncTicks() {
  if (running) return running;
  running = (async () => {
    let synced = 0;
    let failed = 0;
    for (const item of pendingTicks()) {
      try {
        await send(item);
        synced += 1;
      } catch (err) {
        if (isOffline(err) || err.status === 401 || err.status >= 500) break;
        failed += 1; // The server won't take it; don't try again.
      }
      // A newer change made meanwhile stays waiting.
      write(QUEUE, pendingTicks().filter((q) => !(keyOf(q) === keyOf(item) && q.done === item.done)));
    }
    if (synced || failed) {
      window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: { synced, failed } }));
      window.dispatchEvent(new Event(QUEUE_EVENT));
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Called once from main.jsx. */
export function startOfflineSync() {
  window.addEventListener("online", () => syncTicks());
  if (navigator.onLine !== false && pendingTicks().length) syncTicks();
}
