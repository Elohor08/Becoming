import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FilePenLine, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui";
import { categoryLabel } from "../../lib/categories";
import { deleteDraft, listDrafts } from "./journeyService";

function savedWhen(value) {
  const at = new Date(value);
  const days = Math.floor((Date.now() - at.getTime()) / 86_400_000);
  if (days < 1) return "Saved today";
  if (days === 1) return "Saved yesterday";
  if (days < 7) return `Saved ${days} days ago`;
  return `Saved ${at.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

/**
 * Journeys you started writing and saved to finish later (Step 65). Drafts
 * are private to you and don't count anywhere until you create them.
 */
export default function JourneyDrafts() {
  const toast = useToast();
  const [drafts, setDrafts] = useState([]);

  useEffect(() => {
    listDrafts().then(setDrafts).catch(() => setDrafts([]));
  }, []);

  async function remove(draft) {
    setDrafts((list) => list.filter((d) => d.id !== draft.id));
    try {
      await deleteDraft(draft.id);
      toast.show("Draft deleted.");
    } catch (error) {
      setDrafts((list) => [draft, ...list]);
      toast.show(error.message, { tone: "error" });
    }
  }

  if (!drafts.length) return null;
  return (
    <section aria-labelledby="drafts-title" className="flex flex-col rounded-[24px] bg-white px-4 py-3.5 md:px-5">
      <h2 id="drafts-title" className="m-0 flex items-center gap-2 pb-1 text-[15px] font-bold text-navy">
        <FilePenLine size={16} strokeWidth={1.8} aria-hidden="true" />
        Drafts
        <span className="text-meta font-normal text-ink-3">· only you can see these</span>
      </h2>
      <ul className="m-0 list-none p-0">
        {drafts.map((draft) => {
          const meta = [draft.category ? categoryLabel(draft.category) : null, draft.goals ? `${draft.goals} ${draft.goals === 1 ? "goal" : "goals"}` : null, savedWhen(draft.updated_at)].filter(Boolean).join(" · ");
          return (
            <li key={draft.id} className="flex items-center gap-2 border-t border-[#F2E8DD] py-2 first:border-t-0">
              <Link to={`/journeys/new?draft=${draft.id}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center no-underline">
                <span className="truncate text-[15px] font-semibold text-navy">{draft.title || "Untitled journey"}</span>
                <span className="truncate text-meta text-ink-3">{meta}</span>
              </Link>
              <Link to={`/journeys/new?draft=${draft.id}`} className="hidden h-9 items-center rounded-full border border-edge px-3.5 text-meta font-semibold text-navy no-underline hover:bg-hover md:inline-flex">
                Continue
              </Link>
              <button
                type="button"
                onClick={() => remove(draft)}
                aria-label={`Delete draft ${draft.title || "Untitled journey"}`}
                className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-hover hover:text-danger"
              >
                <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
