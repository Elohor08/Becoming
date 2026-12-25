import { Button } from "../../../components/ui";

export default function ClosingSection() {
  return (
    <section aria-labelledby="closing-title" className="bg-cream">
      <div className="mx-auto flex max-w-[900px] flex-col items-center gap-4 px-5 py-16 text-center md:gap-[22px] md:px-8 md:py-[120px]">
        <h2
          id="closing-title"
          className="m-0 text-[40px] font-extrabold leading-none tracking-[-0.035em] text-navy md:text-closing"
        >
          The person you're becoming is waiting.
        </h2>
        <p className="m-0 hidden text-[19px] text-ink-3 md:block">Start with one sentence about who you want to be.</p>
        <Button to="/signup" variant="accent" size="xl" className="w-full md:hidden">
          Start your journey
        </Button>
        <Button to="/signup" variant="accent" size="2xl" className="hidden md:inline-flex">
          Start your journey, free
        </Button>
        <span className="hidden text-sm text-ink-3 md:inline">Free for individuals · Your journal stays private</span>
      </div>
    </section>
  );
}
