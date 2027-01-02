import { useCallback, useEffect, useState } from "react";
import { Mail, PenLine } from "lucide-react";
import { Button, Dialog, useToast } from "../../components/ui";
import { CARD } from "./adminParts";
import AdminGuideLetter from "./AdminGuideLetter";
import { getGuideEmail, sendGuideEmail } from "./adminService";

/**
 * Step 62: the "How to use Becoming" email goes to new members when they
 * confirm their email (Step 54). Members who confirmed before that never got
 * it: this sends it to them once. Step 67: the wording can be edited first.
 */
export default function AdminGuideEmail() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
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
      <div className="flex min-w-[200px] flex-1 flex-col gap-0.5">
        <h2 id="guide-email-title" className="m-0 text-base font-bold text-navy">
          {info.waiting === 1 ? "1 member" : `${info.waiting.toLocaleString()} members`} never got the &ldquo;How to use Becoming&rdquo; email
        </h2>
        <p className="m-0 text-meta text-ink-2">They confirmed their email before it existed. New members get it automatically.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
          <PenLine size={15} strokeWidth={1.8} aria-hidden="true" className="mr-1.5" />
          Edit email
        </Button>
        <Button size="sm" onClick={() => setAsking(true)}>
          Send it to them
        </Button>
      </div>
      <AdminGuideLetter
        open={editing}
        onClose={() => setEditing(false)}
        letter={info.letter}
        original={info.original}
        onSaved={(letter) => setInfo((current) => ({ ...current, letter }))}
      />
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        size="sm"
        title="Send the guide email?"
        description={`${count.toLocaleString()} ${count === 1 ? "member" : "members"} will get “${info.letter.subject.replaceAll("{name}", "[first name]")}”, once.${info.waiting > info.batch ? ` The rest can get it tomorrow: the free email plan sends about ${info.batch} a day.` : ""} This can't be undone.`}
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
        <Button
          variant="ghost"
          size="sm"
          className="mb-2 -ml-2"
          onClick={() => {
            setAsking(false);
            setEditing(true);
          }}
        >
          <PenLine size={15} strokeWidth={1.8} aria-hidden="true" className="mr-1.5" />
          Check or edit the wording first
        </Button>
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
