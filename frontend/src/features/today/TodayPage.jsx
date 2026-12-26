import { useCallback, useEffect, useState } from "react";
import { useCreate } from "../../components/layout/CreateMenu";
import { Button, useToast } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import JourneyCards from "./JourneyCards";
import TodayHero from "./TodayHero";
import TodaySteps, { StepsSkeleton } from "./TodaySteps";
import WeekCard from "./WeekCard";
import { getToday, setTaskDone, tickHabit, untickHabit } from "./todayService";

/**
 * Today. Desktop: design/screens/01-home/Main.html. Phone: Mobile.html.
 * "Plan your 2027", "30 Days of Becoming", the Becoming AI card and the circle
 * card are left out until those features exist (Phases 4, 5, 8 and 2).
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
        dateLabel={data?.date_label ?? localDateLabel()}
        statement={data?.statement}
        done={doneCount}
        total={steps.length}
      />

      <div className="flex flex-col gap-3.5 px-4 py-[18px] md:gap-7 md:p-0">
        {error && !data ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-[24px] bg-white p-5">
            <p className="m-0 text-[15px] text-ink-2">We couldn't load today. {error}</p>
            <Button size="sm" onClick={load}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-start md:gap-7">
              <div className="md:flex-[3_1_520px]">
                {data ? <TodaySteps steps={steps} busyId={busyId} onToggle={toggle} onAdd={openCreate} /> : <StepsSkeleton />}
              </div>
              {data && (
                <aside className="hidden flex-col gap-5 md:flex md:flex-[2_1_340px]">
                  <WeekCard week={data.week} />
                </aside>
              )}
            </div>
            {data && <JourneyCards journeys={data.journeys} />}
          </>
        )}
      </div>
    </div>
  );
}
