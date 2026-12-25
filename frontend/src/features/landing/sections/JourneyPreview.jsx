import Landscape from "../../../components/brand/Landscape";
import { Button } from "../../../components/ui";

/** Illustrative journey card ("Your path" section). Sample content. */
export default function JourneyPreview() {
  return (
    <div className="overflow-hidden rounded-card bg-white shadow-hero-strong">
      <div className="relative">
        <Landscape
          variant="sunrise"
          path
          className="h-[220px] md:h-[330px]"
          title="A journey drawn as a path over sunrise hills: three stops done, you are at the fourth, the summit flag ahead"
        />
        <span className="absolute left-5 top-[18px] inline-flex items-center rounded-[20px] bg-white/90 px-3 py-1.5 text-[13px] font-bold text-navy">
          Stop 4 of 7
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-4 md:px-6 md:py-[22px]">
        <div>
          <div className="font-display text-[19px] font-extrabold tracking-[-0.02em] text-navy md:text-2xl">
            Become a Frontend Developer
          </div>
          <div className="text-sm text-ink-3">Next stop: publish your portfolio · Friday</div>
        </div>
        <Button to="/signup" variant="primary" size="md" className="text-cream">
          Continue
        </Button>
      </div>
    </div>
  );
}
