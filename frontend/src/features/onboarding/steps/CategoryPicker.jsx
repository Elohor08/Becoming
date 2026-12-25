import { CATEGORIES } from "../../../lib/categories";

/** Toggle chips for the 10 development categories. */
export default function CategoryPicker({ value, onChange, label }) {
  function toggle(key) {
    onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {CATEGORIES.map((category) => {
        const on = value.includes(category.key);
        return (
          <button
            key={category.key}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(category.key)}
            className={`min-h-10 rounded-2xl border px-3 text-xs font-medium transition-colors md:rounded-[20px] md:px-3.5 md:text-[13px] ${
              on ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2 hover:bg-hover md:text-navy"
            }`}
          >
            {category.label}
          </button>
        );
      })}
    </div>
  );
}
