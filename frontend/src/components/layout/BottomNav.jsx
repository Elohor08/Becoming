import { NavLink, useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { useCreate } from "./CreateMenu";
import { BOTTOM_NAV } from "./navItems";

/** Phone bottom navigation, from design/screens/01-home/Mobile.html. */
export default function BottomNav() {
  const { openCreate } = useCreate();
  const inPlan = useLocation().pathname.startsWith("/plan");
  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 flex print:hidden border-t border-line bg-white px-2 pt-1.5 md:hidden"
    >
      {BOTTOM_NAV.map((item) =>
        item.create ? (
          <button
            key={item.label}
            type="button"
            onClick={() => openCreate()}
            aria-label={item.label}
            aria-haspopup="dialog"
            className="flex min-h-14 flex-1 items-center justify-center"
          >
            <span className="flex h-9 w-12 items-center justify-center rounded-[14px] bg-coral text-white">
              <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            </span>
          </button>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/journeys"}
            className={({ isActive }) =>
              `flex min-h-14 flex-1 flex-col items-center justify-center gap-[3px] text-[11px] font-bold no-underline ${
                isActive || (inPlan && item.to === "/journeys") ? "text-navy" : "text-muted"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-[30px] w-12 items-center justify-center rounded-[15px] ${isActive || (inPlan && item.to === "/journeys") ? "bg-blush" : ""}`}
                >
                  <item.icon size={20} strokeWidth={1.7} aria-hidden="true" />
                </span>
                {item.label}
              </>
            )}
          </NavLink>
        )
      )}
    </nav>
  );
}
