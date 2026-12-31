import { House, Route, Repeat, Image, Users, UserRound } from "lucide-react";
import CompanionIcon from "../brand/CompanionIcon";

/** Desktop top navigation (DESIGN-SYSTEM.md → Top navigation). */
export const TOP_NAV = [
  { to: "/home", label: "Today", icon: House },
  { to: "/journeys", label: "Journeys", icon: Route },
  { to: "/habits", label: "Habits", icon: Repeat },
  { to: "/vision", label: "Vision", icon: Image },
  { to: "/community", label: "Community", icon: Users },
  { to: "/companion", label: "Companion", icon: CompanionIcon },
];

/** Phone bottom navigation. "create" renders as the coral square.
 * Community sits at the top of Today on phone (Step 49). */
export const BOTTOM_NAV = [
  { to: "/home", label: "Today", icon: House },
  { to: "/journeys", label: "Journeys", icon: Route },
  { label: "Create", create: true },
  { to: "/habits", label: "Habits", icon: Repeat },
  { to: "/profile", label: "Me", icon: UserRound },
];
