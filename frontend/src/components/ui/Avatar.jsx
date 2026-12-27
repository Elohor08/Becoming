import { useFileUrl } from "../../services/files";

const TONES = {
  navy: "bg-navy text-cream",
  forest: "bg-[#2F4A3E] text-white",
  blue: "bg-[#DCEAF7] text-[#24396F]",
  amber: "bg-[#FDF0D5] text-[#6E4210]",
  green: "bg-[#E3F0E6] text-[#17573D]",
  rose: "bg-[#F3E2EE] text-[#6B2A55]",
};

const SIZES = { sm: "h-[34px] w-[34px] text-xs", md: "h-10 w-10 text-[13px]", lg: "h-14 w-14 text-base" };

export function initials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/**
 * Round avatar with initials, or a photo: `src` for an ordinary address,
 * `photoId` for a member's private profile photo (loaded with the sign-in
 * token; initials show until it arrives). `square` gives a 16px-radius tile.
 */
export default function Avatar({ name = "", src, photoId, size = "md", tone = "navy", square = false, ring = false, className = "" }) {
  const photo = useFileUrl(photoId, "thumb");
  if (!src && photo) src = photo;
  const shape = square ? "rounded-2xl" : "rounded-full";
  const classes = `inline-flex flex-none items-center justify-center overflow-hidden font-bold ${shape} ${SIZES[size]} ${TONES[tone]} ${
    ring ? "border-2 border-white" : ""
  } ${className}`;
  if (src) {
    return <img src={src} alt={name} className={`${classes} object-cover`} />;
  }
  return (
    <span className={classes} aria-hidden={name ? undefined : true} title={name || undefined}>
      {initials(name)}
    </span>
  );
}

/** Overlapping row of avatars. */
export function AvatarStack({ people = [], size = "sm", label }) {
  return (
    <span className="flex" role={label ? "img" : undefined} aria-label={label}>
      {people.map((person, index) => (
        <Avatar
          key={person.name}
          name={person.name}
          tone={person.tone}
          size={size}
          ring
          className={index === 0 ? "" : "-ml-2.5"}
        />
      ))}
    </span>
  );
}
