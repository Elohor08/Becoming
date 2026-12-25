/** Small toggle group, e.g. Today / Week. `options`: [{ value, label }]. */
export default function SegmentedControl({ options, value, onChange, label, className = "" }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex rounded-field bg-sand p-0.5 ${className}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`h-[30px] rounded-[10px] px-3 text-xs font-semibold transition-colors ${
              active ? "bg-white text-navy shadow-toggle" : "bg-transparent text-ink-3 hover:text-navy"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
