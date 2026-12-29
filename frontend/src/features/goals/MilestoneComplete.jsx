import { useEffect, useMemo, useState } from "react";
import { getJourney } from "../journeys/journeyService";
import CreatePostDialog from "../community/CreatePostDialog";
import ShareDialog from "../share/ShareDialog";

/**
 * The moment after reaching a stop: "You reached stop 5. Want to share it?"
 * (design/screens/04 MilestoneShare). Sharing outside Becoming works for any
 * journey, because the member chooses exactly what shows. Posting it to the
 * Becoming community is offered too, but only for a public journey.
 */
export default function MilestoneComplete({ milestone, onClose }) {
  const [journey, setJourney] = useState(null);
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    setJourney(null);
    setPosting(false);
    if (!milestone?.journey_id) return;
    getJourney(milestone.journey_id)
      .then((data) => setJourney(data.journey ?? data))
      .catch(() => {});
  }, [milestone]);

  const shared = useMemo(
    () => (milestone ? { id: milestone.id, title: milestone.title, journey_title: journey?.title } : null),
    [milestone, journey]
  );

  return (
    <>
      <ShareDialog
        open={Boolean(milestone) && !posting}
        milestone={milestone}
        onClose={onClose}
        onCommunity={journey?.visibility === "public" ? () => setPosting(true) : undefined}
      />
      <CreatePostDialog open={posting && Boolean(milestone)} milestone={shared} onClose={() => (setPosting(false), onClose())} />
    </>
  );
}
