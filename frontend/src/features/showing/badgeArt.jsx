import { Flag, RotateCcw, Users } from "lucide-react";

/** A half sun on the horizon, for "First step". */
function Sunrise({ size, color }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 16a7 7 0 0 1 14 0Z" fill={color} />
      <path d="M2.5 16.5h19" stroke="#14213D" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** A dotted path climbing to a flag, for "Halfway there". */
function Halfway({ size, color }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 20c5-1 9-3 11-7s3-6 6-9" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 3.4" />
      <circle cx="20" cy="4" r="1.6" fill={color} />
    </svg>
  );
}

/** A calendar-like square of six days, for the "days in a month" badges. */
function Days({ size, color }) {
  const dots = [8, 12, 16].flatMap((x) => [10, 14.5].map((y) => [x, y]));
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="3.5" stroke={color} strokeWidth="2" />
      {dots.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill={color} />
      ))}
    </svg>
  );
}

const lucide = (Icon, fill) =>
  function Drawn({ size, color }) {
    return <Icon size={size} color={color} fill={fill ? color : "none"} strokeWidth={2} aria-hidden="true" />;
  };

/** Colours and drawing for each badge (Consistency.html). */
export const ART = {
  first_step: { Icon: Sunrise, bg: "#FCE3DC", ring: "#F2B3A3", color: "#E8553A" },
  ten_days: { Icon: Days, bg: "#DFE7F5", ring: "#A9BCE0", color: "#14213D" },
  steady_month: { Icon: Days, bg: "#E3F0E6", ring: "#9CC3A8", color: "#2E5E4E" },
  first_milestone: { Icon: lucide(Flag, true), bg: "#FCE3DC", ring: "#F2B3A3", color: "#E8553A" },
  halfway: { Icon: Halfway, bg: "#FBEFD6", ring: "#8A6A3D", color: "#5A3E1B" },
  came_back: { Icon: lucide(RotateCcw), bg: "#EEE6F7", ring: "#B9A3DB", color: "#4B2A86" },
  circle_regular: { Icon: lucide(Users, true), bg: "#F3E1EA", ring: "#D3A8BD", color: "#6E2448" },
  three_months: { Icon: Days, bg: "#E3F0E6", ring: "#9CC3A8", color: "#2E5E4E" },
  summit: { Icon: lucide(Flag, true), bg: "#FCE3DC", ring: "#F2B3A3", color: "#E8553A" },
  good_partner: { Icon: lucide(Users, true), bg: "#DFE7F5", ring: "#A9BCE0", color: "#14213D" },
};

const LOCKED = { bg: "#F1E8DF", ring: "#E6D9CC", color: "#D3C3B4" };

/** The round badge picture. Greyed out until it's earned. */
export function BadgeIcon({ badgeKey, earned = true, size = 60 }) {
  const art = ART[badgeKey] ?? ART.first_step;
  const tone = earned ? art : LOCKED;
  return (
    <span
      className="flex flex-none items-center justify-center rounded-full"
      style={{ width: size, height: size, background: tone.bg, border: `${size > 80 ? 3 : 1.5}px solid ${tone.ring}` }}
    >
      <art.Icon size={Math.round(size * 0.48)} color={tone.color} />
    </span>
  );
}

export const badgeColor = (key) => (ART[key] ?? ART.first_step).color;
