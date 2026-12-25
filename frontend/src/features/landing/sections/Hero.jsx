import SunLogo from "../../../components/brand/SunLogo";
import Landscape, { DEFAULT_STOPS } from "../../../components/brand/Landscape";
import { Button } from "../../../components/ui";

const NAV_LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#community", label: "Community" },
  { href: "#how-it-works", label: "Becoming AI" },
  { href: "#organisations", label: "For organisations" },
];

export default function Hero() {
  return (
    <section className="relative overflow-hidden bg-navy text-cream">
      <div className="absolute inset-0" aria-hidden="true">
        <Landscape variant="night" path stops={DEFAULT_STOPS.slice(1)} className="h-[760px] md:h-[900px]" />
      </div>

      <header className="relative z-[2] md:absolute md:inset-x-0 md:top-0">
        <div className="mx-auto flex max-w-content items-center justify-between gap-9 px-[18px] py-4 md:flex-wrap md:justify-start md:px-8 md:py-[22px]">
          <SunLogo
            to="/"
            tone="light"
            label="Becoming, back to the top"
            markSize={28}
            textClassName="text-[20px] md:text-2xl"
            className="md:[&>svg]:h-8 md:[&>svg]:w-8"
          />
          <nav aria-label="Main" className="hidden gap-7 text-[15px] font-semibold lg:flex">
            {NAV_LINKS.map((link) => (
              <a key={link.label} href={link.href} className="text-cream no-underline opacity-90 hover:opacity-100">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex gap-2.5 md:ml-auto">
            <Button to="/login" variant="outline" size="nav" className="md:h-11 md:px-6 md:text-[15px]">
              Log in
            </Button>
            <Button to="/signup" variant="accent" size="md" className="hidden md:inline-flex">
              Start your journey
            </Button>
          </div>
        </div>
      </header>

      <div className="relative mx-auto flex max-w-content flex-col gap-[18px] px-5 pb-[300px] pt-10 md:gap-[26px] md:px-8 md:pb-[330px] md:pt-[170px]">
        <span className="hidden self-start text-sm font-bold text-amber md:inline-flex">● Your journey starts tonight</span>
        <h1 className="m-0 max-w-[820px] text-display-sm font-extrabold md:text-display">
          Who do you want to be a year from now?
        </h1>
        <p className="m-0 max-w-[600px] text-[17px] leading-[1.55] text-cream-soft md:text-lead-lg">
          <span className="md:hidden">Name the person. Becoming maps the path and walks it with you, one small step a day.</span>
          <span className="hidden md:inline">
            Name the person. Becoming maps the path, walks it with you one small step a day, and keeps every win you collect
            on the way.
          </span>
        </p>
        <div className="flex flex-wrap gap-3">
          <Button to="/signup" variant="accent" size="xl" className="w-full md:w-auto">
            Start your journey, free
          </Button>
          <Button href="#how-it-works" variant="outline" size="xl" className="hidden md:inline-flex">
            See how it works
          </Button>
        </div>
      </div>
    </section>
  );
}
