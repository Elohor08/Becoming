import { useEffect, useState } from "react";

/**
 * Phone header drawn on a page's landscape (Today, Journeys, a journey). It
 * stays pinned to the top while you scroll, and takes a solid background
 * once the page has moved so its buttons stay readable.
 */
export default function PhoneFloatingBar({ className = "px-[18px] py-3.5", solid = "bg-cream/95", children }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 8);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return (
    <div
      className={`fixed inset-x-0 top-0 z-30 flex items-center justify-between transition-colors duration-200 md:hidden ${className} ${
        scrolled ? `${solid} shadow-[0_1px_0_rgba(20,33,61,.08)] backdrop-blur` : ""
      }`}
    >
      {children}
    </div>
  );
}
