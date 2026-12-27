import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Avatar, Button, Input, Textarea, useToast } from "../../../components/ui";
import { apiRequest } from "../../../services/api";
import { PICTURE_TYPES } from "../../../services/files";
import { useAccount } from "../../auth/AccountContext";
import ChangePhotoDialog from "../../profile/ChangePhotoDialog";
import StepHeading from "./StepHeading";

/** The optional profile photo: same crop tool as Edit profile, saved straight away. */
function PhotoPicker({ name }) {
  const { user, setUser } = useAccount();
  const toast = useToast();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const photoId = user?.photo_id;

  function saved(id) {
    setUser((u) => (u ? { ...u, photo_id: id } : u));
    setFile(null);
  }

  async function remove() {
    try {
      await apiRequest("/api/profile/me/photo", { method: "PUT", body: JSON.stringify({ upload_id: null }) });
      saved(null);
    } catch (error) {
      toast.show(error.message, { tone: "error" });
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={photoId ? "Change profile photo" : "Add a profile photo"}
        className="flex-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        {photoId ? (
          <Avatar name={name} photoId={photoId} size="lg" className="!h-[72px] !w-[72px] !text-xl" />
        ) : (
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-[1.5px] border-dashed border-[#C9BBAE] bg-sand text-ink-3 hover:bg-hover">
            <Camera size={22} strokeWidth={1.7} aria-hidden="true" />
          </span>
        )}
      </button>
      <span className="flex flex-col items-start gap-1">
        <span className="text-sm font-medium">Profile photo</span>
        <span className="text-xs text-ink-3">Optional. JPG, PNG or HEIC, up to 10 MB.</span>
        <span className="flex gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
            {photoId ? "Change photo" : "Upload photo"}
          </Button>
          {photoId && (
            <Button variant="ghost" size="sm" onClick={remove}>
              Remove
            </Button>
          )}
        </span>
      </span>
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) setFile(chosen);
        }}
      />
      <ChangePhotoDialog file={file} onClose={() => setFile(null)} onSaved={saved} onChooseAnother={() => input.current?.click()} />
    </div>
  );
}

export default function ProfileStep({ draft, update, errors, usernameHint }) {
  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading step={2} title="Tell us about you">
        This is how people in the community will know you.
      </StepHeading>
      <PhotoPicker name={draft.name} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Input
          id="onboarding-name"
          label="Full name"
          value={draft.name}
          onChange={(event) => update({ name: event.target.value })}
          autoComplete="name"
          maxLength={80}
          error={errors.name}
        />
        <Input
          id="onboarding-username"
          label="Username"
          value={draft.username}
          onChange={(event) => update({ username: event.target.value })}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          error={errors.username}
          hint={usernameHint}
        />
      </div>
      <Textarea
        id="onboarding-bio"
        label="Short bio (optional)"
        rows={2}
        maxLength={160}
        value={draft.bio}
        onChange={(event) => update({ bio: event.target.value })}
        hint={`${draft.bio.length} / 160`}
        error={errors.bio}
      />
    </div>
  );
}
