import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Sparkles } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { getCheckin, saveCheckin } from "./planService";
import { CARD, Dot, dayMonth } from "./planParts";

function Tile({ big, small }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[16px] bg-cream p-4">
      <span className="font-display text-[26px] font-bold leading-none tracking-[-0.02em] text-navy">{big}</span>
      <span className="text-[13px] text-ink-2">{small}</span>
    </div>
  );
}

function shortDue(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function PlanCheckinPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [worked, setWorked] = useState("");
  const [blocked, setBlocked] = useState("");
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);

  function load() {
    setError(null);
    getCheckin(params.get("month"))
      .then((d) => {
        setData(d);
        setWorked(d.saved?.worked ?? "");
        setBlocked(d.saved?.blocked ?? "");
      })
      .catch(setError);
  }
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <LoadError what="your check-in" onRetry={load} />;
  if (!data) return <Skeleton className="m-4 h-[420px] md:mx-auto md:mt-6 md:max-w-content" rounded="rounded-card" />;
  if (!data.available)
    return (
      <div className="mx-auto flex max-w-content flex-col gap-4 px-4 pt-4 md:px-8 md:pt-10">
        <PhoneBackBar title="Monthly check-in" fallback="/plan" />
        <h1 className="m-0 font-display text-[32px] font-extrabold tracking-[-0.03em] text-navy">Not yet</h1>
        <p className="m-0 text-[15px] text-ink-2">Your first check-in is on {dayMonth(data.first)}, looking back at January.</p>
        <Button to="/plan" variant="secondary" className="self-start">
          Back to my plan
        </Button>
      </div>
    );

  const key = (o) => `${o.kind}:${o.id ?? ""}`;
  const toggle = (o) => setPicked((p) => (p.includes(key(o)) ? p.filter((k) => k !== key(o)) : [...p, key(o)]));
  const chosen = data.offers.filter((o) => picked.includes(key(o)));
  const habitChanges = chosen.filter((o) => o.kind === "lighter").length;
  const t = data.tiles;

  async function save() {
    setBusy(true);
    try {
      await saveCheckin({ month: data.month, worked, blocked, adjustments: chosen.map((o) => ({ kind: o.kind, id: o.id })) });
      toast.show(`Your ${data.month_name} check-in is saved.`);
      navigate(chosen.some((o) => o.kind === "add_action") ? "/plan/setup?step=3" : "/plan");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const saveNote = `${habitChanges ? `Saving changes ${habitChanges} habit. ` : ""}Your answers stay private. Your timeline shows that you checked in, never what you wrote.`;

  return (
    <div className="mx-auto flex max-w-content flex-col pb-28 md:gap-6 md:px-8 md:pb-16 md:pt-6">
      <PhoneBackBar title="Monthly check-in" fallback="/plan" />
      <header className="flex flex-col gap-1.5 px-4 pt-4 md:gap-2 md:p-0">
        <Link to="/plan" className="hidden text-[13px] font-semibold text-navy md:block">
          My {data.year} plan
        </Link>
        <span className="text-xs text-ink-2 md:hidden">{dayMonth(data.today)} · 15 minutes</span>
        <h1 className="m-0 font-display text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-navy md:text-[40px]">{data.month_name} check-in</h1>
        <p className="m-0 hidden text-[15px] text-ink-2 md:block">{dayMonth(data.today)} · 15 minutes · Only you can see this</p>
      </header>

      <div className="grid gap-4 px-4 pt-4 md:grid-cols-[minmax(0,1fr)_398px] md:items-start md:gap-5 md:p-0">
        <div className="flex flex-col gap-4">
          <section className={`flex flex-col gap-4 p-4 md:p-5 ${CARD}`}>
            <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">1. {data.month_name} at a glance</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile big={`${t.actions.done} of ${t.actions.target}`} small="weekly actions done" />
              <Tile big={t.milestones.count} small={t.milestones.count ? `${t.milestones.count === 1 ? "milestone" : "milestones"} reached: ${t.milestones.titles.join(", ")}` : "milestones reached"} />
              <Tile big={`${t.weeks.on_track} of ${t.weeks.total}`} small="weeks on track" />
              <Tile big={t.showed_up} small={`${t.showed_up === 1 ? "day" : "days"} you ticked something`} />
            </div>
            <div className="flex flex-col gap-1.5 rounded-[16px] border border-[#D9CCF2] bg-[#F1ECFB] p-4">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#4E3A91]">
                <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                Summary
              </span>
              <p className="m-0 text-sm text-navy">{data.summary}</p>
              <span className="text-xs text-ink-2">Based on your habit ticks and milestones. Your journal isn't used.</span>
            </div>
          </section>

          <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`}>
            <label htmlFor="worked" className="font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
              2. What worked?
            </label>
            <textarea id="worked" value={worked} maxLength={2000} rows={3} onChange={(e) => setWorked(e.target.value)} placeholder="e.g. Studying before work. Phone in the other room." className="w-full rounded-[14px] border border-field bg-white p-3.5 text-[15px] text-navy" />
          </section>

          <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`}>
            <label htmlFor="blocked" className="font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
              3. What got in the way?
            </label>
            <textarea id="blocked" value={blocked} maxLength={2000} rows={3} onChange={(e) => setBlocked(e.target.value)} placeholder="e.g. The deadline week. I skipped the gym to code late." className="w-full rounded-[14px] border border-field bg-white p-3.5 text-[15px] text-navy" />
          </section>

          <section className={`flex flex-col gap-3 p-4 md:p-5 ${CARD}`} aria-labelledby="adjust-title">
            <h2 id="adjust-title" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">
              4. One adjustment for {data.next_month}
            </h2>
            {data.saved?.adjustments?.length > 0 && <p className="m-0 text-[13px] text-ink-2">You already made {data.saved.adjustments.length} {data.saved.adjustments.length === 1 ? "adjustment" : "adjustments"} this month.</p>}
            {data.offers.map((o) => {
              const on = picked.includes(key(o));
              return (
                <label key={key(o)} className={`flex cursor-pointer items-start gap-3 rounded-[14px] bg-white p-4 ${on ? "border-2 border-navy" : "border border-line"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(o)} className="mt-0.5 h-5 w-5 flex-none accent-navy" />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-navy">{o.title}</span>
                    <span className="text-xs text-ink-2">{o.detail}</span>
                  </span>
                </label>
              );
            })}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          {data.quarter.milestones.length > 0 && (
            <section className={`flex flex-col gap-3 p-5 ${CARD}`}>
              <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">Q{data.quarter.q} so far</h2>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {data.quarter.milestones.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="flex items-center gap-2 font-semibold text-navy">
                      <Dot scene={m.scene} />
                      {m.title}
                    </span>
                    <span className={m.done ? "font-semibold text-[#1F6B3D]" : "text-ink-2"}>{m.done ? "Done" : m.due_date ? `Due ${shortDue(m.due_date)}` : "Open"}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className={`hidden flex-col gap-3 p-5 md:flex ${CARD}`}>
            <p className="m-0 text-sm text-ink-2">{saveNote}</p>
            <Button variant="accent" size="lg" onClick={save} disabled={busy}>
              Save my check-in
            </Button>
          </section>
          <p className="m-0 text-xs text-ink-2 md:hidden">{saveNote}</p>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream px-4 py-3 md:hidden">
        <Button variant="accent" size="lg" className="w-full" onClick={save} disabled={busy}>
          Save my check-in
        </Button>
      </div>
    </div>
  );
}
