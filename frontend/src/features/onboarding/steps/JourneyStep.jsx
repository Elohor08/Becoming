import { Input, Select } from "../../../components/ui";
import { CATEGORIES } from "../../../lib/categories";
import StepHeading from "./StepHeading";

export default function JourneyStep({ draft, update, errors }) {
  const journey = draft.journey;
  const set = (fields) => update({ journey: { ...journey, ...fields } });
  const aspirations = draft.aspirations.map((a) => a.trim()).filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <StepHeading step={7} title="Start your first journey">
        Pick an aspiration to turn into action. You'll add goals next.
      </StepHeading>
      {aspirations.length > 0 && (
        <Select
          id="journey-aspiration"
          label="From aspiration"
          value={journey.aspiration}
          onChange={(event) => set({ aspiration: event.target.value })}
        >
          <option value="">Start from scratch</option>
          {aspirations.map((aspiration) => (
            <option key={aspiration} value={aspiration}>
              {aspiration}
            </option>
          ))}
        </Select>
      )}
      <Input
        id="journey-title"
        label="Journey title"
        placeholder="e.g. Become a Frontend Developer"
        value={journey.title}
        maxLength={120}
        onChange={(event) => set({ title: event.target.value })}
        error={errors.title}
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Select
          id="journey-category"
          label="Category"
          value={journey.category}
          onChange={(event) => set({ category: event.target.value })}
        >
          {CATEGORIES.map((category) => (
            <option key={category.key} value={category.key}>
              {category.label}
            </option>
          ))}
        </Select>
        <Input
          id="journey-target"
          label="Target date (optional)"
          type="month"
          value={journey.target_month}
          onChange={(event) => set({ target_month: event.target.value })}
          error={errors.target_month}
        />
      </div>
    </div>
  );
}
