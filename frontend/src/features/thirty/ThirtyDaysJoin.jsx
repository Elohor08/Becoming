import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import Landscape from "../../components/brand/Landscape";
import { Button, useToast } from "../../components/ui";
import { WEEK_NAMES } from "./thirtyParts";
import { laterProgramme, startProgramme } from "./thirtyService";

/** The invitation's words, the four weeks and its buttons (ThirtyDaysJoin.html). */
export function JoinBody({ onStart, onLater, busy, laterLabel = "Maybe later", note }) {
  return (
    <div className="flex flex-col gap-4 px-5 pb-6 pt-5 md:px-6">
      <h2 id="thirty-join-title" className="m-0 font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy">
        Want a guide for your first 30 days?
      </h2>
      <p className="m-0 text-[15px] leading-relaxed text-[#1F1D2B]">
        30 Days of Becoming walks you from &ldquo;who do I want to be?&rdquo; to real progress, one small step a day. It&rsquo;s optional, and you can
        pause or change your pace at any time.
      </p>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0">
        {WEEK_NAMES.map((name, index) => (
          <li key={name} className="flex flex-col rounded-2xl bg-cream px-3 py-2.5">
            <span className="text-xs font-bold uppercase text-coral">Week {index + 1}</span>
            <span className="text-sm font-bold text-navy">{name}</span>
          </li>
        ))}
      </ol>
      <div className="flex gap-2">
        <Button variant="accent" size="lg" className="flex-1" onClick={onStart} disabled={busy}>
          Start my 30 days
        </Button>
        {onLater && (
          <Button variant="secondary" size="lg" className="border-2 border-navy" onClick={onLater} disabled={busy}>
            {laterLabel}
          </Button>
        )}
      </div>
      {note && <p className="m-0 text-xs text-ink-2">{note}</p>}
    </div>
  );
}

export function useStart() {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      await startProgramme();
      navigate("/thirty-days");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }
  return { start, busy };
}

/** Shown once on Today after onboarding. */
export default function ThirtyDaysJoin({ open, onClose }) {
  const { start, busy } = useStart();

  useEffect(() => {
    if (!open) return undefined;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  if (!open) return null;

  async function later() {
    await laterProgramme().catch(() => {});
    onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-navy/55" aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-labelledby="thirty-join-title" className="relative max-h-[94vh] w-full overflow-y-auto rounded-t-[28px] bg-white shadow-hero md:max-w-[560px] md:rounded-[28px]">
        <Landscape variant="night" path stops={[]} className="h-[170px]" />
        <JoinBody onStart={start} onLater={later} busy={busy} note="Shown once after onboarding. You can find it later under Today." />
      </div>
    </div>,
    document.body
  );
}
