/** Today's date in the browser's time zone, as "YYYY-MM-DD". */
export function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** "Good morning" / "Good afternoon" / "Good evening", from the local clock. */
export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** Small numbers as words ("Two"), bigger ones as digits. */
export function numberWord(value) {
  return WORDS[value] ?? String(value);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2027-06" → "June 2027". */
export function monthLabel(value) {
  if (!value) return "";
  const [year, month] = value.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2026-12-20" → a local Date at midnight (no time zone surprises). */
export function parseDay(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Whole days from today to `value` (negative when past). */
export function daysFrom(value, today = localToday()) {
  return Math.round((parseDay(value) - parseDay(today)) / 86400000);
}

/** "2026-12-20" → "20 Dec". */
export function shortDate(value) {
  if (!value) return "";
  const date = parseDay(value);
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}

/** "2026-12-20" → "20 Dec 2026". */
export function longDate(value) {
  if (!value) return "";
  const date = parseDay(value);
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "2026-12-20" → "Sun 20 Dec". */
export function dayDate(value) {
  if (!value) return "";
  return `${SHORT_DAYS[parseDay(value).getDay()]} ${shortDate(value)}`;
}

/** Friendly due label: "today", "tomorrow", "Friday" (this week), "20 Dec", or "March" far out. */
export function dueLabel(value) {
  if (!value) return "";
  const days = daysFrom(value);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1 && days < 7) return LONG_DAYS[parseDay(value).getDay()];
  if (days > 60) return MONTHS[parseDay(value).getMonth()];
  return shortDate(value);
}

/** Short weekday for close dates ("Fri"), otherwise "20 Dec". */
export function nearDate(value) {
  if (!value) return "";
  const days = daysFrom(value);
  if (days >= 0 && days < 7) return SHORT_DAYS[parseDay(value).getDay()];
  return shortDate(value);
}

/** "about 6 months" / "about 3 weeks" / "a few days" until `value`. */
export function timeUntil(value) {
  const days = daysFrom(value);
  if (days <= 0) return null;
  if (days < 7) return "a few days";
  if (days < 45) return `about ${Math.round(days / 7)} ${Math.round(days / 7) === 1 ? "week" : "weeks"}`;
  const months = Math.round(days / 30.4);
  if (months < 18) return `about ${months} months`;
  return `about ${Math.round(days / 365)} years`;
}

/** A timestamp from the server → "just now", "3 days ago", "2 weeks ago", "Nov 2026". */
export function updatedAgo(timestamp, now = new Date()) {
  if (!timestamp) return "";
  const then = new Date(timestamp);
  const days = Math.floor((now - then) / 86400000);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 28) return `${Math.round(days / 7)} week${Math.round(days / 7) === 1 ? "" : "s"} ago`;
  return `${SHORT_MONTHS[then.getMonth()]} ${then.getFullYear()}`;
}
