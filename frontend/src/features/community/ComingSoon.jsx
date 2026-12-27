import { Button, EmptyState } from "../../components/ui";
import { CARD } from "./CommunityLayout";

const COPY = {
  circles: {
    title: "Growth Circles are on their way",
    body: "Focused groups for a shared interest or journey, with discussions and weekly check-ins. They're the next thing we're building.",
  },
  discussions: {
    title: "Discussions arrive with Growth Circles",
    body: "Questions, replies and conversations inside circles. Until then, share a question on your feed.",
  },
  challenges: {
    title: "Challenges are coming later",
    body: "Take on a goal with others for 7, 30 or 100 days, and check in together.",
  },
  connections: {
    title: "Connections are coming later",
    body: "Your followers, the people you follow and accountability partners, in one place. For now, follow people from their profiles.",
  },
};

/** Community sections that aren't built yet, so the menu still matches the design. */
export default function ComingSoon({ section }) {
  const copy = COPY[section];
  return (
    <div className={`mx-4 mt-4 md:mx-0 md:mt-0 ${CARD}`}>
      <EmptyState
        title={copy.title}
        action={
          <Button to="/community/explore" variant="secondary" size="sm">
            Explore people
          </Button>
        }
      >
        {copy.body}
      </EmptyState>
    </div>
  );
}
