import { Lock } from "lucide-react";
import { SunMark } from "../../components/brand/SunLogo";
import { Button } from "../../components/ui";
import { useAccount } from "./AccountContext";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** What a member sees while the Becoming team has suspended their account. */
export default function SuspendedNotice({ suspension }) {
  const { signOut } = useAccount();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-cream p-6">
      <SunMark size={36} />
      <section aria-labelledby="suspended-h" className="flex w-full max-w-[480px] flex-col gap-4 rounded-[28px] bg-white p-6 shadow-card md:p-8">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sand text-navy">
          <Lock size={20} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h1 id="suspended-h" className="m-0 font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy">
          Your account is suspended
        </h1>
        <p className="m-0 text-[15px] leading-relaxed text-ink-2">
          The Becoming team suspended your account
          {suspension.until ? ` until ${DATE.format(new Date(suspension.until))}` : " for now"}. While it&rsquo;s suspended you can&rsquo;t use Becoming. Your journeys, journal and everything you&rsquo;ve
          saved are kept safe.
        </p>
        {suspension.reason && (
          <p className="m-0 rounded-2xl bg-cream px-4 py-3 text-sm text-navy">
            <strong>Reason:</strong> {suspension.reason}
          </p>
        )}
        <p className="m-0 text-sm text-ink-2">{suspension.until ? "When the suspension ends, everything comes back on its own." : "A super admin can lift the suspension at any time."}</p>
        <Button variant="secondary" onClick={signOut} className="self-start">
          Log out
        </Button>
      </section>
    </main>
  );
}
