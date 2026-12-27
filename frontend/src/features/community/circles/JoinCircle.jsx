import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Button, Checkbox, Dialog, Textarea, useToast } from "../../../components/ui";
import { joinCircle, leaveCircle } from "../communityService";

/**
 * Join, Joined, Request to join and Requested (CirclesDirectory.html,
 * CircleJoinRoles.html). Circles with rules to agree to, or a question for
 * private circles, ask first in a small dialog.
 *
 * `circle` needs id, name, visibility, membership, and for the dialog
 * rules_required, rules and join_question (the directory fetches the circle
 * when they're missing). `onChange` receives the updated circle.
 */
export default function JoinButton({ circle, onChange, load, block = false, size = "sm", short = false }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null);
  const [agree, setAgree] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const width = block ? "w-full" : "";
  const isPrivate = circle.visibility === "private";

  async function send(body = {}) {
    setBusy(true);
    setError("");
    try {
      const updated = await joinCircle(circle.id, body);
      setAsking(null);
      toast.show(updated.membership === "member" ? `You joined ${circle.name}.` : "Request sent. You'll be able to see inside once a moderator approves it.");
      onChange?.(updated);
    } catch (err) {
      if (asking) setError(err.message);
      else toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    let details = circle;
    if (load && (details.rules_required === undefined || (isPrivate && details.join_question === undefined))) {
      setBusy(true);
      try {
        details = await load(circle.id);
      } catch (err) {
        toast.show(err.message, { tone: "error" });
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    if (details.rules_required || details.join_question) {
      setAgree(false);
      setAnswer("");
      setError("");
      setAsking(details);
    } else {
      send();
    }
  }

  async function withdraw() {
    setBusy(true);
    try {
      const updated = await leaveCircle(circle.id);
      toast.show("Request withdrawn.");
      onChange?.(updated);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (asking.rules_required && !agree) return setError("Agree to the circle rules to join.");
    if (asking.join_question && !answer.trim()) return setError("Answer the question so the moderators know a little about you.");
    send({ agree_rules: agree, answer: answer.trim() || null });
  }

  let button;
  if (circle.membership === "member") {
    button = (
      <Button variant="secondary" size={size} to={`/community/circles/${circle.id}`} className={`${width} !border-coral !text-coral`}>
        <Check size={15} strokeWidth={2} aria-hidden="true" />
        Joined
      </Button>
    );
  } else if (circle.membership === "pending") {
    button = (
      <Button variant="secondary" size={size} onClick={withdraw} disabled={busy} className={width} aria-label={`Requested. Withdraw your request to join ${circle.name}`}>
        Requested
      </Button>
    );
  } else if (isPrivate) {
    button = (
      <Button variant="secondary" size={size} onClick={start} disabled={busy} className={width} aria-label={`Request to join ${circle.name}`}>
        {short ? "Request" : "Request to join"}
      </Button>
    );
  } else {
    button = (
      <Button variant="primary" size={size} onClick={start} disabled={busy} className={width} aria-label={`Join ${circle.name}`}>
        <Plus size={15} strokeWidth={2} aria-hidden="true" />
        Join
      </Button>
    );
  }

  return (
    <>
      {button}
      <Dialog
        open={Boolean(asking)}
        onClose={() => setAsking(null)}
        size="sm"
        title={isPrivate ? `Ask to join ${circle.name}` : `Join ${circle.name}`}
        description={isPrivate ? "A moderator looks at each request. Members will see your name and what you post in the circle." : "Members will see your name and what you post in the circle."}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" form="join-circle" disabled={busy}>
              {busy ? "Sending…" : isPrivate ? "Send request" : "Join circle"}
            </Button>
          </div>
        }
      >
        {asking && (
          <form id="join-circle" onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {asking.rules?.length > 0 && (
              <div>
                <h3 className="m-0 text-sm font-semibold text-navy">Circle rules</h3>
                <ol className="mb-0 mt-2 flex flex-col gap-1.5 list-decimal pl-5 text-sm text-ink-2">
                  {asking.rules.map((rule, i) => (
                    <li key={i}>{rule}</li>
                  ))}
                </ol>
              </div>
            )}
            {asking.rules_required && (
              <Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)}>
                I agree to the circle rules
              </Checkbox>
            )}
            {asking.join_question && (
              <Textarea label={asking.join_question} rows={3} maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} />
            )}
            {error && (
              <p role="alert" className="m-0 text-sm text-danger">
                {error}
              </p>
            )}
          </form>
        )}
      </Dialog>
    </>
  );
}
