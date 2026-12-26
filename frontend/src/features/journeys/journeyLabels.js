import { longDate, nearDate, numberWord, shortDate, localToday } from "../../lib/dates";

/** Journey status pill colours (JourneysList.html). */
export const STATUS_STYLE = {
  active: { label: "Active", classes: "bg-[#FCE4DA] text-coral" },
  completed: { label: "Completed", classes: "bg-[#E3F0E6] text-[#2E5E4E]" },
  not_started: { label: "Not started", classes: "bg-[#F3E7DB] text-ink-3" },
  paused: { label: "Paused", classes: "bg-[#F3E7DB] text-ink-3" },
  archived: { label: "Archived", classes: "bg-[#F3E7DB] text-ink-3" },
};

/** Progress counts → stops for the landscape, without titles. */
export function countStops(reached, total) {
  return Array.from({ length: total }, (_, index) => ({ title: "", done: index < reached }));
}

/** The badge on a journey's landscape: "Stop 5 of 7", "At the trailhead"… */
export function stopBadge(journey) {
  if (journey.status === "completed") return "Reached the summit";
  if (!journey.stops_total) return journey.status === "not_started" ? "At the trailhead" : "No stops yet";
  if (journey.stops_reached === 0 && journey.status === "not_started") return "At the trailhead";
  if (!journey.current_stop) return "Every stop reached";
  return `Stop ${journey.current_stop} of ${journey.stops_total}`;
}

/** The small line at the bottom right of a journey card. */
export function cardDetail(journey) {
  if (journey.status === "completed") return journey.completed_on ? `Finished ${shortDate(journey.completed_on)}` : "Finished";
  if (journey.status === "not_started" && journey.start_date && journey.start_date > localToday()) {
    return `Starts ${longDate(journey.start_date)}`;
  }
  if (journey.next_stop) {
    const due = journey.next_stop.due_date ? ` · ${nearDate(journey.next_stop.due_date)}` : "";
    return `Next: ${journey.next_stop.title}${due}`;
  }
  return "";
}

export function visionLine(journey) {
  return journey.aspiration ? `From your vision: ${journey.aspiration}` : "Not linked to a vision";
}

function phrase(count, one, many) {
  const word = numberWord(count).toLowerCase();
  return count === 1 ? `${word} ${one}` : `${word} ${many}`;
}

function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Three paths underway, one waiting at the trailhead, and one summit already reached." */
export function journeysSummary(journeys) {
  const underway = journeys.filter((j) => j.status === "active").length;
  const waiting = journeys.filter((j) => j.status === "not_started").length;
  const done = journeys.filter((j) => j.status === "completed").length;
  const parts = [];
  if (underway) parts.push(`${phrase(underway, "path", "paths")} underway`);
  if (waiting) parts.push(`${phrase(waiting, "waiting", "waiting")} at the trailhead`);
  if (done) parts.push(`${phrase(done, "summit", "summits")} already reached`);
  if (parts.length === 0) {
    return journeys.length ? "Your journeys are resting for now." : "Every journey starts with one step. Start yours.";
  }
  const sentence = parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}` : parts[0];
  return `${capitalise(sentence)}.`;
}

/** Phone version: "3 underway · 1 summit reached". */
export function journeysShortSummary(journeys) {
  const underway = journeys.filter((j) => j.status === "active").length;
  const done = journeys.filter((j) => j.status === "completed").length;
  const parts = [];
  if (underway) parts.push(`${underway} underway`);
  if (done) parts.push(`${done} ${done === 1 ? "summit" : "summits"} reached`);
  return parts.join(" · ") || (journeys.length ? `${journeys.length} ${journeys.length === 1 ? "journey" : "journeys"}` : "Start your first one");
}

/**
 * Short journey name for chips next to tasks and entries:
 * "Become a Frontend Developer" → "Frontend Developer",
 * "Build Financial Discipline" → "Financial Discipline".
 */
export function shortJourney(title = "") {
  const short = title.replace(/^(become|build|improve|grow|learn|get|start|develop)\s+((an?|the|my)\s+)?/i, "");
  return short || title;
}
