import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronRight, Flag, Heart, Pencil, ShieldAlert, Trash2 } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Avatar, Button, Dialog, EmptyState, LoadError, Skeleton, Textarea, useToast } from "../../components/ui";
import { identityHeading } from "../../lib/identity";
import { useAccount } from "../auth/AccountContext";
import ReportDialog from "../safety/ReportDialog";
import { removeContent } from "../safety/safetyService";
import { CARD } from "./CommunityLayout";
import PostCard from "./PostCard";
import { addReply, deleteReply, editReply, getCircle, getPost, getReplies, setReplyEncouraged } from "./communityService";
import { CircleTile } from "./circles/circleStyle";
import { postTime } from "./postTypes";

function ReplyBox({ postId, parentId, placeholder, autoFocus, onSent, onCancel, compact = false }) {
  const { user } = useAccount();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  async function send(event) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Write a reply first.");
      ref.current?.focus();
      return;
    }
    setSending(true);
    setError("");
    try {
      const reply = await addReply(postId, body.trim(), parentId);
      setBody("");
      onSent(reply);
    } catch (err) {
      if (err.status === 403) toast.show(err.message, { tone: "error" });
      else setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className={`flex items-start gap-2.5 ${compact ? "" : "border-t border-divider px-4 py-3"}`} noValidate>
      <Avatar name={user?.name} photoId={user?.photo_id} size="sm" tone="forest" className="mt-0.5 hidden md:inline-flex" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <textarea
          ref={ref}
          id={parentId ? undefined : "reply-box"}
          rows={1}
          value={body}
          maxLength={1000}
          onChange={(e) => (setBody(e.target.value), setError(""))}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={Boolean(error)}
          className={`min-h-10 w-full resize-y rounded-[12px] border bg-white px-3 py-2 text-sm text-navy placeholder:text-ink-3 ${error ? "border-danger" : "border-field"}`}
        />
        {error && (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        )}
      </div>
      {onCancel && (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
      <Button type="submit" size="sm" disabled={sending} className="!h-10">
        {sending ? "Sending…" : "Reply"}
      </Button>
    </form>
  );
}

/** Changing your own reply in place (Step 40). */
function EditReply({ reply, onCancel, onSaved }) {
  const toast = useToast();
  const [body, setBody] = useState(reply.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  async function save(event) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Write a reply first.");
      ref.current?.focus();
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await editReply(reply.id, body.trim());
      toast.show("Reply updated.");
      onSaved(saved);
    } catch (err) {
      if (err.status === 422) setError(err.message);
      else toast.show(err.message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-1 flex flex-col gap-2" noValidate>
      <textarea
        ref={ref}
        rows={3}
        value={body}
        maxLength={1000}
        onChange={(e) => (setBody(e.target.value), setError(""))}
        aria-label="Edit your reply"
        aria-invalid={Boolean(error)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        className={`w-full resize-y rounded-[12px] border bg-white px-3 py-2 text-sm text-navy ${error ? "border-danger" : "border-field"}`}
      />
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function Reply({ reply, postId, nested, onReplied, onRemove, onReport, onModerate, canModerate }) {
  const toast = useToast();
  const [item, setItem] = useState(reply);
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => setItem(reply), [reply]);

  async function encourage() {
    const on = !item.encouraged;
    const before = item;
    setItem({ ...item, encouraged: on, encourage_count: item.encourage_count + (on ? 1 : -1) });
    try {
      const result = await setReplyEncouraged(item.id, on);
      setItem((current) => ({ ...current, ...result }));
    } catch (err) {
      setItem(before);
      toast.show(err.message, { tone: "error" });
    }
  }

  if (item.deleted) {
    return <p className={`m-0 py-3 text-sm italic text-ink-3 ${nested ? "" : "px-4"}`}>This reply was deleted.</p>;
  }

  const author = item.author ?? { name: "A member" };
  const detail = item.is_author_of_post ? "Author" : author.headline ? identityHeading(author.headline) : null;
  const action = "inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[13px] text-navy hover:bg-hover";

  return (
    <div className={`flex gap-3 py-3.5 ${nested ? "" : "px-4"}`}>
      <Avatar name={author.name} photoId={author.photo_id} size="sm" tone={item.is_author_of_post ? "amber" : "green"} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
          {author.username ? (
            <Link to={`/u/${author.username}`} className="text-[13px] font-semibold text-navy no-underline hover:underline">
              {author.name}
            </Link>
          ) : (
            <span className="text-[13px] font-semibold text-navy">{author.name}</span>
          )}
          <span>
            {detail ? `${detail} · ` : ""}
            <time dateTime={item.created_at}>{postTime(item.created_at)}</time>
            {item.edited && " · Edited"}
          </span>
          {item.top && <span className="rounded-lg bg-coral-tint px-1.5 py-0.5 text-[11px] font-semibold text-coral">Top reply</span>}
        </p>
        {editing ? (
          <EditReply
            reply={item}
            onCancel={() => setEditing(false)}
            onSaved={(saved) => (setItem((current) => ({ ...current, body: saved.body, edited: saved.edited })), setEditing(false))}
          />
        ) : (
          <p className="mb-0 mt-1 whitespace-pre-line break-words text-[15px] leading-relaxed text-navy">{item.body}</p>
        )}
        <div className={`-ml-2 mt-1 flex-wrap items-center gap-1 ${editing ? "hidden" : "flex"}`}>
          <button type="button" onClick={encourage} aria-pressed={item.encouraged} className={`${action} ${item.encouraged ? "!text-coral" : ""}`}>
            <Heart size={14} strokeWidth={1.8} aria-hidden="true" fill={item.encouraged ? "currentColor" : "none"} />
            {item.encouraged ? "Encouraged" : "Encourage"}
            {item.encourage_count > 0 && <span className="tabular">{item.encourage_count}</span>}
          </button>
          <button type="button" onClick={() => setReplying(true)} className={action}>
            Reply
          </button>
          {item.is_mine && (
            <button type="button" onClick={() => setEditing(true)} className={action}>
              <Pencil size={13} strokeWidth={1.8} aria-hidden="true" />
              Edit
            </button>
          )}
          {item.is_mine ? (
            <button type="button" onClick={() => onRemove(item)} className={`${action} !text-danger`}>
              <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />
              Delete
            </button>
          ) : (
            <button type="button" onClick={() => onReport(item)} className={`${action} text-ink-2`}>
              <Flag size={13} strokeWidth={1.8} aria-hidden="true" />
              Report
            </button>
          )}
          {canModerate && !item.is_mine && (
            <button type="button" onClick={() => onModerate(item)} className={`${action} !text-danger`}>
              <ShieldAlert size={13} strokeWidth={1.8} aria-hidden="true" />
              Remove
            </button>
          )}
        </div>
        {replying && (
          <div className="mt-2">
            <ReplyBox
              compact
              autoFocus
              postId={postId}
              parentId={item.id}
              placeholder={`Reply to ${author.name.split(" ")[0]}…`}
              onCancel={() => setReplying(false)}
              onSent={(sent) => (setReplying(false), onReplied(sent))}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function PostedIn({ circle }) {
  if (!circle) return null;
  return (
    <section aria-label="Posted in" className={`flex flex-col gap-2.5 p-4 ${CARD}`}>
      <span className="text-xs text-ink-3">Posted in</span>
      <Link to={`/community/circles/${circle.id}`} className="flex items-center gap-3 no-underline">
        <CircleTile name={circle.name} colour={circle.colour} size="sm" filled />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-navy">{circle.name}</span>
          <span className="text-xs text-ink-3">
            {circle.member_count.toLocaleString()} {circle.member_count === 1 ? "member" : "members"}
          </span>
        </span>
      </Link>
    </section>
  );
}

/** /community/posts/:id — DiscussionDetails.html and DiscussionDetailsM.html. */
export default function DiscussionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [post, setPost] = useState(null);
  const [replies, setReplies] = useState(null);
  const [error, setError] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [circle, setCircle] = useState(null);
  const [reporting, setReporting] = useState(null);
  const [moderating, setModerating] = useState(null);
  const [modReason, setModReason] = useState("");

  const circleId = post?.circle?.id;
  useEffect(() => {
    if (!circleId) return setCircle(null);
    getCircle(circleId)
      .then(setCircle)
      .catch(() => setCircle(null));
  }, [circleId]);
  const canModerate = Boolean(circle?.can_moderate);

  async function moderate() {
    setBusy(true);
    try {
      await removeContent(circleId, { target_type: "comment", target_id: moderating.id, reason: modReason.trim() || null });
      setModerating(null);
      toast.show("Reply removed. The author has been told why.");
      const [p] = await Promise.all([getPost(id), loadReplies()]);
      setPost(p);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  const replyProps = {
    onReport: (item) => setReporting({ type: "comment", id: item.id, inCircle: Boolean(circleId) }),
    onModerate: (item) => (setModReason(""), setModerating(item)),
    canModerate,
  };

  const loadReplies = useCallback(() => getReplies(id).then(setReplies), [id]);
  const load = useCallback(() => {
    setError(null);
    Promise.all([getPost(id), getReplies(id)])
      .then(([p, r]) => (setPost(p), setReplies(r)))
      .catch(setError);
  }, [id]);
  useEffect(() => {
    setPost(null);
    load();
  }, [load]);

  function replied(reply) {
    setPost((p) => ({ ...p, reply_count: reply.reply_count }));
    loadReplies().catch(() => {});
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteReply(removing.id);
      setRemoving(null);
      toast.show("Reply deleted.");
      const [p] = await Promise.all([getPost(id), loadReplies()]);
      setPost(p);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const fallback = post?.circle ? `/community/circles/${post.circle.id}` : "/community";

  if (error) {
    return (
      <>
        <PhoneBackBar title="Discussion" fallback="/community" />
        <div className={`m-4 md:mx-auto md:my-10 md:max-w-[640px] ${CARD}`}>
          {error.status === 404 || error.status === 403 ? (
            <EmptyState title="This post isn't available" action={<Button size="sm" to="/community">Back to Community</Button>}>
              It may have been deleted, or it was shared in a circle you're not part of.
            </EmptyState>
          ) : (
            <LoadError what="this discussion" onRetry={load} />
          )}
        </div>
      </>
    );
  }
  if (!post) {
    return (
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 p-4 md:px-6 md:pt-10" aria-hidden="true">
        <Skeleton className="h-[220px] w-full md:max-w-[742px]" rounded="rounded-card" />
        <Skeleton className="h-[120px] w-full md:max-w-[742px]" rounded="rounded-card" />
      </div>
    );
  }

  return (
    <>
      <PhoneBackBar title="Discussion" fallback={fallback} />
      <div className="mx-auto flex max-w-[1176px] flex-col gap-3 pb-10 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          {post.circle && (
            <>
              <Link to={`/community/circles/${post.circle.id}`} className="text-ink-3">
                {post.circle.name}
              </Link>
              <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
            </>
          )}
          <span className="text-navy" aria-current="page">
            Discussion
          </span>
        </nav>

        <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,742px)_minmax(0,1fr)] md:items-start md:gap-[14px]">
          <div className="overflow-hidden bg-white md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]">
            <div className="[&>article]:!rounded-none [&>article]:!shadow-none">
              <PostCard
                post={post}
                canModerate={canModerate}
                onReply={() => document.getElementById("reply-box")?.focus()}
                onRemoved={(_, why) => why === "deleted" && navigate(fallback, { replace: true })}
              />
            </div>
            <ReplyBox postId={post.id} placeholder="Share your experience…" onSent={replied} />
            {replies && replies.length > 0 ? (
              <ul className="m-0 list-none divide-y divide-divider border-t border-divider p-0" aria-label="Replies">
                {replies.map((thread) => (
                  <li key={thread.id}>
                    <Reply reply={thread} postId={post.id} onReplied={replied} onRemove={setRemoving} {...replyProps} />
                    {thread.replies.length > 0 && (
                      <ul className="m-0 ml-4 list-none divide-y divide-divider border-t border-divider p-0 pl-4 pr-4 md:ml-12" aria-label={`Replies to ${thread.author?.name ?? "a deleted reply"}`}>
                        {thread.replies.map((reply) => (
                          <li key={reply.id}>
                            <Reply reply={reply} postId={post.id} nested onReplied={replied} onRemove={setRemoving} {...replyProps} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              replies && <p className="m-0 border-t border-divider px-4 py-5 text-sm text-ink-2">No replies yet. Be the first to answer.</p>
            )}
          </div>
          {post.circle && (
            <aside className="flex flex-col gap-3 px-4 md:px-0" aria-label="About this discussion">
              <PostedIn circle={circle} />
            </aside>
          )}
        </div>
      </div>

      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
      <Dialog
        open={Boolean(moderating)}
        onClose={() => setModerating(null)}
        size="sm"
        title="Remove this reply?"
        description="It's removed for everyone. The author is told why, but not who reported it."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModerating(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={moderate} disabled={busy}>
              {busy ? "Removing…" : "Remove reply"}
            </Button>
          </div>
        }
      >
        <Textarea label="Reason (shown to the author)" rows={2} maxLength={200} value={modReason} onChange={(e) => setModReason(e.target.value)} />
      </Dialog>
      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        title="Delete this reply?"
        description="If others have replied to it, “This reply was deleted” stays in its place so the conversation still makes sense."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={remove} disabled={busy}>
              {busy ? "Deleting…" : "Delete reply"}
            </Button>
          </div>
        }
      />
    </>
  );
}
