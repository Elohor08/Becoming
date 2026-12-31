import { Bell, MessageSquare, Search } from "lucide-react";
import SunLogo from "../brand/SunLogo";
import IconLinkButton from "./IconLinkButton";

/** Phone header: logo plus Search, Messages and Notifications. */
export default function PhoneTopBar({ counts = {} }) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between bg-cream px-[18px] py-3 md:hidden">
      <SunLogo to="/home" markSize={26} textClassName="text-lg" />
      <div className="flex gap-2">
        <IconLinkButton to="/search" label="Search" icon={Search} />
        <IconLinkButton to="/messages" label="Messages" count={counts.messages} icon={MessageSquare} />
        <IconLinkButton to="/notifications" label="Notifications" count={counts.notifications} icon={Bell} />
      </div>
    </header>
  );
}
