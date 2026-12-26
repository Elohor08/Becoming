/**
 * Journal entries are saved as plain text with a few marks (never as HTML):
 *   **bold**   *italic*   "## " heading   "- " list item   "> " quote
 * One line is one paragraph. These helpers turn that text into editor HTML and
 * back. Everything typed is escaped, so an entry can never run code.
 */

export const PROMPTS = [
  "What did I do today towards becoming the person I want to be?",
  "What challenged me today?",
  "What progress have I made this week?",
  "What am I proud of?",
  "What did I learn today?",
  "What would I tell myself a month ago?",
  "What got in my way, and what will I try next time?",
  "Who helped me lately, and how?",
  "What do I want tomorrow to feel like?",
  "What small win am I not giving myself credit for?",
];

/** The same prompt all evening, a different one tomorrow. */
export function promptIndexFor(day) {
  const [y, m, d] = day.split("-").map(Number);
  const start = Date.UTC(y, 0, 1);
  return Math.floor((Date.UTC(y, m - 1, d) - start) / 86400000) % PROMPTS.length;
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inlineHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\*(.+?)\*/g, "<i>$1</i>");
}

/** Saved text → HTML for the editor. */
export function toHtml(body) {
  const lines = (body || "").split("\n").filter((line) => line.trim() !== "");
  if (!lines.length) return "<p><br></p>";
  const out = [];
  let list = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const line of lines) {
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (line.startsWith("## ")) out.push(`<h2>${inlineHtml(line.slice(3))}</h2>`);
    else if (line.startsWith("> ")) out.push(`<blockquote>${inlineHtml(line.slice(2))}</blockquote>`);
    else out.push(`<p>${inlineHtml(line)}</p>`);
  }
  flush();
  return out.join("");
}

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "LI"]);

function isBold(el) {
  const weight = el.style?.fontWeight;
  return el.tagName === "B" || el.tagName === "STRONG" || weight === "bold" || Number(weight) >= 600;
}

function isItalic(el) {
  return el.tagName === "I" || el.tagName === "EM" || el.style?.fontStyle === "italic";
}

/** Inline content as marked-up text; a <br> becomes a line break. */
function inlineText(node) {
  if (node.nodeType === 3) return node.textContent.replace(/\u00a0/g, " ");
  if (node.nodeType !== 1) return "";
  if (node.tagName === "BR") return "\n";
  let inner = "";
  node.childNodes.forEach((child) => {
    inner += inlineText(child);
  });
  if (!inner.trim()) return inner;
  // Keep spaces outside the marks so "**word **" never happens.
  const wrap = (mark) => {
    const lead = inner.match(/^\s*/)[0];
    const tail = inner.match(/\s*$/)[0];
    return `${lead}${mark}${inner.trim()}${mark}${tail}`;
  };
  if (isBold(node)) inner = wrap("**");
  if (isItalic(node)) inner = wrap("*");
  return inner;
}

/** Editor HTML (a DOM element) → saved text. */
export function toMarkdown(root) {
  const lines = [];
  const push = (text, prefix = "") => {
    text.split("\n").forEach((part) => {
      const clean = part.replace(/[ \t]+/g, " ").trim();
      if (clean) lines.push(prefix + clean);
    });
  };
  const walk = (parent, prefix = "") => {
    let buffer = "";
    const flush = () => {
      push(buffer, prefix);
      buffer = "";
    };
    parent.childNodes.forEach((node) => {
      if (node.nodeType === 1 && BLOCKS.has(node.tagName)) {
        flush();
        const tag = node.tagName;
        if (tag === "UL" || tag === "OL") {
          node.childNodes.forEach((li) => push(inlineText(li), "- "));
        } else if (tag === "LI") {
          push(inlineText(node), "- ");
        } else if (/^H[1-4]$/.test(tag)) {
          push(inlineText(node), "## ");
        } else if (tag === "BLOCKQUOTE") {
          walk(node, "> ");
        } else if ([...node.childNodes].some((child) => child.nodeType === 1 && BLOCKS.has(child.tagName))) {
          walk(node, prefix);
        } else {
          push(inlineText(node), prefix);
        }
      } else {
        buffer += inlineText(node);
      }
    });
    flush();
  };
  walk(root);
  return lines.join("\n");
}

/** "2026-12-14" → "Monday, 14 December 2026". */
export function fullDate(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function savedTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

