import { useEffect } from "react";
import { trackVisit } from "../../lib/visits";
import ClosingSection from "./sections/ClosingSection";
import CirclePreview from "./sections/CirclePreview";
import DayPreview from "./sections/DayPreview";
import FeatureSection from "./sections/FeatureSection";
import Hero from "./sections/Hero";
import JourneyPreview from "./sections/JourneyPreview";
import LandingFooter from "./sections/LandingFooter";
import OrganisationsSection from "./sections/OrganisationsSection";

/**
 * Public landing page.
 * Desktop: design/screens/02-landing-and-auth/Landing.html
 * Phone (below 768px): design/screens/02-landing-and-auth/LandingM.html
 */
export default function LandingPage() {
  useEffect(() => trackVisit("landing"), []);
  return (
    <div className="min-h-screen bg-white text-body text-ink">
      <Hero />
      <main>
        <FeatureSection
          id="how-it-works"
          eyebrow="Your path"
          title="Every goal becomes a path you can see."
          body="Tell Becoming who you want to become. It turns that into a journey with stops along the way, so you always know where you are and what's next."
          visual={<JourneyPreview />}
        />
        <FeatureSection
          id="your-days"
          tone="cream"
          reverse
          eyebrow="Your days"
          title="Small steps, every single day."
          body="A few minutes of the right things, in the right order. Miss a day and the path is still there tomorrow, exactly where you left it."
          visual={<DayPreview />}
        />
        <FeatureSection
          id="community"
          eyebrow="Your people"
          title="Walk it with people on the same road."
          body="Join a Growth Circle of people becoming the same thing. Check in each week, ask for help, and celebrate every stop together."
          visual={<CirclePreview />}
        />
        <OrganisationsSection />
        <ClosingSection />
      </main>
      <LandingFooter />
    </div>
  );
}
