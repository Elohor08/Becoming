import { useState } from "react";
import { Button, Dialog, LoadError, Skeleton } from "../../components/ui";
import { AssistProblem, DISCLAIMER, Thinking, TurnOnNote } from "./assist";
import { tilesFor, useReview } from "./insightParts";
import { AIBadge } from "./parts";

function Body({ start, onPick }) {
  const { data, loadError, writing, writeError, load, write } = useReview("month", start);
  if (loadError) return <LoadError what="your month" onRetry={load} />;
  if (!data) return <Skeleton className="h-[220px] rounded-card" />;
  const review = data.review;
  return (
    <div className="flex flex-col gap-3">
      {data.periods.length > 1 && (
        <select
          aria-label="Month"
          value={data.start}
          onChange={(event) => onPick(event.target.value)}
          className="h-10 w-full rounded-field border border-line bg-white px-3 text-sm text-navy md:w-[220px]"
        >
          {data.periods.map((p, index) => (
            <option key={p.start} value={p.start}>
              {index === 0 ? `${p.label} (so far)` : p.label}
            </option>
          ))}
        </select>
      )}
      {data.state === "first" || data.state === "empty" ? (
        <p className="m-0 text-sm text-ink-2">There&rsquo;s nothing to summarise for {data.label} yet. Tick a habit or finish a task, and come back.</p>
      ) : (
        <>
          <div className="rounded-[16px] border border-ai-border bg-white p-4">
            <AIBadge>{data.first_look ? `${data.label.split(" ")[0]} so far` : data.label}</AIBadge>
            <div className="mt-2">
              {writing ? (
                <Thinking label="Becoming AI is summarising your month…" />
              ) : writeError ? (
                <AssistProblem error={writeError} onRetry={() => write(false)} />
              ) : data.state === "off" ? (
                <TurnOnNote what="monthly summaries" />
              ) : data.state === "no_permission" ? (
                <p className="m-0 text-sm text-ink-2">Let Becoming AI use your journeys or habits in Companion → Settings and privacy to summarise your month.</p>
              ) : (
                <p className="m-0 text-[15px] leading-relaxed text-navy">{review?.summary}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {tilesFor(data).map((tile) => (
              <div key={tile.label} className="rounded-[14px] bg-[#FFF3E6] p-3">
                <span className="block text-xs text-ink-2">{tile.label}</span>
                <span className="mt-1 block font-display text-xl font-bold text-navy">{tile.value}</span>
              </div>
            ))}
          </div>
          <p className="m-0 text-xs text-ink-3">{DISCLAIMER}</p>
        </>
      )}
    </div>
  );
}

/** "Summarise my month" on the Timeline (Timeline.html): the monthly review, in short. */
export default function MonthSummary({ open, onClose }) {
  const [start, setStart] = useState("");
  if (!open) return null;
  const pick = (value) => setStart(value);
  const full = `/companion/insights?view=month${start ? `&start=${start}` : ""}`;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Summarise my month"
      size="md"
      footer={
        <div className="flex w-full flex-col-reverse gap-2 md:flex-row md:justify-end">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button to={full}>Open the full review</Button>
        </div>
      }
    >
      <Body key={start} start={start} onPick={pick} />
    </Dialog>
  );
}
