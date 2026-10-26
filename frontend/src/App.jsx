import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import LandingPage from "./features/landing/LandingPage";
import SignupPage from "./features/auth/SignupPage";
import LoginPage from "./features/auth/LoginPage";

function DashboardPlaceholder() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf9f7] px-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold text-[#211c18]">
          Welcome to Becoming
        </h1>
        <p className="mt-2 text-sm text-[#857b72]">
          Your dashboard will be built next.
        </p>
      </div>
    </main>
  );
}

function ProtectedRoute({ children }) {
  const token = localStorage.getItem("becoming_token");

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPlaceholder />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}