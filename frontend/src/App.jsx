import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import AppShell from "./components/layout/AppShell";
import { ToastProvider } from "./components/ui";
import LoginPage from "./features/auth/LoginPage";
import SignupPage from "./features/auth/SignupPage";
import LandingPage from "./features/landing/LandingPage";
import { AppPlaceholder, PublicPlaceholder } from "./pages/PlaceholderPage";
import { getToken } from "./services/session";

function ProtectedRoute({ children }) {
  const location = useLocation();

  if (!getToken()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return children;
}

// Signed-in pages not built yet. Routes follow design/BUILD-PLAN.md.
const APP_PAGES = [
  ["/home", "Today"],
  ["/journeys", "Journeys"],
  ["/journeys/new", "Create a journey"],
  ["/vision", "Vision boards"],
  ["/community", "Community"],
  ["/companion", "Becoming AI"],
  ["/messages", "Messages"],
  ["/notifications", "Notifications"],
  ["/profile", "Your profile"],
  ["/search", "Search"],
];

const PUBLIC_PAGES = [
  ["/forgot-password", "Reset your password"],
  ["/organisations", "Becoming for organisations"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/guidelines", "Community guidelines"],
];

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/login" element={<LoginPage />} />
          {PUBLIC_PAGES.map(([path, title]) => (
            <Route key={path} path={path} element={<PublicPlaceholder title={title} />} />
          ))}

          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            {APP_PAGES.map(([path, title]) => (
              <Route key={path} path={path} element={<AppPlaceholder title={title} />} />
            ))}
          </Route>

          <Route path="/dashboard" element={<Navigate to="/home" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}
