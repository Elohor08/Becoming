import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * Shows while the device is offline (SystemStates.html, "Errors"). Becoming
 * doesn't queue changes yet, so it says plainly that saving waits for the
 * connection to come back.
 */
export default function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4">
      <div role="alert" className="pointer-events-auto flex max-w-[480px] items-center gap-2.5 rounded-2xl border border-[#EEDDB8] bg-[#FFFBF2] px-3.5 py-2.5 text-meta text-[#6E4210] shadow-[0_8px_24px_rgba(20,33,61,.12)]">
        <WifiOff size={16} strokeWidth={1.8} className="flex-none" aria-hidden="true" />
        You&apos;re offline. Changes won&apos;t save until you reconnect.
      </div>
    </div>
  );
}
