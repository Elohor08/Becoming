import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button, useToast } from "../../components/ui";
import CreatePostDialog from "../community/CreatePostDialog";
import { weekStops } from "./thirtyParts";
import { lighterWeek, startProgramme } from "./thirtyService";

/** ThirtyDaysDone.html (desktop) and ThirtyDaysDoneM.html (phone). */
export default function ThirtyDaysDone({ programme: p, onRestart }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const s = p.summary;

  async function act(action, then) {
    setBusy(true);
    try {
      await action();
      then();
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const tiles = [
    [s.showed_up, `of ${s.of_days} days showed up`],
    [s.journeys, s.journeys === 1 ? "journey started" : "journeys started"],
    [s.checkins, s.checkins === 1 ? "habit check-in" : "habit check-ins"],
    [s.milestones, s.milestones === 1 ? "milestone reached" : "milestones reached"],
  ];
  const shareText = `I finished 30 Days of Becoming: I showed up on ${s.showed_up} of ${s.of_days} days${s.checkins ? ` and ticked my habits ${s.checkins} times` : ""}. On to the next 30.`;

  return (
    <div className="mx-auto flex max-w-[976px] flex-col md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <section aria-labelledby="done-title" className="relative overflow-hidden md:rounded-hero">
        <Landscape path labelFill="#14213D" stops={weekStops(5, { labels: true })} className="h-[360px] md:h-[420px]" />
        <button
          type="button"
          onClick={() => navigate("/home")}
          aria-label="Back to Today"
          className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy md:hidden"
        >
          <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div className="absolute inset-x-5 top-[64px] flex flex-col items-center gap-2 text-center md:top-12">
          <span className="text-xs font-bold uppercase tracking-[0.1em] text-navy md:text-sm">You did it{p.name ? `, ${p.name}` : ""}</span>
          <h1 id="done-title" className="m-0 text-[34px] font-extrabold leading-none tracking-[-0.035em] text-navy md:text-[60px]">
            30 days of becoming, done.
          </h1>
          <p className="m-0 hidden max-w-[560px] text-[17px] text-navy/85 md:block">
            You started with a sentence about who you want to be. Look at what you built around it.
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-3.5 px-4 py-[18px] md:gap-6 md:p-0">
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-4 md:gap-4">
          {tiles.map(([number, label]) => (
            <li key={label} className="flex flex-col gap-1 rounded-[24px] bg-white p-[18px]">
              <span className="font-display text-[34px] font-extrabold leading-none text-navy">{number}</span>
              <span className="text-meta text-ink-2">{label}</span>
            </li>
          ))}
        </ul>

        <div className="grid gap-3.5 md:grid-cols-2 md:gap-5">
          {p.blocker && (
            <section aria-labelledby="blocker-title" className="flex flex-col gap-3 rounded-[24px] bg-white p-5 md:p-6">
              <h2 id="blocker-title" className="m-0 font-display text-[22px] font-bold text-navy">
                What you said got in the way
              </h2>
              <p className="m-0 text-[15px] text-[#1F1D2B]">
                &ldquo;{p.blocker}&rdquo; <span className="text-ink-2">· your week 4 reflection, private</span>
              </p>
              <div>
                <Button variant="secondary" onClick={() => act(lighterWeek, () => toast.show("Lighter week on: one evening nudge a day for your habits."))} disabled={busy}>
                  Make my habits lighter for a week
                </Button>
              </div>
            </section>
          )}
          <section aria-labelledby="next-title" className={`flex flex-col gap-3 rounded-[24px] bg-navy p-5 text-cream md:p-6 ${p.blocker ? "" : "md:col-span-2"}`}>
            <h2 id="next-title" className="m-0 font-display text-[22px] font-bold text-white">
              What&rsquo;s next?
            </h2>
            <p className="m-0 text-[15px] text-cream/90">Plan your next 30 days, or carry on at your own pace. Either way, your path keeps going.</p>
            <div className="flex flex-col items-start gap-2.5 md:flex-row">
              <Button variant="accent" size="lg" onClick={() =>
                  act(
                    async () => onRestart(await startProgramme()),
                    () => (window.scrollTo(0, 0), toast.show(`Round ${p.round + 1} started. Steps you've already done stay done.`))
                  )
                } disabled={busy}>
                Plan my next 30 days
              </Button>
              <Button variant="outline" size="lg" onClick={() => setSharing(true)}>
                Share my 30 days
              </Button>
            </div>
          </section>
        </div>
      </div>
      <CreatePostDialog
        open={sharing}
        onClose={() => setSharing(false)}
        onPosted={() => (setSharing(false), toast.show("Shared with the community."))}
        initialType="win"
        initialBody={shareText}
      />
    </div>
  );
}
