import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, LockKeyhole } from "lucide-react";
import { Button, Input } from "../../components/ui";
import { AuthCard, CardText, FormAlert } from "./AuthLayout";
import { requestPasswordReset } from "./authService";
import { inboxUrl } from "./emailApp";
import useCountdown, { formatSeconds } from "./useCountdown";

const linkClass = "font-semibold text-coral no-underline hover:underline";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [loading, setLoading] = useState(false);
  const [wait, setWait] = useCountdown(0);

  async function send(address) {
    setError("");
    setLoading(true);
    try {
      const data = await requestPasswordReset(address);
      setSentTo(address.trim().toLowerCase());
      setMinutes(data.expires_in_minutes ?? 30);
      setWait(data.retry_after ?? 60);
    } catch (err) {
      setError(err.message || "We couldn't send the link. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError("Enter the email address on your account.");
      return;
    }
    setFieldError("");
    send(email);
  }

  if (sentTo) {
    const inbox = inboxUrl(sentTo);
    return (
      <AuthCard icon={Check} tone="coral" title="Check your email">
        <CardText>
          We sent a reset link to <strong className="text-navy">{sentTo}</strong>. It expires in {minutes} minutes.
        </CardText>
        <p className="m-0 text-meta text-ink-3">If you don't see it, check your spam folder.</p>
        {error && <FormAlert>{error}</FormAlert>}
        {inbox && (
          <Button href={inbox} target="_blank" rel="noopener" variant="secondary" size="form" fullWidth>
            Open email app
          </Button>
        )}
        <p className="m-0 text-center text-meta text-ink-3" aria-live="polite">
          Didn't get it?{" "}
          {wait > 0 ? (
            <>
              <span className="font-semibold text-coral/60">Resend</span> in <span className="tabular">{formatSeconds(wait)}</span>
            </>
          ) : (
            <button type="button" onClick={() => send(sentTo)} disabled={loading} className="font-semibold text-coral hover:underline">
              Resend
            </button>
          )}
        </p>
        <p className="m-0 text-center text-meta">
          <button type="button" onClick={() => setSentTo("")} className="font-semibold text-coral hover:underline">
            Use a different email
          </button>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={LockKeyhole} title="Reset your password">
      <CardText>Enter the email on your account and we'll send a reset link.</CardText>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
        {error && <FormAlert>{error}</FormAlert>}
        <Input
          id="forgot-email"
          label="Email address"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          error={fieldError}
        />
        <Button type="submit" variant="primary" size="form" fullWidth disabled={loading}>
          {loading ? "Sending…" : "Send reset link"}
        </Button>
        <Link to="/login" className={`${linkClass} text-center text-sm`}>
          Back to log in
        </Link>
      </form>
    </AuthCard>
  );
}
