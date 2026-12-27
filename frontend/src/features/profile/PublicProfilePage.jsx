import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Ban, Flag, Handshake, Pencil } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, Skeleton, useToast } from "../../components/ui";
import OptionsMenu from "../safety/OptionsMenu";
import ReportDialog from "../safety/ReportDialog";
import { blockPerson } from "../safety/safetyService";
import useIsDesktop from "../../lib/useIsDesktop";
import ProfileView from "./ProfileView";
import { FollowButton } from "../community/People";
import MessageButton from "../messages/MessageButton";
import { getPublicProfile } from "./profileService";
import InvitePartnerDialog from "../community/connections/InvitePartnerDialog";
import { canInvite } from "../community/connections/partnerService";

/** /u/:username — someone's public profile (Profile.html, ProfileM.html). */
export default function PublicProfilePage() {
  const { username } = useParams();
  const desktop = useIsDesktop();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);
  const [reporting, setReporting] = useState(null);
  const [blocking, setBlocking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [partner, setPartner] = useState(null);
  const [inviting, setInviting] = useState(false);
  const navigate = useNavigate();

  /** Accountability partner options for the ⋯ menu, by where you two stand. */
  function partnerItems() {
    if (!partner) return [];
    if (partner.state === "open") return [{ label: "Invite as accountability partner", icon: Handshake, onSelect: () => setInviting(true) }];
    if (partner.state === "partners") return [{ label: "View partnership", icon: Handshake, onSelect: () => navigate(`/community/connections/partners/${partner.partnership_id}`) }];
    if (partner.state === "invited_you") return [{ label: "Answer partner invitation", icon: Handshake, onSelect: () => navigate("/community/connections") }];
    return [];
  }
  const toast = useToast();

  async function block() {
    setBusy(true);
    try {
      await blockPerson(profile.username);
      toast.show(`${profile.name} is blocked. You can undo this in Settings → Blocked users.`);
      navigate("/community", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  useEffect(() => {
    setProfile(null);
    setError(null);
    getPublicProfile(username)
      .then(setProfile)
      .catch((err) => setError(err));
    setPartner(null);
    canInvite(username)
      .then(setPartner)
      .catch(() => setPartner(null));
  }, [username]);

  return (
    <>
      <PhoneBackBar title={profile?.name || "Profile"} fallback="/home" />
      {error ? (
        <div className="mx-auto max-w-md px-6 py-16 text-center">
          <p className="m-0 font-display text-xl font-bold text-navy">{error.status === 403 ? "This profile is private" : "We couldn't find this profile"}</p>
          <p className="mb-5 mt-1.5 text-sm text-ink-2">
            {error.status === 403 ? "Its owner has chosen to keep their journey to themselves." : "Check the username, or they may have changed it."}
          </p>
          <Button to="/home" variant="secondary">
            Back to Today
          </Button>
        </div>
      ) : !profile ? (
        <ProfileSkeleton />
      ) : (
        <ProfileView
          profile={profile}
          desktop={desktop}
          actions={
            profile.is_owner ? (
              <Button to="/profile/edit" size="sm">
                <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                Edit profile
              </Button>
            ) : (
              <div className="flex items-center gap-1.5">
                <MessageButton username={profile.username} name={profile.name} />
                <FollowButton
                  username={profile.username}
                  following={profile.is_following}
                  onChange={(result) => setProfile((current) => ({ ...current, followers: result.followers, is_following: result.following }))}
                />
                <OptionsMenu
                  label={`More options for ${profile.name}`}
                  items={[
                    ...partnerItems(),
                    { label: "Report", icon: Flag, onSelect: () => setReporting({ type: "member", id: profile.username, name: profile.name }) },
                    { label: `Block ${profile.name.split(" ")[0]}`, icon: Ban, danger: true, onSelect: () => setBlocking(true) },
                  ]}
                />
              </div>
            )
          }
        />
      )}
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
      <InvitePartnerDialog
        person={inviting ? profile : null}
        onClose={() => setInviting(false)}
        onSent={() => setPartner({ state: "invited", partnership_id: null })}
      />
      <Dialog
        open={blocking}
        onClose={() => setBlocking(false)}
        size="sm"
        title={`Block ${profile?.name ?? "this person"}?`}
        description="You won't see each other's profiles, posts or replies, and any follows between you end. They won't be told. You can unblock them in Settings."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setBlocking(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={block} disabled={busy}>
              {busy ? "Blocking…" : "Block"}
            </Button>
          </div>
        }
      />
    </>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="mx-auto flex max-w-content flex-col gap-4 md:px-8 md:pt-6" aria-hidden="true">
      <Skeleton className="h-[190px] w-full md:h-[260px]" rounded="rounded-none md:rounded-hero" />
      <div className="flex flex-col gap-3 px-4 md:px-8">
        <Skeleton className="h-10 w-2/3 max-w-sm" />
        <Skeleton className="h-4 w-full max-w-lg" />
        <Skeleton className="h-4 w-1/2 max-w-xs" />
      </div>
    </div>
  );
}
