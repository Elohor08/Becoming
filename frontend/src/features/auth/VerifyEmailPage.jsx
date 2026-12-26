import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ShieldCheck, CircleCheck, MailWarning } from "lucide-react";
import { Button, Input } from "../../components/ui";
import { getToken } from "../../services/session";
import { homeFor, useAccount } from "./AccountContext";
import { AuthCard, CardText, FormAlert, FormNotice } from "./AuthLayout";
import { changeEmail, confirmVerification, resendVerification } from "./authService";
import { inboxUrl } from "./emailApp";
import useCountdown, { formatSeconds } from "./useCountdown";

const EMAIL_FAILED = "We couldn't send the email right now. Please try again in a few minutes.";

const textButton = "font-semibold text-coral hover:underline disabled:text-coral/60 disabled:no-underline";

/** Opened from the emailed link: /verify-email?token=… (works signed in or not). */
function ConfirmLink({ token }) {
  const { user, refresh } = useAccount();
  const navigate = useNavigate();
  const [state, setState] = useState("checking");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // React StrictMode runs effects twice in development.
    started.current = true;
    confirmVerification(token)
      .then(async () => {
        setState("done");
        if (getToken()) await refresh().catch(() => {});
      })
      .catch(() => setState("failed"));
  }, [token, refresh]);

  if (state === "checking") {
    return (
      <AuthCard icon={ShieldCheck} tone="blue" title="Checking your link…">
        <CardText>This only takes a moment.</CardText>
      </AuthCard>
    );
  }

  if (state === "failed") {
    return (
      <AuthCard icon={MailWarning} tone="coral" title="This link has expired">
        <CardText>Verification links work once and expire after 24 hours. Log in and we'll send you a fresh one.</CardText>
        <Button to={getToken() ? "/verify-email" : "/login"} variant="primary" size="form" fullWidth>
          {getToken() ? "Send a new link" : "Log in"}
        </Button>
      </AuthCard>
    );
  }

  const signedIn = Boolean(getToken() && user);
  return (
    <AuthCard icon={CircleCheck} tone="blue" title="Your email is verified">
      <CardText>Thanks. Your account is active{signedIn ? ", so let's set up your Becoming." : ". Log in to set up your Becoming."}</CardText>
      <Button
        onClick={() => navigate(signedIn ? homeFor({ ...user, email_verified: true }) : "/login", { replace: true })}
        variant="primary"
        size="form"
        fullWidth
      >
        {signedIn ? "Continue" : "Log in"}
      </Button>
    </AuthCard>
  );
}

/** "Verify your email" waiting screen, shown after sign-up and to unverified accounts. */
function WaitingForVerification() {
  const { user, setUser, refresh, signOut } = useAccount();
  const navigate = useNavigate();
  const location = useLocation();
  const [wait, setWait] = useCountdown(0);
  const [notice, setNotice] = useState("");
  // Set when sign-up created the account but the email didn't go.
  const [error, setError] = useState(location.state?.emailFailed ? EMAIL_FAILED : "");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailError, setEmailError] = useState("");

  if (!getToken() || user === null) return <Navigate to="/login" replace />;
  if (user === undefined) return null;
  if (user.email_verified) return <Navigate to={homeFor(user)} replace />;

  async function checkAgain() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const fresh = await refresh();
      if (fresh?.email_verified) navigate(homeFor(fresh), { replace: true });
      else setError("We haven't seen your confirmation yet. Click the link in the email, then try again.");
    } catch {
      setError("We couldn't check right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    setNotice("");
    try {
      const data = await resendVerification();
      setNotice(`We sent a new link to ${user.email}.`);
      setWait(data.retry_after ?? 60);
    } catch (err) {
      setError(err.message);
      const seconds = Number(/(\d+) seconds/.exec(err.message)?.[1]);
      if (seconds) setWait(seconds);
    }
  }

  async function saveEmail(event) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(newEmail.trim())) {
      setEmailError("Enter an email address like name@example.com.");
      return;
    }
    setEmailError("");
    setBusy(true);
    try {
      const updated = await changeEmail(newEmail);
      const { email_sent: sent, ...fields } = updated;
      setUser({ ...user, ...fields });
      setEditing(false);
      if (sent === false) {
        setNotice("");
        setError(EMAIL_FAILED);
      } else {
        setError("");
        setNotice(`We sent a new link to ${updated.email}.`);
        setWait(60);
      }
    } catch (err) {
      setEmailError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <AuthCard icon={ShieldCheck} tone="blue" title="Change your email">
        <CardText>We'll send a new verification link to this address.</CardText>
        <form onSubmit={saveEmail} noValidate className="flex flex-col gap-3.5">
          <Input
            id="change-email"
            label="Email address"
            type="email"
            value={newEmail}
            onChange={(event) => setNewEmail(event.target.value)}
            autoComplete="email"
            error={emailError}
          />
          <Button type="submit" variant="primary" size="form" fullWidth disabled={busy}>
            {busy ? "Saving…" : "Send verification link"}
          </Button>
          <button type="button" onClick={() => setEditing(false)} className={`${textButton} text-sm`}>
            Cancel
          </button>
        </form>
      </AuthCard>
    );
  }

  const inbox = inboxUrl(user.email);
  return (
    <AuthCard icon={ShieldCheck} tone="blue" title="Verify your email">
      <CardText>
        One last step. Click the link we sent to <strong className="text-navy">{user.email}</strong> to activate your account.
      </CardText>
      {notice && <FormNotice>{notice}</FormNotice>}
      {error && <FormAlert>{error}</FormAlert>}
      <Button onClick={checkAgain} variant="primary" size="form" fullWidth disabled={busy}>
        {busy ? "Checking…" : "I've verified, continue"}
      </Button>
      {inbox && (
        <Button href={inbox} target="_blank" rel="noopener" variant="secondary" size="form" fullWidth>
          Open email app
        </Button>
      )}
      <p className="m-0 text-center text-meta text-ink-3" aria-live="polite">
        Didn't get it?{" "}
        <button type="button" onClick={resend} disabled={wait > 0} className={textButton}>
          Resend
        </button>
        {wait > 0 && (
          <>
            {" "}in <span className="tabular">{formatSeconds(wait)}</span>
          </>
        )}
      </p>
      <p className="m-0 text-center text-meta text-ink-3">
        Wrong email?{" "}
        <button
          type="button"
          onClick={() => {
            setNewEmail(user.email);
            setEditing(true);
          }}
          className={textButton}
        >
          Change it
        </button>
      </p>
      <p className="m-0 text-center text-meta">
        <button
          type="button"
          onClick={() => {
            signOut();
            navigate("/login", { replace: true });
          }}
          className="text-ink-3 hover:text-navy hover:underline"
        >
          Log out
        </button>
      </p>
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  return token ? <ConfirmLink token={token} /> : <WaitingForVerification />;
}
