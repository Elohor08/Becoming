import { Link } from "react-router-dom";
import { Globe, Lock, Plus } from "lucide-react";
import { journeyStops } from "../../components/brand/Landscape";
import JourneyLandscape from "./JourneyLandscape";
import { STATUS_STYLE, cardDetail, countStops, stopBadge, visionLine } from "./journeyLabels";

const BADGE = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[14px] px-2.5 py-1 text-xs font-bold";

export function StatusBadge({ status }) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.active;
  return <span className={`${BADGE} ${style.classes}`}>{style.label}</span>;
}

export function VisibilityBadge({ visibility }) {
  const Icon = visibility === "public" ? Globe : Lock;
  return (
    <span className={`${BADGE} bg-[rgba(20,33,61,.75)] text-cream`}>
      <Icon size={13} strokeWidth={2} aria-hidden="true" />
      {visibility === "public" ? "Public" : "Only you"}
    </span>
  );
}

/** One journey in the list (JourneysList.html). */
export default function JourneyCard({ journey }) {
  const stops = journeyStops(countStops(journey.stops_reached ?? 0, journey.stops_total ?? 0));
  const detail = cardDetail(journey);
  return (
    <Link
      to={`/journeys/${journey.id}`}
      className="flex h-full flex-col overflow-hidden rounded-[24px] bg-white text-ink no-underline shadow-[0_10px_30px_rgba(20,33,61,.07)] transition-transform hover:-translate-y-0.5"
    >
      <div className="relative">
        <JourneyLandscape coverId={journey.cover_id} variant={journey.scene} path stops={stops} className="h-[140px] md:h-[170px]" />
        <span className="absolute left-3.5 top-3">
          <span className={`${BADGE} bg-white/[.92] text-navy`}>{stopBadge(journey)}</span>
        </span>
        <span className="absolute right-3.5 top-3">
          <VisibilityBadge visibility={journey.visibility} />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 px-[18px] pb-[18px] pt-4">
        <span className="font-display text-xl font-extrabold leading-[1.15] tracking-[-0.01em] text-navy">{journey.title}</span>
        <span className="text-meta text-ink-3">{visionLine(journey)}</span>
        <span className="mt-auto flex items-center justify-between gap-2 pt-1">
          <StatusBadge status={journey.status} />
          {detail && <span className="truncate text-meta text-ink-3">{detail}</span>}
        </span>
      </div>
    </Link>
  );
}

export function NewJourneyCard() {
  return (
    <Link
      to="/journeys/new"
      className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-[24px] border-2 border-dashed border-[#E3D5C7] p-6 text-center no-underline transition-colors hover:bg-white/60"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-coral text-white">
        <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span className="font-display text-xl font-extrabold text-navy">Start a new journey</span>
      <span className="text-meta text-ink-3">From scratch, or from something on your vision.</span>
    </Link>
  );
}
