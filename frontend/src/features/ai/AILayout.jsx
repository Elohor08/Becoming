import { Suspense, useCallback, useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Bookmark, Clock, Plus, Shield, TrendingUp, UsersRound } from "lucide-react";
import CompanionIcon from "../../components/brand/CompanionIcon";
import { Button, LoadError, Skeleton } from "../../components/ui";
import { getAIStatus } from "./aiService";
import IntroPage from "./IntroPage";
import { AIMark, CARD, UsageBox } from "./parts";
import { PageLoading } from "../../lib/lazyPage";

const MENU = [
  { to: "/companion", label: "Chat", icon: CompanionIcon, end: true },
  { to: "/companion/history", label: "Conversation history", icon: Clock },
  { to: "/companion/saved", label: "Saved recommendations", icon: Bookmark },
  { to: "/companion/memory", label: "Personal Growth Memory", icon: UsersRound },
  { to: "/companion/insights", label: "Growth Insights", icon: TrendingUp },
  { to: "/companion/settings", label: "Settings and privacy", icon: Shield },
];

function SidePanel({ status }) {
  return (
    <aside className={`flex flex-col gap-3 p-3 ${CARD}`}>
      <div className="flex items-center gap-2.5 px-1 pt-1">
        <AIMark />
        <div>
          <p className="m-0 text-sm font-semibold text-navy">Becoming AI</p>
          <p className="m-0 text-xs text-ink-3">Your growth companion</p>
        </div>
      </div>
      <Button to="/companion" state={{ fresh: Date.now() }} size="nav" className="w-full">
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
        New conversation
      </Button>
      <nav aria-label="Becoming AI">
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {MENU.map(({ to, label, icon: Icon, end }) => (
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
      {status?.consented && <UsageBox usage={status.usage} />}
    </aside>
  );
}

/**
 * Becoming AI (AIHome.html): a side panel on desktop; each page draws its own
 * phone header. Until the member agrees, every page shows the introduction.
 */
export default function AILayout() {
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    setFailed(false);
    return getAIStatus()
      .then(setStatus)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const setUsage = useCallback((usage) => setStatus((current) => (current ? { ...current, usage } : current)), []);

  let body;
  if (failed) body = <LoadError what="Becoming AI" onRetry={reload} className="m-4 md:m-0" />;
  else if (!status) body = <Skeleton className="m-4 h-[420px] rounded-card md:m-0" />;
  else if (!status.consented) body = <IntroPage status={status} onDone={reload} />;
  else body = <Suspense fallback={<PageLoading />}><Outlet context={{ status, reload, setUsage }} /></Suspense>;

  return (
    <div className="mx-auto w-full max-w-[1176px] md:px-6 md:pb-16 md:pt-5">
      <div className="md:grid md:grid-cols-[238px_minmax(0,1fr)] md:items-start md:gap-[18px]">
        <div className="hidden md:block">
          <SidePanel status={status} />
        </div>
        <div className="min-w-0">{body}</div>
      </div>
    </div>
  );
}
