import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Repeat, Target, Users } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button, useToast } from "../../components/ui";
import { apiRequest } from "../../services/api";

const getWelcome = () => apiRequest("/api/engagement/welcome");
const answerWelcome = (choice) => apiRequest("/api/engagement/welcome", { method: "POST", body: JSON.stringify({ choice }) });

/**
 * WelcomeBack.html: shown once when someone comes back after a week or more.
 * Pick one way back in, then "Let's go"; or "Just look around".
 */
export default function WelcomeBack() {
  const [card, setCard] = useState(null);
  const [choice, setChoice] = useState("step");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const panel = useRef(null);

  useEffect(() => {
    let live = true;
    getWelcome()
      .then((data) => live && data.show && setCard(data))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!card) return undefined;
    panel.current?.querySelector("[data-first]")?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (event) => event.key === "Escape" && answer("look");
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  if (!card) return null;

  const options = [
    { id: "step", icon: Target, label: "Do one 10-minute step today" },
    card.habits && { id: "lighter", icon: Repeat, label: "Make my habits lighter for a week" },
    card.circle && { id: "circle", icon: Users, label: `Say hi to ${card.circle.name}` },
  ].filter(Boolean);

  async function answer(picked) {
    setBusy(true);
    try {
      const result = await answerWelcome(picked);
      setCard(null);
      if (picked === "lighter") toast.show("Lighter week on: one evening nudge a day for your habits, until next week.");
      if (result.link) navigate(result.link);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy(false);
    }
  }

  const days = `${card.days} ${card.days === 1 ? "day" : "days"}`;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-navy/55" aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        className="relative max-h-[94vh] w-full overflow-y-auto rounded-t-[28px] bg-white shadow-hero md:max-w-[560px] md:rounded-[28px]"
      >
        <Landscape variant="sunrise" path className="h-[190px]" />
        <div className="pb-safe flex flex-col gap-4 px-5 pb-6 pt-5 md:px-6">
          <h2 id="welcome-title" className="m-0 font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy">
            Welcome back{card.name ? `, ${card.name}` : ""}.
          </h2>
          <p className="m-0 text-[15px] leading-relaxed text-[#1F1D2B]">
            It&rsquo;s been {days}. No catching up needed: your path is exactly where you left it
            {card.next_stop ? (
              <>
                , one stop before <strong>&ldquo;{card.next_stop}&rdquo;</strong>.
              </>
            ) : (
              "."
            )}
          </p>
          <fieldset className="m-0 flex flex-col gap-2 rounded-2xl border-0 bg-cream p-3.5">
            <legend className="float-left mb-1 p-0 text-[13px] font-bold text-navy">Pick one way back in</legend>
            {options.map(({ id, icon: Icon, label }, index) => (
              <label
                key={id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] bg-white px-3 py-2.5 text-sm font-semibold text-navy ${
                  choice === id ? "border-navy" : "border-line"
                } has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral`}
              >
                <input
                  type="radio"
                  name="way-back"
                  value={id}
                  checked={choice === id}
                  onChange={() => setChoice(id)}
                  className="sr-only"
                  data-first={index === 0 ? "" : undefined}
                />
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <Button variant="accent" size="lg" className="flex-1" onClick={() => answer(choice)} disabled={busy}>
              Let&rsquo;s go
            </Button>
            <Button variant="secondary" size="lg" className="border-2 border-navy" onClick={() => answer("look")} disabled={busy}>
              Just look around
            </Button>
          </div>
          <p className="m-0 text-xs text-ink-2">Your missed days don&rsquo;t count against you.</p>
        </div>
      </div>
    </div>,
    document.body
  );
}
