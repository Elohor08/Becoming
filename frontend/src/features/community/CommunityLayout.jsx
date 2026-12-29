import { Suspense } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Bell, Bookmark, Flag, House, Link2, MessageSquare, Plus, Search, Users } from "lucide-react";
import IconLinkButton from "../../components/layout/IconLinkButton";
import { Avatar, Button } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import { useUnread } from "../notifications/UnreadContext";
import { PageLoading } from "../../lib/lazyPage";

/**
 * The Community section (CommunityFeed.html, CommunityFeedM.html): a side
 * menu on desktop, a row of tabs under its own header on phone.
 */
export const SECTIONS = [
  { to: "/community", label: "For you", short: "For you", icon: House, end: true },
  { to: "/community/explore", label: "Explore", short: "Explore", icon: Search },
  { to: "/community/circles", label: "Growth Circles", short: "Circles", icon: Users },
  { to: "/community/challenges", label: "Challenges", short: "Challenges", icon: Flag },
  { to: "/community/discussions", label: "Discussions", short: "Discussions", icon: MessageSquare },
  { to: "/community/connections", label: "Connections", short: "Connections", icon: Link2 },
  { to: "/community/saved", label: "Saved posts", short: "Saved", icon: Bookmark },
];

const TITLES = {
  "/community": { title: "Community" },
  "/community/explore": { title: "Explore", intro: "Find people by what you're interested in, or by the exact journey you're on." },
  "/community/circles": {
    title: "Growth Circles",
    intro: "Focused communities for shared interests and journeys.",
    action: { to: "/community/circles/new", label: "Create a circle" },
  },
  "/community/challenges": {
    title: "Challenges",
    intro: "Shared activities over a set time. Missing a day never disqualifies you.",
    action: { to: "/community/challenges/new", label: "Create challenge" },
  },
  "/community/discussions": { title: "Discussions", intro: "Conversations in your Growth Circles, most recently active first." },
  "/community/connections": {
    title: "Connections",
    intro: "People pursuing similar goals. Accountability is always voluntary, and you choose what to share.",
  },
  "/community/saved": { title: "Saved posts", intro: "Posts you saved to come back to. Only you can see this list." },
};

export const CARD = "rounded-card bg-white shadow-[0_10px_30px_rgba(20,33,61,.06)]";

function SideMenu() {
  return (
    <nav aria-label="Community" className={`p-1.5 ${CARD}`}>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {SECTIONS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-[12px] px-3 text-sm no-underline ${isActive ? "bg-hover font-semibold text-navy" : "text-navy hover:bg-hover"}`
              }
            >
              <Icon size={15} strokeWidth={1.7} aria-hidden="true" className="text-ink-2" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function PhoneHeader({ title }) {
  const { user } = useAccount();
  const { count } = useUnread();
  return (
    <div className="md:hidden">
      <header className="flex items-center gap-2.5 border-b border-line bg-white px-3 py-2.5">
        <Avatar name={user?.name} photoId={user?.photo_id} size="sm" tone="forest" />
        <h1 className="m-0 flex-1 font-display text-lg font-bold text-navy">{title}</h1>
        <IconLinkButton to="/community/explore" label="Search people" icon={Search} ringClass="border-white" />
        <IconLinkButton to="/notifications" label="Notifications" count={count} icon={Bell} ringClass="border-white" />
      </header>
      <nav aria-label="Community" className="overflow-x-auto border-b border-line bg-white">
        <ul className="m-0 flex list-none gap-1 px-2 py-0">
          {SECTIONS.map(({ to, short, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `-mb-px flex min-h-12 items-center whitespace-nowrap border-b-2 px-3 text-sm no-underline ${
                    isActive ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2"
                  }`
                }
              >
                {short}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export default function CommunityLayout() {
  const { pathname } = useLocation();
  const heading = TITLES[pathname.replace(/\/$/, "")] ?? TITLES["/community"];

  return (
    <>
      <PhoneHeader title={heading.title} />
      <div className="mx-auto w-full max-w-[1176px] md:px-6 md:pb-16 md:pt-8">
        <div className="hidden items-end justify-between gap-3 md:flex">
          <div>
            <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-navy">{heading.title}</h1>
            {heading.intro && <p className="mb-0 mt-1.5 text-sm text-ink-2">{heading.intro}</p>}
          </div>
          {heading.action && (
            <Button to={heading.action.to} size="sm">
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              {heading.action.label}
            </Button>
          )}
        </div>
        <div className="md:mt-5 md:grid md:grid-cols-[218px_minmax(0,1fr)] md:items-start md:gap-[18px]">
          <div className="hidden md:block">
            <SideMenu />
          </div>
          <div className="min-w-0">
            {heading.intro && <p className="m-0 px-4 pt-4 text-sm text-ink-2 md:hidden">{heading.intro}</p>}
            <Suspense fallback={<PageLoading />}><Outlet /></Suspense>
          </div>
        </div>
      </div>
    </>
  );
}
