import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { useToast } from "../../components/ui";
import { getTodayNote, startConversation } from "./aiService";

/**
 * The Becoming AI card on Today (01-home/Main.html, Mobile.html). Written at
 * most once a day, and only for members who turned Becoming AI on and shared
 * their journeys or habits. Hidden quietly when there's nothing to say.
 */
export default function TodayAICard({ className = "" }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [note, setNote] = useState(null);
  const [starting, setStarting] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    getTodayNote()
      .then((data) => live && data.note && setNote(data))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!note) return null;

  async function plan() {
    if (busy.current) return;
    busy.current = true;
    setStarting(true);
    try {
      const data = await startConversation(note.ask);
      navigate(`/companion/c/${data.conversation.id}`, { state: { answer: true } });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      busy.current = false;
      setStarting(false);
    }
  }

  return (
    <section aria-label="Becoming AI" className={`flex flex-col gap-2 rounded-[22px] bg-navy p-[18px] text-cream md:gap-2.5 md:rounded-[24px] md:p-[22px] ${className}`}>
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F2A93B] md:text-[13px]">
        <CompanionIcon size={14} strokeWidth={2} />
        Becoming AI
      </span>
      <p className="m-0 text-[15px] leading-normal md:text-base">{note.note}</p>
      <button
        type="button"
        onClick={plan}
        disabled={starting}
        className="mt-0.5 inline-flex h-10 items-center justify-center self-start whitespace-nowrap rounded-full bg-cream px-[22px] text-[13px] font-bold text-navy hover:bg-white disabled:opacity-70"
      >
        {starting ? "Starting…" : "Plan it with me"}
      </button>
    </section>
  );
}
