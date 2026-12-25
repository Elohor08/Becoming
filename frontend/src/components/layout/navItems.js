import { House, Route, Image, Users, UserRound } from "lucide-react";
import CompanionIcon from "../brand/CompanionIcon";

/** Desktop top navigation (DESIGN-SYSTEM.md → Top navigation). */
export const TOP_NAV = [
  { to: "/home", label: "Today", icon: House },
  { to: "/journeys", label: "Journeys", icon: Route },
  { to: "/vision", label: "Vision", icon: Image },
  { to: "/community", label: "Community", icon: Users },
  { to: "/companion", label: "Companion", icon: CompanionIcon },
];

/** Phone bottom navigation. "create" renders as the coral square. */
export const BOTTOM_NAV = [
  { to: "/home", label: "Today", icon: House },
  { to: "/journeys", label: "Journeys", icon: Route },
  { to: "/journeys/new", label: "Create", create: true },
  { to: "/community", label: "Community", icon: Users },
  { to: "/profile", label: "Me", icon: UserRound },
];
