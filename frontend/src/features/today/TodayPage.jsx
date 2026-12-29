import { useCallback, useEffect, useState } from "react";
import { useCreate } from "../../components/layout/CreateMenu";
import { LoadError, useToast } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import JourneyCards from "./JourneyCards";
import TodayHero from "./TodayHero";
import TodaySteps, { StepsSkeleton } from "./TodaySteps";
import WeekCard from "./WeekCard";
import NudgeCard from "./NudgeCard";
import { TeamMessageCard } from "../engagement/TeamMessage";
import useIsDesktop from "../../lib/useIsDesktop";
import TodayAICard from "../ai/TodayAICard";
import ThirtyCard from "../thirty/ThirtyCard";
import PlanCard from "../plan/PlanCard";
import { getToday, setTaskDone, tickHabit, untickHabit } from "./todayService";

/**
 * Today. Desktop: design/screens/01-home/Main.html. Phone: Mobile.html.
 * "Plan your 2027" and the circle card are left out until those features
 * exist. 30 Days of Becoming: features/thirty/ThirtyCard. The Becoming AI card shows once a day for
 * members who turned it on.
 */
function localDateLabel() {
  return new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

export default function TodayPage() {
  const { user } = useAccount();
  const { openCreate, version } = useCreate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const desktop = useIsDesktop();

  const load = useCallback(async () => {
    try {
      setData(await getToday());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  function updateStep(step, done) {
    setData((current) => ({
      ...current,
      steps: current.steps.map((item) => (item.kind === step.kind && item.id === step.id ? { ...item, done } : item)),
    }));
  }

  async function toggle(step) {
    if (step.kind === "journal") {
      openCreate("journal", { body: step.body });
      return;
    }
    const key = `${step.kind}-${step.id}`;
    const done = !step.done;
    updateStep(step, done); // Feels instant; undone below if saving fails.
    setBusyId(key);
    try {
      if (step.kind === "habit") {
        await (done ? tickHabit(step.id) : untickHabit(step.id, data.date));
      } else {
        await setTaskDone(step.id, done);
      }
      load(); // Refresh the week and counts quietly.
    } catch (err) {
      updateStep(step, step.done);
      toast.show(err.message || "That didn't save. Please try again.", { tone: "error" });
    } finally {
      setBusyId(null);
    }
  }

  const steps = data?.steps ?? [];
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <div className="mx-auto flex max-w-content flex-col md:gap-7 md:px-8 md:pb-16 md:pt-6">
      <TodayHero
        name={data?.name ?? user?.name}
        photoId={user?.photo_id}
        dateLabel={data?.date_label ?? localDateLabel()}
        statement={data?.statement}
        done={doneCount}
        total={steps.length}
      />

      <div className="flex flex-col gap-3.5 px-4 py-[18px] md:gap-7 md:p-0">
        {error && !data ? (
          <LoadError what="today" onRetry={load} />
        ) : (
          <>
            <div className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-start md:gap-7">
              <div className="flex flex-col gap-3.5 md:flex-[3_1_520px] md:gap-4">
                {data && <TeamMessageCard />}
                {data && <PlanCard />}
                {data?.nudge && <NudgeCard nudge={data.nudge} onDone={() => setData((d) => ({ ...d, nudge: null }))} />}
                {data ? <TodaySteps steps={steps} busyId={busyId} onToggle={toggle} onAdd={openCreate} /> : <StepsSkeleton />}
              </div>
              {data && (
                <aside className="hidden flex-col gap-5 md:flex md:flex-[2_1_340px]">
                  <WeekCard week={data.week} />
                  {desktop && <ThirtyCard />}
                  {desktop && <TodayAICard />}
                </aside>
              )}
            </div>
            {data && !desktop && <ThirtyCard />}
            {data && !desktop && <TodayAICard />}
            {data && <JourneyCards journeys={data.journeys} />}
          </>
        )}
      </div>
    </div>
  );
}
