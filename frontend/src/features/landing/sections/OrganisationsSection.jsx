import Landscape from "../../../components/brand/Landscape";
import { Button } from "../../../components/ui";

const COHORT = [
  { label: "React foundations", done: 38, total: 42, fill: "bg-amber" },
  { label: "First project shipped", done: 26, total: 42, fill: "bg-coral" },
  { label: "Portfolio published", done: 17, total: 42, fill: "bg-blush" },
];

export default function OrganisationsSection() {
  return (
    <section
      id="organisations"
      aria-labelledby="organisations-title"
      className="relative overflow-hidden bg-navy text-cream"
    >
      <div className="absolute inset-x-0 bottom-0 hidden md:block" aria-hidden="true">
        <Landscape variant="night" className="h-[260px]" />
      </div>
      <div className="relative mx-auto flex max-w-content flex-col gap-4 px-5 py-14 md:flex-row md:flex-wrap md:items-center md:gap-12 md:px-8 md:pb-[200px] md:pt-[110px]">
        <div className="flex flex-col gap-4 md:flex-[1_1_460px] md:gap-[18px]">
          <span className="text-sm font-bold text-amber">For schools, programmes and teams</span>
          <h2 id="organisations-title" className="m-0 text-[34px] font-extrabold leading-none tracking-[-0.03em] md:text-section">
            Guide a whole cohort up the same mountain.
          </h2>
          <p className="m-0 hidden text-lead text-cream-soft md:block">
            Give every member a path of their own, see who's moving and who needs a hand, and let people choose exactly what
            they share with you.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button to="/organisations" variant="light" size="lg" className="w-full md:w-auto">
              Becoming for organisations
            </Button>
            <Button to="/organisations" variant="outline" size="lg" className="hidden md:inline-flex">
              Book a demo
            </Button>
          </div>
        </div>

        <div className="hidden flex-col gap-3.5 rounded-sheet border border-cream/[.18] bg-cream/[.08] p-6 md:flex md:flex-[1_1_380px]">
          <span className="text-sm text-cream-dim">Frontend Fellowship · Cohort 4</span>
          {COHORT.map((row) => (
            <div key={row.label} className="flex flex-col gap-1.5">
              <span className="flex justify-between text-sm">
                <span>{row.label}</span>
                <span className="tabular text-cream-dim">
                  {row.done} of {row.total}
                </span>
              </span>
              <span
                role="progressbar"
                aria-label={row.label}
                aria-valuenow={row.done}
                aria-valuemin={0}
                aria-valuemax={row.total}
                className="block h-2.5 rounded-[5px] bg-cream/15"
              >
                <span
                  className={`block h-2.5 rounded-[5px] ${row.fill}`}
                  style={{ width: `${Math.round((row.done / row.total) * 100)}%` }}
                />
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
