import { Link } from "react-router-dom";
import { ArrowDownToLine, ArrowUpToLine, Check, Route, Trash2 } from "lucide-react";
import { Button, Select } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { COLOURS, KIND_LABELS, TEXT_SIZES } from "./boardLook";

const FIELD = "w-full rounded-field border border-field bg-white px-3 py-2 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy";
const SIZE_LABELS = { sm: "Small", md: "Medium", lg: "Large", xl: "Huge" };

/**
 * The right-hand panel in the editor (a sheet on phone): edit what's
 * selected, link it to a journey, size and order it.
 */
export default function ItemInspector({ item, journeys, onChange, onDelete, onForward, onBack, onTurnIntoJourney, onLinkExisting, onUnlink, onAchieved }) {
  const set = (field) => (event) => onChange({ [field]: event.target.value });
  const journey = item.journey_id ? journeys[item.journey_id] : null;
  const detailLabel = { aspiration: "Details (optional)", quote: "Who said it (optional)", image: "Caption (optional)" }[item.kind];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-ink-3">{KIND_LABELS[item.kind]}</span>
        <button type="button" aria-label="Delete from board" onClick={onDelete} className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-3 hover:bg-hover hover:text-danger">
          <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>

      {item.kind !== "image" && (
        <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
          {item.kind === "aspiration" ? "Aspiration" : item.kind === "quote" ? "Quote" : "Words"}
          <textarea
            rows={item.kind === "text" ? 2 : 3}
            value={item.text ?? ""}
            maxLength={200}
            onChange={set("text")}
            className={`${FIELD} resize-none font-normal`}
          />
          {!item.text?.trim() && <span className="text-danger">Write something, or delete this from the board.</span>}
        </label>
      )}

      {detailLabel && (
        <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
          {detailLabel}
          <input value={item.detail ?? ""} maxLength={200} onChange={set("detail")} className={`${FIELD} h-10 font-normal`} />
        </label>
      )}

      {item.kind === "text" && (
        <Select id="inspector-size" label="Size" value={item.size ?? "lg"} onChange={set("size")}>
          {Object.keys(TEXT_SIZES).map((key) => (
            <option key={key} value={key}>
              {SIZE_LABELS[key]}
            </option>
          ))}
        </Select>
      )}

      {item.kind === "aspiration" && (
        <>
          <Select id="inspector-category" label="Category" value={item.category ?? ""} onChange={set("category")}>
            <option value="">No category</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </Select>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 text-xs font-medium text-ink-2">Colour</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(COLOURS).map(([key, colour]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={colour.label}
                  aria-pressed={item.colour === key}
                  onClick={() => onChange({ colour: key })}
                  className={`h-8 w-8 rounded-full border-2 ${item.colour === key ? "border-navy" : "border-line"}`}
                  style={{ background: colour.bg }}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-2 rounded-2xl bg-cream p-3.5">
            <span className="text-xs font-semibold text-ink-2">Linked journey</span>
            {journey ? (
              <>
                <Link to={`/journeys/${journey.id}`} className="flex flex-col gap-0.5 rounded-xl border border-line bg-white px-3 py-2.5 text-navy no-underline hover:no-underline">
                  <span className="text-meta font-semibold">{journey.title}</span>
                  <span className="text-xs text-ink-3">
                    {journey.status === "completed" ? "Completed" : `${journey.stops_reached} of ${journey.stops_total} stops`}
                  </span>
                </Link>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" className="flex-1" onClick={onLinkExisting}>
                    Change
                  </Button>
                  <Button variant="ghost" size="sm" className="flex-1" onClick={onUnlink}>
                    Unlink
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="m-0 text-meta text-ink-2">Not linked yet. Turn this aspiration into a journey with goals and milestones you can act on.</p>
                <Button size="sm" onClick={onTurnIntoJourney} disabled={!item.text?.trim()}>
                  <Route size={15} strokeWidth={1.8} aria-hidden="true" />
                  Turn into a journey
                </Button>
                <Button variant="secondary" size="sm" onClick={onLinkExisting}>
                  Link an existing journey
                </Button>
              </>
            )}
          </div>
          <Button variant={item.achieved_on ? "secondary" : "ghost"} size="sm" onClick={() => onAchieved(!item.achieved_on)}>
            <Check size={15} strokeWidth={2} aria-hidden="true" />
            {item.achieved_on ? "Achieved · tap to undo" : "Mark achieved"}
          </Button>
        </>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-ink-3">Size and position</span>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["w", "Width", 40, 720],
            ["h", "Height", 24, 440],
          ].map(([field, label, min, max]) => (
            <label key={field} className="flex flex-col gap-1 text-xs text-ink-2">
              {label}
              <input
                type="number"
                min={min}
                max={max}
                value={Math.round(item[field])}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (!Number.isNaN(value)) onChange({ [field]: Math.min(max, Math.max(min, value)) });
                }}
                className={`${FIELD} h-10`}
              />
            </label>
          ))}
          <Button variant="secondary" size="sm" onClick={onForward}>
            <ArrowUpToLine size={14} strokeWidth={1.8} aria-hidden="true" />
            Bring forward
          </Button>
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowDownToLine size={14} strokeWidth={1.8} aria-hidden="true" />
            Send back
          </Button>
        </div>
      </div>
    </div>
  );
}
