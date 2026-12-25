/**
 * Eyebrow + title + text beside a visual. On phone the text paragraph is
 * hidden and the visual sits under the title, as in LandingM.html.
 */
export default function FeatureSection({ id, eyebrow, title, body, visual, reverse = false, tone = "white" }) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className={`scroll-mt-4 ${tone === "cream" ? "bg-cream" : "bg-white"}`}>
      <div
        className={`mx-auto flex max-w-content flex-col gap-4 px-5 py-14 md:flex-wrap md:items-center md:gap-16 md:px-8 md:py-[110px] ${
          reverse ? "md:flex-row-reverse" : "md:flex-row"
        }`}
      >
        <div className="flex max-w-[480px] flex-col gap-4 md:flex-[1_1_400px]">
          <span className="text-sm font-bold text-coral">{eyebrow}</span>
          <h2 id={headingId} className="m-0 text-section-sm font-extrabold text-navy md:text-section">
            {title}
          </h2>
          <p className="m-0 hidden text-lead text-ink-3 md:block">{body}</p>
        </div>
        <div className="w-full md:max-w-[600px] md:flex-[1_1_520px]">{visual}</div>
      </div>
    </section>
  );
}
