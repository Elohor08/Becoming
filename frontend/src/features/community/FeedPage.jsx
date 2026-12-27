import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, LoadError, Skeleton } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import { useCreate } from "../../components/layout/CreateMenu";
import { CARD } from "./CommunityLayout";
import CreatePostDialog from "./CreatePostDialog";
import PostCard from "./PostCard";
import { PersonRow } from "./People";
import { getFeed, suggestedPeople } from "./communityService";
import { POST_TYPES } from "./postTypes";

const VIEWS = [
  { id: "relevant", label: "Relevant to me" },
  { id: "following", label: "Following" },
  { id: "circles", label: "My circles" },
];

function Composer({ onOpen }) {
  const { user } = useAccount();
  return (
    <section aria-label="Create a post" className={`hidden p-4 md:block ${CARD}`}>
      <div className="flex items-center gap-3">
        <Avatar name={user?.name} photoId={user?.photo_id} size="lg" tone="forest" className="!h-11 !w-11 !text-sm" />
        <button
          type="button"
          onClick={() => onOpen("progress")}
          className="h-11 flex-1 rounded-full border border-field px-4 text-left text-sm text-ink-3 hover:bg-hover"
        >
          Share progress, a lesson or a question…
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-ink-3">Post as</span>
        {POST_TYPES.filter((t) => t.key !== "question").map((t) => (
          <Chip key={t.key} onClick={() => onOpen(t.key)}>
            {t.key === "resource" ? "Resource" : t.label}
          </Chip>
        ))}
      </div>
    </section>
  );
}

function FeedSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {[0, 1].map((i) => (
        <div key={i} className={`flex flex-col gap-3 p-4 ${CARD}`}>
          <div className="flex gap-3">
            <Skeleton className="h-10 w-10" rounded="rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

function SuggestedPeople() {
  const [people, setPeople] = useState(null);
  useEffect(() => {
    suggestedPeople()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, []);
  if (!people?.length) return null;
  return (
    <section aria-labelledby="people-for-you" className={`p-4 ${CARD}`}>
      <h2 id="people-for-you" className="m-0 font-display text-base font-bold text-navy">
        People on journeys like yours
      </h2>
      <ul className="m-0 mt-1 list-none divide-y divide-divider p-0">
        {people.map((person) => (
          <PersonRow key={person.id} person={person} compact />
        ))}
      </ul>
      <Link to="/community/explore" className="mt-2 inline-block text-[13px] font-semibold text-navy">
        Find more people
      </Link>
    </section>
  );
}

function Empty({ view }) {
  if (view === "circles") {
    return (
      <EmptyState title="Nothing from your circles yet" action={<Button to="/community/circles" variant="secondary" size="sm">Find a Growth Circle</Button>}>
        Posts from the circles you join will show here.
      </EmptyState>
    );
  }
  if (view === "following") {
    return (
      <EmptyState title="Nothing from people you follow yet" action={<Button to="/community/explore" variant="secondary" size="sm">Find people to follow</Button>}>
        Follow people on journeys like yours and their posts will show here.
      </EmptyState>
    );
  }
  return (
    <EmptyState title="It's quiet here for now" action={<Button to="/community/explore" variant="secondary" size="sm">Explore people</Button>}>
      Share your progress, ask a question, or follow people on journeys like yours.
    </EmptyState>
  );
}

/** /community — CommunityFeed.html and CommunityFeedM.html. */
export default function FeedPage() {
  const [view, setView] = useState("relevant");
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [composing, setComposing] = useState(null);
  const { version } = useCreate(); // A post made from the Create menu.

  const load = useCallback(() => {
    setPosts(null);
    setError(null);
    getFeed(view)
      .then((data) => setPosts(data.posts))
      .catch(setError);
  }, [view, version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  const removed = (id, why) => why === "deleted" && setPosts((list) => list.filter((p) => p.id !== id));

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_303px] md:items-start md:gap-[18px]">
      <div className="flex min-w-0 flex-col gap-3 pb-20 md:gap-3.5 md:pb-0">
        <Composer onOpen={setComposing} />

        <div className="flex items-center justify-between gap-3 bg-cream px-4 py-3 md:bg-transparent md:p-0">
          <div role="tablist" aria-label="Feed" className="flex gap-1">
            {VIEWS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={`h-9 rounded-[10px] px-3 text-[13px] ${view === id ? "bg-white font-semibold text-navy shadow-[0_1px_3px_rgba(20,33,61,.1)]" : "text-ink-2 hover:text-navy"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {view === "relevant" && <span className="hidden text-xs text-ink-2 lg:inline">Ranked by your journeys, not popularity</span>}
        </div>

        {error ? (
          <LoadError onRetry={load} />
        ) : !posts ? (
          <FeedSkeleton />
        ) : posts.length === 0 ? (
          <div className={`mx-4 p-2 md:mx-0 ${CARD}`}>
            <Empty view={view} />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 md:gap-3.5">
              {posts.map((post) => (
                <PostCard key={post.id} post={post} onRemoved={removed} />
              ))}
            </div>
            <section className="bg-white px-4 py-5 text-center md:rounded-card md:shadow-[0_10px_30px_rgba(20,33,61,.06)]">
              <h2 className="m-0 text-[15px] font-semibold text-navy">You&rsquo;re all caught up</h2>
              <p className="mb-0 mt-1.5 text-[13px] text-ink-2">That&rsquo;s everything relevant from the last two weeks.</p>
              <Button to="/community/explore" variant="secondary" size="sm" className="mt-3 hidden md:inline-flex">
                Explore more people
              </Button>
            </section>
          </>
        )}
      </div>

      <aside className="mt-4 hidden flex-col gap-3.5 md:mt-0 md:flex">
        <SuggestedPeople />
      </aside>

      <button
        type="button"
        onClick={() => setComposing("progress")}
        aria-label="Create post"
        className="fixed bottom-24 right-4 z-20 flex h-14 w-14 items-center justify-center rounded-[18px] bg-navy text-white shadow-[0_10px_24px_rgba(20,33,61,.3)] md:hidden"
      >
        <Plus size={24} strokeWidth={2} aria-hidden="true" />
      </button>

      <CreatePostDialog
        open={Boolean(composing)}
        initialType={composing || "progress"}
        onClose={() => setComposing(null)}
        onPosted={(post) => setPosts((list) => [post, ...(list || [])])}
      />
    </div>
  );
}
