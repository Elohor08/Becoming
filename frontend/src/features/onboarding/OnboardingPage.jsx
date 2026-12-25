import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronLeft } from "lucide-react";
import SunLogo from "../../components/brand/SunLogo";
import { Button, useToast } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import { FormAlert } from "../auth/AuthLayout";
import useUsernameCheck, { usernameProblem } from "../auth/useUsernameCheck";
import { completeOnboarding, getOnboarding, saveOnboardingStep } from "./onboardingService";
import StepProgress from "./StepProgress";
import AspirationsStep from "./steps/AspirationsStep";
import CommunityStep from "./steps/CommunityStep";
import InterestsStep from "./steps/InterestsStep";
import JourneyStep from "./steps/JourneyStep";
import ProfileStep from "./steps/ProfileStep";
import StatementStep from "./steps/StatementStep";
import WelcomeStep from "./steps/WelcomeStep";

const TOTAL = 7;
const OPTIONAL = new Set([2, 5, 6]);

function initialDraft(data) {
  const aspirations = [...(data.aspirations ?? [])];
  while (aspirations.length < 4) aspirations.push("");
  return {
    name: data.name ?? "",
    username: data.username ?? "",
    bio: data.bio ?? "",
    interests: data.interests ?? [],
    statement: data.statement ?? "",
    statement_public: data.statement_public ?? true,
    aspirations,
    community_interests: data.community_interests?.length ? data.community_interests : data.interests ?? [],
    journey: { aspiration: "", title: "", category: data.interests?.[0] ?? "career", target_month: "" },
  };
}

/** Checks a step before moving on. Returns an object of field errors. */
function validate(step, draft, usernameCheck, originalUsername) {
  const errors = {};
  if (step === 2) {
    if (draft.name.trim().length < 2) errors.name = "Please enter your full name.";
    const changed = draft.username.trim().toLowerCase() !== (originalUsername ?? "").toLowerCase();
    if (!draft.username.trim()) errors.username = "Choose a username for your profile address.";
    else if (changed) {
      const problem = usernameProblem(draft.username);
      if (problem) errors.username = problem;
      else if (usernameCheck.state === "taken") errors.username = usernameCheck.message;
    }
  }
  if (step === 3 && draft.interests.length === 0) errors.interests = "Pick at least one to continue.";
  if (step === 4 && draft.statement.trim().length < 3) errors.statement = "Write a sentence about who you want to become.";
  if (step === 7 && draft.journey.title.trim().length < 3) errors.title = "Give your journey a title of at least 3 characters.";
  return errors;
}

/** The fields each step sends to the backend. */
function fieldsFor(step, draft) {
  switch (step) {
    case 2:
      return { name: draft.name.trim(), username: draft.username.trim(), bio: draft.bio };
    case 3:
      return { interests: draft.interests };
    case 4:
      return { statement: draft.statement, statement_public: draft.statement_public };
    case 5:
      return { aspirations: draft.aspirations.map((a) => a.trim()).filter(Boolean) };
    case 6:
      return { community_interests: draft.community_interests };
    default:
      return {};
  }
}

/**
 * Onboarding, PRD 5.4. Desktop: OnboardingFlow.html and Onboarding.html.
 * Phone: OnboardingFlowM.html and OnboardingM.html.
 */
export default function OnboardingPage() {
  const navigate = useNavigate();
  const { user, refresh } = useAccount();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState(null);
  const [originalUsername, setOriginalUsername] = useState("");
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstRender = useRef(true);

  const usernameCheck = useUsernameCheck(draft?.username ?? "", draft?.name, { ignore: originalUsername });

  useEffect(() => {
    getOnboarding()
      .then((data) => {
        setDraft(initialDraft(data));
        setOriginalUsername(data.username ?? "");
        setStep(Math.min(Math.max(data.step ?? 1, 1), TOTAL));
      })
      .catch((err) => setLoadError(err.message || "We couldn't load your progress."))
      .finally(() => setLoading(false));
  }, []);

  // Move focus to the new step's title so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById("onboarding-step-title")?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const update = (fields) => {
    setDraft((current) => ({ ...current, ...fields }));
    setErrors({});
  };

  async function finish(journey) {
    setSaving(true);
    setError("");
    try {
      const result = await completeOnboarding(journey);
      await refresh();
      navigate("/home", { replace: true });
      if (result.journey) toast.show(`Your journey "${result.journey.title}" has begun.`);
    } catch (err) {
      setError(err.message || "We couldn't finish setting up. Please try again.");
      setSaving(false);
    }
  }

  async function next({ skip = false } = {}) {
    setError("");
    if (step === TOTAL) {
      const stepErrors = validate(step, draft, usernameCheck, originalUsername);
      setErrors(stepErrors);
      if (Object.keys(stepErrors).length) return;
      const { aspiration, title, category, target_month } = draft.journey;
      finish({ title: title.trim(), category, target_month: target_month || null, aspiration: aspiration || null });
      return;
    }

    if (!skip && step > 1) {
      const stepErrors = validate(step, draft, usernameCheck, originalUsername);
      setErrors(stepErrors);
      if (Object.keys(stepErrors).length) return;
      setSaving(true);
      try {
        const saved = await saveOnboardingStep(step, fieldsFor(step, draft));
        if (step === 2) setOriginalUsername(saved.username ?? "");
      } catch (err) {
        setSaving(false);
        if (err.status === 409) setErrors({ username: err.message });
        else setError(err.message || "We couldn't save that. Please try again.");
        return;
      }
      setSaving(false);
    }
    setErrors({});
    setStep((s) => Math.min(s + 1, TOTAL));
  }

  function back() {
    setErrors({});
    setError("");
    setStep((s) => Math.max(s - 1, 1));
  }

  const skipAll = () => finish(null);

  const primaryLabel = step === 1 ? "Get started" : step === TOTAL ? "Create journey and go to dashboard" : "Continue";
  const firstName = user?.name?.split(" ")[0];
  const usernameHint =
    usernameCheck.state === "available"
      ? `@${draft?.username.trim()} is available.`
      : usernameCheck.state === "checking"
        ? "Checking…"
        : "Letters, numbers, dots and underscores.";

  const stepProps = { draft, update, errors };
  const body = !draft ? null : (
    <>
      {step === 1 && <WelcomeStep firstName={firstName} />}
      {step === 2 && <ProfileStep {...stepProps} usernameHint={usernameHint} />}
      {step === 3 && <InterestsStep {...stepProps} />}
      {step === 4 && <StatementStep {...stepProps} />}
      {step === 5 && <AspirationsStep {...stepProps} />}
      {step === 6 && <CommunityStep {...stepProps} />}
      {step === 7 && <JourneyStep {...stepProps} />}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-white text-sm leading-[1.45] text-navy md:bg-sand">
      {/* Phone header: back + skip */}
      <header className="flex items-center justify-between px-1 py-1.5 md:hidden">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className={`flex h-11 w-11 items-center justify-center rounded-full hover:bg-hover ${step === 1 ? "invisible" : ""}`}
        >
          <ChevronLeft size={22} strokeWidth={1.7} aria-hidden="true" />
        </button>
        <button type="button" onClick={skipAll} disabled={saving} className="min-h-11 px-3 text-sm font-medium text-ink-2">
          Skip
        </button>
      </header>
      {/* Desktop header: logo + skip */}
      <header className="hidden items-center justify-between px-6 py-3.5 md:flex">
        <SunLogo markSize={34} gap="gap-2.5" />
        <button
          type="button"
          onClick={skipAll}
          disabled={saving}
          className="inline-flex min-h-10 items-center text-[13px] font-medium text-ink-2 hover:text-navy"
        >
          Skip for now
        </button>
      </header>

      <main className="flex flex-1 flex-col md:items-center md:px-4 md:pb-16 md:pt-4">
        <div className="flex w-full flex-1 flex-col gap-6 md:max-w-[640px] md:flex-none">
          <div className="px-5 md:px-0">
            <StepProgress step={step} />
          </div>

          <section
            aria-labelledby="onboarding-step-title"
            className="flex-1 px-5 md:min-h-[420px] md:flex-none md:rounded-dialog md:border md:border-edge md:bg-white md:p-8 md:shadow-card"
          >
            {loading && <p className="m-0 text-ink-3">Loading your progress…</p>}
            {loadError && <FormAlert>{loadError}</FormAlert>}
            {error && (
              <div className="mb-4">
                <FormAlert>{error}</FormAlert>
              </div>
            )}
            {body}
          </section>

          {/* Desktop actions */}
          <div className="hidden items-center justify-between gap-2 md:flex">
            <button
              type="button"
              onClick={back}
              className={`inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink-2 hover:text-navy ${step === 1 ? "invisible" : ""}`}
            >
              <ChevronLeft size={16} strokeWidth={1.7} aria-hidden="true" />
              Back
            </button>
            <div className="flex items-center gap-2">
              {OPTIONAL.has(step) && (
                <button
                  type="button"
                  onClick={() => next({ skip: true })}
                  disabled={saving}
                  className="min-h-11 px-4 text-sm font-medium text-ink-2 hover:text-navy"
                >
                  Skip this step
                </button>
              )}
              <Button onClick={() => next()} disabled={!draft || saving} variant="primary" className="!h-11 !px-[22px] !text-sm !font-semibold">
                {saving ? "Saving…" : primaryLabel}
                {step < TOTAL && !saving && <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />}
              </Button>
            </div>
          </div>

          {/* Phone actions */}
          <div className="sticky bottom-0 flex flex-col gap-1 bg-white px-5 pb-7 pt-3 md:hidden">
            {OPTIONAL.has(step) && (
              <button
                type="button"
                onClick={() => next({ skip: true })}
                disabled={saving}
                className="min-h-11 text-sm font-medium text-ink-2"
              >
                Skip this step
              </button>
            )}
            <Button onClick={() => next()} disabled={!draft || saving} variant="primary" size="form" fullWidth>
              {saving ? "Saving…" : primaryLabel}
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
