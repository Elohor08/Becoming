import { useEffect } from "react";
import { Button } from "../../components/ui";
import { trackVisit } from "../../lib/visits";
import CohortPreview from "./sections/CohortPreview";
import DemoSection from "./sections/DemoSection";
import OrgFooter from "./sections/OrgFooter";
import OrgHeader from "./sections/OrgHeader";
import { HowItWorks, Included, PrivacyModel, WhoItsFor } from "./sections/OrgSections";

/**
 * Becoming for organisations.
 * Desktop: design/screens/02-landing-and-auth/ForOrganisations.html
 * Phone: design/screens/02-landing-and-auth/ForOrganisationsM.html
 */
export default function OrganisationsPage() {
  useEffect(() => trackVisit("landing"), []);
  return (
    <div id="top" className="min-h-screen bg-white text-[15px] text-navy">
      <OrgHeader />
      <main>
        <section aria-labelledby="org-title" className="md:border-b md:border-divider">
          <div className="mx-auto max-w-[1200px] px-5 pb-8 pt-10 md:px-8 md:pb-14 md:pt-[88px]">
            <div className="flex max-w-[860px] flex-col gap-[18px] md:gap-6">
              <span className="text-meta font-semibold tracking-[.02em] text-coral">Becoming for organisations</span>
              <h1
                id="org-title"
                className="m-0 text-[42px] font-bold leading-[1.02] tracking-[-0.04em] md:text-[76px] md:leading-none md:tracking-[-0.045em]"
              >
                Track growth, not just attendance.
              </h1>
              <p className="m-0 max-w-[680px] text-[17px] leading-[1.55] text-ink-2 md:text-xl">
                <span className="md:hidden">A clear journey for every member, and real progress across your cohort.</span>
                <span className="hidden md:inline">
                  Give every person in your programme a clear journey to who they're becoming, and see real progress across
                  your cohort: milestones reached, consistency built, and who needs support, early.
                </span>
              </p>
              <div className="flex flex-col gap-[18px] md:flex-row md:flex-wrap md:gap-2.5">
                <Button href="#demo" variant="primary" size="lg" className="w-full !px-[26px] !font-semibold md:w-auto">
                  Book a demo
                </Button>
                <Button href="#privacy" variant="secondary" size="lg" className="w-full !px-[26px] !font-semibold md:w-auto">
                  See the privacy model
                </Button>
              </div>
            </div>
          </div>
          <div className="mx-auto max-w-[1200px] px-4 pb-10 md:px-8 md:pb-24">
            <CohortPreview />
          </div>
        </section>
        <HowItWorks />
        <WhoItsFor />
        <PrivacyModel />
        <Included />
        <DemoSection />
      </main>
      <OrgFooter />
    </div>
  );
}
