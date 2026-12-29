import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useToast } from "../ui";
import { SYNCED_EVENT } from "../../lib/offline";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Shows while the device is offline (SystemStates.html, "Errors"). Habit and
 * task ticks are kept on the device and sent when the connection is back
 * (lib/offline.js); this also says when they've gone through.
 */
export default function OfflineBanner() {
  const toast = useToast();
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    const synced = (event) => {
      const { synced: sent, failed } = event.detail || {};
      if (sent) toast.show(`Synced ${plural(sent, "tick")} from while you were offline.`);
      if (failed) {
        toast.show(
          `${plural(failed, "tick")} from while you were offline couldn't be saved. It was more than 7 days ago, or the habit or task is gone.`,
          { tone: "error", duration: 8000 },
        );
      }
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener(SYNCED_EVENT, synced);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener(SYNCED_EVENT, synced);
    };
  }, [toast]);

  if (!offline) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4">
      <div role="alert" className="pointer-events-auto flex max-w-[480px] items-center gap-2.5 rounded-2xl border border-[#EEDDB8] bg-[#FFFBF2] px-3.5 py-2.5 text-meta text-[#6E4210] shadow-[0_8px_24px_rgba(20,33,61,.12)]">
        <WifiOff size={16} strokeWidth={1.8} className="flex-none" aria-hidden="true" />
        You&apos;re offline. Your ticks are saved on this device and will sync when you reconnect.
      </div>
    </div>
  );
}
