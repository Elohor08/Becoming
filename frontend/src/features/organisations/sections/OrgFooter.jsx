import { Link } from "react-router-dom";
import SunLogo from "../../../components/brand/SunLogo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      ["How it works", "/#how-it-works"],
      ["Becoming AI", "/#how-it-works"],
      ["Community", "/#community"],
      ["Log in", "/login"],
    ],
  },
  {
    title: "Organisations",
    links: [
      ["Overview", "#top"],
      ["Use cases", "#who"],
      ["Privacy model", "#privacy"],
      ["Book a demo", "#demo"],
    ],
  },
  {
    // "About" from the design is left out until there's an About page.
    title: "Company",
    links: [
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
      ["Community guidelines", "/guidelines"],
    ],
  },
];

export default function OrgFooter() {
  return (
    <footer className="md:border-t md:border-divider">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2.5 px-5 py-7 text-meta text-ink-3 md:flex-row md:flex-wrap md:justify-between md:gap-8 md:px-8 md:py-12">
        <div className="flex max-w-[300px] flex-col gap-2.5">
          <SunLogo to="/" markSize={30} gap="gap-2.5" />
          <span className="md:text-sm">Become who you set out to be.</span>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title} className="hidden flex-col gap-2.5 text-sm md:flex">
            <span className="font-semibold text-navy">{column.title}</span>
            {column.links.map(([label, href]) =>
              href.startsWith("#") ? (
                <a key={label} href={href} className="text-ink-2 no-underline hover:text-navy">
                  {label}
                </a>
              ) : (
                <Link key={label} to={href} className="text-ink-2 no-underline hover:text-navy">
                  {label}
                </Link>
              )
            )}
          </nav>
        ))}
      </div>
    </footer>
  );
}
