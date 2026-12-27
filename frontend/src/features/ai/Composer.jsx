import { useState } from "react";
import { ArrowRight } from "lucide-react";

/** The message box with its Send button (AIHome.html, AICompanion.html). */
export default function Composer({ onSend, disabled, placeholder = "Ask Becoming AI…", initial = "", compact = false, autoFocus = false }) {
  const [text, setText] = useState(initial);
  const [prev, setPrev] = useState(initial);
  if (initial !== prev) {
    setPrev(initial);
    setText(initial);
  }

  async function submit(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || disabled) return;
    const ok = await onSend(value);
    if (ok !== false) setText("");
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <label className="sr-only" htmlFor="ai-message">
        Message Becoming AI
      </label>
      <textarea
        id="ai-message"
        rows={1}
        value={text}
        maxLength={2000}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
        }}
        className={`max-h-40 min-h-12 flex-1 resize-none rounded-[24px] border border-field bg-white px-4 py-3 text-[15px] text-navy placeholder:text-ink-3 focus:border-navy focus:outline-none ${compact ? "" : "md:px-5"}`}
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        aria-label="Send"
        className="flex h-12 flex-none items-center justify-center gap-2 rounded-full bg-navy px-4 text-[13px] font-bold text-white disabled:opacity-40 max-md:w-12 max-md:px-0"
      >
        <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
        <span className="hidden md:inline">Send</span>
      </button>
    </form>
  );
}
