import { useCallback, useEffect, useState } from "react";
import { useCreate } from "../../components/layout/CreateMenu";
import { LoadError, useToast } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import JourneyCards from "./JourneyCards";
import TodayHero from "./TodayHero";
import TodaySteps, { StepsSkeleton, YesterdaySteps } from "./TodaySteps";
import { RearrangeDialog, useDragOrder } from "../habits/HabitOrder";
import { saveHabitOrder } from "../habits/habitService";
import WeekCard from "./WeekCard";
import NudgeCard from "./NudgeCard";
import { TeamMessageCard } from "../engagement/TeamMessage";
import useIsDesktop from "../../lib/useIsDesktop";
import TodayAICard from "../ai/TodayAICard";
import ThirtyCard from "../thirty/ThirtyCard";
import PlanCard from "../plan/PlanCard";
import GuideCard from "../guide/GuideCard";
import { getToday, setTaskDone, tickHabit, untickHabit } from "./todayService";
import { markTicked } from "../../lib/install";
import { isOffline, queueTick, savedToday, saveToday, settledTick, SYNCED_EVENT, syncTicks, pendingTicks, withPending } from "../../lib/offline";
import { WifiOff } from "lucide-react";

/**
 * Today. Desktop: design/screens/01-home/Main.html. Phone: Mobile.html.
 * "Plan your 2027" and the circle card are left out until those features
 * exist. 30 Days of Becoming: features/thirty/ThirtyCard. The Becoming AI card shows once a day for
 * members who turned it on.
 */
function localDateLabel() {
  return new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

function localISODate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "You're offline" note over a Today saved on this device. */
function SavedNote({ at, date, dateLabel }) {
  const when = new Date(at);
  const time = when.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const sameDay = date === localISODate();
  return (
    <p role="status" className="m-0 flex items-start gap-2 rounded-2xl border border-[#EEDDB8] bg-[#FFFBF2] px-3.5 py-2.5 text-meta text-[#6E4210]">
      <WifiOff size={16} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
      <span>
        {sameDay
          ? `Showing Today as it was at ${time}.`
          : `Showing ${dateLabel}, saved before you lost your connection.`}
      </span>
    </p>
  );
}

export default function TodayPage() {
  const { user } = useAccount();
  const { openCreate, version } = useCreate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [savedAt, setSavedAt] = useState(null); // Showing the copy kept on this device.
  const desktop = useIsDesktop();
  const userId = user?.id;

  const load = useCallback(async () => {
    try {
      const fresh = await getToday();
      if (userId) saveToday(userId, fresh);
      setData(withPending(fresh));
      setSavedAt(null);
      setError("");
      if (pendingTicks().length) syncTicks();
    } catch (err) {
      const saved = isOffline(err) && userId ? savedToday(userId) : null;
      if (saved) {
        setData(withPending(saved.data));
        setSavedAt(saved.at);
        setError("");
      } else {
        setError(err.message);
      }
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load, version]);

  // Ticks from while offline went through: show the server's own counts.
  useEffect(() => {
    window.addEventListener(SYNCED_EVENT, load);
    window.addEventListener("online", load);
    return () => {
      window.removeEventListener(SYNCED_EVENT, load);
      window.removeEventListener("online", load);
    };
  }, [load]);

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
    const change = { kind: step.kind, id: step.id, date: data.date, done, was: step.done };
    try {
      if (savedAt || navigator.onLine === false) throw new TypeError("offline");
      if (step.kind === "habit") {
        await (done ? tickHabit(step.id, data.date) : untickHabit(step.id, data.date));
      } else {
        await setTaskDone(step.id, done);
      }
      settledTick(change);
      load(); // Refresh the week and counts quietly.
    } catch (err) {
      if (isOffline(err)) {
        // Kept on this device; sent when the connection comes back.
        queueTick(change);
        if (done) markTicked();
      } else {
        updateStep(step, step.done);
        toast.show(err.message || "That didn't save. Please try again.", { tone: "error" });
      }
    } finally {
      setBusyId(null);
    }
  }

  // Step 57: tick a habit missed yesterday.
  async function tickLate(step) {
    const date = data.yesterday.date;
    const dropIt = () =>
      setData((current) => ({ ...current, yesterday: { ...current.yesterday, habits: current.yesterday.habits.filter((h) => h.id !== step.id) } }));
    const change = { kind: "habit", id: step.id, date, done: true, was: false };
    setBusyId(`late-${step.id}`);
    try {
      if (savedAt || navigator.onLine === false) throw new TypeError("offline");
      await tickHabit(step.id, date);
      settledTick(change);
      dropIt();
      toast.show(`${step.title} ticked for yesterday.`);
      load();
    } catch (err) {
      if (isOffline(err)) {
        queueTick(change);
        dropIt();
        markTicked();
      } else {
        toast.show(err.message || "That didn't save. Please try again.", { tone: "error" });
      }
    } finally {
      setBusyId(null);
    }
  }

  // Step 57: drag habits into any order; a tap on the grip opens the arrows list.
  const [rearranging, setRearranging] = useState(false);
  const habitSteps = (data?.steps ?? []).filter((s) => s.kind === "habit");
  function showOrder(ids) {
    setData((current) => {
      const habits = Object.fromEntries(current.steps.filter((s) => s.kind === "habit").map((s) => [s.id, s]));
      const queue = ids.map((id) => habits[id]).filter(Boolean);
      return { ...current, steps: current.steps.map((s) => (s.kind === "habit" ? queue.shift() ?? s : s)) };
    });
  }
  async function keepOrder(ids) {
    try {
      await saveHabitOrder(ids);
    } catch (err) {
      toast.show(err.message || "The new order didn't save. Please try again.", { tone: "error" });
      load();
    }
  }
  const order = useDragOrder({
    group: "today-habits",
    ids: habitSteps.map((s) => s.id),
    onMove: showOrder,
    onDrop: keepOrder,
    onTap: () => setRearranging(true),
  });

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
                {savedAt && <SavedNote at={savedAt} date={data.date} dateLabel={data.date_label} />}
                {data && !savedAt && <TeamMessageCard />}
                {data && !savedAt && <PlanCard />}
                {data && !savedAt && <GuideCard />}
                {data?.nudge && <NudgeCard nudge={data.nudge} onDone={() => setData((d) => ({ ...d, nudge: null }))} />}
                {data && !savedAt && <YesterdaySteps yesterday={data.yesterday} busyId={busyId} onTick={tickLate} />}
                {data ? (
                  <TodaySteps steps={steps} busyId={busyId} onToggle={toggle} onAdd={openCreate} order={habitSteps.length > 1 && !savedAt ? order : null} />
                ) : (
                  <StepsSkeleton />
                )}
              </div>
              {data && (
                <aside className="hidden flex-col gap-5 md:flex md:flex-[2_1_340px]">
                  <WeekCard week={data.week} />
                  {desktop && !savedAt && <ThirtyCard />}
                  {desktop && !savedAt && <TodayAICard />}
                </aside>
              )}
            </div>
            {data && !desktop && !savedAt && <ThirtyCard />}
            {data && !desktop && !savedAt && <TodayAICard />}
            {data && <JourneyCards journeys={data.journeys} />}
          </>
        )}
      </div>
      <RearrangeDialog open={rearranging} onClose={() => setRearranging(false)} habits={habitSteps} onSaved={showOrder} />
    </div>
  );
}
