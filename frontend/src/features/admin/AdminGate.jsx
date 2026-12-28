import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { SunMark } from "../../components/brand/SunLogo";
import { Button } from "../../components/ui";
import { sendAdminCode, verifyAdminCode } from "./adminService";

/** Two-step sign-in for the admin tools: a 6-digit code sent by email. */
export default function AdminGate({ me, onUnlocked }) {
  const [sent, setSent] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    setBusy(true);
    setError("");
    try {
      setSent(await sendAdminCode());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await verifyAdminCode(code);
      onUnlocked();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-navy p-5">
      <span className="flex items-center gap-2">
        <SunMark size={30} tone="light" />
        <span className="font-display text-[22px] font-extrabold tracking-[-0.02em] text-white">becoming</span>
        <span className="rounded-md bg-[#F2A93B] px-1.5 py-0.5 text-[11px] font-bold tracking-[0.04em] text-navy">ADMIN</span>
      </span>
      <section aria-labelledby="gate-title" className="flex w-full max-w-[420px] flex-col gap-4 rounded-[24px] bg-white p-6 shadow-hero">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-sand text-navy">
          <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h1 id="gate-title" className="m-0 font-display text-2xl font-bold text-navy">
          Check it&rsquo;s you
        </h1>
        {!sent ? (
          <>
            <p className="m-0 text-sm text-ink-2">
              The admin tools need a second step. We&rsquo;ll email a 6-digit code to <strong className="text-navy">{me.email_hint}</strong>.
            </p>
            <Button variant="primary" size="lg" onClick={send} disabled={busy}>
              Email me a code
            </Button>
          </>
        ) : (
          <form onSubmit={verify} className="flex flex-col gap-3">
            <p className="m-0 text-sm text-ink-2">
              We sent a code to <strong className="text-navy">{sent.to}</strong>. It works for {sent.minutes} minutes.
            </p>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              6-digit code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="h-12 rounded-field border border-line bg-white px-4 text-center text-xl font-bold tracking-[0.4em] text-navy outline-none focus:border-navy"
                autoFocus
              />
            </label>
            <Button type="submit" variant="primary" size="lg" disabled={busy || code.length !== 6}>
              Open admin tools
            </Button>
            <button type="button" onClick={send} disabled={busy} className="min-h-11 text-sm font-semibold text-coral hover:underline disabled:opacity-50">
              Send a new code
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
        <p className="m-0 text-xs text-ink-3">You&rsquo;ll be asked again after 12 hours, or when you close the browser.</p>
      </section>
      <a href="/home" className="text-sm text-cream/80 hover:text-white">
        Back to Becoming
      </a>
    </div>
  );
}
