import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { Check } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { apiRequest } from "../../services/api";

const getMyInvites = () => apiRequest("/api/role-invites");
const getInvite = (id) => apiRequest(`/api/role-invites/${id}`);
const answer = (id, choice) => apiRequest(`/api/role-invites/${id}/${choice}`, { method: "POST" });

const SEEN_KEY = "becoming_role_invites_seen";
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function names(list) {
  const n = list.map((c) => c.name);
  return n.length < 2 ? n[0] ?? "" : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

/** AdminRoleInvite.html: the card itself. */
function InviteCard({ invite, onAnswered, onLater, titleId }) {
  const [busy, setBusy] = useState("");
  const navigate = useNavigate();
  const toast = useToast();
  const lead = invite.role === "admin";
  const open = invite.status === "pending";

  async function reply(choice) {
    setBusy(choice);
    try {
      const result = await answer(invite.id, choice);
      onAnswered?.();
      if (choice === "accept") {
        toast.show(lead ? "You're now a community admin. Welcome aboard." : "You're now a moderator. Thank you for helping.");
        navigate(result.circle_id ? `/community/circles/${result.circle_id}/manage/${lead ? "members" : "moderation"}` : "/community/circles");
      } else {
        toast.show("No problem. We've let the team know.");
      }
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setBusy("");
    }
  }

  return (
    <>
      <div className="relative">
        <Landscape variant="sunrise" path className="h-[170px]" />
        <span className="absolute left-5 top-5 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#8A2F0A]">{invite.role_label}</span>
      </div>
      <div className="pb-safe flex flex-col gap-4 px-5 pb-6 pt-5 md:px-6">
        <h2 id={titleId} className="m-0 font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy">
          {lead ? `Would you lead ${names(invite.communities)}?` : `Would you help moderate ${names(invite.communities)}?`}
        </h2>
        <p className="m-0 text-[15px] leading-relaxed text-[#1F1D2B]">
          {invite.invited_by} from the Becoming team invited you to be {lead ? "the community admin" : "a moderator"}.
        </p>
        {invite.message && <p className="m-0 whitespace-pre-line rounded-2xl border border-line px-4 py-3 text-sm text-navy">{invite.message}</p>}
        <div className="rounded-2xl bg-cream p-4">
          <p className="m-0 mb-2 text-[13px] font-bold text-navy">You&rsquo;ll be able to</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {invite.can.map((line) => (
              <li key={line} className="flex items-start gap-2 text-sm text-navy">
                <Check size={14} strokeWidth={2} className="mt-1 flex-none text-coral" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <p className="m-0 text-xs text-ink-2">You won&rsquo;t see anyone&rsquo;s private journals, boards or messages. You can step down at any time.</p>
        {open ? (
          <>
            <div className="flex gap-2">
              <Button variant="accent" size="lg" className="flex-1" onClick={() => reply("accept")} disabled={Boolean(busy)}>
                {busy === "accept" ? "Accepting…" : "Accept and open dashboard"}
              </Button>
              <Button variant="secondary" size="lg" className="border-2 border-navy" onClick={onLater ?? (() => reply("decline"))} disabled={Boolean(busy)}>
                Not now
              </Button>
            </div>
            <p className="m-0 flex items-center justify-between gap-2 text-xs text-ink-2">
              Invitation expires {DATE.format(new Date(invite.expires_at))}
              {onLater && (
                <button type="button" onClick={() => reply("decline")} disabled={Boolean(busy)} className="text-xs font-semibold text-ink-2 underline">
                  Decline
                </button>
              )}
            </p>
          </>
        ) : (
          <p className="m-0 rounded-2xl bg-sand px-4 py-3 text-sm text-navy">
            {invite.status === "accepted" ? "You accepted this invitation." : invite.status === "declined" ? "You declined this invitation." : invite.status === "expired" ? "This invitation has expired." : "This invitation was withdrawn."}
          </p>
        )}
      </div>
    </>
  );
}

/** Shown once a session when an invitation is waiting (on top of the app). */
export function RoleInvitePrompt() {
  const [invite, setInvite] = useState(null);
  const [blocked, setBlocked] = useState(false);
  const panel = useRef(null);

  useEffect(() => {
    let live = true;
    let timer;
    const seen = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "[]");
    getMyInvites()
      .then((list) => {
        const next = list.find((i) => !seen.includes(i.id));
        if (!live || !next) return;
        timer = setTimeout(() => live && setInvite(next), 800);
      })
      .catch(() => {});
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  // Steps aside while any other pop-up (welcome back, a badge, 30 days) is
  // open, even one that opens after this one, and comes back when it closes.
  useEffect(() => {
    if (!invite) return undefined;
    const check = () => {
      const others = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => el !== panel.current);
      setBlocked(others.length > 0);
    };
    check();
    const watch = new MutationObserver(check);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [invite]);
  const shown = invite && !blocked;

  const later = () => {
    const seen = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "[]");
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, invite.id]));
    setInvite(null);
  };

  useEffect(() => {
    if (!shown) return undefined;
    panel.current?.querySelector("button")?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && later();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!shown) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-navy/55" aria-hidden="true" />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="role-invite-title" className="relative max-h-[94vh] w-full overflow-y-auto rounded-t-[28px] bg-white shadow-hero md:max-w-[520px] md:rounded-[28px]">
        <InviteCard invite={invite} titleId="role-invite-title" onAnswered={() => setInvite(null)} onLater={later} />
      </div>
    </div>,
    document.body
  );
}

/** /invitations/:id, from the notification. */
export default function RoleInvitePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    getInvite(id)
      .then(setInvite)
      .catch((err) => setError(err.message));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [id]);

  return (
    <div className="mx-auto w-full max-w-[520px] py-2 md:py-8">
      <h1 className="sr-only">Invitation</h1>
      {error ? (
        <LoadError what="this invitation" onRetry={load} />
      ) : !invite ? (
        <Skeleton className="h-[520px] rounded-[28px]" />
      ) : (
        <div className="overflow-hidden rounded-[28px] bg-white shadow-card">
          <InviteCard invite={invite} titleId="invite-page-title" onAnswered={load} onLater={() => navigate("/notifications")} />
        </div>
      )}
    </div>
  );
}
