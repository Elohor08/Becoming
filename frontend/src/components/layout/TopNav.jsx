import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, MessageSquare, Plus, Search } from "lucide-react";
import SunLogo from "../brand/SunLogo";
import Avatar from "../ui/Avatar";
import { useCreate } from "./CreateMenu";
import IconLinkButton from "./IconLinkButton";
import { TOP_NAV } from "./navItems";

/** Desktop top navigation, from design/screens/01-home/Main.html. */
export default function TopNav({ user, counts = {} }) {
  const navigate = useNavigate();
  const { openCreate } = useCreate();
  // The year plan lives under Journeys.
  const inPlan = useLocation().pathname.startsWith("/plan");

  function onSearch(event) {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("q")?.toString().trim();
    if (query) navigate(`/search?q=${encodeURIComponent(query)}`);
  }

  return (
    <header className="hidden border-b border-line bg-cream md:block print:hidden">
      <div className="mx-auto flex max-w-content flex-wrap items-center gap-x-6 gap-y-2.5 px-6 py-3">
        <SunLogo to="/home" />
        <nav aria-label="Main" className="flex flex-wrap gap-1">
          {TOP_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold no-underline transition-colors ${
                  isActive || (inPlan && to === "/journeys") ? "bg-navy text-cream" : "text-ink-3 hover:bg-hover hover:text-navy"
                }`
              }
            >
              <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <form role="search" onSubmit={onSearch} className="relative hidden w-[200px] items-center lg:flex">
            <label htmlFor="top-search" className="sr-only">
              Search
            </label>
            <Search size={16} strokeWidth={1.7} className="pointer-events-none absolute left-3 text-ink-3" aria-hidden="true" />
            <input
              id="top-search"
              name="q"
              type="search"
              placeholder="Search"
              className="h-10 w-full rounded-full border-0 bg-white pl-9 pr-3.5 text-sm text-ink placeholder:text-ink-3"
            />
          </form>
          {/* Tablets have no room for the box: a button opens the search page. */}
          <span className="hidden md:flex lg:hidden">
            <IconLinkButton to="/search" label="Search" icon={Search} />
          </span>
          <IconLinkButton to="/messages" label="Messages" count={counts.messages} icon={MessageSquare} />
          <IconLinkButton to="/notifications" label="Notifications" count={counts.notifications} icon={Bell} />
          <Link
            to="/profile"
            aria-label="Your profile"
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full no-underline"
          >
            {user && <Avatar name={user.name} photoId={user.photo_id} />}
          </Link>
          <button
            type="button"
            onClick={() => openCreate()}
            aria-haspopup="dialog"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-coral px-[18px] text-sm font-bold text-white hover:bg-[#d94a30]"
          >
            <Plus size={16} strokeWidth={1.7} aria-hidden="true" />
            Create
          </button>
        </div>
      </div>
    </header>
  );
}
