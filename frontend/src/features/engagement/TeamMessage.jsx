import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button } from "../../components/ui";
import { apiRequest } from "../../services/api";

export const openTeamMessage = (id, via, clicked = false) =>
  apiRequest(`/api/team-messages/${id}/open`, { method: "POST", body: JSON.stringify({ via, clicked }) }).catch(() => {});
const getLatest = () => apiRequest("/api/team-messages/latest");
const dismiss = (id) => apiRequest(`/api/team-messages/${id}/dismiss`, { method: "POST" });

const withoutCm = (link) => (link || "/home").replace(/[?&]cm=[^&]+/, "").replace(/\?$/, "") || "/home";

/** A message from the Becoming team on Today (the in-app side of a campaign). */
export function TeamMessageCard() {
  const [message, setMessage] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    getLatest()
      .then((r) => {
        if (!live || !r.message) return;
        setMessage(r.message);
        openTeamMessage(r.message.id, "card");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!message) return null;

  async function go() {
    await openTeamMessage(message.id, "card", true);
    dismiss(message.id).catch(() => {});
    setMessage(null);
    navigate(withoutCm(message.link));
  }

  function close() {
    dismiss(message.id).catch(() => {});
    setMessage(null);
  }

  return (
    <section aria-labelledby="team-msg-title" className="relative overflow-hidden rounded-[24px] bg-[#FDF3EA] p-3 md:p-4">
      <button
        type="button"
        onClick={close}
        aria-label="Dismiss message from the Becoming team"
        className="absolute right-5 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-navy hover:bg-white"
      >
        <X size={17} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <div className="overflow-hidden rounded-[18px]">
        <Landscape variant="sunrise" path className="h-[110px] md:h-[130px]" />
      </div>
      <div className="flex flex-col gap-2 px-1 pb-1 pt-3">
        <span className="text-meta font-semibold text-coral">From the Becoming team</span>
        <h2 id="team-msg-title" className="m-0 font-display text-xl font-extrabold leading-snug tracking-[-0.01em] text-navy md:text-[22px]">
          {message.title}
        </h2>
        <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-navy md:text-[15px]">{message.body}</p>
        <Button variant="accent" onClick={go} className="mt-1 self-start">
          {message.button}
        </Button>
      </div>
    </section>
  );
}

/** Links in team messages (and their emails) carry ?cm=<id>: note the tap, then tidy the address. */
export function TeamMessageTracker() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const done = useRef(new Set());
  useEffect(() => {
    const params = new URLSearchParams(search);
    const id = params.get("cm");
    if (!id) return;
    if (!done.current.has(id)) {
      done.current.add(id);
      openTeamMessage(id, "email", true);
    }
    params.delete("cm");
    const rest = params.toString();
    navigate(`${pathname}${rest ? `?${rest}` : ""}`, { replace: true });
  }, [pathname, search, navigate]);
  return null;
}
