import { Plus, Sparkle } from "lucide-react";
import StepHeading from "./StepHeading";

const MAX = 8;

export default function AspirationsStep({ draft, update, errors }) {
  const rows = draft.aspirations;

  function setRow(index, value) {
    const next = [...rows];
    next[index] = value;
    update({ aspirations: next });
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading step={5} title="What are you working towards?">
        Add a few aspirations. They become the start of your first vision board.
      </StepHeading>
      <div className="flex flex-col gap-2">
        {rows.map((value, index) => (
          <div key={index} className="flex items-center gap-2.5">
            <Sparkle size={16} strokeWidth={1.7} className="flex-none text-amber" aria-hidden="true" />
            <input
              type="text"
              aria-label={`Aspiration ${index + 1}`}
              value={value}
              maxLength={80}
              placeholder="e.g. Run a 10K"
              onChange={(event) => setRow(index, event.target.value)}
              className="h-10 w-full rounded-field border border-field bg-white px-2.5 text-sm text-navy placeholder:text-ink-3/70"
            />
          </div>
        ))}
      </div>
      {errors.aspirations && (
        <span role="alert" className="text-meta font-medium text-danger">
          {errors.aspirations}
        </span>
      )}
      {rows.length < MAX && (
        <button
          type="button"
          onClick={() => update({ aspirations: [...rows, ""] })}
          className="inline-flex h-9 items-center gap-1.5 self-start rounded-full px-3.5 text-[13px] font-medium text-coral hover:bg-hover"
        >
          <Plus size={16} strokeWidth={1.7} aria-hidden="true" />
          Add another
        </button>
      )}
    </div>
  );
}
