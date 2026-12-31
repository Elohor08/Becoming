import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAccount } from "../../features/auth/AccountContext";
import { UnreadProvider, useUnread } from "../../features/notifications/UnreadContext";
import BottomNav from "./BottomNav";
import { CreateProvider } from "./CreateMenu";
import PhoneTopBar from "./PhoneTopBar";
import TopNav from "./TopNav";
import WelcomeBack from "../../features/engagement/WelcomeBack";
import { RoleInvitePrompt } from "../../features/roles/RoleInvite";
import BadgeEarned from "../../features/showing/BadgeEarned";
import InstallPrompt from "./InstallPrompt";
import { TeamMessageTracker } from "../../features/engagement/TeamMessage";
import { PageLoading } from "../../lib/lazyPage";

/**
 * Layout for signed-in pages: top navigation on desktop, top bar plus bottom
 * navigation on phone.
 */
export default function AppShell() {
  return (
    <UnreadProvider>
      <Shell />
    </UnreadProvider>
  );
}

function Shell() {
  const { user } = useAccount();
  const { count, messages } = useUnread();
  const counts = { messages, notifications: count };
  // Some pages draw their own phone header: on the landscape (Today, journeys)
  // or a back button (journey forms, goals).
  const { pathname, search } = useLocation();
  const ownPhoneHeader = pathname === "/home" || /^\/(journeys|goals\/|habits|tasks|journal|u\/|profile\/edit|my-becoming|thirty-days|showing-up|timeline|settings|vision|community|notifications|messages|companion|plan|search|guide)/.test(pathname);
  // The journal editor puts its formatting bar where the bottom navigation sits.
  const hideBottomNav = /^\/(journal|messages)\/.+/.test(pathname) || /^\/companion\/c\//.test(pathname) || (pathname === "/journeys/new" && search.includes("ai=1")) || pathname === "/plan/setup" || pathname === "/plan/checkin" || pathname === "/plan/week";

  return (
    <CreateProvider>
      <div className="min-h-screen bg-cream print:min-h-0 print:bg-white">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-navy focus:px-4 focus:py-2 focus:text-cream"
        >
          Skip to content
        </a>
        <TopNav user={user} counts={counts} />
        {!ownPhoneHeader && <PhoneTopBar counts={counts} />}
        <main id="main" className="pb-24 md:pb-0">
          <InstallPrompt />
          <Suspense fallback={<PageLoading />}><Outlet context={{ user }} /></Suspense>
        </main>
        {!hideBottomNav && <BottomNav />}
        <WelcomeBack />
        <RoleInvitePrompt />
        <BadgeEarned />
        <TeamMessageTracker />
      </div>
    </CreateProvider>
  );
}
