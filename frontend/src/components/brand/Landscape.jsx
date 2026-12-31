import { useId } from "react";

/** Palettes from DESIGN-SYSTEM.md: sky top, sky bottom, sun, three hill layers. */
export const SCENES = {
  sunrise: {
    sky: ["#FBD3B9", "#FFF1E4"],
    sun: { fill: "#F2A93B", cy: 230, r: 90 },
    hills: ["#F4A57F", "#E0705A", "#14213D"],
    path: "#FFF7EE",
  },
  day: {
    sky: ["#CFE6DD", "#F4F8EF"],
    sun: { fill: "#FFF7EE", cy: 230, r: 60 },
    hills: ["#B5DCC4", "#8FB996", "#2E5E4E"],
    path: "#FFF7EE",
  },
  dusk: {
    sky: ["#F6C6B5", "#FBE3D3"],
    sun: { fill: "#FFF7EE", cy: 230, r: 60 },
    hills: ["#D99A9A", "#A8637A", "#3B2A4D"],
    path: "#FFF7EE",
  },
  night: {
    sky: ["#14213D", "#2C3D6B"],
    sun: { fill: "#FCD9C4", cy: 150, r: 60 },
    hills: ["#3A4C7D", "#26355E", "#0D1630"],
    path: "#FCD9C4",
    stars: true,
  },
};

const STARS = [
  [80, 60, 1.6], [220, 120, 1.2], [340, 40, 2], [520, 90, 1.3], [690, 50, 1.8],
  [830, 130, 1.2], [980, 70, 1.6], [1120, 110, 1.3], [430, 170, 1.1], [1050, 30, 1.2],
];

/** Stops along the winding path, in scene coordinates (1200 × 600). */
export const PATH_POINTS = [
  { x: 300, y: 545 },
  { x: 470, y: 508 },
  { x: 640, y: 466 },
  { x: 760, y: 410 },
  { x: 850, y: 340 },
];

/** Default: three stops done, the fourth is "you are here", one still ahead. */
export const DEFAULT_STOPS = [
  { ...PATH_POINTS[0], state: "done" },
  { ...PATH_POINTS[1], state: "done" },
  { ...PATH_POINTS[2], state: "done" },
  { ...PATH_POINTS[3], state: "current" },
  { ...PATH_POINTS[4], state: "next" },
];

const PATH_D = "M110 600 C 250 548 350 528 470 508 S 690 452 760 410 S 860 336 905 300";
const SUMMIT = { x: 905, y: 300 };

/** Seven places along the path for a journey's stops; the last is the summit. */
const JOURNEY_SLOTS = [{ x: 150, y: 580 }, ...PATH_POINTS, SUMMIT];

function shorten(text, max = 20) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Places a journey's stops ({ title, done }) on the path. Up to seven fit;
 * with more, the seven around "you are here" are shown. The first stop not
 * yet reached is "current".
 */
export function journeyStops(stops = [], { labels = false } = {}) {
  if (stops.length === 0) return [];
  const currentIndex = stops.findIndex((stop) => !stop.done);
  const slots = JOURNEY_SLOTS.length;
  let visible = stops.map((stop, index) => ({ stop, index }));
  if (stops.length > slots) {
    const focus = currentIndex === -1 ? stops.length - 1 : currentIndex;
    const start = Math.max(0, Math.min(focus - 3, stops.length - slots));
    visible = visible.slice(start, start + slots);
  }
  const count = visible.length;
  return visible.map(({ stop, index }, position) => {
    const slot = count === 1 ? slots - 1 : Math.round((position * (slots - 1)) / (count - 1));
    const state = stop.done ? "done" : index === currentIndex ? "current" : "next";
    return { ...JOURNEY_SLOTS[slot], state, label: labels ? shorten(stop.title) : undefined };
  });
}

function Stop({ x, y, state, pathColor }) {
  if (state === "done") {
    return <circle cx={x} cy={y} r="9" fill="#E8553A" stroke="#FFFFFF" strokeWidth="3" />;
  }
  if (state === "current") {
    return (
      <g>
        <circle cx={x} cy={y} r="13" fill="#FFFFFF" stroke="#E8553A" strokeWidth="3" />
        <circle cx={x} cy={y} r="22" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity=".7" />
      </g>
    );
  }
  return <circle cx={x} cy={y} r="9" fill="none" stroke={pathColor} strokeWidth="3" />;
}

/**
 * Illustrated landscape: sky, sun, three hills and optionally the winding
 * journey path with stops and a summit flag.
 *
 * Height comes from `className` (e.g. "h-[220px] md:h-[330px]"), so it can be
 * responsive. The scene is anchored to the bottom and crops at the sides,
 * like the designs (preserveAspectRatio "xMidYMax slice").
 *
 * `photo` (an image address) replaces the drawn sky and hills with an
 * uploaded cover, darkened a little so the path and stops stay readable.
 */
export default function Landscape({
  variant = "sunrise",
  path = false,
  stops = DEFAULT_STOPS,
  className = "h-[330px]",
  title,
  photo,
  labelFill,
}) {
  const scene = photo ? { ...SCENES.night, path: "#FFFFFF" } : SCENES[variant] ?? SCENES.sunrise;
  const gradientId = `sky-${useId().replace(/:/g, "")}`;
  const [back, middle, front] = scene.hills;

  return (
    <svg
      viewBox="0 0 1200 600"
      preserveAspectRatio="xMidYMax slice"
      className={`block w-full ${className}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={scene.sky[0]} />
          <stop offset="1" stopColor={scene.sky[1]} />
        </linearGradient>
      </defs>
      {photo ? (
        <>
          <image href={photo} x="0" y="0" width="1200" height="600" preserveAspectRatio="xMidYMid slice" />
          <rect width="1200" height="600" fill="#14213D" opacity=".28" />
        </>
      ) : (
        <>
          <rect width="1200" height="600" fill={`url(#${gradientId})`} />
          {scene.stars &&
            STARS.map(([cx, cy, r]) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#FFF7EE" opacity=".8" />
            ))}
          <circle cx="880" cy={scene.sun.cy} r={scene.sun.r} fill={scene.sun.fill} />
          <path d="M0 330 C 200 262 380 250 560 300 S 900 360 1200 280 V600 H0Z" fill={back} />
          <path d="M0 420 C 220 360 420 380 620 430 S 980 470 1200 400 V600 H0Z" fill={middle} />
        </>
      )}
      {path && (
        <g>
          <path
            d={PATH_D}
            fill="none"
            stroke={scene.path}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="2 16"
          />
          <g transform={`translate(${SUMMIT.x} ${SUMMIT.y})`}>
            <line x1="0" y1="0" x2="0" y2="-46" stroke={scene.path} strokeWidth="3" />
            <path d="M0 -46 L30 -36 L0 -26 Z" fill="#E8553A" />
          </g>
          {stops.map((stop) => (
            <Stop key={`${stop.x}-${stop.y}`} {...stop} pathColor={scene.path} />
          ))}
          {/* Stop names only where there is room (desktop). */}
          <g className="max-md:hidden">
            {stops
              .filter((stop) => stop.label)
              .map((stop) =>
                labelFill ? (
                  <text
                    key={`label-${stop.x}-${stop.y}`}
                    x={stop.x + 18}
                    y={stop.y - 14}
                    fontFamily="Figtree, system-ui, sans-serif"
                    fontSize="15"
                    fontWeight="700"
                    fill={labelFill}
                  >
                    {stop.label}
                  </text>
                ) : (
                  // Navy on a white label, readable on every scene and cover photo.
                  <g key={`label-${stop.x}-${stop.y}`}>
                    <rect
                      x={stop.x + 12}
                      y={stop.y - 34}
                      width={stop.label.length * 8.4 + 20}
                      height="28"
                      rx="14"
                      fill="#FFFFFF"
                      opacity=".94"
                    />
                    <text
                      x={stop.x + 22}
                      y={stop.y - 15}
                      fontFamily="Figtree, system-ui, sans-serif"
                      fontSize="15"
                      fontWeight="700"
                      fill="#14213D"
                    >
                      {stop.label}
                    </text>
                  </g>
                )
              )}
          </g>
        </g>
      )}
      {!photo && <path d="M0 520 C 260 478 520 494 760 530 S 1060 566 1200 528 V600 H0Z" fill={front} />}
    </svg>
  );
}
