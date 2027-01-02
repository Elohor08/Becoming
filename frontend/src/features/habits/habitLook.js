import { CATEGORIES } from "../../lib/categories";
import { localToday, parseDay } from "../../lib/dates";

/** Week band colours on the Habits page (HabitsOverview.html), in order within a month. */
export const WEEK_COLOURS = [
  { bg: "#FBE3D3", fg: "#8A2F0A" },
  { bg: "#FDF0D5", fg: "#6E4210" },
  { bg: "#E3F0E6", fg: "#2E5E4E" },
  { bg: "#DCEAF7", fg: "#24396F" },
  { bg: "#F3E2EE", fg: "#6B2A55" },
  { bg: "#FBE3D3", fg: "#8A2F0A" },
];

export const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function categoryColour(key) {
  return CATEGORIES.find((c) => c.key === key)?.color ?? "#E8553A";
}

export function monthName(month) {
  const [year, number] = month.split("-").map(Number);
  return { name: MONTHS[number - 1], year, label: `${MONTHS[number - 1]} ${year}` };
}

export function currentMonth() {
  return localToday().slice(0, 7);
}

export function shiftMonth(month, by) {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(year, number - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function iso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function monthRange(month) {
  const [year, number] = month.split("-").map(Number);
  return { start: `${month}-01`, end: iso(new Date(year, number, 0)) };
}

/** Monday of the week containing `day` ("YYYY-MM-DD"). */
export function mondayOf(day) {
  const date = parseDay(day);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return iso(date);
}

/** Days of a grid response grouped by ISO week, in order: [{ week, monday, days: [indexes] }]. */
export function weeksOf(days) {
  const weeks = [];
  days.forEach((day, index) => {
    const last = weeks[weeks.length - 1];
    if (last && last.week === day.week) last.indexes.push(index);
    else weeks.push({ week: day.week, monday: mondayOf(day.date), indexes: [index] });
  });
  return weeks.map((week, position) => ({ ...week, colour: WEEK_COLOURS[position % WEEK_COLOURS.length] }));
}

/** Ticks can be changed for the last 7 days, never ahead of today. */
/** 1st, 2nd, 3rd, 4th … 31st (monthly habits, Step 59). */
export function ordinal(n) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th";
  return `${n}${suffix}`;
}

export function canTick(day, today) {
  if (day > today) return false;
  return (parseDay(today) - parseDay(day)) / 86400000 <= 7;
}

export function percent(part, whole) {
  return whole ? Math.round((100 * part) / whole) : 0;
}

/** Progress ring (conic gradient), like the designs. */
export function ringStyle(value, colour = "#E8553A") {
  return { background: `conic-gradient(${colour} 0 ${value}%, #F3E7DB ${value}% 100%)` };
}
