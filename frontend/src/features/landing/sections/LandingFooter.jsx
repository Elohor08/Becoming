import { Link } from "react-router-dom";
import SunLogo from "../../../components/brand/SunLogo";

const LINKS = [
  { to: "/organisations", label: "Organisations" },
  { to: "/privacy", label: "Privacy" },
  { to: "/terms", label: "Terms" },
  { to: "/guidelines", label: "Guidelines" },
];

export default function LandingFooter() {
  return (
    <footer className="border-t border-line bg-cream">
      <div className="mx-auto flex max-w-content flex-wrap items-center justify-between gap-4 px-5 py-9 text-sm text-ink-3 md:px-8">
        <SunLogo to="/" label="Becoming home" markSize={28} textClassName="text-[20px]" />
        <nav aria-label="Footer" className="flex flex-wrap gap-x-[22px] gap-y-2">
          {LINKS.map((link) => (
            <Link key={link.to} to={link.to} className="text-ink-3 no-underline hover:text-navy">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
