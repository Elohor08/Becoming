import { Link } from "react-router-dom";

/** Round white icon button with an optional coral count badge. */
export default function IconLinkButton({ to, label, count = 0, icon: Icon, ringClass = "border-cream" }) {
  const accessibleLabel = count > 0 ? `${label}, ${count} new` : label;
  return (
    <Link
      to={to}
      aria-label={accessibleLabel}
      className="relative flex h-10 w-10 flex-none items-center justify-center rounded-full bg-white text-navy hover:bg-hover"
    >
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      {count > 0 && (
        <span
          className={`tabular absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-[9px] border-2 bg-coral px-1 text-[10px] font-bold text-white ${ringClass}`}
          aria-hidden="true"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
