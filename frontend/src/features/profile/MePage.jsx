import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Award, BookOpen, CircleHelp, Image, Users, ShieldCheck, CalendarCheck, ChevronRight, History, ListChecks, LogOut, Pencil, Route, Settings, Sparkles } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button } from "../../components/ui";
import useIsDesktop from "../../lib/useIsDesktop";
import { useAccount } from "../auth/AccountContext";
import ProfileView, { CARD } from "./ProfileView";
import { ProfileSkeleton } from "./PublicProfilePage";
import { getPublicProfile } from "./profileService";
import { getAdminMe } from "../admin/adminService";

const LINKS = [
  { to: "/timeline", label: "Becoming Timeline", detail: "How far you've come", icon: History },
  { to: "/my-becoming", label: "My Becoming", detail: "Who you're becoming", icon: Sparkles },
  { to: "/showing-up", label: "Showing up", detail: "Your days and badges", icon: Award },
  { to: "/journeys", label: "Journeys", detail: "Stop by stop", icon: Route },
  { to: "/vision", label: "Vision board", detail: "The life you're working towards", icon: Image },
  { to: "/community", label: "Community", detail: "Posts, circles and challenges", icon: Users },
  { to: "/habits", label: "Habits", detail: "Your month at a glance", icon: CalendarCheck },
  { to: "/tasks", label: "Tasks", detail: "One-off things to do", icon: ListChecks },
  { to: "/journal", label: "Journal", detail: "Private, just for you", icon: BookOpen },
  { to: "/companion", label: "Becoming AI", detail: "Your growth companion", icon: CompanionIcon },
  { to: "/settings", label: "Settings", detail: "Privacy, notifications, account", icon: Settings },
  { to: "/guide", label: "How to use Becoming", detail: "A short tour of the app", icon: CircleHelp },
];

/** "Me": your own profile as others see it, plus the way into everything that's yours. */
export default function MePage() {
  const { user, signOut } = useAccount();
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.username) return;
    getPublicProfile(user.username)
      .then(setProfile)
      .catch((err) => setError(err.message));
  }, [user?.username]);

  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    getAdminMe()
      .then((me) => setAdmin(me.admin))
      .catch(() => {});
  }, []);
  const links = admin ? [...LINKS, { to: "/admin", label: "Admin tools", detail: "For the Becoming team", icon: ShieldCheck }] : LINKS;

  const yourThings = (
    <nav aria-label="Your things" className={`mx-4 overflow-hidden md:mx-0 ${CARD}`}>
      {links.map(({ to, label, detail, icon: Icon }, index) => (
        <Link key={to} to={to} className={`flex items-center gap-3 px-4 py-3 text-navy no-underline hover:bg-hover ${index ? "border-t border-divider" : ""}`}>
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-row bg-sand text-coral">
            <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{label}</span>
            <span className="text-xs text-ink-3">{detail}</span>
          </span>
          <ChevronRight size={17} strokeWidth={1.7} className="text-ink-3" aria-hidden="true" />
        </Link>
      ))}
      {/* Computers too: before this, Log out was only on phones. */}
      <button
        type="button"
        onClick={() => (signOut(), navigate("/login", { replace: true }))}
        className="flex w-full items-center gap-3 border-t border-divider px-4 py-3.5 text-left text-sm font-semibold text-danger hover:bg-hover"
      >
        <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
        Log out
      </button>
    </nav>
  );

  if (error) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-10">
        <p role="alert" className="m-0 rounded-field bg-danger-tint px-3 py-2 text-sm text-danger">
          {error}
        </p>
        {yourThings}
      </div>
    );
  }
  if (!profile) return <ProfileSkeleton />;

  return (
    <div className="pb-6">
      <ProfileView
        profile={profile}
        desktop={desktop}
        actions={
          <>
            <Button to="/profile/edit" size="sm">
              <Pencil size={14} strokeWidth={2} aria-hidden="true" />
              Edit profile
            </Button>
            <Button to="/settings" size="sm" variant="secondary">
              <Settings size={14} strokeWidth={2} aria-hidden="true" />
              Settings
            </Button>
          </>
        }
      >
        {yourThings}
      </ProfileView>
    </div>
  );
}
