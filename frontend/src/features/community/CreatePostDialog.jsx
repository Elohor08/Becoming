import { useEffect, useState } from "react";
import { Flag, Flame, Globe, Image as ImageIcon, Link2, Lock, Repeat, Route, Users, X } from "lucide-react";
import { Avatar, Button, Checkbox, Chip, Dialog, Input, Select, Textarea, UploadButton, useToast } from "../../components/ui";
import { deleteFile, useFileUrl } from "../../services/files";
import { useAccount } from "../auth/AccountContext";
import { listJourneys } from "../profile/profileService";
import { createPost, getCircles } from "./communityService";
import { POST_TYPES, streakWords } from "./postTypes";

const PROMPTS = {
  progress: "What did you get done? Small steps count.",
  advice: "What are you stuck on? Give people enough to help.",
  lesson: "What did you learn, and how did you learn it?",
  win: "What are you celebrating?",
  resource: "What are you sharing, and who is it useful for?",
  question: "What would you like to ask?",
  new_journey: "What are you starting, and why now?",
};

const MAX_PICTURES = 4;

function Preview({ id, onRemove, small = false }) {
  const url = useFileUrl(id);
  return (
    <div className={`relative overflow-hidden rounded-[14px] bg-sand ${small ? "aspect-square" : ""}`}>
      {url ? <img src={url} alt="Picture for your post" className={`block w-full object-cover ${small ? "h-full" : "max-h-[240px]"}`} /> : <div className={small ? "h-full" : "h-[160px]"} />}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove picture"
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-navy hover:bg-white"
      >
        <X size={16} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * CreatePost.html / CreatePostM.html. A post goes to everyone, or to one of
 * your Growth Circles (only its members see it). Pass `circle` ({ id, name,
 * weekly_checkins }) to post into a circle, and `checkin` to start as the
 * weekly check-in. Pass `milestone` ({ id, title, journey_title }) to share
 * a completed milestone as a win. Pass `journey` ({ id, title, visibility })
 * to share an update from that journey, or `habit` ({ id, title, streak,
 * schedule }) to share how a habit is going. `title` and `note` (a line
 * shown above the form) let other pages, like a journal entry, explain
 * what is being shared.
 */
export default function CreatePostDialog({ open, onClose, onPosted, initialType = "progress", milestone = null, circle = null, checkin = false, initialBody = "", journey = null, habit = null, title = "", note = "" }) {
  const { user } = useAccount();
  const toast = useToast();
  const [type, setType] = useState(initialType);
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [images, setImages] = useState([]);
  const [journeys, setJourneys] = useState(null);
  const [journeyId, setJourneyId] = useState("");
  const [showJourney, setShowJourney] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [circles, setCircles] = useState(circle ? [circle] : []);
  const [circleId, setCircleId] = useState(circle?.id ?? "");
  const [isCheckin, setIsCheckin] = useState(checkin);

  useEffect(() => {
    if (!open) return;
    setType(milestone ? "win" : initialType);
    setBody(initialBody);
    setLink("");
    setShowLink(false);
    setImages([]);
    setJourneyId(journey?.visibility === "public" ? journey.id : "");
    setShowJourney(false);
    setError("");
    setCircleId(circle?.id ?? "");
    setIsCheckin(Boolean(checkin && circle?.weekly_checkins));
    setJourneys(null);
    if (!milestone) {
      getCircles({ tab: "mine" })
        .then((data) => setCircles(data.circles.length || !circle ? data.circles : [circle]))
        .catch(() => setCircles(circle ? [circle] : []));
    }
    listJourneys()
      .then((list) => setJourneys(list.filter((j) => j.visibility === "public")))
      .catch(() => setJourneys([]));
  }, [open, initialType, milestone, circle, checkin, initialBody, journey?.id, journey?.visibility]); // eslint-disable-line react-hooks/exhaustive-deps

  function close() {
    images.forEach((picture) => deleteFile(picture.id).catch(() => {})); // Not posted: the pictures go.
    onClose();
  }

  async function submit(event) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Write something to post.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const post = await createPost({
        type,
        body,
        link: link.trim() || null,
        image_upload_ids: images.map((picture) => picture.id),
        journey_id: milestone ? null : journeyId || null,
        milestone_id: milestone?.id ?? null,
        habit_id: habit?.id ?? null,
        circle_id: circleId || null,
        checkin: Boolean(circleId && isCheckin && chosenCircle?.weekly_checkins),
      });
      setImages([]);
      onPosted?.(post);
      toast.show(circleId ? `Posted to ${chosenCircle?.name ?? "your circle"}. Only its members can see it.` : "Posted. Anyone on Becoming can see it.");
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const chosenJourney = journeys?.find((j) => j.id === journeyId) ?? (journey && journey.id === journeyId ? journey : null);
  const privateJourney = journey && journey.visibility !== "public" ? journey : null;
  const chosenCircle = circles.find((c) => c.id === circleId);
  const audience = chosenCircle ? `Only members of ${chosenCircle.name} can see this` : "Anyone on Becoming can see this";
  const tool = "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-navy hover:bg-hover disabled:opacity-50";

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title || (milestone ? "Share your milestone" : habit ? "Share your progress" : journey ? "Share an update" : isCheckin && chosenCircle ? "Weekly check-in" : "Create post")}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
            {chosenCircle ? <Users size={13} strokeWidth={1.8} aria-hidden="true" /> : <Globe size={13} strokeWidth={1.8} aria-hidden="true" />}
            {audience}
          </span>
          <Button type="submit" form="create-post" size="sm" disabled={saving}>
            {saving ? "Posting…" : "Post"}
          </Button>
        </div>
      }
    >
      <form id="create-post" onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        {note && (
          <p className="m-0 flex items-start gap-2 rounded-[14px] bg-[#FBEFE3] px-3.5 py-3 text-[13px] text-ink-2">
            <Globe size={14} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            <span>{note}</span>
          </p>
        )}
        <div className="flex items-center gap-3">
          <Avatar name={user?.name} photoId={user?.photo_id} tone="forest" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] font-semibold text-navy">{user?.name}</span>
            {milestone || circles.length === 0 ? (
              <span className="text-xs text-ink-3">Public · posting to the community</span>
            ) : (
              <label className="flex items-center gap-1.5 text-xs text-ink-3">
                Post to
                <select
                  value={circleId}
                  onChange={(event) => (setCircleId(event.target.value), setIsCheckin(false))}
                  className="h-8 max-w-[220px] rounded-full border border-field bg-white px-2 text-xs font-medium text-navy"
                >
                  <option value="">Everyone (public)</option>
                  {circles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>

        {chosenCircle?.weekly_checkins && (
          <Checkbox checked={isCheckin} onChange={(event) => setIsCheckin(event.target.checked)}>
            This is my weekly check-in
          </Checkbox>
        )}

        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 p-0 text-[13px] font-medium text-navy">What kind of post is this?</legend>
          <div className="flex flex-wrap gap-1.5">
            {POST_TYPES.map((option) => (
              <Chip key={option.key} selected={type === option.key} onClick={() => setType(option.key)}>
                {option.label}
              </Chip>
            ))}
          </div>
        </fieldset>

        <Textarea
          aria-label="Your post"
          rows={4}
          maxLength={2000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={isCheckin && chosenCircle ? "What did you ship this week, and what's next?" : PROMPTS[type]}
          error={error || undefined}
        />

        {showLink && (
          <Input
            aria-label="Link"
            type="url"
            inputMode="url"
            maxLength={300}
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="Paste a link, e.g. tundekareem.dev/useeffect"
          />
        )}

        {images.length > 0 && (
          <div className={images.length === 1 ? "" : "grid grid-cols-2 gap-2 sm:grid-cols-4"}>
            {images.map((picture) => (
              <Preview
                key={picture.id}
                id={picture.id}
                small={images.length > 1}
                onRemove={() => (deleteFile(picture.id).catch(() => {}), setImages((list) => list.filter((p) => p.id !== picture.id)))}
              />
            ))}
          </div>
        )}

        {milestone && (
          <div className="flex items-center gap-3 rounded-[14px] border border-edge px-3.5 py-3">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
              <Flag size={16} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[13px] font-semibold text-navy">Milestone completed: {milestone.title}</span>
              {milestone.journey_title && <span className="text-xs text-ink-3">Journey: {milestone.journey_title}</span>}
            </span>
          </div>
        )}

        {habit && (
          <div className="flex items-center gap-3 rounded-[14px] border border-edge px-3.5 py-3">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
              <Repeat size={16} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[13px] font-semibold text-navy">{habit.title}</span>
              <span className="inline-flex items-center gap-1 text-xs text-ink-3">
                {habit.streak > 0 && <Flame size={12} strokeWidth={1.8} aria-hidden="true" />}
                {habit.streak > 0 ? streakWords(habit.streak, habit.unit) : "Habit"}
                {habit.schedule ? ` · ${habit.schedule}` : ""}
              </span>
            </span>
          </div>
        )}

        {privateJourney && !milestone && (
          <p className="m-0 flex items-start gap-2 rounded-[14px] bg-sand px-3.5 py-3 text-[13px] text-ink-2">
            <Lock size={14} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            <span>"{privateJourney.title}" is private, so it won't be linked to this post. Only what you write here is shared.</span>
          </p>
        )}

        {!milestone && chosenJourney && (
          <div className="flex items-center gap-3 rounded-[14px] border border-edge px-3.5 py-3">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
              <Route size={16} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13px] font-semibold text-navy">{chosenJourney.title}</span>
              <span className="text-xs text-ink-3">Connected journey</span>
            </span>
            <button
              type="button"
              aria-label="Remove connected journey"
              onClick={() => (setJourneyId(""), setShowJourney(false))}
              className="flex h-9 w-9 items-center justify-center rounded-full text-danger hover:bg-hover"
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}

        {!milestone && showJourney && !chosenJourney && (
          journeys && journeys.length === 0 ? (
            <p className="m-0 rounded-[14px] bg-sand px-3.5 py-3 text-[13px] text-ink-2">
              Only public journeys can be connected to a post. Make a journey public from its Edit page first.
            </p>
          ) : (
            <Select aria-label="Connect a journey" value={journeyId} onChange={(event) => setJourneyId(event.target.value)}>
              <option value="">Choose one of your public journeys</option>
              {(journeys || []).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
          )
        )}

        <div className="-mx-1 flex flex-wrap gap-1">
          {images.length < MAX_PICTURES && (
            <UploadButton purpose="post" onUploaded={(upload) => setImages((list) => [...list, upload].slice(0, MAX_PICTURES))} className={tool} label={images.length ? "Add another picture" : undefined}>
              <ImageIcon size={16} strokeWidth={1.8} aria-hidden="true" />
              {images.length ? `Add picture (${images.length}/${MAX_PICTURES})` : "Image"}
            </UploadButton>
          )}
          <button type="button" className={tool} onClick={() => setShowLink(true)} disabled={showLink}>
            <Link2 size={16} strokeWidth={1.8} aria-hidden="true" />
            Link
          </button>
          {!milestone && (
            <button type="button" className={tool} onClick={() => setShowJourney(true)} disabled={showJourney}>
              <Route size={16} strokeWidth={1.8} aria-hidden="true" />
              Journey
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
