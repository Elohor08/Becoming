import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MailCheck, MailX } from "lucide-react";
import { Button } from "../../components/ui";
import { AuthCard, CardText } from "../auth/AuthLayout";
import { unsubscribe } from "./settingsService";

/**
 * /unsubscribe?u=…&t=… — the one-click link at the bottom of every
 * non-essential email. Works without signing in. Undo is right there.
 */
export default function UnsubscribePage() {
  const [params] = useSearchParams();
  const u = params.get("u") ?? "";
  const t = params.get("t") ?? "";
  const [state, setState] = useState("working");
  const started = useRef(false);

  async function apply(off) {
    setState("working");
    try {
      await unsubscribe(u, t, off);
      setState(off ? "off" : "on");
    } catch {
      setState("failed");
    }
  }

  useEffect(() => {
    if (started.current) return; // React StrictMode runs effects twice in development.
    started.current = true;
    apply(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === "failed") {
    return (
      <AuthCard icon={MailX} title="This link didn't work">
        <CardText>It may be incomplete. You can change which emails you get in Settings.</CardText>
        <Button to="/settings/notifications">Open email settings</Button>
      </AuthCard>
    );
  }
  if (state === "on") {
    return (
      <AuthCard icon={MailCheck} tone="blue" title="Email is back on">
        <CardText>You'll get the reminders and updates you chose again.</CardText>
        <Button to="/settings/notifications" variant="secondary">
          Choose what you get
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard icon={MailCheck} tone="blue" title={state === "off" ? "You're unsubscribed" : "Unsubscribing…"}>
      <CardText>
        {state === "off"
          ? "You won't get reminders or updates by email any more. You'll still get security and account emails, like password resets, and everything still shows inside Becoming."
          : "This only takes a moment."}
      </CardText>
      {state === "off" && (
        <div className="flex flex-col gap-2 md:flex-row">
          <Button variant="secondary" onClick={() => apply(false)}>
            Undo
          </Button>
          <Button to="/settings/notifications" variant="ghost">
            Choose what you get instead
          </Button>
        </div>
      )}
    </AuthCard>
  );
}
