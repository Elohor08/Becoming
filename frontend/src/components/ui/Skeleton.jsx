/** Loading placeholder; shape it like the content it stands in for. */
export default function Skeleton({ className = "h-4 w-full", rounded = "rounded-lg" }) {
  return <span aria-hidden="true" className={`block animate-pulse bg-divider ${rounded} ${className}`} />;
}

/** Wrap skeletons so screen readers hear one "Loading" message. */
export function SkeletonGroup({ label = "Loading", children, className = "" }) {
  return (
    <div role="status" aria-label={label} className={className}>
      {children}
    </div>
  );
}
