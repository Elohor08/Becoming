import { forwardRef } from "react";
import { Link } from "react-router-dom";

const VARIANTS = {
  primary: "bg-navy text-white hover:bg-[#1c2d52]",
  accent: "bg-coral text-white hover:bg-[#d94a30]",
  secondary: "border border-field bg-white text-navy hover:bg-hover",
  ghost: "bg-transparent font-medium text-ink-2 hover:bg-hover",
  light: "bg-cream text-navy hover:bg-white",
  // Transparent with a cream outline, for navy backgrounds.
  outline: "border-2 border-cream/50 bg-transparent text-cream hover:border-cream",
  danger: "bg-danger text-white hover:bg-[#9a1e14]",
};

const SIZES = {
  sm: "h-9 px-3.5 text-[13px] font-semibold gap-1.5",
  form: "h-11 px-3.5 text-[13px] font-semibold gap-1.5",
  nav: "h-10 px-[22px] text-[13px] font-bold gap-2",
  md: "h-11 px-6 text-[15px] font-bold gap-2",
  lg: "h-[52px] px-7 text-[15px] font-bold gap-2",
  xl: "h-14 px-[30px] text-[15px] font-bold gap-2",
  "2xl": "h-[60px] px-8 text-[15px] font-bold gap-2",
};

/**
 * Fully rounded button. Renders a router <Link> when `to` is given, an <a>
 * when `href` is given, and a <button> otherwise.
 */
const Button = forwardRef(function Button(
  {
    variant = "primary",
    size = "md",
    fullWidth = false,
    to,
    href,
    type = "button",
    className = "",
    children,
    ...props
  },
  ref
) {
  const classes = [
    "inline-flex items-center justify-center whitespace-nowrap rounded-full no-underline transition-colors",
    "disabled:cursor-default disabled:opacity-40 aria-disabled:opacity-40",
    VARIANTS[variant],
    SIZES[size],
    fullWidth ? "w-full" : "",
    className,
  ].join(" ");

  if (to) {
    return (
      <Link ref={ref} to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }
  if (href) {
    return (
      <a ref={ref} href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }
  return (
    <button ref={ref} type={type} className={classes} {...props}>
      {children}
    </button>
  );
});

export default Button;
