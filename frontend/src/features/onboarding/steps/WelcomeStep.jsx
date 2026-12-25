import { SunMark } from "../../../components/brand/SunLogo";

export default function WelcomeStep({ firstName }) {
  return (
    <div className="flex flex-col gap-5 md:py-6">
      <SunMark size={48} />
      <h1
        id="onboarding-step-title"
        tabIndex={-1}
        className="m-0 text-[34px] font-bold leading-[1.15] tracking-[-0.02em] focus:outline-none md:text-[44px]"
      >
        {firstName ? `Welcome, ${firstName}. ` : ""}Your journey starts with who you want to become.
      </h1>
      <p className="m-0 text-lg text-ink-2">
        Let's make it intentional. This takes about three minutes, and you can skip anything optional.
      </p>
      <ul className="m-0 flex flex-col gap-1.5 pl-5 text-body text-ink-2">
        <li>Say who you want to become</li>
        <li>Pick what you want to grow in</li>
        <li>Start your first journey</li>
      </ul>
    </div>
  );
}
