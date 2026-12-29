import { useEffect, useState } from "react";
import { Copy, Share2, UserPlus } from "lucide-react";
import { Button, useToast } from "../../components/ui";
import { apiRequest } from "../../services/api";

/**
 * "Invite a friend" (Step 44): your personal link, with Copy and Share.
 * Shown on your own profile and on Explore. No screen was designed for it,
 * so it follows the cards around it; pass their card classes in `className`.
 */
export default function InviteCard({ className = "" }) {
  const toast = useToast();
  const [invite, setInvite] = useState(null);

  useEffect(() => {
    let live = true;
    apiRequest("/api/invites/me")
      .then((data) => live && setInvite(data))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!invite) return null;
  const url = `${window.location.origin}${invite.path}`;
  const message = "I'm using Becoming to work on my goals and habits, one small step at a time. Join me:";
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copied. Paste it anywhere to invite a friend.");
    } catch {
      toast.show("We couldn't copy it. Press and hold the link to copy it yourself.", { tone: "error" });
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Join me on Becoming", text: message, url });
    } catch {
      // Closing the share sheet isn't a problem.
    }
  }

  return (
    <section aria-labelledby="invite-title" className={`flex flex-col gap-3 p-5 md:p-6 ${className}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-coral-tint text-coral">
          <UserPlus size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id="invite-title" className="m-0 font-display text-lg font-bold text-navy">
            Invite a friend
          </h2>
          <p className="m-0 text-xs text-ink-3">
            {invite.joined > 0
              ? `${invite.joined} ${invite.joined === 1 ? "friend has" : "friends have"} joined through your link`
              : "Growth is easier with company. When they join, you'll follow each other."}
          </p>
        </div>
      </div>
      <p className="m-0 select-all truncate rounded-[12px] border border-edge bg-cream px-3 py-2 text-sm text-navy" title={url}>
        {url.replace(/^https?:\/\//, "")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={canShare ? "secondary" : "primary"} onClick={copy}>
          <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
          Copy link
        </Button>
        {canShare && (
          <Button size="sm" onClick={share}>
            <Share2 size={14} strokeWidth={1.8} aria-hidden="true" />
            Share
          </Button>
        )}
      </div>
    </section>
  );
}
