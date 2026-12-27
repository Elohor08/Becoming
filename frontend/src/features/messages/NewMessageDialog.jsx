import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Avatar, Button, Dialog, Textarea, useToast } from "../../components/ui";
import { getPeopleToMessage, startConversation } from "./messageService";

const MODE_LABEL = { direct: "Can message", request: "Sends as a request", closed: "Can't message" };
const MODE_STYLE = { direct: "text-coral", request: "text-[#8A5A12]", closed: "text-ink-3" };

/**
 * NewMessage.html. Pick one person, write the first message. People you're
 * not connected with get it as a request. `to` preselects someone by username.
 */
export default function NewMessageDialog({ open, onClose, to = null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState(null);
  const [picked, setPicked] = useState(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQ(to ?? "");
    setPicked(null);
    setBody("");
    setError(null);
  }, [open, to]);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const t = setTimeout(
      () =>
        getPeopleToMessage(q.trim())
          .then((list) => {
            if (!live) return;
            setPeople(list);
            if (to && q === to) {
              const match = list.find((p) => p.person.username?.toLowerCase() === to.toLowerCase());
              if (match && match.mode !== "closed") setPicked(match);
            }
          })
          .catch(() => live && setPeople([])),
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, q, to]);

  async function send() {
    if (!picked) return setError("Choose who to message.");
    if (!body.trim()) return setError("Write a message first.");
    setBusy(true);
    try {
      const result = await startConversation({ username: picked.person.username, body: body.trim() });
      onClose();
      navigate(`/messages/${result.conversation_id}`);
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New message"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={send} disabled={busy}>
            {busy ? "Sending…" : "Send"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-navy">To</span>
          <span className="relative flex items-center">
            <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 text-ink-3" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search people"
              className="h-11 w-full rounded-field border border-edge bg-white pl-9 pr-3 text-sm text-navy outline-none placeholder:text-ink-3 focus:border-navy"
            />
          </span>
        </label>
        <fieldset className="m-0 max-h-[240px] overflow-y-auto border-0 border-t border-divider p-0">
          <legend className="sr-only">Person</legend>
          {people?.length === 0 && <p className="m-0 py-4 text-center text-sm text-ink-3">{q ? "No one matches that name." : "Follow people or join a circle to see them here."}</p>}
          {people?.map((p) => {
            const closed = p.mode === "closed";
            return (
              <label
                key={p.person.id}
                className={`flex items-center gap-3 border-b border-divider py-2.5 ${closed ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
                title={closed ? p.reason : undefined}
              >
                <input
                  type="radio"
                  name="message-to"
                  disabled={closed}
                  checked={picked?.person.id === p.person.id}
                  onChange={() => {
                    setPicked(p);
                    setError(null);
                  }}
                  className="h-[18px] w-[18px] flex-none accent-navy"
                />
                <Avatar name={p.person.name} photoId={p.person.photo_id} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold text-navy">{p.person.name}</span>
                  <span className="truncate text-xs text-ink-3">{p.line}</span>
                </span>
                <span className={`flex-none text-xs ${MODE_STYLE[p.mode]}`}>{MODE_LABEL[p.mode]}</span>
              </label>
            );
          })}
        </fieldset>
        <Textarea label="Message" rows={3} maxLength={2000} value={body} onChange={(e) => (setBody(e.target.value), setError(null))} error={error} />
        <p className="m-0 text-xs text-ink-3">People you're not connected with get your message as a request. They can accept, decline or block.</p>
      </div>
    </Dialog>
  );
}
