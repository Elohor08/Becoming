import { Suspense, createContext, useCallback, useContext, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, Flag, Globe, Heart, History, LayoutGrid, Lock, MessageSquare, MoreHorizontal, Repeat, Shield, Sparkles, TrendingUp, Users } from "lucide-react";
import { SunMark } from "../../components/brand/SunLogo";
import { Button, LoadError, Skeleton, initials } from "../../components/ui";
import { useAccount } from "../auth/AccountContext";
import AdminGate from "./AdminGate";
import { CODE_NEEDED, getAdminMe, getEngagementCount, getPass } from "./adminService";
import { PageLoading } from "../../lib/lazyPage";

const AdminContext = createContext(null);

/** The signed-in admin, and a way for a page to ask for the code again. */
export function useAdmin() {
  return useContext(AdminContext);
}

// Pages in the admin tools so far. Later steps add the rest of the sidebar.
export const ADMIN_PAGES = [
  { to: "/admin", label: "Overview", icon: LayoutGrid, need: "overview", end: true },
  { to: "/admin/members", label: "Members", icon: Users, need: "members" },
  { to: "/admin/communities", label: "Communities", icon: Globe, need: "communities" },
  { to: "/admin/engagement", label: "Engagement and follow-up", phone: "Follow-up", icon: Heart, need: "engagement", badge: true },
  { to: "/admin/automations", label: "Automations", icon: Repeat, need: "engagement" },
  { to: "/admin/comms", label: "Communication centre", phone: "Messages", icon: MessageSquare, need: "engagement" },
  { to: "/admin/analytics", label: "Analytics", icon: TrendingUp, need: "analytics" },
  { to: "/admin/insights", label: "AI insights", icon: Sparkles, need: "analytics" },
  { to: "/admin/reports", label: "Reports and escalations", icon: Flag, need: "reports" },
  { to: "/admin/roles", label: "Roles and permissions", icon: Shield, need: "roles" },
  { to: "/admin/audit", label: "Audit log", icon: History, need: "audit" },
];

const PHONE_TABS = ["/admin", "/admin/members", "/admin/engagement", "/admin/comms"];

/** screens/12-super-admin: the sidebar layout, the access check and the code screen. */
export default function AdminLayout() {
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [unlocked, setUnlocked] = useState(Boolean(getPass()));

  const load = useCallback(() => {
    setError("");
    getAdminMe()
      .then(setMe)
      .catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const relock = useCallback((err) => {
    if (err?.status === 403 && err.message === CODE_NEEDED) setUnlocked(false);
  }, []);

  if (error) return <Centered><LoadError what="the admin tools" onRetry={load} /></Centered>;
  if (!me) {
    return (
      <Centered>
        <Skeleton className="h-40 w-full max-w-md rounded-card" />
      </Centered>
    );
  }
  if (!me.admin) return <NoAccess />;
  if (!unlocked) return <AdminGate me={me} onUnlocked={() => setUnlocked(true)} />;

  return (
    <AdminContext.Provider value={{ me, relock, can: (p) => me.permissions.includes(p) }}>
      <Shell me={me} />
    </AdminContext.Provider>
  );
}

function Centered({ children }) {
  return <div className="flex min-h-screen items-center justify-center bg-cream p-6">{children}</div>;
}

function NoAccess() {
  return (
    <Centered>
      <div className="flex max-w-md flex-col items-center gap-3 rounded-card bg-white p-8 text-center shadow-card">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sand text-navy">
          <Lock size={20} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h1 className="m-0 font-display text-2xl font-bold text-navy">You don&rsquo;t have access</h1>
        <p className="m-0 text-sm text-ink-2">The admin tools are only for the Becoming team. If you think you should have access, ask a super admin.</p>
        <Button to="/home" variant="secondary" size="sm">
          Back to Becoming
        </Button>
      </div>
    </Centered>
  );
}

function Brand({ className = "" }) {
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <SunMark size={28} tone="light" />
      <span className="font-display text-[21px] font-extrabold tracking-[-0.02em] text-white">becoming</span>
      <span className="rounded-md bg-[#F2A93B] px-1.5 py-0.5 text-[11px] font-bold tracking-[0.04em] text-navy">ADMIN</span>
    </span>
  );
}

function Shell({ me }) {
  const { user } = useAccount();
  const { pathname } = useLocation();
  const pages = ADMIN_PAGES.filter((p) => me.permissions.includes(p.need));
  const navigate = useNavigate();
  const [badge, setBadge] = useState(null);
  const engagement = me.permissions.includes("engagement");
  useEffect(() => {
    if (!engagement) return;
    getEngagementCount()
      .then((r) => setBadge(r.gone_quiet))
      .catch(() => {});
  }, [engagement]);
  const campaign = pathname.startsWith("/admin/engagement/campaigns/");
  const title =
    pathname === "/admin/more"
      ? "More"
      : pathname === "/admin/roles/appoint"
        ? "Appoint"
        : pathname === "/admin/automations/new"
          ? "New automation"
        : campaign
          ? pathname.endsWith("/new") || pathname.endsWith("/edit")
            ? "New campaign"
            : "Campaign results"
          : ([...pages].reverse().find((p) => pathname.startsWith(p.to))?.label ?? "Admin");
  // Pages reached from More show a back arrow on phones (AdminCommunitiesM.html).
  const deep = pathname !== "/admin/more" && !PHONE_TABS.includes(pathname);
  return (
    <div className="min-h-screen bg-cream md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 flex-none flex-col bg-navy px-3.5 py-5 md:flex">
        <Link to="/admin" className="mb-6 px-1.5 no-underline">
          <Brand />
        </Link>
        <nav aria-label="Admin" className="flex flex-col gap-1">
          {pages.map(({ to, label, icon: Icon, end, badge: counted }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold no-underline ${isActive ? "bg-white/10 text-white" : "text-cream/85 hover:bg-white/5"}`
              }
            >
              <Icon size={17} strokeWidth={1.8} className="flex-none" aria-hidden="true" />
              <span className="flex-1 leading-tight">{label}</span>
              {counted && badge > 0 && (
                <span className="rounded-full bg-[#E8553A] px-2 py-0.5 text-[11px] font-bold text-white" aria-label={`${badge} gone quiet`}>
                  {badge.toLocaleString()}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <Link to="/home" className="flex items-center gap-2 px-1.5 text-sm text-cream/80 no-underline hover:text-white">
            <ChevronLeft size={15} strokeWidth={1.8} aria-hidden="true" />
            Back to Becoming
          </Link>
          <div className="flex items-center gap-2.5 border-t border-white/10 px-1.5 pt-3.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2A93B] text-xs font-bold text-navy" aria-hidden="true">
              {initials(user?.name)}
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-bold text-white">{user?.name}</span>
              <span className="text-xs text-cream/75">{me.role_label}</span>
            </span>
          </div>
        </div>
      </aside>

      {/* Phone header */}
      <header className="bg-navy px-4 pb-4 pt-3 md:hidden">
        <div className="flex items-center justify-between">
          {deep ? (
            <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="-ml-2 flex h-10 w-10 items-center justify-center text-white">
              <ChevronLeft size={22} strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : (
            <Brand />
          )}
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2A93B] text-xs font-bold text-navy" aria-label={`${user?.name}, ${me.role_label}`}>
            {initials(user?.name)}
          </span>
        </div>
        <p className="m-0 mt-3 font-display text-[26px] font-extrabold tracking-[-0.02em] text-white" aria-hidden="true">
          {title}
        </p>
      </header>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-12 md:pt-7">
        <Suspense fallback={<PageLoading />}><Outlet /></Suspense>
      </main>

      {/* Phone tabs */}
      <nav aria-label="Admin" className="pb-safe fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-cream md:hidden">
        {pages
          .filter((p) => PHONE_TABS.includes(p.to))
          .map(({ to, label, phone, icon: Icon, end }) => (
            <Tab key={to} to={to} end={end} label={phone ?? label} icon={Icon} />
          ))}
        <Tab to="/admin/more" label="More" icon={MoreHorizontal} />
      </nav>
    </div>
  );
}

function Tab({ to, end, label, icon: Icon }) {
  return (
    <NavLink to={to} end={end} className="flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold no-underline">
      {({ isActive }) => (
        <>
          <span className={`flex h-8 w-12 items-center justify-center rounded-full ${isActive ? "bg-[#FBD9C6] text-navy" : "text-ink-3"}`}>
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className={isActive ? "text-navy" : "text-ink-3"}>{label}</span>
        </>
      )}
    </NavLink>
  );
}

/** AdminMoreM.html: everything that doesn't fit in the phone tabs. */
export function AdminMore() {
  const { me } = useAdmin();
  const pages = ADMIN_PAGES.filter((p) => me.permissions.includes(p.need) && !PHONE_TABS.includes(p.to));
  const rows = [...pages, { to: "/home", label: "Back to Becoming", icon: ChevronLeft }];
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {rows.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          <Link to={to} className="flex min-h-[58px] items-center gap-3 rounded-2xl bg-white px-4 py-2 text-[15px] font-bold text-navy no-underline shadow-card hover:bg-hover">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream">
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="flex-1">{label}</span>
            <ChevronLeft size={16} strokeWidth={1.8} className="rotate-180 text-ink-2" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
