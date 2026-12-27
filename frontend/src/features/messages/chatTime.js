const TIME = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short" });
const LONG_DAY = new Intl.DateTimeFormat("en", { weekday: "long" });
const DATE = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });

function dayDiff(date, now = new Date()) {
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((b - a) / 86400000);
}

/** For the conversation list: "9:41", "Yesterday", "Mon", "12 Dec". */
export function listTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const days = dayDiff(date);
  if (days <= 0) return TIME.format(date);
  if (days === 1) return "Yesterday";
  if (days < 7) return WEEKDAY.format(date);
  return DATE.format(date);
}

/** The day chip between messages: "Today", "Yesterday", "Sunday", "12 Dec". */
export function dayLabel(value) {
  const date = new Date(value);
  const days = dayDiff(date);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return LONG_DAY.format(date);
  return DATE.format(date);
}

export const timeOf = (value) => TIME.format(new Date(value));

export const sameDay = (a, b) => dayDiff(new Date(a), new Date(b)) === 0;
