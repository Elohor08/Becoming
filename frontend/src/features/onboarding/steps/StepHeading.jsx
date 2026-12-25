/** Title + intro for a step. Phone 28px, desktop 32px (OnboardingFlow.html, OnboardingM.html). */
export default function StepHeading({ step, title, children, id = "onboarding-step-title" }) {
  return (
    <div className="flex flex-col gap-3.5">
      {step && <span className="text-meta text-ink-3">Step {step} of 7</span>}
      <h1 id={id} tabIndex={-1} className="m-0 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] focus:outline-none md:text-[32px]">
        {title}
      </h1>
      {children && <p className="m-0 text-body text-ink-2">{children}</p>}
    </div>
  );
}
