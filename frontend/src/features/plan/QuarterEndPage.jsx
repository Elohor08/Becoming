import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flag, Repeat } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { closeQuarter, getQuarter } from "./planService";
import { CARD, Dot, PlanHero, dayMonth, ink } from "./planParts";

const MONTHS = { 1: "January to March", 2: "April to June", 3: "July to September", 4: "October to December" };

export default function QuarterEndPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [carry, setCarry] = useState([]);
  const [busy, setBusy] = useState(false);

  function load() {
    setError(null);
    getQuarter(params.get("q"))
      .then((d) => {
        setData(d);
        setCarry(d.open.map((o) => o.id));
      })
      .catch(setError);
  }
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <LoadError what="your quarter" onRetry={load} />;
  if (!data) return <Skeleton className="m-4 h-[420px] md:mx-auto md:mt-6 md:max-w-content" rounded="rounded-card" />;

  const q = data.quarter;
  const total = data.reached.length + data.open.length;
  const line = `${data.reached.length} of ${total} ${total === 1 ? "milestone" : "milestones"} reached, and ${data.actions_done.toLocaleString()} weekly ${data.actions_done === 1 ? "action" : "actions"} done.`;
  const carried = data.open.filter((o) => carry.includes(o.id));

  async function start() {
    setBusy(true);
    try {
      await closeQuarter(q, data.next ? carry : []);
      toast.show(data.next ? `Q${data.next} has started.` : "Your year is done. Well walked.");
      navigate("/plan");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-content flex-col gap-4 px-4 pb-24 pt-4 md:gap-5 md:px-8 md:pb-16 md:pt-6">
      <PhoneBackBar title={`Quarter ${q}`} fallback="/plan" />
      <PlanHero tone="sunrise" className="rounded-[24px] md:rounded-card">
        <div className="flex min-h-[200px] flex-col items-center gap-2 px-4 pb-20 pt-6 text-center md:min-h-[340px] md:gap-3 md:pt-10">
          <span className="text-xs font-bold uppercase tracking-[0.08em] text-navy md:text-sm">
            Quarter {q} · {data.ended ? "Done" : "So far"}
          </span>
          <h1 className="m-0 max-w-[760px] font-display text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-navy md:text-[52px]">
            {data.ended ? "A quarter of your year, walked." : `Your Q${q}, so far.`}
          </h1>
          <p className="m-0 hidden max-w-[560px] text-[17px] text-navy/85 md:block">{line}</p>
        </div>
      </PlanHero>
      <p className="m-0 text-sm text-ink-2 md:hidden">{line}</p>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_466px] md:items-start md:gap-5">
        <section className={`flex flex-col p-4 md:p-5 ${CARD}`} aria-labelledby="reached-title">
          <h2 id="reached-title" className="m-0 border-b border-divider pb-3 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
            What you reached
          </h2>
          {total === 0 && <p className="m-0 py-4 text-sm text-ink-2">No milestones were planned for Q{q}.</p>}
          {data.reached.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-b border-divider py-3.5 last:border-b-0">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[12px]" style={{ background: `${ink(r.scene)}1f`, color: ink(r.scene) }} aria-hidden="true">
                <Flag size={17} strokeWidth={1.8} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-semibold text-navy">{r.title}</span>
                <span className="text-[13px] text-ink-2">
                  Reached {dayMonth(r.completed_on, false)}
                  {r.weeks_early > 0 ? ` · ${r.weeks_early} ${r.weeks_early === 1 ? "week" : "weeks"} early` : ""}
                </span>
              </span>
              <span className="flex-none rounded-[10px] bg-[#E3F2E8] px-2.5 py-1 text-xs font-semibold text-[#1F6B3D]">Reached</span>
            </div>
          ))}
          {data.open.map((o) => {
            const on = carry.includes(o.id);
            return (
              <div key={o.id} className="flex items-center gap-3 border-b border-divider py-3.5 last:border-b-0">
                <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[12px]" style={{ background: `${ink(o.scene)}1f`, color: ink(o.scene) }} aria-hidden="true">
                  <Repeat size={17} strokeWidth={1.8} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-semibold text-navy">{o.title}</span>
                  <span className="text-[13px] text-ink-2">Not reached yet</span>
                </span>
                {data.next && !data.closed ? (
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCarry((c) => (on ? c.filter((id) => id !== o.id) : [...c, o.id]))}
                    className={`flex-none rounded-[10px] px-2.5 py-1 text-xs font-semibold ${on ? "bg-[#FDF0D5] text-[#6E4210]" : "border border-line bg-white text-ink-2"}`}
                  >
                    {on ? `Carried to Q${data.next}` : `Carry to Q${data.next}`}
                  </button>
                ) : (
                  <span className="flex-none rounded-[10px] bg-sand px-2.5 py-1 text-xs font-semibold text-ink-2">Open</span>
                )}
              </div>
            );
          })}
        </section>

        <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`}>
          {data.next ? (
            <>
              <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
                Up next: Q{data.next} · {MONTHS[data.next]}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {[...data.up_next.map((u) => ({ ...u, carried: u.carried })), ...(data.closed ? [] : carried.map((c) => ({ ...c, carried: true })))].map((u) => (
                  <li key={u.id} className="flex items-center gap-2.5 text-[15px] text-navy">
                    <Dot scene={u.scene} />
                    {u.title}
                    {u.carried ? " (carried over)" : ""}
                  </li>
                ))}
                {data.up_next.length === 0 && carried.length === 0 && <li className="text-sm text-ink-2">Nothing planned for Q{data.next} yet.</li>}
              </ul>
            </>
          ) : (
            <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">That's your year.</h2>
          )}
          {data.closed ? (
            <Button to="/plan" variant="secondary" className="self-start">
              Back to my plan
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button variant="accent" size="lg" onClick={start} disabled={busy || !data.ended}>
                {data.next ? `Start Q${data.next}` : "Close the year"}
              </Button>
              {data.next && (
                <Button to="/plan/setup?step=2" variant="secondary" size="lg" className="!border-2 !border-navy">
                  Adjust Q{data.next} first
                </Button>
              )}
            </div>
          )}
          {!data.ended && !data.closed && <p className="m-0 text-xs text-ink-2">You can start Q{data.next ?? q} once this quarter ends.</p>}
        </section>
      </div>
    </div>
  );
}
