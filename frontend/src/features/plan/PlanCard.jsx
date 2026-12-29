import { useEffect, useState } from "react";
import { Button } from "../../components/ui";
import { PlanHero } from "./planParts";
import { getPlanStatus } from "./planService";

/** Today: "Plan your 2027", from November to March or while a draft waits. */
export default function PlanCard() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let alive = true;
    getPlanStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!status?.suggest) return null;
  const draft = status.state === "draft";
  return (
    <PlanHero className="rounded-card" labels={false}>
      <div className="flex flex-col gap-2 p-5">
        <span className="text-xs font-bold text-[#F2A93B]">Plan your {status.year} · about 20 minutes</span>
        <h2 className="m-0 font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-cream">
          {draft ? `Finish planning your ${status.year}` : `What will you focus on in ${status.year}?`}
        </h2>
        <p className="m-0 text-sm text-[#E9E2DA]">Pick 2 or 3 journeys, give their milestones a quarter, and plan your weeks.</p>
        <Button to="/plan/setup" variant="light" size="sm" className="mt-1 self-start">
          {draft ? "Carry on" : "Start planning"}
        </Button>
      </div>
    </PlanHero>
  );
}
