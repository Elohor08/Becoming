import { Navigate, useLocation } from "react-router-dom";
import { SunMark } from "../../components/brand/SunLogo";
import { getToken } from "../../services/session";
import { homeFor, useAccount } from "./AccountContext";
import SuspendedNotice from "./SuspendedNotice";

function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-screen items-center justify-center bg-cream">
      <SunMark size={40} className="animate-pulse" />
    </div>
  );
}

/**
 * Lets someone in only when their account is ready for this page.
 * require="verified": signed in with a verified email (onboarding).
 * require="onboarded": verified and finished onboarding (the app itself).
 * The backend enforces verification too; this just sends people to the right screen.
 */
export default function AccountGate({ require = "onboarded", children }) {
  const { user } = useAccount();
  const location = useLocation();

  if (!getToken() || user === null) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user === undefined) return <Loading />;
  if (!user.email_verified) return <Navigate to="/verify-email" replace />;
  if (user.suspended) return <SuspendedNotice suspension={user.suspended} />;
  if (require === "onboarded" && !user.onboarded) return <Navigate to="/onboarding" replace />;
  if (require === "verified" && user.onboarded && location.pathname === "/onboarding") {
    return <Navigate to={homeFor(user)} replace />;
  }
  return children;
}
