import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, useToast } from "../../components/ui";
import { AREAS, NO_PERMISSIONS, giveConsent } from "./aiService";
import { AIMark, CARD } from "./parts";

const STEPS = [
  ["Get clear", "Work out who you want to become and what matters most right now."],
  ["Plan with intention", "Turn aspirations into goals, habits and tasks you can edit."],
  ["Reflect and review", "Talk through what's working, based on what you actually did."],
  ["Stay on track", "Suggestions that respect your pace. You decide what to keep."],
];

export function PrivacyNote({ freeTier, className = "" }) {
  return (
    <div className={`rounded-[18px] bg-sand px-5 py-4 ${className}`}>
      <h2 className="m-0 text-base font-semibold text-navy">How personalisation works</h2>
      <p className="mb-0 mt-2 text-[13px] leading-relaxed text-ink-2">
        Becoming AI only uses what you allow. It never reads your journal, private vision boards or private messages.
      </p>
      {freeTier ? (
        <p className="mb-0 mt-2 text-[13px] leading-relaxed text-ink-2">
          <strong className="font-semibold text-navy">Please read:</strong> for now, Becoming AI runs on Google Gemini&rsquo;s free service. Google
          may use what you send to improve its products, and people at Google may read it. Don&rsquo;t share anything you want kept completely
          private.
        </p>
      ) : (
        <p className="mb-0 mt-2 text-[13px] leading-relaxed text-ink-2">Your data is never used to train outside AI models.</p>
      )}
    </div>
  );
}

export function AreaRow({ area, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 border-t border-divider py-3.5">
      <span>
        <span className="block text-sm font-medium text-navy">{area.label}</span>
        <span className="block text-xs text-ink-3">{area.hint}</span>
      </span>
      <input
        type="checkbox"
        className="mt-1 h-[18px] w-[18px] flex-none accent-coral"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export function NeverRow({ label, hint, note = "Off" }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-divider py-3.5">
      <span>
        <span className="block text-sm font-medium text-navy">{label}</span>
        <span className="block text-xs text-ink-3">{hint}</span>
      </span>
      <span className="mt-0.5 whitespace-nowrap text-xs text-ink-3">{note}</span>
    </div>
  );
}

/** First visit (AIIntro.html): what it does, what it may use, and agreeing. */
export default function IntroPage({ status, onDone }) {
  const [permissions, setPermissions] = useState(NO_PERMISSIONS);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const toast = useToast();

  async function start() {
    if (status.free_tier && !agreed) {
      setError("Please confirm you've read how Becoming AI uses what you send.");
      return;
    }
    setBusy(true);
    try {
      await giveConsent({ permissions, keep_history: true });
      await onDone();
      navigate("/companion", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  return (
    <>
      <PhoneBackBar title="Becoming AI" fallback="/home" />
      <div className={`grid gap-8 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:p-8 ${CARD} max-md:rounded-none max-md:shadow-none`}>
        <div>
          <AIMark size="lg" />
          <h1 className="mb-0 mt-5 font-display text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-navy md:text-[32px]">
            Meet Becoming AI
            <span className="hidden md:inline">, your personal growth companion</span>
          </h1>
          <p className="mb-0 mt-4 text-[15px] leading-relaxed text-ink-2">
            It helps you think, plan and reflect. It never makes decisions for you, and nothing changes in your account until you confirm it.
          </p>
          <ol className="m-0 mt-6 hidden list-none p-0 md:block">
            {STEPS.map(([title, text], index) => (
              <li key={title} className="flex gap-4 border-t border-divider py-3.5">
                <span className="w-6 flex-none text-meta text-ink-3">{String(index + 1).padStart(2, "0")}</span>
                <span>
                  <span className="block text-[15px] font-semibold text-navy">{title}</span>
                  <span className="block text-[13px] text-ink-2">{text}</span>
                </span>
              </li>
            ))}
          </ol>
          {!status.configured && (
            <p className="mb-0 mt-4 rounded-[14px] bg-danger-tint px-4 py-3 text-[13px] text-danger-ink">
              Becoming AI isn&rsquo;t set up on this server yet, so it can&rsquo;t answer for now.
            </p>
          )}
        </div>

        <div>
          <PrivacyNote freeTier={status.free_tier} />
          <h2 className="mb-1 mt-5 text-sm font-semibold text-navy">What Becoming AI can use</h2>
          <p className="mb-2 mt-0 text-xs text-ink-3">Everything starts off. Tick what you&rsquo;re happy to share.</p>
          {AREAS.map((area) => (
            <AreaRow
              key={area.key}
              area={area}
              checked={permissions[area.key]}
              onChange={(value) => setPermissions((current) => ({ ...current, [area.key]: value }))}
            />
          ))}
          <NeverRow label="Journal entries and private vision boards" hint="Never read automatically" />
          <NeverRow label="Private messages" hint="Never used by Becoming AI" note="Always off" />

          {status.free_tier && (
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-[14px] border border-line px-4 py-3 text-[13px] text-navy">
              <input
                type="checkbox"
                className="mt-0.5 h-[18px] w-[18px] flex-none accent-coral"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  setError("");
                }}
              />
              <span>I understand that, for now, Google may use what I send to Becoming AI to improve its products.</span>
            </label>
          )}
          {error && (
            <p role="alert" className="mb-0 mt-2 text-xs font-medium text-danger">
              {error}
            </p>
          )}
          <p className="mb-0 mt-4 text-xs text-ink-3">You can change these any time in AI settings.</p>
          <div className="mt-5 flex flex-col-reverse gap-2 md:flex-row md:items-center md:justify-end">
            <Button to="/home" variant="ghost">
              Not now
            </Button>
            <Button onClick={start} disabled={busy}>
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              Start a conversation
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
