import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Button } from "../../components/ui";
import { apiRequest } from "../../services/api";
import { getToken } from "../../services/session";
import AuthLayout from "../auth/AuthLayout";
import { MIN_AGE } from "../legal/content";

/** Remembered until sign-up, so the invite survives a detour to Log in or the home page. */
export const INVITE_KEY = "becoming_invite";

/**
 * /join/:username (Step 44): where an invite link lands. It only says the
 * inviter's first name (nothing for private profiles or under-18s), then
 * sends the visitor to sign up. Someone already signed in goes to the
 * inviter's profile instead.
 */
export default function InvitePage() {
  const { username } = useParams();
  const [invite, setInvite] = useState(null);
  const signedIn = Boolean(getToken());

  useEffect(() => {
    if (signedIn) return undefined;
    let live = true;
    apiRequest(`/api/invites/${encodeURIComponent(username)}`)
      .then((data) => {
        if (!live) return;
        setInvite(data);
        if (data.username) localStorage.setItem(INVITE_KEY, data.username);
      })
      .catch(() => live && setInvite({ username: null, first_name: null }));
    return () => {
      live = false;
    };
  }, [username, signedIn]);

  if (signedIn) return <Navigate to={`/u/${encodeURIComponent(username)}`} replace />;

  const who = invite?.first_name;
  return (
    <AuthLayout
      title={invite ? (who ? `${who} invited you to Becoming` : "You're invited to Becoming") : "You're invited to Becoming"}
      subtitle="A place to become who you set out to be, one small step at a time."
    >
      <p className="m-0 text-body text-ink-2">
        Set out journeys toward the person you&rsquo;re becoming, build habits that stick, keep a private journal, and walk alongside people
        working on the same things{who ? `, starting with ${who}` : ""}. It&rsquo;s free.
      </p>
      <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-2 marker:text-coral">
        <li>Your journal, habits and plans stay private unless you share them.</li>
        {who && <li>When you join, you and {who} will follow each other. You can change that at any time.</li>}
        <li>You need to be {MIN_AGE} or older to join.</li>
      </ul>
      <Button to="/signup" variant="primary" size="form" fullWidth>
        Create your account
      </Button>
      <p className="m-0 text-center text-sm text-ink-2">
        Already on Becoming?{" "}
        <Link to="/login" className="font-semibold text-coral no-underline hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
