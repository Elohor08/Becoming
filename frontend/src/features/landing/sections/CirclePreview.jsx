import Landscape from "../../../components/brand/Landscape";
import { AvatarStack } from "../../../components/ui";

const MEMBERS = [
  { name: "T K", tone: "blue" },
  { name: "C E", tone: "amber" },
  { name: "I M", tone: "green" },
  { name: "N A", tone: "rose" },
];

/** Illustrative Growth Circle card ("Your people" section). Sample content. */
export default function CirclePreview() {
  return (
    <div className="relative overflow-hidden rounded-card shadow-hero">
      <Landscape variant="dusk" className="h-[340px] md:h-[380px]" />
      <div className="absolute inset-x-6 bottom-6 flex flex-col gap-3 rounded-dialog bg-white p-[18px]">
        <div className="flex items-center gap-2.5">
          <AvatarStack people={MEMBERS} />
          <span className="text-sm font-bold text-navy">Frontend Builders Lagos · 31 checked in this week</span>
        </div>
        <p className="m-0 text-body text-ink">
          <strong>Ibrahim:</strong> Got paid for my first client project. Six months ago I couldn't centre a div.
        </p>
      </div>
    </div>
  );
}
