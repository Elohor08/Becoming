export const STEP_LABELS = ["Welcome", "Profile", "Interests", "Becoming", "Aspirations", "Community", "First journey"];

/** One bar per step: done = navy, current = coral, still to come = line. Labels on desktop only. */
export default function StepProgress({ step }) {
  const total = STEP_LABELS.length;
  return (
    <div role="img" aria-label={`Step ${step} of ${total}: ${STEP_LABELS[step - 1]}`} className="flex gap-1 md:gap-1.5">
      {STEP_LABELS.map((label, index) => {
        const n = index + 1;
        const bar = n < step ? "bg-navy" : n === step ? "bg-coral" : "bg-line";
        return (
          <span key={label} className="flex flex-1 flex-col gap-1.5">
            <span className={`block h-1 rounded-sm ${bar}`} />
            <span className={`hidden text-[11px] md:block ${n === step ? "font-semibold text-navy" : "text-ink-3"}`}>{label}</span>
          </span>
        );
      })}
    </div>
  );
}
