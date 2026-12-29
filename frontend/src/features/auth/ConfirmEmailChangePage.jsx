import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CircleCheck, MailWarning, ShieldCheck } from "lucide-react";
import { Button } from "../../components/ui";
import { getToken } from "../../services/session";
import { useAccount } from "./AccountContext";
import { AuthCard, CardText } from "./AuthLayout";
import { confirmEmailChange } from "./authService";

/**
 * Opened from the link sent to a new address (Settings → Account → Change
 * email): /confirm-email-change?token=…. Works signed in or not, on any device.
 */
export default function ConfirmEmailChangePage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const { refresh } = useAccount();
  const [state, setState] = useState(token ? "checking" : "failed");
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return; // StrictMode runs effects twice in development.
    started.current = true;
    confirmEmailChange(token)
      .then(async (data) => {
        setEmail(data.email);
        setState("done");
        if (getToken()) await refresh().catch(() => {});
      })
      .catch((err) => {
        setProblem(err.status === 409 ? err.message : "");
        setState("failed");
      });
  }, [token, refresh]);

  const signedIn = Boolean(getToken());

  if (state === "checking") {
    return (
      <AuthCard icon={ShieldCheck} tone="blue" title="Checking your link…">
        <CardText>This only takes a moment.</CardText>
      </AuthCard>
    );
  }

  if (state === "failed") {
    return (
      <AuthCard icon={MailWarning} tone="coral" title="This link doesn't work any more">
        <CardText>
          {problem ||
            "Links to confirm a new email work once and expire after 24 hours. Asking for another change also replaces the old link. You can start again in Settings."}
        </CardText>
        <Button to={signedIn ? "/settings" : "/login"} variant="primary" size="form" fullWidth>
          {signedIn ? "Go to Settings" : "Log in"}
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={CircleCheck} tone="blue" title="Your email is changed">
      <CardText>
        Your Becoming account now uses <strong className="text-navy">{email}</strong>. Use it the next time you log in.
      </CardText>
      <Button to={signedIn ? "/settings" : "/login"} variant="primary" size="form" fullWidth>
        {signedIn ? "Back to Settings" : "Log in"}
      </Button>
    </AuthCard>
  );
}
