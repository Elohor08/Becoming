import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import AppShell from "./components/layout/AppShell";
import { ToastProvider } from "./components/ui";
import OfflineBanner from "./components/layout/OfflineBanner";
import { AccountProvider } from "./features/auth/AccountContext";
import AccountGate from "./features/auth/AccountGate";
import ForgotPasswordPage from "./features/auth/ForgotPasswordPage";
import LoginPage from "./features/auth/LoginPage";
import ResetPasswordPage from "./features/auth/ResetPasswordPage";
import SignupPage from "./features/auth/SignupPage";
import VerifyEmailPage from "./features/auth/VerifyEmailPage";
import ConfirmEmailChangePage from "./features/auth/ConfirmEmailChangePage";
import LandingPage from "./features/landing/LandingPage";
import OnboardingPage from "./features/onboarding/OnboardingPage";
import OrganisationsPage from "./features/organisations/OrganisationsPage";
import GoalDetailsPage from "./features/goals/GoalDetailsPage";
import JourneyDetailsPage from "./features/journeys/JourneyDetailsPage";
import JourneyFormPage from "./features/journeys/JourneyFormPage";
import JourneysPage from "./features/journeys/JourneysPage";
import YearPlanPage from "./features/plan/YearPlanPage";
import PlanSetupPage from "./features/plan/PlanSetupPage";
import PlanCheckinPage from "./features/plan/PlanCheckinPage";
import QuarterEndPage from "./features/plan/QuarterEndPage";
import MilestonePublicPage from "./features/share/MilestonePublicPage";
import TodayPage from "./features/today/TodayPage";
import HabitDetailsPage from "./features/habits/HabitDetailsPage";
import HabitsPage from "./features/habits/HabitsPage";
import JournalEntryPage from "./features/journal/JournalEntryPage";
import JournalPage from "./features/journal/JournalPage";
import TasksPage from "./features/tasks/TasksPage";
import EditProfilePage from "./features/profile/EditProfilePage";
import MePage from "./features/profile/MePage";
import PublicProfilePage from "./features/profile/PublicProfilePage";
import MyBecomingPage from "./features/identities/MyBecomingPage";
import TimelinePage from "./features/timeline/TimelinePage";
import SettingsPage from "./features/settings/SettingsPage";
import NotificationPrefsPage from "./features/settings/NotificationPrefsPage";
import UnsubscribePage from "./features/settings/UnsubscribePage";
import ThirtyDaysPage from "./features/thirty/ThirtyDaysPage";
import ShowingUpPage from "./features/showing/ShowingUpPage";
import AdminLayout, { AdminMore } from "./features/admin/AdminLayout";
import AdminOverview from "./features/admin/AdminOverview";
import AdminMembers from "./features/admin/AdminMembers";
import AdminMember from "./features/admin/AdminMember";
import AdminAudit from "./features/admin/AdminAudit";
import AdminCommunities from "./features/admin/AdminCommunities";
import AdminRoles from "./features/admin/AdminRoles";
import AdminAppoint from "./features/admin/AdminAppoint";
import AdminReports from "./features/admin/AdminReports";
import AdminEngagement from "./features/admin/AdminEngagement";
import AdminCampaign from "./features/admin/AdminCampaign";
import AdminCampaignResults from "./features/admin/AdminCampaignResults";
import AdminComms from "./features/admin/AdminComms";
import AdminAutomations from "./features/admin/AdminAutomations";
import AdminAutomationEdit from "./features/admin/AdminAutomationEdit";
import AdminAnalytics from "./features/admin/AdminAnalytics";
import AdminInsights from "./features/admin/AdminInsights";
import RoleInvitePage from "./features/roles/RoleInvite";
import VisionBoardsPage from "./features/vision/VisionBoardsPage";
import VisionEditorPage from "./features/vision/VisionEditorPage";
import VisionReviewPage from "./features/vision/VisionReviewPage";
import CommunityLayout from "./features/community/CommunityLayout";
import ExplorePage from "./features/community/ExplorePage";
import FeedPage from "./features/community/FeedPage";
import SavedPage from "./features/community/SavedPage";
import DiscussionsPage from "./features/community/DiscussionsPage";
import DiscussionPage from "./features/community/DiscussionPage";
import CirclesPage from "./features/community/circles/CirclesPage";
import CircleDetailsPage from "./features/community/circles/CircleDetailsPage";
import CircleFormPage from "./features/community/circles/CircleFormPage";
import ConnectionsPage from "./features/community/connections/ConnectionsPage";
import PartnerPage from "./features/community/connections/PartnerPage";
import ChallengesPage from "./features/community/challenges/ChallengesPage";
import ChallengeDetailsPage from "./features/community/challenges/ChallengeDetailsPage";
import ChallengeFormPage from "./features/community/challenges/ChallengeFormPage";
import ManageLayout from "./features/community/manage/ManageLayout";
import MembersPage from "./features/community/manage/MembersPage";
import RequestsPage from "./features/community/manage/RequestsPage";
import ModerationPage from "./features/community/manage/ModerationPage";
import ManageHome from "./features/community/manage/OverviewPage";
import ManageAnalyticsPage from "./features/community/manage/AnalyticsPage";
import ManageLogPage from "./features/community/manage/LogPage";
import ManageActivitiesPage from "./features/community/manage/ActivitiesPage";
import NotificationsPage from "./features/notifications/NotificationsPage";
import MessagesPage from "./features/messages/MessagesPage";
import AILayout from "./features/ai/AILayout";
import CompanionHome from "./features/ai/CompanionHome";
import ConversationPage from "./features/ai/ConversationPage";
import AISettingsPage from "./features/ai/AISettingsPage";
import MemoryPage from "./features/ai/MemoryPage";
import InsightsPage from "./features/ai/InsightsPage";
import { HistoryPage as AIHistoryPage, SavedPage as AISavedPage } from "./features/ai/ListPages";
import { AppPlaceholder, PublicPlaceholder } from "./pages/PlaceholderPage";

// Signed-in pages not built yet. Routes follow design/BUILD-PLAN.md.
const APP_PAGES = [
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
          <OfflineBanner />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/organisations" element={<OrganisationsPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/confirm-email-change" element={<ConfirmEmailChangePage />} />
            <Route path="/unsubscribe" element={<UnsubscribePage />} />
            <Route path="/m/:slug" element={<MilestonePublicPage />} />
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

            {/* The admin tools: their own layout, role check and emailed code. */}
            <Route
              path="/admin"
              element={
                <AccountGate require="verified">
                  <AdminLayout />
                </AccountGate>
              }
            >
              <Route index element={<AdminOverview />} />
              <Route path="members" element={<AdminMembers />} />
              <Route path="members/:id" element={<AdminMember />} />
              <Route path="communities" element={<AdminCommunities />} />
              <Route path="roles" element={<AdminRoles />} />
              <Route path="roles/appoint" element={<AdminAppoint />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="engagement" element={<AdminEngagement />} />
              <Route path="engagement/campaigns/new" element={<AdminCampaign />} />
              <Route path="engagement/campaigns/:id" element={<AdminCampaignResults />} />
              <Route path="engagement/campaigns/:id/edit" element={<AdminCampaign />} />
              <Route path="comms" element={<AdminComms />} />
              <Route path="automations" element={<AdminAutomations />} />
              <Route path="automations/new" element={<AdminAutomationEdit />} />
              <Route path="automations/:key" element={<AdminAutomationEdit />} />
              <Route path="analytics" element={<AdminAnalytics />} />
              <Route path="insights" element={<AdminInsights />} />
              <Route path="audit" element={<AdminAudit />} />
              <Route path="more" element={<AdminMore />} />
            </Route>

            {/* The board editor is full screen, with its own top bar. */}
            <Route
              path="/vision/:id"
              element={
                <AccountGate require="onboarded">
                  <VisionEditorPage />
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
              <Route path="/plan" element={<YearPlanPage />} />
              <Route path="/plan/setup" element={<PlanSetupPage />} />
              <Route path="/plan/checkin" element={<PlanCheckinPage />} />
              <Route path="/plan/quarter" element={<QuarterEndPage />} />
              <Route path="/journeys/new" element={<JourneyFormPage />} />
              <Route path="/journeys/:id" element={<JourneyDetailsPage />} />
              <Route path="/journeys/:id/edit" element={<JourneyFormPage key="edit" />} />
              <Route path="/goals/:id" element={<GoalDetailsPage />} />
              <Route path="/habits" element={<HabitsPage />} />
              <Route path="/habits/:id" element={<HabitDetailsPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/journal" element={<JournalPage />} />
              <Route path="/journal/:id" element={<JournalEntryPage />} />
              <Route path="/profile" element={<MePage />} />
              <Route path="/profile/edit" element={<EditProfilePage />} />
              <Route path="/u/:username" element={<PublicProfilePage />} />
              <Route path="/my-becoming" element={<MyBecomingPage />} />
              <Route path="/thirty-days" element={<ThirtyDaysPage />} />
              <Route path="/showing-up" element={<ShowingUpPage />} />
              <Route path="/timeline" element={<TimelinePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/notifications" element={<NotificationPrefsPage />} />
              <Route path="/vision" element={<VisionBoardsPage />} />
              <Route path="/vision/:id/review" element={<VisionReviewPage />} />
              <Route path="/community" element={<CommunityLayout />}>
                <Route index element={<FeedPage />} />
                <Route path="explore" element={<ExplorePage />} />
                <Route path="saved" element={<SavedPage />} />
                <Route path="circles" element={<CirclesPage />} />
                <Route path="discussions" element={<DiscussionsPage />} />
                <Route path="connections" element={<ConnectionsPage />} />
                <Route path="challenges" element={<ChallengesPage />} />
              </Route>
              <Route path="/community/circles/new" element={<CircleFormPage />} />
              <Route path="/community/circles/:id" element={<CircleDetailsPage />} />
              <Route path="/community/circles/:id/edit" element={<CircleFormPage />} />
              <Route path="/community/circles/:id/manage" element={<ManageLayout />}>
                <Route index element={<ManageHome />} />
                <Route path="members" element={<MembersPage />} />
                <Route path="requests" element={<RequestsPage />} />
                <Route path="moderation" element={<ModerationPage />} />
                <Route path="activities" element={<ManageActivitiesPage />} />
                <Route path="analytics" element={<ManageAnalyticsPage />} />
                <Route path="log" element={<ManageLogPage />} />
              </Route>
              <Route path="/community/posts/:id" element={<DiscussionPage />} />
              <Route path="/community/connections/partners/:id" element={<PartnerPage />} />
              <Route path="/community/challenges/new" element={<ChallengeFormPage />} />
              <Route path="/community/challenges/:id" element={<ChallengeDetailsPage />} />
              <Route path="/companion" element={<AILayout />}>
                <Route index element={<CompanionHome />} />
                <Route path="c/:id" element={<ConversationPage />} />
                <Route path="history" element={<AIHistoryPage />} />
                <Route path="saved" element={<AISavedPage />} />
                <Route path="settings" element={<AISettingsPage />} />
                <Route path="memory" element={<MemoryPage />} />
                <Route path="insights" element={<InsightsPage />} />
              </Route>
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/invitations/:id" element={<RoleInvitePage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/messages/:id" element={<MessagesPage />} />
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
