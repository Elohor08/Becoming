import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import Landscape from "../../components/brand/Landscape";
import { Button, useToast } from "../../components/ui";
import CreatePostDialog from "../community/CreatePostDialog";
import { BadgeIcon } from "./badgeArt";
import { getNewBadge, markBadgeSeen } from "./showingService";

/** BadgeEarned.html: a short moment when a new badge is earned. Shown once. */
export default function BadgeEarned() {
  const [badge, setBadge] = useState(null);
  const [sharing, setSharing] = useState(false);
  const toast = useToast();
  const panel = useRef(null);

  useEffect(() => {
    let live = true;
    let watch = null;
    let timer = null;
    // Wait for any other pop-up (Welcome back, the 30 days invitation) to close first.
    // The short pause lets those load before we look.
    const otherOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
    getNewBadge()
      .then((data) => {
        if (!live || !data.badge) return;
        timer = setTimeout(() => {
          if (!otherOpen()) return setBadge(data.badge);
          watch = new MutationObserver(() => {
            if (otherOpen()) return;
            watch.disconnect();
            if (live) setBadge(data.badge);
          });
          watch.observe(document.body, { childList: true, subtree: true });
        }, 1500);
      })
      .catch(() => {});
    return () => {
      live = false;
      clearTimeout(timer);
      watch?.disconnect();
    };
  }, []);

  function close() {
    markBadgeSeen(badge.key).catch(() => {});
    setBadge(null);
  }

  useEffect(() => {
    if (!badge || sharing) return undefined;
    panel.current?.querySelector("[data-first]")?.focus();
    const onKey = (event) => event.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badge, sharing]);

  if (!badge) return null;

  return (
    <>
      {!sharing &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
            <div className="absolute inset-0 bg-navy/55" aria-hidden="true" onClick={close} />
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby="badge-title"
              aria-describedby="badge-line"
              className="relative w-full overflow-hidden rounded-t-[28px] bg-white shadow-hero md:max-w-[520px] md:rounded-[28px]"
            >
              <div className="relative">
                <Landscape stops={[]} className="h-[170px]" />
                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                  <BadgeIcon badgeKey={badge.key} size={116} />
                </span>
              </div>
              <div className="pb-safe flex flex-col items-center gap-3 px-5 pb-6 pt-6 text-center md:px-6">
                <span className="text-xs font-bold uppercase tracking-[0.06em] text-coral">New badge</span>
                <h2 id="badge-title" className="m-0 font-display text-[28px] font-extrabold leading-tight tracking-[-0.02em] text-navy">
                  {badge.name}
                </h2>
                <p id="badge-line" className="m-0 max-w-[420px] text-[15px] leading-relaxed text-[#1F1D2B]">
                  {badge.line}
                </p>
                <div className="mt-1 flex w-full flex-col gap-2 sm:flex-row">
                  <Button variant="accent" size="lg" className="w-full sm:w-auto sm:flex-1" onClick={close} data-first="">
                    Lovely, thanks
                  </Button>
                  <Button variant="secondary" size="lg" className="border-2 border-navy" onClick={() => setSharing(true)}>
                    Share with my circle
                  </Button>
                </div>
                <p className="m-0 text-xs text-ink-2">
                  You can turn off celebrations in{" "}
                  <Link to="/showing-up" onClick={close} className="text-ink-2 underline">
                    Showing up
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
      <CreatePostDialog
        open={sharing}
        onClose={() => {
          setSharing(false);
          close();
        }}
        onPosted={() => toast.show("Shared with the community.")}
        initialType="win"
        initialBody={`New badge: ${badge.name}. ${badge.line}`}
      />
    </>
  );
}
