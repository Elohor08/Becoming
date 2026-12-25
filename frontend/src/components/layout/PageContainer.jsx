/** Centres page content at the 1240px app width with the standard gutters. */
export default function PageContainer({ as: Tag = "div", className = "", children }) {
  return <Tag className={`mx-auto w-full max-w-content px-[18px] py-6 md:px-6 md:py-8 ${className}`}>{children}</Tag>;
}
