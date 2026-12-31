import { useState } from "react";
import { Link } from "react-router-dom";
import { CircleHelp, X } from "lucide-react";

const KEY = "becoming.guideCardClosed";

/** "New here?" on Today, until it's closed on this device (Step 53). */
export default function GuideCard() {
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  if (closed) return null;

  function close() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Private browsing: it just shows again next time.
    }
    setClosed(true);
  }

  return (
    <section aria-label="How to use Becoming" className="flex items-center gap-3 rounded-[20px] border border-edge bg-white py-3 pl-4 pr-2">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-row bg-sand text-coral">
        <CircleHelp size={19} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <Link to="/guide" className="flex min-w-0 flex-1 flex-col no-underline">
        <span className="text-[15px] font-semibold text-navy">New here? See how Becoming works</span>
        <span className="text-meta text-ink-2">A short tour of journeys, habits, Becoming AI and more.</span>
      </Link>
      <button type="button" onClick={close} aria-label="Close" className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover">
        <X size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </section>
  );
}
