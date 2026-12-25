import Landscape from "../brand/Landscape";

/** Friendly empty state: a small scene, a title, a line of help and an action. */
export default function EmptyState({ title, children, action, scene = "sunrise", className = "" }) {
  return (
    <div className={`flex flex-col items-center gap-4 px-6 py-10 text-center ${className}`}>
      <div className="w-full max-w-[280px] overflow-hidden rounded-dialog">
        <Landscape variant={scene} path className="h-[120px]" />
      </div>
      <div className="flex max-w-[420px] flex-col gap-1.5">
        <h2 className="m-0 text-xl font-extrabold text-navy">{title}</h2>
        {children && <p className="m-0 text-body text-ink-2">{children}</p>}
      </div>
      {action}
    </div>
  );
}
