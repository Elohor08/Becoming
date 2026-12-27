import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, MessageSquare } from "lucide-react";
import { Button } from "../../components/ui";
import { getReach } from "./messageService";

/**
 * "Message" on a profile (ProfileChat.html). Opens your conversation, or a
 * new message to them. When their setting doesn't allow it, the button is
 * locked and says why (ProfileChatLimited.html).
 */
export default function MessageButton({ username, name }) {
  const navigate = useNavigate();
  const [reach, setReach] = useState(null);
  const [showWhy, setShowWhy] = useState(false);

  useEffect(() => {
    let live = true;
    getReach(username)
      .then((r) => live && setReach(r))
      .catch(() => live && setReach(null));
    return () => {
      live = false;
    };
  }, [username]);

  if (!reach) return null;
  if (reach.mode === "closed") {
    return (
      <span className="relative">
        <Button variant="secondary" size="sm" onClick={() => setShowWhy((v) => !v)} aria-expanded={showWhy} className="text-ink-3">
          <Lock size={14} strokeWidth={1.8} aria-hidden="true" />
          Message
        </Button>
        {showWhy && (
          <span role="status" className="absolute right-0 top-11 z-20 flex w-72 items-start gap-2 rounded-[14px] border border-line bg-white p-3 text-left text-[13px] text-ink-2 shadow-[0_12px_30px_rgba(20,33,61,.12)]">
            <Lock size={14} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
            {reach.reason}
          </span>
        )}
      </span>
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={`Message ${name}`}
      onClick={() => navigate(reach.conversation_id ? `/messages/${reach.conversation_id}` : `/messages?to=${encodeURIComponent(username)}`)}
    >
      <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
      Message
    </Button>
  );
}
