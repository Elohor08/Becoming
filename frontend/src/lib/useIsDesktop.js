import { useEffect, useState } from "react";

const QUERY = "(min-width: 768px)"; // Tailwind's md breakpoint.

/** True on screens at least 768px wide; follows resizing. */
export default function useIsDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia(QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(QUERY);
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return desktop;
}
