import { Check, Flag } from "lucide-react";
import { COLOURS } from "../vision/boardLook";

/** Each journey's colour, from its scene (dots, ticks and milestone outlines). */
export const SCENE_INK = {
  sunrise: "#E8553A",
  day: "#2E5E4E",
  dusk: "#A8637A",
  night: "#3A4C7D",
};
export const ink = (scene) => SCENE_INK[scene] ?? SCENE_INK.sunrise;

export const QUARTERS = [
  { q: 1, label: "Q1 · Jan–Mar" },
  { q: 2, label: "Q2 · Apr–Jun" },
  { q: 3, label: "Q3 · Jul–Sep" },
  { q: 4, label: "Q4 · Oct–Dec" },
];

export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const CARD = "rounded-card bg-white shadow-[0_10px_30px_rgba(20,33,61,.06)]";

export function Dot({ scene, className = "" }) {
  return <span className={`inline-block h-2.5 w-2.5 flex-none rounded-full ${className}`} style={{ background: ink(scene) }} aria-hidden="true" />;
}

/** The waves with a dotted path through the quarters, for the setup and plan heroes. */
export function PlanHero({ tone = "night", className = "", children, labels = true }) {
  const night = tone === "night";
  const layers = night ? ["#3A4C7D", "#26355E", "#0D1630"] : ["#F4A57F", "#E0705A", "#14213D"];
  const sky = night ? "#2C3D6B" : "#FBD3B9";
  const dots = night ? "#FCD9C4" : "#FFF7EE";
  return (
    <section className={`relative overflow-hidden ${className}`} style={{ background: sky }}>
      <svg viewBox="0 0 1180 230" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {!night && <circle cx="860" cy="0" r="70" fill="#F2A93B" />}
        <path d="M0 40 C 260 -10 520 60 780 20 S 1100 -20 1180 10 V230 H0 Z" fill={layers[0]} />
        <path d="M0 120 C 240 70 480 140 720 110 S 1040 60 1180 90 V230 H0 Z" fill={layers[1]} />
        <path d="M0 170 C 300 120 560 150 820 170 S 1080 180 1180 150 V230 H0 Z" fill={layers[2]} />
        <g transform="translate(190 0)">
          <path d="M470 190 C 560 170 620 140 650 110 S 760 60 830 10" fill="none" stroke={dots} strokeWidth="5" strokeLinecap="round" strokeDasharray="0.5 16" />
          <circle cx="650" cy="110" r="9" fill="none" stroke={dots} strokeWidth="3.5" />
          {labels && (
            <g fill={night ? "#FFF7EE" : "#14213D"} fontFamily="Figtree, sans-serif" fontSize="15" fontWeight="700">
              <text x="490" y="160">Q2</text>
              <text x="672" y="102">Q3</text>
              <text x="842" y="22">Q4</text>
            </g>
          )}
        </g>
      </svg>
      <div className="relative">{children}</div>
    </section>
  );
}

const STEPS = ["Choose your focus", "Map your quarters", "Plan your weeks"];

export function Stepper({ step }) {
  return (
    <ol className={`m-0 hidden list-none items-center gap-3 p-4 md:flex md:px-5 ${CARD}`} aria-label="Plan steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const here = n === step;
        return (
          <li key={label} className={`flex items-center gap-2.5 ${i < STEPS.length - 1 ? "flex-1" : ""}`} aria-current={here ? "step" : undefined}>
            <span
              className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-[13px] font-bold ${
                done ? "bg-coral text-white" : here ? "bg-navy text-white" : "border-2 border-line text-ink-2"
              }`}
            >
              {done ? <Check size={14} strokeWidth={2.6} aria-label="Done" /> : n}
            </span>
            <span className={`whitespace-nowrap text-sm ${here || done ? "font-semibold text-navy" : "text-ink-2"}`}>{label}</span>
            {i < STEPS.length - 1 && <span className="mx-2 h-px flex-1 bg-line" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export function VisionChips({ year, vision }) {
  if (!vision?.length) return null;
  return (
    <section aria-label={`Your vision for ${year}`} className="flex flex-col gap-2.5">
      <h2 className="m-0 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2">Your vision for {year}</h2>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {vision.map((v) => (
          <li key={v.text} className="flex items-center gap-2.5 rounded-[12px] bg-white px-3 py-2 text-[13px] font-semibold text-navy shadow-[0_4px_14px_rgba(20,33,61,.05)]">
            <span className="h-7 w-7 flex-none rounded-[8px]" style={{ background: (COLOURS[v.colour] ?? COLOURS.sand).bg, opacity: 0.55 }} aria-hidden="true" />
            {v.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One milestone in the quarter grid.
 * look: "plain" | "suggested" (dashed) | "current" (this quarter, outlined) | "done"
 */
export function MilestoneChip({ title, scene, look = "plain", as: Tag = "div", className = "", ...props }) {
  const colour = ink(scene);
  if (look === "done") {
    return (
      <Tag className={`flex w-full items-start gap-2 rounded-[12px] bg-[#E3F2E8] px-3 py-2.5 text-left text-[13px] font-semibold text-[#1F6B3D] ${className}`} {...props}>
        <Check size={14} strokeWidth={2.2} className="mt-0.5 flex-none" aria-label="Reached" />
        <span className="line-through">{title}</span>
      </Tag>
    );
  }
  const border = look === "suggested" ? "border border-dashed border-[#C9B8E8] bg-[#FBF9FF]" : look === "current" ? "border-2 bg-white" : "border border-line bg-white";
  return (
    <Tag className={`flex w-full items-start gap-2 rounded-[12px] px-3 py-2.5 text-left text-[13px] font-semibold text-navy ${border} ${className}`} style={look === "current" ? { borderColor: colour } : undefined} {...props}>
      <Flag size={13} strokeWidth={1.8} className="mt-0.5 flex-none" style={{ color: colour }} aria-hidden="true" />
      <span>{title}</span>
    </Tag>
  );
}

export function QuarterTabs({ value, onChange }) {
  return (
    <div role="tablist" aria-label="Quarters" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:hidden">
      {QUARTERS.map(({ q, label }) => (
        <button
          key={q}
          type="button"
          role="tab"
          aria-selected={value === q}
          onClick={() => onChange(q)}
          className={`min-h-10 flex-none whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold ${value === q ? "bg-navy text-white" : "bg-white text-ink-2"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** "Monday 15 February 2027" */
export function longDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** "Saturday 6 March" */
export function dayMonth(iso, weekday = true) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { ...(weekday ? { weekday: "long" } : {}), day: "numeric", month: "long" });
}
