import { Link } from "react-router-dom";
import Landscape from "../../components/brand/Landscape";
import { categoryLabel } from "../../lib/categories";
import { monthLabel } from "../../lib/dates";

/**
 * "Your journeys" from Main.html (grid) and Mobile.html (swipeable row).
 * Stops (milestones) arrive with the Journeys step; until then cards say so.
 */
function JourneyCard({ journey }) {
  const detail = journey.target_month ? `Aiming for ${monthLabel(journey.target_month)}` : categoryLabel(journey.category);
  return (
    <Link
      to="/journeys"
      className="flex flex-col overflow-hidden rounded-[24px] bg-white text-ink no-underline shadow-[0_10px_30px_rgba(20,33,61,.08)] transition-transform hover:-translate-y-0.5"
    >
      <div className="relative">
        <Landscape variant={journey.scene} path stops={[]} className="h-[150px]" />
        <span className="absolute left-3.5 top-3 rounded-[14px] bg-white/[.92] px-2.5 py-1 text-xs font-bold text-navy">No stops yet</span>
      </div>
      <div className="flex flex-col gap-1 px-[18px] py-4">
        <span className="font-display text-[19px] font-extrabold tracking-[-0.01em] text-navy">{journey.title}</span>
        <span className="text-meta text-ink-3">{detail}</span>
      </div>
    </Link>
  );
}

export default function JourneyCards({ journeys }) {
  return (
    <section aria-labelledby="journeys-title" className="flex flex-col gap-3.5">
      <div className="mt-2 flex items-baseline justify-between md:mt-0">
        <h2 id="journeys-title" className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-navy md:text-[28px]">
          Your journeys
        </h2>
        <Link to="/journeys/new" className="hidden text-sm font-bold text-coral no-underline md:inline">
          New journey +
        </Link>
      </div>

      {journeys.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-[24px] bg-white p-5 md:flex-row md:items-center md:justify-between">
          <p className="m-0 text-[15px] text-ink-2">Start a journey toward who you want to become.</p>
          <Link
            to="/journeys/new"
            className="inline-flex h-10 items-center rounded-full bg-navy px-[18px] text-[13px] font-bold text-white no-underline"
          >
            Start a journey
          </Link>
        </div>
      ) : (
        <ul className="-mx-4 m-0 flex list-none gap-3 overflow-x-auto p-0 px-4 pb-1.5 md:mx-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] md:gap-5 md:overflow-visible md:px-0">
          {journeys.map((journey) => (
            <li key={journey.id} className="flex-[0_0_280px] md:flex-auto">
              <JourneyCard journey={journey} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
