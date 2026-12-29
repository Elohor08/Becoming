import { useEffect } from "react";
import { Link, NavLink } from "react-router-dom";
import SunLogo from "../../components/brand/SunLogo";
import LandingFooter from "../landing/sections/LandingFooter";
import { CONTACT_EMAIL, LEGAL, UPDATED } from "./content";

/**
 * Privacy, Terms and Community guidelines (Step 42). No screen was designed
 * for these, so they're plain reading pages in the landing page's colours:
 * the three pages as tabs, a contents list beside the text on computers.
 */
const PAGES = [
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/guidelines", "Community guidelines"],
];

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Paragraph text may hold the contact email as {email}, which becomes a link. */
function Text({ children }) {
  const parts = children.split("{email}");
  return parts.map((part, i) => (
    <span key={i}>
      {part}
      {i < parts.length - 1 && (
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-coral">
          {CONTACT_EMAIL}
        </a>
      )}
    </span>
  ));
}

export default function LegalPage({ page }) {
  const doc = LEGAL[page];

  useEffect(() => {
    document.title = `${doc.title} · Becoming`;
    if (!window.location.hash) window.scrollTo(0, 0);
    return () => {
      document.title = "Becoming";
    };
  }, [doc.title]);

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <header className="border-b border-line bg-cream">
        <div className="mx-auto flex max-w-content items-center justify-between gap-4 px-5 py-4 md:px-8">
          <SunLogo to="/" label="Becoming home" markSize={30} gap="gap-2.5" />
          <Link to="/login" className="text-sm font-semibold text-navy no-underline hover:underline">
            Log in
          </Link>
        </div>
        <nav aria-label="Policies" className="mx-auto max-w-content overflow-x-auto px-3 md:px-6">
          <ul className="m-0 flex list-none gap-1 p-0">
            {PAGES.map(([to, label]) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    `-mb-px flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm no-underline ${
                      isActive ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2 hover:text-navy"
                    }`
                  }
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main id="main" className="mx-auto w-full max-w-content flex-1 px-5 pb-16 pt-8 md:px-8 md:pt-12">
        <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,720px)]">
          <aside className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-6">
              <p className="m-0 mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">On this page</p>
              <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                {doc.sections.map((s) => (
                  <li key={s.heading}>
                    <a href={`#${slug(s.heading)}`} className="text-sm text-ink-2 no-underline hover:text-navy hover:underline">
                      {s.heading}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <article className="min-w-0">
            <h1 className="m-0 font-display text-[36px] font-extrabold leading-tight tracking-[-0.03em] text-navy md:text-[48px]">{doc.title}</h1>
            <p className="m-0 mt-2 text-sm text-ink-3">Last updated {UPDATED}</p>
            <p className="m-0 mt-5 text-[17px] leading-relaxed text-navy">
              <Text>{doc.intro}</Text>
            </p>

            {doc.sections.map((s) => (
              <section key={s.heading} id={slug(s.heading)} className="mt-9 scroll-mt-6">
                <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.02em] text-navy">{s.heading}</h2>
                {s.body.map((block, i) =>
                  Array.isArray(block) ? (
                    <ul key={i} className="m-0 mt-3 flex list-disc flex-col gap-2 pl-5 marker:text-coral text-[15px] leading-relaxed text-ink-2">
                      {block.map((item) => (
                        <li key={item}>
                          <Text>{item}</Text>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p key={i} className="m-0 mt-3 text-[15px] leading-relaxed text-ink-2">
                      <Text>{block}</Text>
                    </p>
                  )
                )}
              </section>
            ))}
          </article>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
