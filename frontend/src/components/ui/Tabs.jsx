import { useId, useRef } from "react";

/**
 * Accessible tabs (arrow keys move between tabs).
 * `tabs`: [{ id, label, count? }]. Render the active panel yourself and give
 * it `{...tabPanelProps(baseId, activeId)}` via the `children` render prop.
 */
export default function Tabs({ tabs, value, onChange, label, children, className = "" }) {
  const baseId = useId();
  const refs = useRef([]);

  function onKeyDown(event, index) {
    const last = tabs.length - 1;
    let next = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  }

  return (
    <div className={className}>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((tab, index) => {
          const selected = tab.id === value;
          return (
            <button
              key={tab.id}
              ref={(el) => (refs.current[index] = el)}
              id={`${baseId}-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`-mb-px inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition-colors ${
                selected ? "border-navy text-navy" : "border-transparent text-ink-3 hover:text-navy"
              }`}
            >
              {tab.label}
              {tab.count != null && <span className="tabular text-xs font-medium text-ink-3">{tab.count}</span>}
            </button>
          );
        })}
      </div>
      {children && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${value}`}
          aria-labelledby={`${baseId}-tab-${value}`}
          tabIndex={0}
          className="pt-4 focus:outline-none"
        >
          {children}
        </div>
      )}
    </div>
  );
}
