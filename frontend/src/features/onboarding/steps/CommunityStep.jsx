import { Users } from "lucide-react";
import CategoryPicker from "./CategoryPicker";
import StepHeading from "./StepHeading";

/**
 * The design lists Growth Circles to join. Circles arrive in Phase 2, so for
 * now people choose which kinds of circles they'd like suggested; we store
 * that and use it once circles exist.
 */
export default function CommunityStep({ draft, update }) {
  return (
    <div className="flex flex-col gap-3.5">
      <StepHeading step={6} title="Find your people">
        Growth Circles that match your interests. You can join later too.
      </StepHeading>
      <span className="text-[13px] font-medium">Which kinds of circles should we suggest?</span>
      <CategoryPicker
        label="Circle topics to suggest"
        value={draft.community_interests}
        onChange={(community_interests) => update({ community_interests })}
      />
      <div className="mt-1 flex gap-3 rounded-2xl bg-cream p-4">
        <Users size={18} strokeWidth={1.7} className="mt-0.5 flex-none text-navy" aria-hidden="true" />
        <p className="m-0 text-sm text-ink-2">
          Growth Circles are opening soon. When they do, we'll suggest ones that match what you picked here.
        </p>
      </div>
    </div>
  );
}
