import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toPng } from "html-to-image";
import { ArrowRight, Check, ChevronRight, Download } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Checkbox, Skeleton, useToast } from "../../components/ui";
import { shortDate } from "../../lib/dates";
import useIsDesktop from "../../lib/useIsDesktop";
import { createEntry } from "../journal/journalService";
import BoardCanvas from "./BoardCanvas";
import { TurnIntoJourneyDialog } from "./JourneyLinkDialogs";
import { finishReview, getBoard, markAchieved } from "./visionService";

/** design/screens/05-vision-boards/VisionReview.html and VisionReviewM.html */
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

export default function VisionReviewPage() {
  const { id } = useParams();
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const toast = useToast();
  const exportRef = useRef(null);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState("");
  const [turning, setTurning] = useState(null);
  const [reflection, setReflection] = useState("");
  const [toJournal, setToJournal] = useState(false);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    getBoard(id)
      .then((data) => (data.is_owner ? setBoard(data) : setError("We couldn't find that vision board.")))
      .catch((err) => setError(err.message));
  }, [id]);

  const merge = (saved) => setBoard((b) => ({ ...b, ...saved, is_owner: true }));

  async function achieve(item, value) {
    try {
      merge(await markAchieved(id, item.id, value));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  async function exportImage() {
    try {
      const url = await toPng(exportRef.current, { width: exportRef.current.offsetWidth, height: exportRef.current.offsetHeight, pixelRatio: 2, style: { transform: "none" } });
      const link = document.createElement("a");
      link.href = url;
      link.download = `${board.title.replace(/[^\w\- ]+/g, "").trim() || "vision-board"}.png`;
      link.click();
    } catch {
      toast.show("We couldn't make the picture. Try again.", { tone: "error" });
    }
  }

  async function finish() {
    setFinishing(true);
    try {
      if (toJournal && reflection.trim()) {
        await createEntry({ title: `Reflecting on ${board.title}`.slice(0, 120), body: reflection.trim(), tags: ["vision"] });
      }
      await finishReview(id);
      toast.show(toJournal && reflection.trim() ? "Review done. Your reflection is in your journal." : "Review done. See you next month.");
      navigate("/vision");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setFinishing(false);
    }
  }

  if (error) {
    return (
      <>
        <PhoneBackBar title="Review" fallback="/vision" />
        <div className="mx-auto max-w-[1176px] p-4 md:px-6 md:pt-8">
          <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
            {error}
          </p>
        </div>
      </>
    );
  }
  if (!board) {
    return (
      <>
        <PhoneBackBar title="Review" fallback="/vision" />
        <div className="mx-auto grid max-w-[1176px] gap-4 p-4 md:grid-cols-[1.5fr_1fr] md:px-6 md:pt-8">
          <Skeleton className="h-[380px] w-full" rounded="rounded-dialog" />
          <Skeleton className="h-[380px] w-full" rounded="rounded-dialog" />
        </div>
      </>
    );
  }

  const aspirations = board.items.filter((i) => i.kind === "aspiration");
  const open = aspirations.filter((i) => !i.achieved_on);
  const achieved = aspirations.filter((i) => i.achieved_on);
  const turningItem = aspirations.find((i) => i.id === turning) ?? null;

  return (
    <>
      <PhoneBackBar
        title="Review"
        fallback={`/vision/${id}`}
        action={
          <button type="button" aria-label="Download board" onClick={exportImage} className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover">
            <Download size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        }
      />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-4 px-4 pb-10 pt-2 md:px-6 md:pb-16 md:pt-5">
        {desktop && (
          <>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-meta text-ink-3">
              <Link to="/vision" className="text-ink-3">
                Vision boards
              </Link>
              <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
              <Link to={`/vision/${id}`} className="text-ink-3">
                {board.title}
              </Link>
              <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
              <span className="text-navy" aria-current="page">
                Review
              </span>
            </nav>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">{board.title}</h1>
                <p className="mb-0 mt-1 text-sm text-ink-2">
                  Vision board · {board.visibility === "public" ? "Public" : "Private"} · {aspirations.length} aspiration{aspirations.length === 1 ? "" : "s"}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={exportImage}>
                <Download size={15} strokeWidth={1.8} aria-hidden="true" />
                Export
              </Button>
            </div>
          </>
        )}
        {!desktop && <h1 className="m-0 font-display text-xl font-bold text-navy">{board.title}</h1>}

        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className={`p-3 ${CARD}`}>
            <BoardCanvas ref={exportRef} board={board} journeys={board.journeys} />
          </div>

          <div className="flex flex-col gap-4">
            <section className={CARD} aria-labelledby="review-heading">
              <div className="flex flex-wrap items-baseline gap-2 border-b border-divider px-4 py-3.5">
                <h2 id="review-heading" className="m-0 text-[15px] font-semibold text-navy">
                  Review your aspirations
                </h2>
                <span className="text-xs text-ink-3">Monthly{board.last_reviewed_on ? ` · last done ${shortDate(board.last_reviewed_on)}` : ""}</span>
              </div>
              {aspirations.length === 0 && (
                <p className="m-0 px-4 py-4 text-sm text-ink-2">
                  This board has no aspirations yet. <Link to={`/vision/${id}`}>Add some</Link> and come back.
                </p>
              )}
              <ul className="m-0 list-none p-0">
                {open.map((item) => {
                  const journey = item.journey_id ? board.journeys[item.journey_id] : null;
                  return (
                    <li key={item.id} className="flex flex-col gap-2 border-b border-divider px-4 py-3.5 last:border-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col">
                          <span className="text-sm font-semibold text-navy">{item.text}</span>
                          <span className="text-xs text-ink-3">
                            {journey ? (journey.status === "completed" ? "Journey completed" : `${journey.stops_reached} of ${journey.stops_total} stops`) : "Not linked yet"}
                          </span>
                        </div>
                        {journey ? (
                          <Link to={`/journeys/${journey.id}`} className="inline-flex max-w-[55%] flex-none items-center gap-1 text-right text-xs text-coral hover:underline">
                            <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
                            <span className="truncate">{journey.title}</span>
                          </Link>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => setTurning(item.id)}>
                            Turn into journey
                          </Button>
                        )}
                      </div>
                      <div>
                        <Button variant="ghost" size="sm" onClick={() => achieve(item, true)}>
                          <Check size={14} strokeWidth={2} aria-hidden="true" />
                          Mark achieved
                        </Button>
                      </div>
                    </li>
                  );
                })}
                {achieved.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3.5 last:border-0">
                    <span className="min-w-0 text-sm font-semibold text-navy">{item.text}</span>
                    <button
                      type="button"
                      onClick={() => achieve(item, false)}
                      title="Tap to undo"
                      className="flex-none rounded-lg bg-coral-tint px-2 py-0.5 text-[11px] font-semibold text-coral"
                    >
                      Achieved · {monthYear(item.achieved_on)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={`flex flex-col gap-3 p-4 ${CARD}`}>
              <label htmlFor="reflection" className="text-meta font-medium text-navy">
                Reflect on this board
              </label>
              <textarea
                id="reflection"
                rows={4}
                value={reflection}
                maxLength={5000}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="What's moved since last time? What still matters?"
                className="w-full resize-y rounded-field border border-field bg-white px-3 py-2.5 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
              />
              <Checkbox checked={toJournal} onChange={(e) => setToJournal(e.target.checked)} disabled={!reflection.trim()}>
                Save as a private journal entry
              </Checkbox>
            </section>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" to={`/vision/${id}`}>
                Edit board
              </Button>
              <Button size="sm" onClick={finish} disabled={finishing}>
                {finishing ? "Finishing…" : "Finish review"}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <TurnIntoJourneyDialog
        open={Boolean(turningItem)}
        onClose={() => setTurning(null)}
        boardId={id}
        item={turningItem}
        defaultCategory={board.category}
        onLinked={(saved, journey) => {
          merge(saved);
          setTurning(null);
          toast.show("Journey created from your aspiration.", { action: { label: "Open", onClick: () => navigate(`/journeys/${journey.id}`) } });
        }}
      />
    </>
  );
}
