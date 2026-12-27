import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import { Button, Dialog, useToast } from "../../components/ui";
import { AREAS, clearMemory, deleteAllConversations, turnOffAI, updateAISettings } from "./aiService";
import { AreaRow, NeverRow, PrivacyNote } from "./IntroPage";
import { CARD } from "./parts";

function Meter({ label, used, limit }) {
  const share = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="py-2">
      <div className="flex justify-between text-[13px] text-navy">
        <span>{label}</span>
        <span>
          {used} of {limit} used
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden="true">
        <div className="h-full rounded-full bg-ai" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

const CONFIRM = {
  conversations: {
    title: "Delete all conversations?",
    description: "Every conversation will be deleted for good. Saved recommendations and anything you've added stay.",
    button: "Delete",
  },
  memory: {
    title: "Clear all of Becoming AI's memory?",
    description:
      "Every memory will be deleted. Your journeys, goals and habits stay exactly as they are. Recommendations will be less personal until it learns again.",
    button: "Clear memory",
  },
  off: { title: "Turn off Becoming AI?", description: "You can turn it on again any time from Companion.", button: "Turn off" },
};

/** What Becoming AI can see and keep (AISettings.html). */
export default function AISettingsPage() {
  const { status, reload } = useOutletContext();
  const [permissions, setPermissions] = useState(status.permissions);
  const [keepHistory, setKeepHistory] = useState(status.keep_history);
  const [confirm, setConfirm] = useState(null); // "conversations" | "memory" | "off"
  const toast = useToast();
  const navigate = useNavigate();

  async function save(nextPermissions, nextKeep) {
    const before = { permissions, keepHistory };
    setPermissions(nextPermissions);
    setKeepHistory(nextKeep);
    try {
      await updateAISettings({
        permissions: nextPermissions,
        keep_history: nextKeep,
      });
      toast.show("Saved");
      reload();
    } catch (err) {
      setPermissions(before.permissions);
      setKeepHistory(before.keepHistory);
      toast.show(err.message, { tone: "error" });
    }
  }

  async function doConfirm() {
    try {
      if (confirm === "conversations") {
        await deleteAllConversations();
        toast.show("All conversations deleted");
        reload();
      } else if (confirm === "memory") {
        await clearMemory();
        toast.show("Memory cleared");
      } else {
        await turnOffAI();
        toast.show("Becoming AI is off");
        await reload();
        navigate("/home");
      }
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
    setConfirm(null);
  }

  const section = `px-5 pb-4 pt-5 ${CARD} max-md:rounded-none max-md:shadow-none`;

  return (
    <>
      <PhoneBackBar title="AI settings and privacy" fallback="/companion" />
      <div className="mb-4 hidden md:block">
        <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">AI settings and privacy</h1>
        <p className="mb-0 mt-1.5 text-sm text-ink-2">You decide what Becoming AI can see, remember and do.</p>
      </div>

      <div className="flex flex-col gap-2 md:gap-3.5">
        <section className={section}>
          <h2 className="m-0 pb-2 text-[15px] font-semibold text-navy">What Becoming AI can use</h2>
          {AREAS.map((area) => (
            <AreaRow
              key={area.key}
              area={area}
              checked={permissions[area.key]}
              onChange={(value) => save({ ...permissions, [area.key]: value }, keepHistory)}
            />
          ))}
          <NeverRow label="Journal entries" hint="Never read automatically" />
          <NeverRow label="Private vision boards" hint="Never read automatically" />
          <NeverRow label="Private messages" hint="Never used by Becoming AI" note="Always off" />
        </section>

        <section className={section}>
          <h2 className="m-0 pb-2 text-[15px] font-semibold text-navy">Memory and history</h2>
          <label className="flex cursor-pointer items-start justify-between gap-4 border-t border-divider py-3.5">
            <span>
              <span className="block text-sm font-medium text-navy">Keep conversation history</span>
              <span className="block text-xs text-ink-3">When off, starting a new conversation deletes the previous ones.</span>
            </span>
            <input
              type="checkbox"
              className="mt-1 h-[18px] w-[18px] flex-none accent-coral"
              checked={keepHistory}
              onChange={(e) => save(permissions, e.target.checked)}
            />
          </label>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="secondary" size="sm" className="!text-danger" onClick={() => setConfirm("conversations")}>
              Delete all conversations
            </Button>
            <Button variant="secondary" size="sm" className="!text-danger" onClick={() => setConfirm("memory")}>
              Clear all memory
            </Button>
            <Button variant="ghost" size="sm" to="/companion/memory">
              See what it remembers
            </Button>
          </div>
        </section>

        <section className={section}>
          <h2 className="m-0 pb-3 text-[15px] font-semibold text-navy">Your data</h2>
          <PrivacyNote freeTier={status.free_tier} />
          <p className="mb-0 mt-3 text-[13px] text-ink-2">
            Only what&rsquo;s needed for each message is sent to our AI provider, through Becoming&rsquo;s own servers. Your name is sent as your
            first name only; your email and username are never sent.
          </p>
        </section>

        <section className={section}>
          <h2 className="m-0 pb-2 text-[15px] font-semibold text-navy">Usage</h2>
          <Meter label="Messages today" used={status.usage.used} limit={status.usage.limit} />
          <p className="mb-0 mt-2 text-xs text-ink-3">
            Your limit resets at midnight. Failed answers don&rsquo;t count. Everything else in Becoming works fully without AI.
          </p>
        </section>

        <section className={section}>
          <h2 className="m-0 pb-2 text-[15px] font-semibold text-navy">Turn off Becoming AI</h2>
          <p className="m-0 text-[13px] text-ink-2">
            It stops answering until you turn it on again. Your conversations and saved recommendations stay until you delete them.
          </p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setConfirm("off")}>
            Turn off
          </Button>
        </section>

        <p className="m-0 px-4 pb-4 text-xs text-ink-3 md:px-0">
          Becoming AI offers suggestions for personal growth. It isn&rsquo;t medical, financial, legal or psychological advice, and it won&rsquo;t
          guess sensitive personal characteristics or health conditions.
        </p>
      </div>

      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        size="sm"
        title={CONFIRM[confirm]?.title}
        description={CONFIRM[confirm]?.description}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant={confirm === "off" ? "primary" : "danger"} onClick={doConfirm}>
              {CONFIRM[confirm]?.button}
            </Button>
          </>
        }
      />
    </>
  );
}
