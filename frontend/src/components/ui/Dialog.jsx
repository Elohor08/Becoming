import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Dialog on desktop (20px radius), bottom sheet on phone (24px top radius).
 * Closes on Escape and backdrop click; keeps focus inside while open.
 */
export default function Dialog({ open, onClose, title, eyebrow, description, children, footer, size = "md" }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  // Kept in a ref: a parent that makes a new onClose on every render (each
  // letter typed) must not re-run the effect below, which moves focus and
  // closed the phone keyboard after every letter.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const panel = panelRef.current;
    panel?.querySelector(FOCUSABLE)?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current?.();
      }
      if (event.key === "Tab" && panel) {
        const items = [...panel.querySelectorAll(FOCUSABLE)];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const width = { sm: "md:max-w-[420px]", md: "md:max-w-[560px]", lg: "md:max-w-[720px]" }[size];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-navy/40" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`relative flex max-h-[92vh] w-full flex-col rounded-t-sheet bg-white shadow-hero md:rounded-dialog ${width}`}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line md:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-4 md:px-6 md:pt-5">
          <div className="flex flex-col gap-0.5">
            {eyebrow && <span className="text-xs text-ink-3">{eyebrow}</span>}
            <h2 id={titleId} className="m-0 text-lg font-semibold text-navy md:text-xl">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="m-0 mt-1 text-sm text-ink-2">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex h-11 w-11 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover"
          >
            <X size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-5 md:px-6">{children}</div>
        {footer && (
          <div className="pb-safe flex gap-2 border-t border-divider px-5 pb-6 pt-3 md:justify-end md:px-6 md:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
