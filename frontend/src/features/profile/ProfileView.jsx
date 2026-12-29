import { Link } from "react-router-dom";
import { ExternalLink, Flag, Lock, MapPin, Pencil } from "lucide-react";
import { identityHeading } from "../../lib/identity";
import { journeyStops } from "../../components/brand/Landscape";
import JourneyLandscape from "../journeys/JourneyLandscape";
import { EvidenceChips } from "../goals/Evidence";
import { Avatar, Button } from "../../components/ui";
import { categoryLabel } from "../../lib/categories";
import { longDate } from "../../lib/dates";
import { countStops, stopBadge } from "../journeys/journeyLabels";
import InviteCard from "../invites/InviteCard";
import { BadgeIcon } from "../showing/badgeArt";

/**
 * design/screens/07-timeline-profile-settings/Profile.html and ProfileM.html.
 * Shows only what the server sends for a public profile: public journeys,
 * stops reached on them, and the profile fields the member chose to show.
 * Follow and the follower counts come from the community (Step 8); Message
 * and Growth Circles arrive later.
 */
export const CARD = "rounded-card bg-white shadow-[0_10px_30px_rgba(20,33,61,.06)]";

export function walkingSince(joined) {
  return new Date(joined).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function linkHref(value) {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

const LINK_LABELS = { website: "Website", github: "GitHub", linkedin: "LinkedIn" };

function JourneyTile({ journey, linkable }) {
  const stops = journeyStops(countStops(journey.stops_reached, journey.stops_total));
  const body = (
    <>
      <div className="relative">
        <JourneyLandscape coverId={journey.cover_id} variant={journey.scene} path stops={stops} className="h-[110px]" />
        <span className="absolute left-3 top-2.5 rounded-[14px] bg-white/[.92] px-2.5 py-1 text-xs font-bold text-navy">{stopBadge(journey)}</span>
      </div>
      <span className="block px-3.5 pb-3.5 pt-3 font-display text-[15px] font-bold leading-snug text-navy">{journey.title}</span>
    </>
  );
  const classes = "block w-[230px] flex-none overflow-hidden rounded-[20px] border border-edge bg-white text-navy no-underline md:w-auto";
  return linkable ? (
    <Link to={`/journeys/${journey.id}`} className={`${classes} hover:shadow-[0_8px_24px_rgba(20,33,61,.08)]`}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

export default function ProfileView({ profile, desktop, actions = null, children = null }) {
  const firstName = profile.name.split(" ")[0];
  const followers = profile.followers ?? 0;
  const meta = [
    `@${profile.username}`,
    profile.location,
    `${followers.toLocaleString()} ${followers === 1 ? "follower" : "followers"}`,
    `${(profile.following_count ?? 0).toLocaleString()} following`,
    `Walking since ${walkingSince(profile.joined)}`,
  ].filter(Boolean);
  const links = Object.entries(profile.links || {});
  const hasLeft = profile.statement || profile.journeys.length || profile.stops_reached.length;

  return (
    <div className="mx-auto flex max-w-content flex-col md:px-8 md:pb-16 md:pt-6">
      <section aria-label="Profile" className="relative">
        <div className="overflow-hidden md:rounded-hero">
          <JourneyLandscape coverId={profile.cover_id} variant={profile.cover_colour} path={!profile.cover_id} className="h-[190px] md:h-[260px]" />
        </div>
        <div className="relative px-4 md:px-8">
          <Avatar
            name={profile.name}
            photoId={profile.photo_id}
            size="lg"
            className="-mt-[66px] !h-[124px] !w-[124px] border-[5px] border-cream font-display !text-[40px] font-extrabold md:-mt-[78px] md:!h-[150px] md:!w-[150px] md:!text-[48px]"
          />
          {actions && <div className="mt-3 flex flex-wrap gap-2 md:absolute md:right-8 md:top-[104px] md:mt-0">{actions}</div>}
          <h1 className="mb-0 mt-3 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-navy md:text-[42px]">{profile.name}</h1>
          {(profile.headline || profile.bio) && (
            <p className="mb-0 mt-1.5 max-w-[720px] text-[15px] leading-relaxed text-ink-2 md:text-[17px]">{profile.bio || identityHeading(profile.headline)}</p>
          )}
          <p className="mb-0 mt-2 flex flex-wrap items-center gap-x-1.5 text-meta text-ink-3">
            {meta.map((part, index) => (
              <span key={part} className="inline-flex items-center gap-1">
                {part === profile.location && <MapPin size={12} strokeWidth={1.8} aria-hidden="true" />}
                {part}
                {index < meta.length - 1 && <span aria-hidden="true">·</span>}
              </span>
            ))}
          </p>
          {profile.shared_circles?.length > 0 && (
            <p className="mb-0 mt-1.5 text-meta text-ink-3">
              You both belong to{" "}
              {profile.shared_circles.map((circle, index) => (
                <span key={circle.id}>
                  {index > 0 && (index === profile.shared_circles.length - 1 ? " and " : ", ")}
                  <Link to={`/community/circles/${circle.id}`} className="font-semibold text-navy no-underline hover:underline">
                    {circle.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
          {profile.visibility === "private" && profile.is_owner && (
            <p className="mb-0 mt-2 inline-flex items-center gap-1.5 rounded-full bg-sand px-3 py-1 text-xs font-semibold text-ink-2">
              <Lock size={12} strokeWidth={2} aria-hidden="true" />
              Your profile is private. Only you can see this page.
            </p>
          )}
          {profile.interests.length > 0 && (
            <ul className="m-0 mt-3.5 flex list-none flex-wrap gap-2 p-0">
              {profile.interests.map((key) => (
                <li key={key} className="rounded-full border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-navy">
                  {categoryLabel(key)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="mt-5 grid grid-cols-1 gap-4 md:mt-6 md:grid-cols-[minmax(0,1fr)_380px] md:gap-6">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          {profile.statement && (
            <section aria-labelledby="becoming-title" className="mx-4 rounded-card bg-navy px-5 py-5 md:mx-0 md:px-7 md:py-7">
              <h2 id="becoming-title" className="m-0 text-xs font-bold uppercase tracking-[0.06em] text-amber">
                Who I&rsquo;m becoming
              </h2>
              <p className="mb-0 mt-2.5 font-display text-xl font-bold leading-snug text-white md:text-[26px]">{profile.statement}</p>
            </section>
          )}

          {profile.journeys.length > 0 && (
            <section aria-labelledby="journeys-title" className="md:rounded-card md:bg-white md:p-6 md:shadow-[0_10px_30px_rgba(20,33,61,.06)]">
              <div className="flex items-baseline justify-between px-4 md:px-0">
                <h2 id="journeys-title" className="m-0 font-display text-[22px] font-bold text-navy md:text-[26px]">
                  Journeys
                </h2>
                {desktop && <span className="text-meta text-ink-3">Private journeys stay hidden</span>}
              </div>
              <div className="mt-3.5 flex gap-3 overflow-x-auto px-4 pb-1 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
                {profile.journeys.map((journey) => (
                  <JourneyTile key={journey.id} journey={journey} linkable={profile.is_owner} />
                ))}
              </div>
            </section>
          )}

          {profile.stops_reached.length > 0 && (
            <section aria-labelledby="stops-title" className={`mx-4 p-5 md:mx-0 md:p-6 ${CARD}`}>
              <h2 id="stops-title" className="m-0 font-display text-[22px] font-bold text-navy md:text-[26px]">
                Stops reached
              </h2>
              <ul className="m-0 mt-3 list-none p-0">
                {profile.stops_reached.map((stop, index) => (
                  <li key={stop.id} className={`flex gap-3.5 py-3.5 ${index ? "border-t border-divider" : ""}`}>
                    <span className="flex h-11 w-11 flex-none items-center justify-center rounded-row bg-coral-tint text-coral">
                      <Flag size={18} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[15px] font-semibold text-navy">{stop.title}</span>
                      <span className="text-meta text-ink-3">
                        {stop.journey_title} · {longDate(stop.date)}
                      </span>
                      <EvidenceChips files={stop.evidence} className="mt-1" />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!hasLeft && (
            <section className={`mx-4 p-6 text-center md:mx-0 ${CARD}`}>
              <p className="m-0 font-display text-lg font-bold text-navy">{profile.is_owner ? "Your profile is ready for your story" : `${firstName} is just getting started`}</p>
              <p className="mx-auto mb-0 mt-1 max-w-md text-sm text-ink-2">
                {profile.is_owner
                  ? "Add a becoming statement, or make a journey public, and it will show here."
                  : "Public journeys and stops reached will show here."}
              </p>
              {profile.is_owner && (
                <Button to="/profile/edit" size="sm" variant="secondary" className="mt-4">
                  <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                  Edit profile
                </Button>
              )}
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4 md:gap-6">
          {profile.badges?.length > 0 && (
            <section aria-labelledby="badges-title" className={`mx-4 p-5 md:mx-0 md:p-6 ${CARD}`}>
              <h2 id="badges-title" className="m-0 font-display text-lg font-bold text-navy md:text-[22px]">
                Badges
              </h2>
              <ul className="m-0 mt-3 flex list-none flex-wrap gap-3 p-0">
                {profile.badges.map((badge) => (
                  <li key={badge.key} className="flex w-[84px] flex-col items-center gap-1.5 text-center">
                    <BadgeIcon badgeKey={badge.key} size={52} />
                    <span className="text-xs font-semibold leading-snug text-navy">{badge.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {links.length > 0 && (
            <section aria-labelledby="links-title" className={`mx-4 p-5 md:mx-0 md:p-6 ${CARD}`}>
              <h2 id="links-title" className="m-0 font-display text-lg font-bold text-navy md:text-[22px]">
                Links
              </h2>
              <ul className="m-0 mt-2 list-none p-0">
                {links.map(([key, value]) => (
                  <li key={key} className="border-t border-divider py-2.5 first:border-t-0">
                    <a href={linkHref(value)} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-3 text-sm text-navy no-underline hover:text-coral">
                      <span className="text-ink-3">{LINK_LABELS[key]}</span>
                      <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold">
                        <span className="truncate">{value.replace(/^https?:\/\//i, "")}</span>
                        <ExternalLink size={13} strokeWidth={1.8} aria-hidden="true" className="flex-none" />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {children}
          {profile.is_owner && <InviteCard className={`mx-4 md:mx-0 ${CARD}`} />}
          {profile.is_owner && (
            <p className="mx-4 my-0 text-meta leading-relaxed text-ink-3 md:mx-1">
              This is how others see your profile. Private journeys, vision boards and journal entries never appear here.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
