import { Camera } from "lucide-react";
import { Input, Textarea } from "../../../components/ui";
import StepHeading from "./StepHeading";

export default function ProfileStep({ draft, update, errors, usernameHint }) {
  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading step={2} title="Tell us about you">
        This is how people in the community will know you.
      </StepHeading>
      <div className="flex items-center gap-4">
        <span
          className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-full border-[1.5px] border-dashed border-[#C9BBAE] bg-sand text-ink-3"
          aria-hidden="true"
        >
          <Camera size={22} strokeWidth={1.7} />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Profile photo</span>
          <span className="text-xs text-ink-3">Optional. You can add one from your profile later.</span>
        </span>
      </div>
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
