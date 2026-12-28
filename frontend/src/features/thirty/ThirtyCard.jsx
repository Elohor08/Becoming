import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui";
import ThirtyDaysJoin from "./ThirtyDaysJoin";
import { Dots } from "./thirtyParts";
import { getProgramme, hideProgramme } from "./thirtyService";

const lower = (text) => (text ? text[0].toLowerCase() + text.slice(1) : "");

/**
 * Today's "30 Days of Becoming" card (Main.html): the day, the dots and
 * today's step. Before starting, a small invitation (and, once after
 * onboarding, the ThirtyDaysJoin dialog).
 */
export default function ThirtyCard() {
  const [data, setData] = useState(null);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let live = true;
    getProgramme()
      .then((result) => {
        if (!live) return;
        setData(result);
        setInviting(result.invite);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!data) return null;
  const p = data.programme;
  const box = "flex flex-col gap-3 rounded-[24px] bg-white p-[22px] no-underline hover:shadow-card";

  if (p && p.status !== "done") {
    const tag = p.status === "paused" ? "Paused" : p.pace === "own" ? `Week ${p.this_week}` : `Day ${p.day}`;
    const line = p.status === "paused" ? "On hold until you're ready." : p.today ? `Today: ${lower(p.today.title)}` : "This week's steps are done.";
    return (
      <Link to="/thirty-days" className={box}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-display text-xl font-extrabold text-navy">30 Days of Becoming</span>
          <span className="text-meta font-bold text-coral">{tag}</span>
        </span>
        {p.pace !== "own" && <Dots day={p.day} days={p.days} light />}
        <span className="text-sm text-[#1F1D2B]">{line}</span>
      </Link>
    );
  }

  if (!p && data.card) {
    return (
      <>
        <section aria-labelledby="thirty-card" className="flex flex-col gap-3 rounded-[24px] bg-white p-[22px]">
          <h2 id="thirty-card" className="m-0 font-display text-xl font-extrabold text-navy">
            30 Days of Becoming
          </h2>
          <p className="m-0 text-sm text-[#1F1D2B]">A guided month: one small step a day, from who you want to become to real progress.</p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="accent" onClick={() => setInviting(true)}>
              See how it works
            </Button>
            <Button size="sm" variant="ghost" onClick={() => hideProgramme().then(() => setData({ ...data, card: false }))}>
              Not for me
            </Button>
          </div>
        </section>
        <ThirtyDaysJoin open={inviting} onClose={() => setInviting(false)} />
      </>
    );
  }
  return <ThirtyDaysJoin open={inviting} onClose={() => setInviting(false)} />;
}
