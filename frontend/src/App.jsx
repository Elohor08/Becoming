import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import AppShell from "./components/layout/AppShell";
import { ToastProvider } from "./components/ui";
import { AccountProvider } from "./features/auth/AccountContext";
import AccountGate from "./features/auth/AccountGate";
import ForgotPasswordPage from "./features/auth/ForgotPasswordPage";
import LoginPage from "./features/auth/LoginPage";
import ResetPasswordPage from "./features/auth/ResetPasswordPage";
import SignupPage from "./features/auth/SignupPage";
import VerifyEmailPage from "./features/auth/VerifyEmailPage";
import LandingPage from "./features/landing/LandingPage";
import OnboardingPage from "./features/onboarding/OnboardingPage";
import OrganisationsPage from "./features/organisations/OrganisationsPage";
import GoalDetailsPage from "./features/goals/GoalDetailsPage";
import JourneyDetailsPage from "./features/journeys/JourneyDetailsPage";
import JourneyFormPage from "./features/journeys/JourneyFormPage";
import JourneysPage from "./features/journeys/JourneysPage";
import TodayPage from "./features/today/TodayPage";
import HabitDetailsPage from "./features/habits/HabitDetailsPage";
import HabitsPage from "./features/habits/HabitsPage";
import JournalEntryPage from "./features/journal/JournalEntryPage";
import JournalPage from "./features/journal/JournalPage";
import TasksPage from "./features/tasks/TasksPage";
import ProfilePage from "./pages/ProfilePage";
import { AppPlaceholder, PublicPlaceholder } from "./pages/PlaceholderPage";

// Signed-in pages not built yet. Routes follow design/BUILD-PLAN.md.
const APP_PAGES = [
  ["/vision", "Vision boards"],
  ["/community", "Community"],
  ["/companion", "Becoming AI"],
  ["/messages", "Messages"],
  ["/notifications", "Notifications"],
  ["/search", "Search"],
];

const PUBLIC_PAGES = [
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/guidelines", "Community guidelines"],
];

export default function App() {
  return (
    <BrowserRouter>
      <AccountProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/organisations" element={<OrganisationsPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            {PUBLIC_PAGES.map(([path, title]) => (
              <Route key={path} path={path} element={<PublicPlaceholder title={title} />} />
            ))}

            <Route
              path="/onboarding"
              element={
                <AccountGate require="verified">
                  <OnboardingPage />
                </AccountGate>
              }
            />

            <Route
              element={
                <AccountGate require="onboarded">
                  <AppShell />
                </AccountGate>
              }
            >
              <Route path="/home" element={<TodayPage />} />
              <Route path="/journeys" element={<JourneysPage />} />
              <Route path="/journeys/new" element={<JourneyFormPage />} />
              <Route path="/journeys/:id" element={<JourneyDetailsPage />} />
              <Route path="/journeys/:id/edit" element={<JourneyFormPage key="edit" />} />
              <Route path="/goals/:id" element={<GoalDetailsPage />} />
              <Route path="/habits" element={<HabitsPage />} />
              <Route path="/habits/:id" element={<HabitDetailsPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/journal" element={<JournalPage />} />
              <Route path="/journal/:id" element={<JournalEntryPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              {APP_PAGES.map(([path, title]) => (
                <Route key={path} path={path} element={<AppPlaceholder title={title} />} />
              ))}
            </Route>

            <Route path="/dashboard" element={<Navigate to="/home" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AccountProvider>
    </BrowserRouter>
  );
}
