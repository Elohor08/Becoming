import { forwardRef, useId } from "react";

/**
 * The milestone picture (design/screens/04 ShareImageSquare, ShareImageStory,
 * ShareImageAnon). Inline styles only, so it draws the same when turned into
 * a PNG. Square is 540 × 540 (saved at 2×: 1080 × 1080); story is 360 × 640
 * (saved at 3×: 1080 × 1920).
 */
export const FORMATS = {
  square: { width: 540, height: 540, ratio: 2, scene: 270, pad: 37, badge: 16, stop: 19, title: 40, date: 21, avatar: 48, name: 19, identity: 15, logo: 18, mark: 26 },
  story: { width: 360, height: 640, ratio: 3, scene: 332, pad: 25, badge: 10, stop: 11, title: 28, date: 13, avatar: 32, name: 12, identity: 9, logo: 13, mark: 20 },
};

const DISPLAY = "'Bricolage Grotesque', Figtree, sans-serif";

export function cardTitle(title) {
  return /[.!?]$/.test(title) ? title : `${title}.`;
}

function Scene({ height, story }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg aria-hidden="true" viewBox="0 0 1200 600" preserveAspectRatio={story ? "xMaxYMax slice" : "xMidYMax slice"} style={{ display: "block", width: "100%", height }}>
      <defs>
        <linearGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FBD3B9" />
          <stop offset="1" stopColor="#FFF1E4" />
        </linearGradient>
      </defs>
      <rect width="1200" height="600" fill={`url(#sky${id})`} />
      <circle cx="880" cy="230" r="90" fill="#F2A93B" />
      <path d="M0 330 C 200 262 380 250 560 300 S 900 360 1200 280 V600 H0Z" fill="#F4A57F" />
      <path d="M0 420 C 220 360 420 380 620 430 S 980 470 1200 400 V600 H0Z" fill="#E0705A" />
      <path d="M110 600 C 250 548 350 528 470 508 S 690 452 760 410 S 860 336 905 300" fill="none" stroke="#FFF7EE" strokeWidth="6" strokeLinecap="round" strokeDasharray="2 16" />
      <g transform="translate(905 300)">
        <line x1="0" y1="0" x2="0" y2="-46" stroke="#FFF7EE" strokeWidth="3" />
        <path d="M0 -46 L30 -36 L0 -26 Z" fill="#E8553A" />
      </g>
      {[[150, 580], [300, 545], [470, 508], [640, 466], [760, 410]].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="9" fill="#E8553A" stroke="#FFFFFF" strokeWidth="3" />
      ))}
      <circle cx="850" cy="340" r="13" fill="#FFFFFF" stroke="#E8553A" strokeWidth="3" />
      <circle cx="850" cy="340" r="22" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity=".7" />
      <circle cx="905" cy="300" r="9" fill="none" stroke="#FFF7EE" strokeWidth="3" />
      <path d="M0 520 C 260 478 520 494 760 530 S 1060 566 1200 528 V600 H0Z" fill="#14213D" />
    </svg>
  );
}

function Logo({ size, font }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: DISPLAY, fontWeight: 800, fontSize: font, color: "#14213D" }}>
      <svg aria-hidden="true" viewBox="0 0 32 32" width={size} height={size}>
        <path d="M6 21a10 10 0 0 1 20 0Z" fill="#E8553A" />
        <line x1="3" y1="21.5" x2="29" y2="21.5" stroke="#14213D" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="16" y1="5" x2="16" y2="8" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="7" y1="9" x2="9" y2="11" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="25" y1="9" x2="23" y2="11" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      becoming
    </span>
  );
}

/** card: { stopLine, title, date, name, initials, identity } (name null = anonymous). */
const ShareCard = forwardRef(function ShareCard({ card, format = "square", shadow = false }, ref) {
  const f = FORMATS[format];
  return (
    <div
      ref={ref}
      style={{
        width: f.width,
        height: f.height,
        background: "#FFF7EE",
        borderRadius: format === "story" ? 16 : 21,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        fontFamily: "Figtree, sans-serif",
        boxShadow: shadow ? "0 20px 50px rgba(20,33,61,.18)" : "none",
      }}
    >
      <div style={{ position: "relative", flex: "none" }}>
        <Scene height={f.scene} story={format === "story"} />
        <span style={{ position: "absolute", left: f.pad, top: f.pad, background: "rgba(255,255,255,.92)", borderRadius: 16, padding: format === "story" ? "4px 9px" : "6px 13px", fontSize: f.badge, fontWeight: 800, color: "#E8553A", letterSpacing: ".04em" }}>
          MILESTONE REACHED
        </span>
      </div>
      <div style={{ flex: 1, padding: f.pad, display: "flex", flexDirection: "column", gap: format === "story" ? 9 : 13 }}>
        <span style={{ fontSize: f.stop, fontWeight: 700, color: "#14213D", opacity: 0.75 }}>{card.stopLine}</span>
        <span style={{ fontFamily: DISPLAY, fontSize: f.title, lineHeight: 1.02, fontWeight: 800, letterSpacing: "-0.03em", color: "#14213D", overflowWrap: "anywhere" }}>{cardTitle(card.title)}</span>
        {card.date && <span style={{ fontSize: f.date, color: "#1F1D2B" }}>{card.date}</span>}
        <span style={{ marginTop: "auto", display: "flex", justifyContent: card.name ? "space-between" : "flex-end", alignItems: "center", gap: 10 }}>
          {card.name && (
            <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <span style={{ width: f.avatar, height: f.avatar, flex: "none", borderRadius: "50%", background: "#14213D", color: "#FFF7EE", fontWeight: 800, fontSize: f.avatar * 0.36, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {card.initials}
              </span>
              <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
                <span style={{ fontSize: f.name, fontWeight: 800, color: "#14213D" }}>{card.name}</span>
                {card.identity && <span style={{ fontSize: f.identity, color: "#5B5866" }}>{card.identity}</span>}
              </span>
            </span>
          )}
          <Logo size={f.mark} font={f.logo} />
        </span>
      </div>
    </div>
  );
});

export default ShareCard;

/** The card's words from the share settings and the milestone's facts. */
export function cardFrom(facts, settings) {
  const where = settings.show_journey && facts.journey_title ? `\u201c${facts.journey_title}\u201d` : "my journey";
  return {
    stopLine: facts.stop ? `Stop ${facts.stop} of ${facts.stops_total} on ${where}` : `A milestone on ${where}`,
    title: facts.milestone_title,
    date: facts.date_label,
    name: settings.show_name ? facts.name : null,
    initials: facts.initials,
    identity: facts.identity,
  };
}
