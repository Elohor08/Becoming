import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Pencil } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Skeleton } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import ProfileView from "./ProfileView";
import { FollowButton } from "../community/People";
import { getPublicProfile } from "./profileService";

/** /u/:username — someone's public profile (Profile.html, ProfileM.html). */
export default function PublicProfilePage() {
  const { username } = useParams();
  const desktop = useIsDesktop();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setProfile(null);
    setError(null);
    getPublicProfile(username)
      .then(setProfile)
      .catch((err) => setError(err));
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
              <FollowButton
                username={profile.username}
                following={profile.is_following}
                onChange={(result) => setProfile((current) => ({ ...current, followers: result.followers, is_following: result.following }))}
              />
            )
          }
        />
      )}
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
