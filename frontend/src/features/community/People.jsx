import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import { Avatar, Button, useToast } from "../../components/ui";
import { identityHeading } from "../../lib/identity";
import { setFollowing } from "./communityService";

/** Follow / Following. Hands the new counts to onChange. */
export function FollowButton({ username, following, onChange, size = "sm", quiet = false, className = "" }) {
  const toast = useToast();
  const [on, setOn] = useState(following);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const result = await setFollowing(username, !on);
      setOn(result.following);
      onChange?.(result);
    } catch (error) {
      toast.show(error.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant={on || quiet ? "secondary" : "primary"} size={size} onClick={toggle} disabled={busy} aria-pressed={on} className={className}>
      {on ? <Check size={14} strokeWidth={2.2} aria-hidden="true" /> : <Plus size={14} strokeWidth={2.2} aria-hidden="true" />}
      {on ? "Following" : "Follow"}
    </Button>
  );
}

/** A member in a list: avatar, name, what they're becoming, Follow. */
export function PersonRow({ person, compact = false }) {
  const line = person.headline ? identityHeading(person.headline) : person.bio || (person.location ? person.location : "");
  return (
    <li className="flex items-center gap-3 py-3">
      <Link to={`/u/${person.username}`} tabIndex={-1} aria-hidden="true">
        <Avatar name={person.name} photoId={person.photo_id} tone="amber" />
      </Link>
      <span className="flex min-w-0 flex-1 flex-col">
        <Link to={`/u/${person.username}`} className="truncate text-sm font-semibold text-navy no-underline hover:underline">
          {person.name}
        </Link>
        {line && <span className={`text-xs text-ink-3 ${compact ? "line-clamp-2" : "truncate"}`}>{line}</span>}
      </span>
      {!person.is_me && <FollowButton username={person.username} following={person.following} quiet={compact} />}
    </li>
  );
}
