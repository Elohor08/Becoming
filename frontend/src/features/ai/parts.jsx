import { Fragment } from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, Check, Flag, Plus, Repeat, Route, Trash2, Users } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button } from "../../components/ui";
import { KIND_LABELS, when } from "./aiService";

export const CARD = "rounded-card bg-white shadow-[0_10px_30px_rgba(20,33,61,.06)]";

export function AIMark({ size = "md" }) {
  const box = size === "lg" ? "h-14 w-14" : size === "sm" ? "h-8 w-8" : "h-10 w-10";
  const icon = size === "lg" ? 22 : size === "sm" ? 14 : 16;
  return (
    <span className={`flex flex-none items-center justify-center rounded-full bg-ai-tint text-ai ${box}`}>
      <CompanionIcon size={icon} strokeWidth={2} />
    </span>
  );
}

export function AIBadge({ children = "AI-generated" }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-ai-tint px-1.5 py-0.5 text-[11px] font-semibold text-ai">
      <CompanionIcon size={11} strokeWidth={2.2} />
      {children}
    </span>
  );
}

export function UsageBox({ usage }) {
  if (!usage) return null;
  const share = usage.limit ? Math.min(100, (usage.left / usage.limit) * 100) : 0;
  return (
    <div className="rounded-[14px] bg-sand px-3 py-3">
      <p className="m-0 text-xs text-ink-2">
        {usage.left} of {usage.limit} messages left today
      </p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="h-full rounded-full bg-ai" style={{ width: `${share}%` }} />
      </div>
      <Link to="/companion/settings" className="mt-2 inline-block text-xs text-coral no-underline hover:underline">
        Usage and settings
      </Link>
    </div>
  );
}

/* ---------- the AI's answer text: paragraphs, "- " lists and **bold** only ---------- */

function inline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={index} className="font-semibold text-navy">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={index}>{part.replace(/\*\*/g, "")}</Fragment>
    )
  );
}

export function RichText({ text, className = "" }) {
  const blocks = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (!line) {
      blocks.push({ type: "gap" });
    } else if (bullet) {
      const ordered = /^\d/.test(line);
      if (last?.type === "list" && last.ordered === ordered) last.items.push(bullet[1]);
      else blocks.push({ type: "list", ordered, items: [bullet[1]] });
    } else if (last?.type === "p") {
      last.lines.push(line.replace(/^#+\s*/, ""));
    } else {
      blocks.push({ type: "p", lines: [line.replace(/^#+\s*/, "")] });
    }
  }
  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      {blocks
        .filter((block) => block.type !== "gap")
        .map((block, index) => {
          if (block.type === "list") {
            const Tag = block.ordered ? "ol" : "ul";
            return (
              <Tag key={index} className={`m-0 flex flex-col gap-1 pl-5 ${block.ordered ? "list-decimal" : "list-disc"}`}>
                {block.items.map((item, i) => (
                  <li key={i}>{inline(item)}</li>
                ))}
              </Tag>
            );
          }
          return (
            <p key={index} className="m-0">
              {inline(block.lines.join(" "))}
            </p>
          );
        })}
    </div>
  );
}

/* ---------- "Based on" chips ---------- */

const CHIP_ICONS = {
  journey: Route,
  goal: Flag,
  habit: Repeat,
  task: Check,
  timeline: Flag,
  circle: Users,
};

export function BasedOn({ items }) {
  if (!items?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
      <span className="hidden md:inline">Based on</span>
      {items.map((item) => {
        const Icon = CHIP_ICONS[item.kind] ?? Flag;
        return (
          <span key={item.label} className="inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-1 text-ink-2">
            <Icon size={11} strokeWidth={1.8} aria-hidden="true" />
            {item.label}
          </span>
        );
      })}
    </div>
  );
}

/* ---------- suggestion cards ---------- */

const ADDABLE = {
  goal: "Add as goal",
  habit: "Add as habit",
  task: "Add as task",
};
const ADDED_PATH = {
  goal: (id) => `/goals/${id}`,
  habit: (id) => `/habits/${id}`,
  task: () => "/tasks",
};

export function KindTag({ kind }) {
  return <span className="inline-flex rounded-md bg-ai-tint px-1.5 py-0.5 text-[11px] font-semibold text-ai">{KIND_LABELS[kind] ?? kind}</span>;
}

/**
 * One suggestion (AICompanion.html): add it (after a preview), save it for
 * later, or say it isn't right.
 */
export function SuggestionCard({ suggestion, onAdd, onSave, onDismiss, busy }) {
  const { kind, status } = suggestion;
  const added = status === "added";
  const saved = status === "saved";
  return (
    <div className="flex flex-col gap-2 rounded-[16px] border border-dashed border-ai-border bg-ai-wash p-4">
      <div className="flex flex-wrap gap-1.5">
        <KindTag kind={kind} />
      </div>
      <p className="m-0 text-[15px] font-semibold leading-snug text-navy">{suggestion.title}</p>
      {suggestion.detail && <p className="m-0 text-[13px] text-ink-2">{suggestion.detail}</p>}
      {suggestion.journey_title && <p className="m-0 text-xs text-ink-3">For {suggestion.journey_title}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
        {added ? (
          <Button
            to={ADDED_PATH[suggestion.added_kind ?? kind]?.(suggestion.added_id) ?? "/home"}
            variant="secondary"
            size="sm"
            className="!border-coral !text-coral"
          >
            <Check size={14} strokeWidth={2.2} aria-hidden="true" />
            Added
          </Button>
        ) : ADDABLE[kind] ? (
          <Button size="sm" onClick={() => onAdd(suggestion)} disabled={busy}>
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            {ADDABLE[kind]}
          </Button>
        ) : kind === "journey" ? (
          <Button size="sm" to={`/journeys/new?ai=1&text=${encodeURIComponent(suggestion.title)}`}>
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            Create journey
          </Button>
        ) : null}
        {!added &&
          (saved ? (
            <span className="inline-flex h-9 items-center gap-1.5 px-2 text-[13px] text-ink-2">
              <BookmarkCheck size={14} strokeWidth={1.8} aria-hidden="true" />
              Saved
            </span>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => onSave(suggestion)} disabled={busy}>
              <Bookmark size={14} strokeWidth={1.8} aria-hidden="true" />
              Save
            </Button>
          ))}
        {!added && onDismiss && (
          <Button variant="ghost" size="sm" onClick={() => onDismiss(suggestion)} disabled={busy}>
            That&rsquo;s not it
          </Button>
        )}
      </div>
    </div>
  );
}

/* ---------- lists ---------- */

export function ConversationRows({ conversations, onDelete }) {
  return (
    <ul className="m-0 list-none p-0">
      {conversations.map((c) => (
        <li key={c.id} className="flex items-center gap-2 border-t border-divider first:border-t-0">
          <Link to={`/companion/c/${c.id}`} className="min-w-0 flex-1 px-4 py-3 no-underline hover:bg-hover md:px-4">
            <span className="block truncate text-sm text-navy">{c.title}</span>
            <span className="block text-xs text-ink-3">
              {when(c.updated_at)}
              {c.added ? ` · ${c.added} recommendation${c.added === 1 ? "" : "s"} added` : ""}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => onDelete(c)}
            aria-label={`Delete ${c.title}`}
            className="mr-2 flex h-11 w-11 flex-none items-center justify-center rounded-full text-ink-2 hover:bg-hover"
          >
            <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

const ADDED_LABEL = {
  goal: "Added to goals",
  habit: "Added to habits",
  task: "Added to tasks",
  journey: "Journey created",
};

export function SavedRows({ saved, onAdd, onRemove }) {
  return (
    <ul className="m-0 list-none p-0">
      {saved.map((item) => (
        <li key={item.id} className="border-t border-divider px-4 py-3.5 first:border-t-0">
          <div className="flex items-center justify-between gap-2">
            <KindTag kind={item.kind} />
            {item.status === "added" && (
              <span className="rounded-md bg-coral-tint px-1.5 py-0.5 text-[11px] text-coral">{ADDED_LABEL[item.kind] ?? "Added"}</span>
            )}
          </div>
          <p className="mb-0 mt-2 text-[15px] font-semibold text-navy">{item.title}</p>
          <p className="m-0 mt-0.5 text-xs text-ink-3">
            {item.source_title ? `From "${item.source_title}" · ` : ""}
            {when(item.created_at)}
          </p>
          {item.status !== "added" && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1">
              {ADDABLE[item.kind] && (
                <Button variant="secondary" size="sm" onClick={() => onAdd(item)}>
                  {ADDABLE[item.kind]}
                </Button>
              )}
              {item.kind === "journey" && (
                <Button variant="secondary" size="sm" to={`/journeys/new?ai=1&text=${encodeURIComponent(item.title)}`}>
                  Create journey
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => onRemove(item)}>
                Remove
              </Button>
            </div>
          )}
          {item.status === "added" && (
            <div className="mt-2">
              <Button variant="ghost" size="sm" onClick={() => onRemove(item)} className="!px-0">
                Remove from saved
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
