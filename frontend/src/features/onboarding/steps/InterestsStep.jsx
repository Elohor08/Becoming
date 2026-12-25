import CategoryPicker from "./CategoryPicker";
import StepHeading from "./StepHeading";

export default function InterestsStep({ draft, update, errors }) {
  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading step={3} title="What do you want to grow in?">
        Pick as many as you like.<span className="hidden md:inline"> We use these for journeys, circles and people to meet.</span>
      </StepHeading>
      <CategoryPicker label="Development areas" value={draft.interests} onChange={(interests) => update({ interests })} />
      {errors.interests ? (
        <span role="alert" className="text-meta font-medium text-danger">
          {errors.interests}
        </span>
      ) : (
        <span className="text-meta text-ink-3" aria-live="polite">
          {draft.interests.length} selected
        </span>
      )}
    </div>
  );
}
