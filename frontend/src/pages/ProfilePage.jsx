import { Link } from "react-router-dom";
import { BookOpen, CalendarCheck, ChevronRight, ListChecks, Route } from "lucide-react";
import PageContainer from "../components/layout/PageContainer";
import { Avatar } from "../components/ui";
import { useAccount } from "../features/auth/AccountContext";

const LINKS = [
  { to: "/journeys", label: "Journeys", detail: "Who you're becoming, stop by stop", icon: Route },
  { to: "/habits", label: "Habits", detail: "Your month at a glance", icon: CalendarCheck },
  { to: "/tasks", label: "Tasks", detail: "One-off things to do", icon: ListChecks },
  { to: "/journal", label: "Journal", detail: "Private, just for you", icon: BookOpen },
];

/**
 * "Me" on phone. The full profile comes in a later step; for now it is the way
 * into habits, tasks and the journal.
 */
export default function ProfilePage() {
  const { user } = useAccount();
  return (
    <PageContainer className="flex max-w-[720px] flex-col gap-5">
      <div className="flex items-center gap-3">
        <Avatar name={user?.name} size="lg" />
        <div className="min-w-0">
          <h1 className="m-0 truncate text-[26px] font-extrabold text-navy">{user?.name}</h1>
          {user?.username && <p className="m-0 text-sm text-ink-3">@{user.username}</p>}
        </div>
      </div>
      <nav aria-label="Your things" className="overflow-hidden rounded-card border border-edge bg-white shadow-card">
        {LINKS.map(({ to, label, detail, icon: Icon }, index) => (
          <Link
            key={to}
            to={to}
            className={`flex items-center gap-3 px-4 py-3.5 text-navy no-underline hover:bg-hover ${index ? "border-t border-divider" : ""}`}
          >
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-row bg-sand text-coral">
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-semibold">{label}</span>
              <span className="text-meta text-ink-3">{detail}</span>
            </span>
            <ChevronRight size={18} strokeWidth={1.7} className="text-ink-3" aria-hidden="true" />
          </Link>
        ))}
      </nav>
      <p className="m-0 text-meta text-ink-3">Your public profile is coming in a later step.</p>
    </PageContainer>
  );
}
