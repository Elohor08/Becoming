import { Link } from "react-router-dom";
import SunLogo from "../components/brand/SunLogo";
import PageContainer from "../components/layout/PageContainer";
import { Button, EmptyState } from "../components/ui";

/** Stand-in for a signed-in page that hasn't been built yet. */
export function AppPlaceholder({ title }) {
  return (
    <PageContainer>
      <h1 className="m-0 text-[28px] font-extrabold text-navy md:text-[32px]">{title}</h1>
      <EmptyState title="This part of the path is still being drawn." className="mt-6 rounded-card bg-white shadow-card">
        {title} is coming in a later step. Everything else you've saved is safe.
      </EmptyState>
    </PageContainer>
  );
}

/** Stand-in for a public page (forgot password, organisations, legal pages). */
export function PublicPlaceholder({ title }) {
  return (
    <div className="flex min-h-screen flex-col bg-white px-5 py-4 md:px-8 md:py-6">
      <SunLogo to="/" markSize={34} gap="gap-2.5" />
      <div className="flex flex-1 items-center justify-center py-12">
        <EmptyState
          title={title}
          action={
            <Button to="/" variant="primary" size="form">
              Back to the home page
            </Button>
          }
        >
          This page is coming soon. <Link to="/login" className="font-semibold text-coral">Log in</Link> or{" "}
          <Link to="/signup" className="font-semibold text-coral">create an account</Link> in the meantime.
        </EmptyState>
      </div>
    </div>
  );
}
