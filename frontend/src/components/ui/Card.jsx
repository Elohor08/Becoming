/**
 * White card with a faint edge and soft shadow (DESIGN-SYSTEM.md).
 * `radius`: "md" (20px, default) or "lg" (28px). `hero` uses the larger shadow.
 */
export default function Card({
  as: Tag = "div",
  radius = "md",
  hero = false,
  padding = "p-5",
  className = "",
  children,
  ...props
}) {
  return (
    <Tag
      className={`border border-edge bg-white ${radius === "lg" ? "rounded-card" : "rounded-dialog"} ${
        hero ? "shadow-hero" : "shadow-card"
      } ${padding} ${className}`}
      {...props}
    >
      {children}
    </Tag>
  );
}
