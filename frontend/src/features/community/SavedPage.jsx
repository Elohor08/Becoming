import { useEffect, useState } from "react";
import { Button, EmptyState, LoadError, Skeleton } from "../../components/ui";
import { CARD } from "./CommunityLayout";
import PostCard from "./PostCard";
import { getSavedPosts } from "./communityService";

/** /community/saved — posts you saved (PRD 20.4, "Save useful posts"). */
export default function SavedPage() {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);

  function load() {
    setPosts(null);
    setError(null);
    getSavedPosts().then(setPosts).catch(setError);
  }
  useEffect(load, []);

  const removed = (id) => setPosts((list) => list.filter((p) => p.id !== id));

  return (
    <div className="flex max-w-[570px] flex-col gap-2 pt-3 md:gap-3.5 md:pt-0">
      {error ? (
        <LoadError what="your saved posts" onRetry={load} />
      ) : !posts ? (
        <Skeleton className="h-40 w-full" rounded="rounded-card" />
      ) : posts.length === 0 ? (
        <div className={`mx-4 md:mx-0 ${CARD}`}>
          <EmptyState title="Nothing saved yet" action={<Button to="/community" variant="secondary" size="sm">Go to your feed</Button>}>
            Tap Save on a useful post and it will wait for you here.
          </EmptyState>
        </div>
      ) : (
        posts.map((post) => <PostCard key={post.id} post={post} onRemoved={removed} />)
      )}
    </div>
  );
}
