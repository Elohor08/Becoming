import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, ExternalLink, Flag, Flame, Heart, MessageSquare, Pencil, Pin, Repeat, Repeat2, Route, ShieldAlert, Trash2 } from "lucide-react";
import { Avatar, Button, Dialog, Input, Textarea, useToast } from "../../components/ui";
import { identityHeading } from "../../lib/identity";
import { useFileUrl } from "../../services/files";
import OptionsMenu from "../safety/OptionsMenu";
import ReportDialog from "../safety/ReportDialog";
import { removeContent } from "../safety/safetyService";
import { createPost, deletePost, editPost, setEncouraged, setSaved } from "./communityService";
import { postTime, postType, streakWords } from "./postTypes";

function linkLabel(href) {
  try {
    const url = new URL(href);
    return (url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "")).slice(0, 60);
  } catch {
    return href;
  }
}

function PostImage({ id }) {
  const url = useFileUrl(id);
  return (
    <div className="mt-3 overflow-hidden rounded-[14px] bg-sand">
      {url ? <img src={url} alt="" className="block max-h-[420px] w-full object-cover" /> : <div className="h-[220px]" aria-hidden="true" />}
    </div>
  );
}

function GridImage({ id, className = "" }) {
  const url = useFileUrl(id);
  return (
    <div className={`overflow-hidden bg-sand ${className}`}>
      {url ? <img src={url} alt="" className="block h-full w-full object-cover" /> : null}
    </div>
  );
}

/** One to four pictures (Step 64): one fills the width, more share a grid. */
function PostImages({ ids }) {
  if (!ids?.length) return null;
  if (ids.length === 1) return <PostImage id={ids[0]} />;
  const three = ids.length === 3;
  return (
    <div className={`mt-3 grid h-[260px] grid-cols-2 gap-0.5 overflow-hidden rounded-[14px] md:h-[340px] ${ids.length > 2 ? "grid-rows-2" : ""}`}>
      {ids.map((id, index) => (
        <GridImage key={id} id={id} className={three && index === 0 ? "row-span-2" : ""} />
      ))}
    </div>
  );
}

/** The post a repost points at, as a small card. */
function RepostedCard({ original, linked = true }) {
  if (!original) return null;
  if (original.missing) {
    return <p className="mb-0 mt-3 rounded-[14px] border border-dashed border-edge px-3.5 py-3 text-[13px] text-ink-3">This post is no longer available.</p>;
  }
  const kind = postType(original.type);
  const images = original.image_ids?.length ? original.image_ids : original.image_id ? [original.image_id] : [];
  const box = "mt-3 block rounded-[14px] border border-edge bg-white px-3.5 py-3 no-underline";
  const Wrapper = linked ? Link : "div";
  const wrapperProps = linked ? { to: `/community/posts/${original.id}`, className: `${box} hover:bg-hover` } : { className: box };
  return (
    <Wrapper {...wrapperProps}>
      <span className="flex items-center gap-2">
        <Avatar name={original.author.name} photoId={original.author.photo_id} tone="green" size="sm" />
        <span className="min-w-0 truncate text-[13px] font-semibold text-navy">{original.author.name}</span>
        <span className="flex-none text-xs text-ink-3">· {postTime(original.created_at)}</span>
      </span>
      <span className={`mt-2 inline-flex rounded-lg px-[7px] py-0.5 text-[11px] font-semibold ${kind.chip}`}>{kind.label}</span>
      <span className="mt-1.5 line-clamp-4 block whitespace-pre-line break-words text-sm leading-relaxed text-navy">{original.body}</span>
      {images.length > 0 && <PostImages ids={images} />}
      {original.habit && <AttachedHabit habit={original.habit} />}
      {original.journey && <AttachedJourney post={original} />}
    </Wrapper>
  );
}

function AttachedJourney({ post }) {
  const { journey, milestone } = post;
  if (!journey) return null;
  const stops = journey.stops_total ? ` · ${journey.stops_reached} of ${journey.stops_total}` : "";
  return (
    <div className="mt-3 flex items-center gap-3 rounded-[14px] border border-edge bg-white px-3 py-2.5 md:px-3.5 md:py-3">
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
        {milestone ? <Flag size={16} strokeWidth={1.8} aria-hidden="true" /> : <Route size={16} strokeWidth={1.8} aria-hidden="true" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[13px] font-semibold text-navy">{milestone ? `Milestone completed: ${milestone.title}` : journey.title}</span>
        <span className="text-xs text-ink-3">
          {milestone ? `Journey: ${journey.title}${stops}` : `Connected journey${journey.stops_total ? ` · ${journey.stops_reached} of ${journey.stops_total} milestones` : ""}`}
        </span>
      </span>
    </div>
  );
}

function AttachedHabit({ habit }) {
  if (!habit) return null;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-[14px] border border-edge bg-white px-3 py-2.5 md:px-3.5 md:py-3">
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
        <Repeat size={16} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[13px] font-semibold text-navy">{habit.title}</span>
        <span className="inline-flex flex-wrap items-center gap-1 text-xs text-ink-3">
          {habit.streak > 0 && <Flame size={12} strokeWidth={1.8} aria-hidden="true" />}
          {habit.streak > 0 ? streakWords(habit.streak, habit.unit) : "Habit"}
          {habit.schedule ? ` · ${habit.schedule}` : ""}
        </span>
      </span>
    </div>
  );
}

/**
 * One post (CommunityFeed.html). Encourage and Save update straight away
 * and undo themselves if the server says no.
 */
export default function PostCard({ post: initial, onRemoved, onReply, showCircle = true, canModerate = false }) {
  const toast = useToast();
  const [post, setPost] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reporting, setReporting] = useState(null);
  const [moderating, setModerating] = useState(false);
  const [modReason, setModReason] = useState("");
  // Editing your own post (Step 40): the words and the link only.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ body: "", link: "" });
  const [editError, setEditError] = useState({});
  const [saving, setSaving] = useState(false);
  // Reposting (Step 64): a repost of a repost reposts the original.
  const [reposting, setReposting] = useState(false);
  const [repostWords, setRepostWords] = useState("");
  const [repostBusy, setRepostBusy] = useState(false);
  const target = post.repost && !post.repost.missing ? post.repost : post.repost ? null : post;
  const canRepost = Boolean(target && !target.is_mine && !target.circle && target.visibility === "public");
  const type = postType(post.type);
  const author = post.author;
  const profileLink = author.username ? `/u/${author.username}` : null;
  const subtitle = [author.headline ? identityHeading(author.headline) : null, author.following ? "Followed by you" : null].filter(Boolean).join(" · ");
  const discussion = `/community/posts/${post.id}`;
  const replies = post.reply_count ?? 0;
  const circleLink = showCircle && post.circle && (
    <>
      {subtitle && " · "}
      <Link to={`/community/circles/${post.circle.id}`} className="text-ink-3 no-underline hover:underline">
        {post.circle.name}
      </Link>
    </>
  );

  useEffect(() => setPost(initial), [initial]);

  async function toggleEncourage() {
    const on = !post.encouraged;
    const before = post;
    setPost({ ...post, encouraged: on, encourage_count: post.encourage_count + (on ? 1 : -1) });
    try {
      const result = await setEncouraged(post.id, on);
      setPost((current) => ({ ...current, ...result }));
    } catch (error) {
      setPost(before);
      toast.show(error.message, { tone: "error" });
    }
  }

  async function toggleSave() {
    const on = !post.saved;
    setPost({ ...post, saved: on });
    try {
      await setSaved(post.id, on);
      toast.show(on ? "Saved. Find it under Saved posts." : "Removed from Saved posts.");
      if (!on) onRemoved?.(post.id, "unsaved");
    } catch (error) {
      setPost((current) => ({ ...current, saved: !on }));
      toast.show(error.message, { tone: "error" });
    }
  }

  async function repost() {
    setRepostBusy(true);
    try {
      await createPost({ type: target.type, body: repostWords.trim(), repost_of: target.id });
      const mark = (p) => ({ ...p, reposted: true, repost_count: (p.repost_count ?? 0) + 1 });
      setPost((current) => (current.repost ? { ...current, repost: mark(current.repost) } : mark(current)));
      setReposting(false);
      toast.show("Reposted. People who follow you will see it.");
    } catch (error) {
      toast.show(error.message, { tone: "error" });
    } finally {
      setRepostBusy(false);
    }
  }

  async function moderate() {
    setDeleting(true);
    try {
      await removeContent(post.circle.id, { target_type: "post", target_id: post.id, reason: modReason.trim() || null });
      setModerating(false);
      toast.show("Post removed. The author has been told why.");
      onRemoved?.(post.id, "deleted");
    } catch (error) {
      toast.show(error.message, { tone: "error" });
    } finally {
      setDeleting(false);
    }
  }

  function startEdit() {
    setDraft({ body: post.body, link: post.link ?? "" });
    setEditError({});
    setEditing(true);
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (!draft.body.trim()) {
      setEditError({ body: "Write something to post." });
      return;
    }
    setSaving(true);
    setEditError({});
    try {
      const saved = await editPost(post.id, draft.body.trim(), draft.link.trim());
      setPost((current) => ({ ...current, body: saved.body, link: saved.link, edited: saved.edited }));
      setEditing(false);
      toast.show("Post updated.");
    } catch (error) {
      const field = /address/i.test(error.message) ? "link" : "body";
      if (error.status === 422) setEditError({ [field]: error.message });
      else toast.show(error.message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deletePost(post.id);
      setConfirming(false);
      toast.show("Post deleted.");
      onRemoved?.(post.id, "deleted");
    } catch (error) {
      toast.show(error.message, { tone: "error" });
    } finally {
      setDeleting(false);
    }
  }

  const name = profileLink ? (
    <Link to={profileLink} className="text-[15px] font-semibold text-navy no-underline hover:underline">
      {author.name}
    </Link>
  ) : (
    <span className="text-[15px] font-semibold text-navy">{author.name}</span>
  );

  return (
    <article className="bg-white md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]" aria-label={`Post by ${author.name}`}>
      <div className="px-4 pb-3 pt-4">
        <header className="flex items-start gap-3">
          {profileLink ? (
            <Link to={profileLink} tabIndex={-1} aria-hidden="true">
              <Avatar name={author.name} photoId={author.photo_id} tone="green" />
            </Link>
          ) : (
            <Avatar name={author.name} photoId={author.photo_id} tone="green" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            {name}
            <span className="text-xs leading-snug text-ink-3">
              {subtitle}
              {circleLink}
              {(subtitle || circleLink) && <span className="md:hidden"> · </span>}
              <span className="md:hidden">{postTime(post.created_at)}</span>
              {post.edited && <span className="md:hidden"> · Edited</span>}
            </span>
            <span className="hidden text-xs text-ink-3 md:block">
              <time dateTime={post.created_at}>{postTime(post.created_at)}</time>
              {post.edited && " · Edited"}
              {post.checkin && " · Weekly check-in"}
            </span>
          </div>
          <OptionsMenu
            label="Post options"
            items={[
              post.is_mine && { label: "Edit post", icon: Pencil, onSelect: startEdit },
              post.is_mine && { label: "Delete post", icon: Trash2, danger: true, onSelect: () => setConfirming(true) },
              !post.is_mine && { label: "Report post", icon: Flag, onSelect: () => setReporting({ type: "post", id: post.id, inCircle: Boolean(post.circle) }) },
              !post.is_mine && canModerate && post.circle && { label: "Remove post", icon: ShieldAlert, danger: true, onSelect: () => (setModReason(""), setModerating(true)) },
            ]}
          />
        </header>

        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {post.repost ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-progress-tint px-[7px] py-0.5 text-[11px] font-semibold text-progress">
              <Repeat2 size={11} strokeWidth={2} aria-hidden="true" />
              Reposted
            </span>
          ) : (
            <span className={`inline-flex rounded-lg px-[7px] py-0.5 text-[11px] font-semibold ${type.chip}`}>{type.label}</span>
          )}
          {post.pinned && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-cream px-[7px] py-0.5 text-[11px] font-semibold text-navy">
              <Pin size={11} strokeWidth={2} aria-hidden="true" />
              Pinned
            </span>
          )}
        </span>
        {post.body && <p className="mb-0 mt-2.5 whitespace-pre-line break-words text-[15px] leading-relaxed text-navy">{post.body}</p>}
        {post.link && (
          <a
            href={post.link}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="mt-3 flex items-center gap-2 rounded-[14px] border border-edge px-3.5 py-2.5 text-[13px] font-semibold text-navy no-underline hover:bg-hover"
          >
            <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" className="flex-none text-ink-3" />
            <span className="truncate">{linkLabel(post.link)}</span>
          </a>
        )}
        <PostImages ids={post.image_ids?.length ? post.image_ids : post.image_id ? [post.image_id] : []} />
        <AttachedJourney post={post} />
        <AttachedHabit habit={post.habit} />
        <RepostedCard original={post.repost} />
        {post.top_reply && (
          <Link to={discussion} className="mt-3 block rounded-[14px] bg-cream px-3.5 py-2.5 no-underline hover:bg-hover">
            <span className="block text-xs text-ink-3">
              <span className="font-semibold text-navy">{post.top_reply.author}</span> · Top reply
            </span>
            <span className="mt-0.5 line-clamp-2 block text-sm text-navy">{post.top_reply.body}</span>
          </Link>
        )}
        {(post.encourage_count > 0 || replies > 0 || post.repost_count > 0) && (
          <p className="mb-0 mt-3 flex text-xs text-ink-3">
            {post.encourage_count > 0 && <span>Encouraged by {post.encourage_count}</span>}
            {post.repost_count > 0 && (
              <span>
                {post.encourage_count > 0 && "\u00a0· "}
                {post.repost_count} {post.repost_count === 1 ? "repost" : "reposts"}
              </span>
            )}
            {replies > 0 && (
              <Link to={discussion} className="ml-auto text-ink-3 no-underline hover:underline">
                {replies} {replies === 1 ? "reply" : "replies"}
              </Link>
            )}
          </p>
        )}
      </div>

      <div className="flex border-t border-divider px-2 py-1">
        <button
          type="button"
          onClick={toggleEncourage}
          aria-pressed={post.encouraged}
          className={`flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium hover:bg-hover ${post.encouraged ? "text-coral" : "text-navy"}`}
        >
          <Heart size={15} strokeWidth={1.8} aria-hidden="true" fill={post.encouraged ? "currentColor" : "none"} />
          {post.encouraged ? "Encouraged" : "Encourage"}
        </button>
        {onReply ? (
          <button type="button" onClick={onReply} className="flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-navy hover:bg-hover">
            <MessageSquare size={15} strokeWidth={1.8} aria-hidden="true" />
            Reply
          </button>
        ) : (
          <Link to={discussion} className="flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-navy no-underline hover:bg-hover">
            <MessageSquare size={15} strokeWidth={1.8} aria-hidden="true" />
            Reply
          </Link>
        )}
        {canRepost && (
          <button
            type="button"
            onClick={() => (setRepostWords(""), setReposting(true))}
            disabled={target.reposted}
            aria-label={target.reposted ? "Reposted" : "Repost"}
            className={`flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium hover:bg-hover disabled:hover:bg-transparent ${target.reposted ? "text-progress" : "text-navy"}`}
          >
            <Repeat2 size={16} strokeWidth={1.8} aria-hidden="true" />
            <span className="max-md:sr-only">{target.reposted ? "Reposted" : "Repost"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={toggleSave}
          aria-pressed={post.saved}
          className="ml-auto flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-navy hover:bg-hover md:ml-0"
        >
          <Bookmark size={15} strokeWidth={1.8} aria-hidden="true" fill={post.saved ? "currentColor" : "none"} />
          {post.saved ? "Saved" : "Save"}
        </button>
      </div>

      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
      {canRepost && (
        <Dialog
          open={reposting}
          onClose={() => setReposting(false)}
          size="sm"
          title="Repost"
          description="Share this post with the people who follow you. Adding your own words is optional."
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setReposting(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={repost} disabled={repostBusy}>
                {repostBusy ? "Reposting…" : "Repost"}
              </Button>
            </div>
          }
        >
          <Textarea aria-label="Your words (optional)" rows={2} maxLength={2000} value={repostWords} onChange={(e) => setRepostWords(e.target.value)} placeholder="Why is this worth reading? (optional)" />
          <RepostedCard original={target} linked={false} />
        </Dialog>
      )}
      <Dialog
        open={moderating}
        onClose={() => setModerating(false)}
        size="sm"
        title="Remove this post?"
        description={`It's removed from ${post.circle?.name ?? "the circle"} for everyone. ${author.name} is told why, but not who reported it. A copy stays in Removed content.`}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModerating(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={moderate} disabled={deleting}>
              {deleting ? "Removing…" : "Remove post"}
            </Button>
          </div>
        }
      >
        <Textarea label="Reason (shown to the author)" rows={2} maxLength={200} value={modReason} onChange={(e) => setModReason(e.target.value)} placeholder="For example, Breaks rule 3: no selling" />
      </Dialog>
      <Dialog
        open={editing}
        onClose={() => setEditing(false)}
        size="sm"
        title="Edit post"
        description="Encouragements and replies stay. People will see it was edited."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" type="submit" form={`edit-${post.id}`} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        }
      >
        <form id={`edit-${post.id}`} onSubmit={saveEdit} className="flex flex-col gap-3" noValidate>
          <Textarea
            label="Post"
            rows={5}
            maxLength={2000}
            value={draft.body}
            error={editError.body}
            onChange={(e) => (setDraft((d) => ({ ...d, body: e.target.value })), setEditError({}))}
          />
          <Input
            label="Link (optional)"
            type="url"
            inputMode="url"
            maxLength={300}
            value={draft.link}
            error={editError.link}
            placeholder="https://"
            onChange={(e) => (setDraft((d) => ({ ...d, link: e.target.value })), setEditError({}))}
          />
        </form>
      </Dialog>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        title="Delete this post?"
        description="It disappears from the community straight away, with its encouragements. This can't be undone."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={remove} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete post"}
            </Button>
          </div>
        }
      />
    </article>
  );
}
