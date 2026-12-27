import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

/**
 * The "⋯" menu on posts, replies and profiles. `items`: [{ label, icon,
 * onSelect, danger }]. Closes on outside click or Escape.
 */
export default function OptionsMenu({ items, label = "More options", size = "md", className = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const escape = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const button = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex ${button} items-center justify-center rounded-full text-ink-2 hover:bg-hover`}
      >
        <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-20 w-52 rounded-[14px] border border-line bg-white p-1 shadow-[0_12px_30px_rgba(20,33,61,.12)]">
          {shown.map(({ label: text, icon: Icon, onSelect, danger }) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              onClick={() => (setOpen(false), onSelect())}
              className={`flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-sm hover:bg-hover ${danger ? "text-danger" : "text-navy"}`}
            >
              {Icon && <Icon size={15} strokeWidth={1.8} aria-hidden="true" />}
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
