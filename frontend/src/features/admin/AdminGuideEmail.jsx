import { useCallback, useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Button, Dialog, useToast } from "../../components/ui";
import { CARD } from "./adminParts";
import { getGuideEmail, sendGuideEmail } from "./adminService";

/**
 * Step 62: the "How to use Becoming" email goes to new members when they
 * confirm their email (Step 54). Members who confirmed before that never got
 * it: this sends it to them once.
 */
export default function AdminGuideEmail() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    getGuideEmail().then(setInfo).catch(() => setInfo(null));
  }, []);
  useEffect(load, [load]);

  if (!info || info.waiting === 0) return null;
  const count = Math.min(info.waiting, info.batch);

  async function send() {
    setSending(true);
    try {
      const result = await sendGuideEmail();
      toast.show(
        result.left
          ? `Sending to ${result.sending} members. ${result.left} more can get it tomorrow.`
          : `Sending to ${result.sending} members. Everyone will have it soon.`,
      );
      setAsking(false);
      load();
    } catch (err) {
      toast.show(err.message || "That didn't send. Please try again.", { tone: "error" });
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-labelledby="guide-email-title" className={`${CARD} mb-5 flex flex-wrap items-center gap-4 p-4 md:p-5`}>
      <span className="flex h-11 w-11 flex-none items-center justify-center rounded-2xl bg-[#FBE3D3] text-coral" aria-hidden="true">
        <Mail size={20} strokeWidth={1.8} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id="guide-email-title" className="m-0 text-base font-bold text-navy">
          {info.waiting === 1 ? "1 member" : `${info.waiting.toLocaleString()} members`} never got the &ldquo;How to use Becoming&rdquo; email
        </h2>
        <p className="m-0 text-meta text-ink-2">They confirmed their email before it existed. New members get it automatically.</p>
      </div>
      <Button size="sm" onClick={() => setAsking(true)}>
        Send it to them
      </Button>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        size="sm"
        title="Send the guide email?"
        description={`${count.toLocaleString()} ${count === 1 ? "member" : "members"} will get “Welcome to Becoming: here's how to start”, once.${info.waiting > info.batch ? ` The rest can get it tomorrow: the free email plan sends about ${info.batch} a day.` : ""} This can't be undone.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAsking(false)}>
              Not now
            </Button>
            <Button size="sm" onClick={send} disabled={sending}>
              {sending ? "Sending…" : `Send to ${count.toLocaleString()}`}
            </Button>
          </>
        }
      >
        {info.sample.length > 0 && (
          <p className="m-0 text-meta text-ink-3">
            For example: {info.sample.join(", ")}
            {info.waiting > info.sample.length ? "…" : ""}
          </p>
        )}
      </Dialog>
    </section>
  );
}
