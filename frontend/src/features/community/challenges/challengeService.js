import { apiRequest } from "../../../services/api";
import { CATEGORIES } from "../../../lib/categories";

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const base = "/api/challenges";

export const getChallenges = (tab = "discover") => apiRequest(`${base}?tab=${tab}`);
export const getChallenge = (id) => apiRequest(`${base}/${id}`);
export const createChallenge = (body) => apiRequest(base, json("POST", body));
export const deleteChallenge = (id) => apiRequest(`${base}/${id}`, { method: "DELETE" });
export const joinChallenge = (id) => apiRequest(`${base}/${id}/join`, { method: "POST" });
export const leaveChallenge = (id) => apiRequest(`${base}/${id}/leave`, { method: "POST" });
export const setChallengeReminders = (id, on) => apiRequest(`${base}/${id}/reminders`, json("PUT", { on }));
export const checkInChallenge = (id, body) => apiRequest(`${base}/${id}/checkins`, json("POST", body));

/** The coloured tile behind "30 days", by category (ChallengesList.html). */
const TILES = {
  creativity: "bg-[#F6E7C8]",
  finance: "bg-[#EADCC6]",
  personal: "bg-[#DDEEE5]",
  health: "bg-[#F9E6DF]",
  education: "bg-[#E5ECFA]",
  career: "bg-[#E5ECFA]",
  spiritual: "bg-[#ECE6F7]",
  relationships: "bg-[#F6E3EC]",
  lifestyle: "bg-[#E1EEF6]",
  leadership: "bg-[#DDEEE5]",
};
export const tileOf = (category) => TILES[category] ?? "bg-sand";
export const dotOf = (category) => CATEGORIES.find((c) => c.key === category)?.color ?? "#8A8F9C";

const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric" });
const WEEKDAY_DATE = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const LONG_MONTH = new Intl.DateTimeFormat("en-GB", { month: "long" });

export const asDate = (value) => new Date(`${value}T00:00:00`);

/** "1–30 Dec", or "28 Dec – 26 Jan" across months. */
export function range(start, end, long = false) {
  const a = asDate(start);
  const b = asDate(end);
  if (a.getMonth() === b.getMonth()) {
    return long ? `${DAY.format(a)}–${DAY.format(b)} ${LONG_MONTH.format(b)}` : `${DAY.format(a)}–${DAY_MONTH.format(b)}`;
  }
  return `${DAY_MONTH.format(a)} – ${DAY_MONTH.format(b)}`;
}
export const startsOn = (start) => WEEKDAY_DATE.format(asDate(start));
export const shortDate = (value) => DAY_MONTH.format(asDate(value));

/** The small grey line under a challenge's category. */
export function metaLine(c) {
  const people = c.participants === 1 ? "1 taking part" : `${c.participants.toLocaleString()} taking part`;
  const me = c.me;
  if (me?.status === "ended") return `Ended ${shortDate(me.end)} · You did ${me.done} of ${c.days}`;
  if (me?.status === "active") return `${range(me.start, me.end)} · ${people}`;
  if (me?.status === "upcoming") return `Starts ${startsOn(me.start)} · ${people}`;
  if (c.self_paced) return `Start any day · ${c.participants.toLocaleString()} joined`;
  if (c.status === "upcoming") return `Starts ${startsOn(c.start)} · ${c.participants.toLocaleString()} joined`;
  return `${range(c.start, c.end)} · ${people}`;
}
