import SunLogo from "../../components/brand/SunLogo";
import Avatar from "../../components/ui/Avatar";

/**
 * Log in / sign up layout from Login.html and SignUp.html: the form on the
 * left and a quote panel on the right (wide screens only). Phones get the form
 * alone, as in LoginM.html and SignUpM.html.
 */
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen flex-wrap bg-white text-sm leading-[1.45] text-navy">
      <div className="flex flex-[1_1_520px] flex-col gap-7 px-5 pb-7 pt-4 md:gap-0 md:px-8 md:py-6">
        <SunLogo
          to="/"
          markSize={30}
          className="self-start md:gap-2.5 md:[&>svg]:h-[34px] md:[&>svg]:w-[34px]"
        />
        <main className="flex md:flex-1 md:items-center md:justify-center md:py-12">
          <div className="flex w-full max-w-[400px] flex-col gap-3.5 md:gap-4">
            <div>
              <h1 className="m-0 text-[26px] font-bold tracking-[-0.025em] md:text-[28px] md:tracking-[-0.02em]">{title}</h1>
              {subtitle && <p className="m-0 mt-1.5 hidden text-body text-ink-2 md:block">{subtitle}</p>}
            </div>
            {children}
          </div>
        </main>
      </div>
      <aside className="hidden flex-[1_1_480px] items-end bg-sand p-12 lg:flex">
        {/* SAMPLE TEXT from the design. Replace with a real member's quote, used with their permission, before launch. */}
        <figure className="m-0 flex max-w-[440px] flex-col gap-4">
          <blockquote className="m-0 text-[26px] font-semibold leading-[1.3] tracking-[-0.01em]">
            “Six months ago I couldn't centre a div. Last week a barbershop in Yaba paid me to build their booking page.”
          </blockquote>
          <figcaption className="flex items-center gap-2.5">
            <Avatar name="Ibrahim Musa" tone="green" className="bg-[#DDEDE4] font-semibold" />
            <span className="flex flex-col leading-[1.3]">
              <span className="text-sm font-semibold">Ibrahim Musa</span>
              <span className="text-meta text-ink-3">Becoming a Freelance Developer</span>
            </span>
          </figcaption>
        </figure>
      </aside>
    </div>
  );
}

/** Red error box (role="alert"). Only render it when an error has happened. */
export function FormAlert({ children, icon: Icon }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-2xl border border-danger-line bg-danger-tint p-3 text-meta text-danger-ink md:px-3.5">
      {Icon && <Icon size={16} strokeWidth={1.7} className="mt-px hidden flex-none md:block" aria-hidden="true" />}
      <span>{children}</span>
    </div>
  );
}

/** Coral success box, e.g. after creating an account. */
export function FormNotice({ children }) {
  return (
    <div role="status" className="rounded-2xl border border-[#F7C9B8] bg-coral-tint p-3 text-meta text-navy md:px-3.5">
      {children}
    </div>
  );
}

/** "Show" / "Hide" toggle that sits inside a password input. */
export function PasswordToggle({ visible, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? "Hide password" : "Show password"}
      aria-pressed={visible}
      className="h-8 rounded-full px-3 text-xs font-semibold text-ink-3 hover:bg-hover hover:text-navy"
    >
      {visible ? "Hide" : "Show"}
    </button>
  );
}

const TILE_TONES = {
  sand: "bg-sand text-navy",
  coral: "bg-coral-tint text-coral",
  blue: "bg-progress-tint text-progress",
};

/**
 * Single-card screens (ForgotPassword.html): sand background with a white card
 * on desktop; plain white page on phone (ForgotPasswordM.html).
 */
export function AuthCard({ icon: Icon, tone = "sand", title, children }) {
  return (
    <div className="flex min-h-screen flex-col gap-7 bg-white px-5 pb-7 pt-4 text-sm leading-[1.45] text-navy md:gap-6 md:bg-sand md:p-8">
      <SunLogo to="/" markSize={30} className="self-start md:gap-2.5 md:[&>svg]:h-[34px] md:[&>svg]:w-[34px]" />
      <main className="flex md:flex-1 md:items-start md:justify-center md:pt-[8vh]">
        <section className="flex w-full flex-col gap-3.5 md:max-w-[440px] md:rounded-dialog md:border md:border-edge md:bg-white md:p-8 md:shadow-card">
          {Icon && (
            <span className={`flex h-11 w-11 items-center justify-center rounded-row ${TILE_TONES[tone]}`} aria-hidden="true">
              <Icon size={18} strokeWidth={1.7} />
            </span>
          )}
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.025em] md:text-[22px]">{title}</h1>
          {children}
        </section>
      </main>
    </div>
  );
}

/** Muted paragraph used on the card screens (15px on phone, 14px in the card). */
export function CardText({ children, className = "" }) {
  return <p className={`m-0 text-body text-ink-2 md:text-sm ${className}`}>{children}</p>;
}
