import { useEffect, useMemo, useState } from "react";
import { Flag, Share2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Dialog, ProgressSegments } from "../../components/ui";
import { getJourney } from "../journeys/journeyService";
import CreatePostDialog from "../community/CreatePostDialog";

/**
 * The moment after reaching a stop (SystemStates.html, "Milestone complete"):
 * how far along the journey you now are. "Share update" posts it to the
 * community as a win, but only for a public journey.
 */
export default function MilestoneComplete({ milestone, onClose }) {
  const navigate = useNavigate();
  const [journey, setJourney] = useState(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    setJourney(null);
    if (!milestone?.journey_id) return;
    getJourney(milestone.journey_id)
      .then((data) => setJourney(data.journey ?? data))
      .catch(() => {});
  }, [milestone]);

  const shareable = journey?.visibility === "public";
  const shared = useMemo(
    () => (milestone ? { id: milestone.id, title: milestone.title, journey_title: journey?.title } : null),
    [milestone, journey]
  );
  const reached = journey?.stops_reached;
  const total = journey?.stops_total;

  return (
    <>
    <Dialog
      open={Boolean(milestone) && !sharing}
      onClose={onClose}
      size="sm"
      title="Milestone complete"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          {shareable && (
            <Button variant="secondary" size="sm" onClick={() => setSharing(true)}>
              <Share2 size={14} strokeWidth={2} aria-hidden="true" />
              Share update
            </Button>
          )}
          {milestone?.on_timeline && !shareable && (
            <Button variant="secondary" size="sm" onClick={() => (onClose(), navigate("/timeline"))}>
              See your timeline
            </Button>
          )}
          <Button size="sm" onClick={onClose} autoFocus>
            Continue
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <span className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-progress-tint text-progress" aria-hidden="true">
          <Flag size={26} strokeWidth={1.8} />
        </span>
        <p className="m-0 text-sm text-ink-2">
          {milestone?.title}.
          {journey && total ? ` That's ${reached} of ${total} on ${journey.title}.` : ""}
          {milestone?.on_timeline ? " Added to your timeline." : ""}
        </p>
        {journey && total > 0 && <ProgressSegments done={reached} total={total} />}
      </div>
    </Dialog>
    <CreatePostDialog open={sharing && Boolean(milestone)} milestone={shared} onClose={() => (setSharing(false), onClose())} />
    </>
  );
}
