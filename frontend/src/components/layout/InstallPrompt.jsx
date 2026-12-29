import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Home, Zap } from "lucide-react";
import { SunMark } from "../brand/SunLogo";
import { Button } from "../ui";
import useIsDesktop from "../../lib/useIsDesktop";
import { installKind, onInstallChange, runInstall, snoozeInstall } from "../../lib/install";

/**
 * design/screens/14-year-plan-and-install/InstallPrompt.html (computer card),
 * InstallPromptM.html (Android sheet) and InstallPromptIOSM.html (iPhone steps).
 * Waits until no other dialog (like a new badge) is open.
 */
function AppIcon({ size = 64 }) {
  return (
    <span className="flex flex-none items-center justify-center rounded-[16px] bg-navy" style={{ width: size, height: size }} aria-hidden="true">
      <SunMark size={size * 0.62} tone="light" />
    </span>
  );
}

function Sheet({ labelledBy, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-navy/40" aria-hidden="true" onClick={onClose} />
      <div ref={ref} role="dialog" data-install="" aria-modal="true" aria-labelledby={labelledBy} className="pb-safe relative flex w-full flex-col gap-4 rounded-t-sheet bg-white px-5 pt-3 shadow-hero md:max-w-[440px] md:rounded-dialog md:p-6">
        <span className="mx-auto h-1 w-10 rounded-full bg-[#E9DCCB] md:hidden" aria-hidden="true" />
        {children}
      </div>
    </div>,
    document.body
  );
}

const PERKS = [
  { icon: Home, text: "Opens from your home screen, full screen" },
  { icon: Zap, text: "Your Today page in one tap" },
  { icon: Bell, text: "Reminders at the times you choose" },
];

export default function InstallPrompt() {
  const desktop = useIsDesktop();
  const titleId = useId();
  const [kind, setKind] = useState(installKind);
  const [clear, setClear] = useState(false); // no other dialog open

  useEffect(() => onInstallChange(() => setKind(installKind())), []);
  useEffect(() => {
    if (!kind) return undefined;
    const check = () => setClear(!document.querySelector('[role="dialog"]:not([data-install])'));
    check();
    const timer = setInterval(check, 1500);
    return () => clearInterval(timer);
  }, [kind]);

  if (!kind || !clear) return null;

  if (kind === "chrome" && desktop)
    return (
      <div className="mx-auto max-w-content px-8 pt-6">
        <section aria-labelledby={titleId} className="flex max-w-[760px] items-center gap-[18px] rounded-card bg-white px-6 py-5 shadow-[0_10px_30px_rgba(20,33,61,.07)]">
          <AppIcon />
          <span className="flex flex-1 flex-col gap-1">
            <h2 id={titleId} className="m-0 font-display text-xl font-extrabold text-navy">
              Install Becoming on this computer
            </h2>
            <span className="text-sm text-ink-2">It opens in its own window and can remind you, even when the browser is closed.</span>
          </span>
          <Button variant="accent" onClick={runInstall}>
            Install
          </Button>
          <Button variant="secondary" className="!border-2 !border-navy" onClick={snoozeInstall}>
            Not now
          </Button>
        </section>
      </div>
    );

  if (kind === "chrome")
    return (
      <Sheet labelledBy={titleId} onClose={snoozeInstall}>
        <div className="flex items-center gap-3.5">
          <AppIcon />
          <span className="flex flex-col gap-0.5">
            <h2 id={titleId} className="m-0 font-display text-[22px] font-extrabold leading-tight text-navy">
              Keep Becoming one tap away
            </h2>
            <span className="text-[13px] text-ink-2">Free · no app store</span>
          </span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {PERKS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm text-navy">
              <Icon size={15} strokeWidth={1.8} className="flex-none text-coral" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
        <Button variant="accent" size="lg" className="w-full" onClick={runInstall}>
          Add to home screen
        </Button>
        <Button variant="secondary" size="lg" className="mb-2 w-full !border-2 !border-navy" onClick={snoozeInstall}>
          Not now
        </Button>
      </Sheet>
    );

  const steps = ["Tap the Share button in Safari", "Choose “Add to Home Screen”", "Open Becoming from your home screen and allow reminders"];
  return (
    <Sheet labelledBy={titleId} onClose={snoozeInstall}>
      <h2 id={titleId} className="m-0 font-display text-[22px] font-extrabold text-navy">
        Add Becoming on iPhone
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {steps.map((text, i) => (
          <li key={text} className="flex items-center gap-3 text-[15px] text-navy">
            <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-[#FBEFE3] text-sm font-bold">{i + 1}</span>
            {text}
          </li>
        ))}
      </ol>
      <p className="m-0 text-xs text-ink-2">On iPhone, reminders only work after Becoming is added to the home screen.</p>
      <Button variant="primary" size="lg" className="mb-2 w-full" onClick={snoozeInstall}>
        Got it
      </Button>
    </Sheet>
  );
}
