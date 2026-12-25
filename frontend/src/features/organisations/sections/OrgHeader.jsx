import { useState } from "react";
import { Link } from "react-router-dom";
import { LayoutGrid, X } from "lucide-react";
import SunLogo from "../../../components/brand/SunLogo";
import { Button } from "../../../components/ui";

const LINKS = [
  { to: "/#how-it-works", label: "How it works" },
  { to: "/#how-it-works", label: "Becoming AI" },
  { to: "/#community", label: "Community" },
  { to: "/organisations", label: "For organisations", current: true },
];

export default function OrgHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-20 border-b border-divider bg-white/[.92] backdrop-blur">
      {/* Desktop */}
      <div className="mx-auto hidden max-w-[1200px] flex-wrap items-center gap-8 px-8 py-3.5 md:flex">
        <SunLogo to="/" markSize={34} gap="gap-2.5" />
        <nav aria-label="Main" className="flex flex-wrap gap-7">
          {LINKS.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              aria-current={link.current ? "page" : undefined}
              className={`text-sm no-underline ${link.current ? "font-semibold text-navy" : "font-medium text-ink-2 hover:text-navy"}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex gap-2">
          <Button to="/login" variant="ghost" size="sm">
            Log in
          </Button>
          <Button to="/signup" variant="primary" size="sm">
            Start becoming
          </Button>
        </div>
      </div>

      {/* Phone */}
      <div className="flex items-center justify-between py-2.5 pl-4 pr-3 md:hidden">
        <SunLogo to="/" markSize={30} gap="gap-2.5" />
        <div className="flex items-center gap-1">
          <Button href="#demo" variant="primary" size="sm" className="!h-10">
            Book demo
          </Button>
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="org-menu"
            onClick={() => setOpen((v) => !v)}
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-hover"
          >
            {open ? <X size={20} aria-hidden="true" /> : <LayoutGrid size={20} strokeWidth={1.7} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="org-menu" aria-label="Main" className="flex flex-col border-t border-divider px-4 pb-4 md:hidden">
          {LINKS.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center text-[15px] font-medium text-navy no-underline"
            >
              {link.label}
            </Link>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button to="/login" variant="secondary" size="form">
              Log in
            </Button>
            <Button to="/signup" variant="primary" size="form">
              Start becoming
            </Button>
          </div>
        </nav>
      )}
    </header>
  );
}
