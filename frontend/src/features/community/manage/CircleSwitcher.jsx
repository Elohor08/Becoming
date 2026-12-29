import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown } from "lucide-react";
import { CircleTile } from "../circles/circleStyle";

const ROLE = { owner: "Community admin", admin: "Community admin", moderator: "Moderator" };

/**
 * "Managing 2 communities" and its list (CommSwitcher.html). Only shown to
 * people who run more than one circle.
 */
export default function CircleSwitcher({ circles, currentId }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!circles || circles.length < 2) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:bg-hover"
      >
        Managing {circles.length} communities
        <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-30 w-[340px] max-w-[calc(100vw-32px)] rounded-[20px] border border-line bg-white p-2.5 shadow-[0_16px_40px_rgba(20,33,61,.14)]">
          <p className="m-0 px-2 pb-2 pt-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-2">Communities you manage</p>
          <ul className="m-0 list-none p-0">
            {circles.map((c) => {
              const here = c.id === currentId;
              return (
                <li key={c.id}>
                  <Link
                    to={`/community/circles/${c.id}/manage`}
                    onClick={() => setOpen(false)}
                    aria-current={here ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-[14px] px-2 py-2 text-navy no-underline hover:bg-hover hover:no-underline ${here ? "bg-cream" : ""}`}
                  >
                    <CircleTile name={c.name} colour={c.colour} size="sm" filled />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold">{c.name}</span>
                      <span className="text-xs text-ink-2">
                        {ROLE[c.role]} · {c.state === "suspended" ? "suspended" : c.waiting ? `${c.waiting} waiting` : "all clear"}
                      </span>
                    </span>
                    {here && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="m-0 mt-1.5 border-t border-divider px-2 pb-1 pt-2.5 text-xs text-ink-2">
            You only see communities you've been given. Ask the Becoming team to manage another.
          </p>
        </div>
      )}
    </div>
  );
}
