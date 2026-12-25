import { Check, Lock } from "lucide-react";
import { AUDIENCES, FEATURES, PRIVACY_LEVELS, STEPS } from "../content";

const WRAP = "mx-auto max-w-[1200px] px-5 md:px-8";
const EYEBROW = "text-meta font-semibold tracking-[.02em] text-ink-3";
const H2 = "m-0 text-[34px] font-bold leading-[1.08] tracking-[-0.03em] md:leading-[1.05] md:tracking-[-0.035em]";

/** Text that differs between phone and desktop. */
function Responsive({ phone, desktop }) {
  return (
    <>
      <span className="md:hidden">{phone}</span>
      <span className="hidden md:inline">{desktop}</span>
    </>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-16 bg-sand md:bg-white">
      <div className={`${WRAP} py-14 md:py-28`}>
        <div className="flex max-w-[760px] flex-col gap-[18px] md:pb-10">
          <span className={EYEBROW}>How it works</span>
          <h2 id="how-title" className={`${H2} md:text-[48px]`}>
            <Responsive phone="From enrolment to outcomes." desktop="From enrolment to outcomes, in one place." />
          </h2>
        </div>
        <ol className="m-0 mt-[18px] grid list-none grid-cols-1 p-0 gap-[18px] md:mt-0 md:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] md:gap-7">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex gap-3.5 border-t border-line py-3.5 md:flex-col md:gap-2.5 md:border-t-2 md:border-navy md:pb-0 md:pt-[18px]"
            >
              <span className="text-meta font-semibold text-coral">{String(index + 1).padStart(2, "0")}</span>
              <span className="flex flex-col gap-0.5 md:gap-2.5">
                <span className="text-base font-semibold md:text-xl md:leading-[1.3]">{step.title}</span>
                <span className="text-sm text-ink-2 md:text-[15px] md:leading-[1.55]">
                  <Responsive phone={step.short} desktop={step.body} />
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function WhoItsFor() {
  return (
    <section id="who" aria-labelledby="who-title" className="scroll-mt-16 bg-white md:bg-sand">
      <div className={`${WRAP} py-14 md:py-28`}>
        <div className="flex max-w-[760px] flex-col gap-[18px] md:pb-10">
          <span className={EYEBROW}>Who it's for</span>
          {/* The phone design shows only the eyebrow here; the title stays for screen readers. */}
          <h2 id="who-title" className={`${H2} sr-only md:not-sr-only md:text-[48px]`}>
            Built for anyone responsible for someone else's growth.
          </h2>
        </div>
        <ul className="m-0 mt-[18px] grid list-none grid-cols-1 gap-[18px] p-0 md:mt-0 md:grid-cols-[repeat(auto-fill,minmax(330px,1fr))] md:gap-3.5">
          {AUDIENCES.map((audience) => (
            <li key={audience.title} className="flex flex-col gap-1 rounded-dialog border border-edge bg-white p-4 shadow-card md:gap-2.5 md:p-6">
              <span className="text-base font-semibold md:text-xl">{audience.title}</span>
              <span className="text-sm text-ink-2 md:text-[15px] md:leading-[1.55]">
                <Responsive phone={audience.short} desktop={audience.body} />
              </span>
              <span className="hidden border-t border-divider pt-2.5 text-meta text-ink-3 md:block">
                Example journey: <strong className="font-semibold text-navy">{audience.example}</strong>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function PrivacyModel() {
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="scroll-mt-16">
      <div className={`${WRAP} flex flex-col gap-3.5 py-12 md:flex-row md:flex-wrap md:items-start md:gap-14 md:py-28`}>
        <div className="flex flex-col gap-3.5 md:flex-[1_1_360px] md:gap-[18px]">
          <span className={EYEBROW}>Privacy model</span>
          <h2 id="privacy-title" className={`${H2} md:text-[48px]`}>
            <Responsive phone="Members stay in control." desktop="Members stay in control. Always." />
          </h2>
          <p className="m-0 text-base text-ink-2 md:text-lg md:leading-[1.6]">
            <Responsive
              phone="Organisations see programme progress. Members choose whether to share more. Journals are never visible."
              desktop="Organisations see programme progress. Members decide whether to share more, and can change their mind at any time. Journals and private vision boards are never visible to organisations."
            />
          </p>
        </div>
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0 md:flex-[2_1_600px] md:flex-row md:flex-wrap md:gap-3">
          {PRIVACY_LEVELS.map((level, index) => (
            <li
              key={level.level}
              className={`flex flex-col gap-0.5 rounded-dialog bg-white px-4 py-3.5 shadow-card md:flex-[1_1_260px] md:gap-2.5 md:p-[22px] ${
                index === 0 ? "border-2 border-navy" : "border border-edge"
              }`}
            >
              <span className="text-xs text-ink-3 md:text-meta md:font-semibold">
                {level.level}
                {index === 0 && <span className="sr-only"> (default)</span>}
              </span>
              <span className="text-[15px] font-semibold md:text-[19px]">{level.title}</span>
              <span className="text-meta text-ink-2 md:text-sm">
                <Responsive phone={level.short} desktop={level.note} />
              </span>
              <ul className="m-0 hidden list-none flex-col gap-1.5 p-0 text-sm md:flex">
                {level.items.map(([label, shared]) => (
                  <li key={label} className="flex items-center gap-2">
                    {shared ? (
                      <Check size={15} strokeWidth={1.7} className="flex-none text-coral" aria-hidden="true" />
                    ) : (
                      <Lock size={15} strokeWidth={1.7} className="flex-none text-[#C9C8C4]" aria-hidden="true" />
                    )}
                    <span className={shared ? "" : "text-ink-3"}>{label}</span>
                    <span className="sr-only">{shared ? "(shared)" : "(not shared)"}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Included() {
  return (
    <section aria-labelledby="included-title" className="hidden border-t border-divider md:block">
      <div className={`${WRAP} py-28`}>
        <div className="flex max-w-[760px] flex-col gap-[18px] pb-9">
          <span className={EYEBROW}>What's included</span>
          <h2 id="included-title" className={`${H2} md:text-[40px]`}>
            Everything a programme needs.
          </h2>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-7 p-0">
          {FEATURES.map(([title, body]) => (
            <li key={title} className="flex gap-3 border-t border-line py-4">
              <Check size={18} strokeWidth={1.7} className="mt-0.5 flex-none text-coral" aria-hidden="true" />
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{title}</span>
                <span className="text-sm text-ink-2">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
