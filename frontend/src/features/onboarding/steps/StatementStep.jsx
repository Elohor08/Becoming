import { Switch } from "../../../components/ui";
import Avatar from "../../../components/ui/Avatar";
import StepHeading from "./StepHeading";

const STARTERS = ["I want to become someone who…", "A year from now, I'll be…", "I'm becoming the kind of person who…"];

export default function StatementStep({ draft, update, errors }) {
  const id = "onboarding-statement";
  return (
    <div className="flex flex-col gap-[18px] md:gap-5">
      <StepHeading step={4} title="Who do you want to become?">
        Write it in your own words. It sits at the top of your dashboard
        <span className="hidden md:inline">, and on your profile if you choose</span>.
      </StepHeading>

      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-[13px] font-medium">
          Your Becoming statement
        </label>
        <textarea
          id={id}
          rows={4}
          maxLength={280}
          value={draft.statement}
          onChange={(event) => update({ statement: event.target.value })}
          aria-invalid={errors.statement ? true : undefined}
          aria-describedby={`${id}-help`}
          className={`w-full resize-y rounded-field border p-2.5 text-sm leading-normal text-navy md:rounded-2xl md:p-3.5 md:text-[17px] ${
            errors.statement ? "border-danger" : "border-field md:border-[#C9BBAE]"
          }`}
        />
        <span id={`${id}-help`} className="flex justify-between gap-3 text-xs text-ink-3">
          {errors.statement ? (
            <span role="alert" className="font-medium text-danger">
              {errors.statement}
            </span>
          ) : (
            <span className="hidden md:inline">Be specific. Who, doing what, for whom?</span>
          )}
          <span className="tabular ml-auto">{draft.statement.length} / 280</span>
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium">Need a starting point?</span>
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((starter, index) => (
            <button
              key={starter}
              type="button"
              onClick={() => {
                update({ statement: starter.replace("…", " ") });
                document.getElementById(id)?.focus();
              }}
              className={`min-h-8 rounded-2xl border border-field bg-white px-3 text-xs font-medium text-ink-2 hover:bg-hover md:min-h-9 md:rounded-[18px] md:px-3.5 md:text-[13px] md:font-normal md:text-navy ${
                index === 2 ? "hidden md:inline-flex md:items-center" : ""
              }`}
            >
              {starter}
            </button>
          ))}
        </div>
      </div>

      {/* SAMPLE TEXT from the design. Replace with a real member's statement, used with their permission, before launch. */}
      <figure className="m-0 hidden gap-3 rounded-2xl bg-cream p-4 md:flex">
        <Avatar name="Tunde K" tone="blue" size="sm" className="!h-9 !w-9 font-semibold" />
        <span className="flex flex-col gap-1">
          <blockquote className="m-0 text-sm leading-normal">
            “I'm becoming a backend engineer who writes software that hospitals in Nigeria can rely on.”
          </blockquote>
          <figcaption className="text-xs text-ink-3">Tunde, member since March</figcaption>
        </span>
      </figure>

      <div className="border-t border-divider pt-1">
        <Switch
          id="onboarding-statement-public"
          label="Show on my public profile"
          description="You can change this any time in settings."
          checked={draft.statement_public}
          onChange={(statement_public) => update({ statement_public })}
        />
      </div>
    </div>
  );
}
