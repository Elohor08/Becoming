import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Lock, Route } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Avatar, Button, Input, Select, Skeleton, Switch, Textarea, UploadButton, useToast } from "../../components/ui";
import { apiRequest } from "../../services/api";
import { PICTURE_TYPES, useFileUrl } from "../../services/files";
import ChangePhotoDialog from "./ChangePhotoDialog";
import { CATEGORIES } from "../../lib/categories";
import useIsDesktop from "../../lib/useIsDesktop";
import { useAccount } from "../auth/AccountContext";
import { identityHeading } from "../../lib/identity";
import { getMyProfile, listIdentities, listJourneys, saveMyProfile } from "./profileService";

/**
 * design/screens/07-timeline-profile-settings/EditProfile.html and EditProfileM.html.
 * The photo is saved straight away from its own dialog (ChangePhoto.html);
 * the cover (an uploaded picture or one of the four landscapes) saves with
 * the rest of the form.
 */
const CARD = "rounded-dialog border border-edge bg-white shadow-[0_6px_22px_rgba(20,33,61,.05)]";
const SCENES = [
  { key: "sunrise", label: "Sunrise" },
  { key: "day", label: "Day" },
  { key: "dusk", label: "Dusk" },
  { key: "night", label: "Night" },
];
const SECTION_LABELS = [
  { key: "becoming", label: "Who I'm becoming", description: "Your becoming statement" },
  { key: "journeys", label: "Journeys", description: "Public journeys only" },
  { key: "milestones", label: "Stops reached", description: "Milestones on public journeys" },
];
const MAX_FEATURED = 3;

function Section({ title, children, className = "" }) {
  return (
    <section className={`flex flex-col gap-4 border-y border-line bg-white px-4 py-5 md:rounded-dialog md:border md:border-edge md:p-5 md:shadow-[0_6px_22px_rgba(20,33,61,.05)] ${className}`}>
      <h2 className="m-0 text-[15px] font-bold text-navy">{title}</h2>
      {children}
    </section>
  );
}

export default function EditProfilePage() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh, setUser } = useAccount();
  const [photoFile, setPhotoFile] = useState(null);
  const photoInput = useRef(null);
  const [form, setForm] = useState(null);
  const [identities, setIdentities] = useState([]);
  const [journeys, setJourneys] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([getMyProfile(), listIdentities(), listJourneys()])
      .then(([profile, identityList, journeyList]) => {
        setForm({
          ...profile,
          location: profile.location || "",
          bio: profile.bio || "",
          statement: profile.statement || "",
          headline_identity_id: profile.headline_identity_id || "",
          links: { website: profile.links.website || "", github: profile.links.github || "", linkedin: profile.links.linkedin || "" },
        });
        setIdentities(identityList);
        setJourneys(journeyList);
      })
      .catch((err) => setErrors({ form: err.message }));
  }, []);

  const coverUrl = useFileUrl(form?.cover_id);

  function photoSaved(photoId) {
    setForm((f) => ({ ...f, photo_id: photoId }));
    setUser((u) => (u ? { ...u, photo_id: photoId } : u));
    setPhotoFile(null);
  }

  async function removePhoto() {
    try {
      await apiRequest("/api/profile/me/photo", { method: "PUT", body: JSON.stringify({ upload_id: null }) });
      photoSaved(null);
      toast.show("Profile photo removed.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));
  const setLink = (field) => (event) => setForm((f) => ({ ...f, links: { ...f.links, [field]: event.target.value } }));
  const toggle = (field, value) =>
    setForm((f) => ({ ...f, [field]: f[field].includes(value) ? f[field].filter((v) => v !== value) : [...f[field], value] }));

  async function save() {
    const problems = {};
    if (form.name.trim().length < 2) problems.name = "Enter your name.";
    if (!form.username.trim()) problems.username = "Choose a username.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      await saveMyProfile({ ...form, headline_identity_id: form.headline_identity_id || null, cover_upload_id: form.cover_id || null });
      await refresh();
      toast.show("Profile saved.");
      navigate("/profile");
    } catch (err) {
      const field = /username/i.test(err.message) ? "username" : "form";
      setErrors({ [field]: err.message });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  }

  if (!form) {
    return (
      <>
        <PhoneBackBar title="Edit profile" fallback="/profile" />
        <div className="mx-auto flex max-w-[1080px] flex-col gap-3 p-4 md:px-6 md:pt-10">
          {errors.form ? (
            <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
              {errors.form}
            </p>
          ) : (
            <>
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-[220px] w-full" rounded="rounded-dialog" />
              <Skeleton className="h-[300px] w-full" rounded="rounded-dialog" />
            </>
          )}
        </div>
      </>
    );
  }

  const publicJourneys = journeys.filter((j) => j.visibility === "public");
  const privateJourneys = journeys.filter((j) => j.visibility !== "public");
  const headlineTitle = identities.find((i) => i.id === form.headline_identity_id)?.title;
  const headline = headlineTitle && identityHeading(headlineTitle);
  const featured = journeys.find((j) => j.id === form.featured_journey_ids[0]);

  const saveButton = (
    <Button size="sm" onClick={save} disabled={saving}>
      {saving ? "Saving…" : desktop ? "Save changes" : "Save"}
    </Button>
  );

  const preview = (
    <div className="flex flex-col gap-2">
      <span className="text-meta font-medium text-ink-2">How others see you</span>
      <div className={`overflow-hidden ${CARD}`}>
        <Landscape variant={form.cover_colour} photo={form.cover_id ? coverUrl ?? undefined : undefined} className="h-[64px]" />
        <div className="flex flex-col gap-1 px-4 pb-4">
          <Avatar name={form.name} photoId={form.photo_id} size="lg" className="-mt-7 border-[3px] border-white font-display !text-lg font-extrabold" />
          <span className="mt-1.5 text-[15px] font-semibold text-navy">{form.name || "Your name"}</span>
          {(form.bio || headline) && <span className="text-meta leading-snug text-ink-2">{form.bio || headline}</span>}
          <span className="text-xs text-ink-3">{[form.location, form.links.website].filter(Boolean).join(" · ") || `@${form.username}`}</span>
          {featured && (
            <span className="mt-2 flex flex-col gap-1 rounded-row border border-edge px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Featured</span>
              <span className="text-meta font-semibold text-navy">{featured.title}</span>
              {featured.stops_total > 0 && (
                <span className="mt-1 flex gap-1" role="img" aria-label={`${featured.stops_reached} of ${featured.stops_total} stops`}>
                  {Array.from({ length: featured.stops_total }, (_, i) => (
                    <span key={i} className={`h-1 flex-1 rounded-sm ${i < featured.stops_reached ? "bg-coral" : "bg-line"}`} />
                  ))}
                </span>
              )}
            </span>
          )}
          {form.visibility === "private" && (
            <span className="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-3">
              <Lock size={12} strokeWidth={2} aria-hidden="true" />
              Private: only you can see it
            </span>
          )}
        </div>
      </div>
      <Button to={`/u/${form.username}`} variant="secondary" size="sm" className="w-full">
        View full profile
      </Button>
    </div>
  );

  return (
    <>
      <PhoneBackBar title="Edit profile" fallback="/profile" action={<div className="pr-1">{saveButton}</div>} />
      <div className="mx-auto flex max-w-[1080px] flex-col gap-3 pb-10 md:gap-4 md:px-6 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/profile" className="text-ink-3">
            Profile
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Edit profile
          </span>
        </nav>
        <div className="hidden items-center justify-between md:flex">
          <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">Edit profile</h1>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" to="/profile">
              Cancel
            </Button>
            {saveButton}
          </div>
        </div>
        {errors.form && (
          <p role="alert" className="mx-4 my-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger md:mx-0">
            {errors.form}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_340px] md:gap-4">
          <div className="flex min-w-0 flex-col gap-3 md:gap-4">
            <section aria-label="Cover and photo" className="overflow-hidden bg-white md:rounded-dialog md:border md:border-edge md:shadow-[0_6px_22px_rgba(20,33,61,.05)]">
              <Landscape variant={form.cover_colour} photo={form.cover_id ? coverUrl ?? undefined : undefined} className="h-[130px] md:h-[160px]" />
              <div className="flex flex-col gap-4 px-4 pb-5 md:flex-row md:items-end md:justify-between md:px-6">
                <div className="flex items-end gap-4">
                  <Avatar name={form.name} photoId={form.photo_id} size="lg" className="-mt-11 !h-[92px] !w-[92px] border-4 border-white font-display !text-[30px] font-extrabold" />
                  <div className="flex flex-col gap-2 pb-1">
                    <span className="text-meta font-medium text-navy">Profile photo</span>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => photoInput.current?.click()}>
                        Upload new photo
                      </Button>
                      {form.photo_id && (
                        <Button variant="ghost" size="sm" onClick={removePhoto}>
                          Remove
                        </Button>
                      )}
                    </div>
                    <span className="text-xs leading-snug text-ink-3">JPG, PNG or HEIC, up to 10 MB.</span>
                    <input
                      ref={photoInput}
                      type="file"
                      accept={PICTURE_TYPES}
                      className="hidden"
                      tabIndex={-1}
                      aria-hidden="true"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) setPhotoFile(file);
                      }}
                    />
                  </div>
                </div>
                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-2 text-meta font-medium text-navy">Cover</legend>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <UploadButton
                      purpose="cover"
                      onUploaded={(upload) => setForm((f) => ({ ...f, cover_id: upload.id }))}
                      className="inline-flex h-9 items-center rounded-full border border-field bg-white px-3.5 text-[13px] font-semibold text-navy hover:bg-hover disabled:opacity-60"
                    >
                      {form.cover_id ? "Change cover" : "Upload cover"}
                    </UploadButton>
                    {form.cover_id && (
                      <button type="button" onClick={() => setForm((f) => ({ ...f, cover_id: null }))} className="h-9 rounded-full px-3 text-[13px] text-ink-3 hover:bg-hover hover:text-navy">
                        Remove cover
                      </button>
                    )}
                  </div>
                  <span className="mb-2 block text-xs text-ink-3">Or a scene</span>
                  <div className="flex gap-2">
                    {SCENES.map((scene) => (
                      <button
                        key={scene.key}
                        type="button"
                        aria-label={`${scene.label} cover`}
                        aria-pressed={!form.cover_id && form.cover_colour === scene.key}
                        onClick={() => setForm((f) => ({ ...f, cover_colour: scene.key, cover_id: null }))}
                        className={`h-10 w-14 overflow-hidden rounded-row border-2 ${!form.cover_id && form.cover_colour === scene.key ? "border-navy" : "border-transparent"}`}
                      >
                        <Landscape variant={scene.key} className="h-full" />
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            </section>

            <Section title="Basics">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Input id="profile-name" label="Full name" value={form.name} onChange={set("name")} error={errors.name} maxLength={80} />
                <Input
                  id="profile-username"
                  label="Username"
                  value={form.username}
                  onChange={set("username")}
                  error={errors.username}
                  maxLength={30}
                  hint={`Your profile: /u/${form.username || "username"}`}
                />
              </div>
              <Input id="profile-location" label="Location" placeholder="e.g. Lagos, Nigeria" value={form.location} onChange={set("location")} maxLength={80} />
              <Textarea
                id="profile-bio"
                label="Short bio"
                rows={3}
                value={form.bio}
                onChange={set("bio")}
                maxLength={160}
                hint={`${form.bio.length} of 160 characters`}
              />
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-navy">Links</span>
                {[
                  ["website", "Website", "https://"],
                  ["github", "GitHub", "github.com/…"],
                  ["linkedin", "LinkedIn", "linkedin.com/in/…"],
                ].map(([key, label, placeholder]) => (
                  <label key={key} className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-3 md:grid-cols-[110px_minmax(0,1fr)]">
                    <span className="text-meta text-ink-2">{label}</span>
                    <input
                      value={form.links[key]}
                      onChange={setLink(key)}
                      placeholder={placeholder}
                      maxLength={200}
                      className="h-11 w-full rounded-field border border-field bg-white px-3 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
                    />
                  </label>
                ))}
              </div>
            </Section>

            <Section title="Becoming">
              <Textarea
                id="profile-statement"
                label="Becoming statement"
                rows={3}
                value={form.statement}
                onChange={set("statement")}
                maxLength={280}
                placeholder="e.g. A confident frontend developer who builds things people around me use."
              />
              <Select
                id="profile-headline"
                label="Headline identity"
                value={form.headline_identity_id}
                onChange={set("headline_identity_id")}
                hint={identities.length ? "Shown under your name when you haven't written a bio." : "Add identities in My Becoming to pick one here."}
              >
                <option value="">None</option>
                {identities.map((identity) => (
                  <option key={identity.id} value={identity.id}>
                    {identityHeading(identity.title)}
                  </option>
                ))}
              </Select>
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-2 text-sm font-medium text-navy">Interests</legend>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((category) => {
                    const on = form.interests.includes(category.key);
                    return (
                      <button
                        key={category.key}
                        type="button"
                        aria-pressed={on}
                        disabled={!on && form.interests.length >= 10}
                        onClick={() => toggle("interests", category.key)}
                        className={`min-h-9 rounded-full border px-3 text-xs font-semibold disabled:opacity-40 ${on ? "border-navy bg-navy text-white" : "border-field bg-white text-ink-2 hover:bg-hover"}`}
                      >
                        {category.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </Section>

            <Section title="Featured on your profile">
              {journeys.length === 0 ? (
                <p className="m-0 text-sm text-ink-3">Start a journey and make it public to feature it here.</p>
              ) : (
                <>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {[...publicJourneys, ...privateJourneys].map((journey) => {
                      const isPublic = journey.visibility === "public";
                      const on = form.featured_journey_ids.includes(journey.id);
                      return (
                        <li key={journey.id}>
                          <label className={`flex items-center gap-3 rounded-row border border-edge px-3 py-2.5 ${isPublic ? "cursor-pointer hover:bg-hover" : "opacity-60"}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!isPublic || (!on && form.featured_journey_ids.length >= MAX_FEATURED)}
                              onChange={() => toggle("featured_journey_ids", journey.id)}
                              className="h-[18px] w-[18px] flex-none accent-coral"
                            />
                            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-progress-tint text-progress">
                              <Route size={15} strokeWidth={1.8} aria-hidden="true" />
                            </span>
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate text-sm font-semibold text-navy">{journey.title}</span>
                              <span className="text-xs text-ink-3">
                                Journey · {journey.stops_reached ?? 0} of {journey.stops_total ?? 0} stops
                                {!isPublic && " · private"}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="m-0 text-xs text-ink-3">
                    {form.featured_journey_ids.length} of {MAX_FEATURED} featured. Only public journeys can be featured; they show first on your profile.
                  </p>
                </>
              )}
            </Section>

            <Section title="Profile sections">
              <div className="flex flex-col divide-y divide-divider">
                {SECTION_LABELS.map((section) => (
                  <Switch
                    key={section.key}
                    label={section.label}
                    description={section.description}
                    checked={form.sections[section.key] !== false}
                    onChange={(value) => setForm((f) => ({ ...f, sections: { ...f.sections, [section.key]: value } }))}
                  />
                ))}
              </div>
              <p className="m-0 text-xs text-ink-3">Hidden sections don&rsquo;t appear to anyone else.</p>
            </Section>

            <Section title="Who can see your profile">
              <div className="flex flex-col gap-2" role="radiogroup" aria-label="Who can see your profile">
                {[
                  ["public", "Public", "Anyone on Becoming can see your profile and public journeys."],
                  ["private", "Private", "Only you. You won't appear in community discovery."],
                ].map(([value, label, description]) => (
                  <label key={value} className="flex cursor-pointer items-start gap-3 py-1">
                    <input
                      type="radio"
                      name="profile-visibility"
                      value={value}
                      checked={form.visibility === value}
                      onChange={() => setForm((f) => ({ ...f, visibility: value }))}
                      className="mt-0.5 h-[18px] w-[18px] flex-none accent-coral"
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-navy">{label}</span>
                      <span className="text-meta text-ink-3">{description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </Section>
          </div>
          {desktop && <aside className="sticky top-6">{preview}</aside>}
        </div>
      </div>
      <ChangePhotoDialog
        file={photoFile}
        onClose={() => setPhotoFile(null)}
        onSaved={photoSaved}
        onChooseAnother={() => photoInput.current?.click()}
      />
    </>
  );
}
