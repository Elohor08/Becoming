import { Link } from "react-router-dom";

/**
 * The Becoming sun mark. `tone` sets the horizon line colour:
 * "dark" (navy, for light backgrounds) or "light" (cream, for navy backgrounds).
 */
export function SunMark({ size = 28, tone = "dark", className = "" }) {
  const horizon = tone === "light" ? "#FFF7EE" : "#14213D";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={`flex-none ${className}`}
    >
      <path d="M6 21a10 10 0 0 1 20 0Z" fill="#E8553A" />
      <line x1="3" y1="21.5" x2="29" y2="21.5" stroke={horizon} strokeWidth="2.4" strokeLinecap="round" />
      <line x1="16" y1="5" x2="16" y2="8" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="7" y1="9" x2="9" y2="11" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="25" y1="9" x2="23" y2="11" stroke="#F2A93B" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Sun mark plus the lowercase "becoming" wordmark.
 * Pass `to` to make it a link; otherwise it renders as plain content.
 */
export default function SunLogo({
  to,
  tone = "dark",
  markSize = 28,
  textClassName = "text-[20px]",
  gap = "gap-2",
  className = "",
  label = "Becoming home",
}) {
  const color = tone === "light" ? "text-cream" : "text-navy";
  const content = (
    <>
      <SunMark size={markSize} tone={tone} />
      <span
        className={`font-display font-extrabold tracking-[-0.02em] ${textClassName}`}
      >
        becoming
      </span>
    </>
  );
  const classes = `inline-flex items-center no-underline ${gap} ${color} ${className}`;

  if (to) {
    return (
      <Link to={to} aria-label={label} className={classes}>
        {content}
      </Link>
    );
  }
  return <span className={classes}>{content}</span>;
}
