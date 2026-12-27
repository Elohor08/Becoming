import { useEffect, useState } from "react";
import { Button, EmptyState, LoadError, Skeleton } from "../../components/ui";
import { CARD } from "./CommunityLayout";
import PostCard from "./PostCard";
import { getDiscussions } from "./communityService";

/** /community/discussions — conversations in your circles, latest activity first. */
export default function DiscussionsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  function load() {
    setError(null);
    getDiscussions()
      .then(setData)
      .catch(setError);
  }
  useEffect(load, []);

  if (error) {
    return (
      <div className={`m-4 md:m-0 ${CARD}`}>
        <LoadError what="discussions" onRetry={load} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-3 p-4 md:p-0" aria-hidden="true">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-[150px] w-full" rounded="rounded-card" />
        ))}
      </div>
    );
  }
  if (!data.posts.length) {
    return (
      <div className={`m-4 md:m-0 ${CARD}`}>
        <EmptyState
          title={data.has_circles ? "No discussions yet" : "Join a circle to see discussions"}
          action={
            <Button size="sm" to="/community/circles">
              {data.has_circles ? "Go to your circles" : "Find a Growth Circle"}
            </Button>
          }
        >
          {data.has_circles
            ? "When someone in your circles posts or replies, the conversation shows up here."
            : "Discussions happen inside Growth Circles: small groups working on the same thing."}
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 pt-2 md:gap-3 md:pt-0">
      {data.posts.map((post) => (
        <PostCard key={post.id} post={post} onRemoved={(id) => setData((d) => ({ ...d, posts: d.posts.filter((p) => p.id !== id) }))} />
      ))}
    </div>
  );
}
