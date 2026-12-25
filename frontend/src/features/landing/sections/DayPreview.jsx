import { Check } from "lucide-react";

const STEPS = [
  { title: "Drink a glass of water", meta: "1 min", tile: "bg-[#DCEAF7]", dot: "bg-[#5B8DEF]", done: true },
  { title: "Study React", meta: "45 min · Frontend Developer", tile: "bg-[#FBE3D3]", dot: "bg-coral", done: true },
  { title: "Morning run", meta: "20 min · Healthier and Stronger", tile: "bg-[#E3F0E6]", dot: "bg-sage", done: false },
  { title: "Write one line about today", meta: "2 min · Journal", tile: "bg-[#FDF0D5]", dot: "bg-amber", done: false },
];

/** Illustrative daily steps card ("Your days" section). Sample content. */
export default function DayPreview() {
  return (
    <div className="flex flex-col gap-3 rounded-card bg-cream p-4 shadow-hero-soft md:p-7">
      <div className="font-display text-[26px] font-extrabold text-navy">Tuesday morning</div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {STEPS.map((step) => (
          <li key={step.title} className="flex items-center gap-3.5 rounded-row bg-white px-[18px] py-4">
            <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-[14px] ${step.tile}`} aria-hidden="true">
              <span className={`h-4 w-4 rounded-full ${step.dot}`} />
            </span>
            <span className="flex flex-1 flex-col">
              <span className={`text-base font-bold ${step.done ? "text-muted line-through" : "text-navy"}`}>{step.title}</span>
              <span className="text-meta text-ink-3">{step.meta}</span>
            </span>
            <span className="sr-only">{step.done ? "Done" : "Not done yet"}</span>
            {step.done ? (
              <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-coral text-white" aria-hidden="true">
                <Check size={16} strokeWidth={3} />
              </span>
            ) : (
              <span className="h-[30px] w-[30px] flex-none rounded-full border-[2.5px] border-check" aria-hidden="true" />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
