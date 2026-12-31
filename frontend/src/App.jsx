import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import AppShell from "./components/layout/AppShell";
import { ToastProvider } from "./components/ui";
import OfflineBanner from "./components/layout/OfflineBanner";
import { AccountProvider } from "./features/auth/AccountContext";
import AccountGate from "./features/auth/AccountGate";
import { lazyPage, PageLoading } from "./lib/lazyPage";
import { getToken } from "./services/session";

// Every page below downloads the first time it's opened (lib/lazyPage).
const ForgotPasswordPage = lazyPage(() => import("./features/auth/ForgotPasswordPage"));
const LoginPage = lazyPage(() => import("./features/auth/LoginPage"));
const ResetPasswordPage = lazyPage(() => import("./features/auth/ResetPasswordPage"));
const SignupPage = lazyPage(() => import("./features/auth/SignupPage"));
const VerifyEmailPage = lazyPage(() => import("./features/auth/VerifyEmailPage"));
const ConfirmEmailChangePage = lazyPage(() => import("./features/auth/ConfirmEmailChangePage"));
const LandingPage = lazyPage(() => import("./features/landing/LandingPage"));
const OnboardingPage = lazyPage(() => import("./features/onboarding/OnboardingPage"));
const OrganisationsPage = lazyPage(() => import("./features/organisations/OrganisationsPage"));
const GoalDetailsPage = lazyPage(() => import("./features/goals/GoalDetailsPage"));
const JourneyDetailsPage = lazyPage(() => import("./features/journeys/JourneyDetailsPage"));
const JourneyFormPage = lazyPage(() => import("./features/journeys/JourneyFormPage"));
const JourneysPage = lazyPage(() => import("./features/journeys/JourneysPage"));
const YearPlanPage = lazyPage(() => import("./features/plan/YearPlanPage"));
const PlanSetupPage = lazyPage(() => import("./features/plan/PlanSetupPage"));
const PlanCheckinPage = lazyPage(() => import("./features/plan/PlanCheckinPage"));
const PlanWeekPage = lazyPage(() => import("./features/plan/PlanWeekPage"));
const QuarterEndPage = lazyPage(() => import("./features/plan/QuarterEndPage"));
const MilestonePublicPage = lazyPage(() => import("./features/share/MilestonePublicPage"));
const TodayPage = lazyPage(() => import("./features/today/TodayPage"));
const HabitDetailsPage = lazyPage(() => import("./features/habits/HabitDetailsPage"));
const HabitsPage = lazyPage(() => import("./features/habits/HabitsPage"));
const JournalEntryPage = lazyPage(() => import("./features/journal/JournalEntryPage"));
const JournalPage = lazyPage(() => import("./features/journal/JournalPage"));
const TasksPage = lazyPage(() => import("./features/tasks/TasksPage"));
const EditProfilePage = lazyPage(() => import("./features/profile/EditProfilePage"));
const MePage = lazyPage(() => import("./features/profile/MePage"));
const PublicProfilePage = lazyPage(() => import("./features/profile/PublicProfilePage"));
const MyBecomingPage = lazyPage(() => import("./features/identities/MyBecomingPage"));
const TimelinePage = lazyPage(() => import("./features/timeline/TimelinePage"));
const SettingsPage = lazyPage(() => import("./features/settings/SettingsPage"));
const NotificationPrefsPage = lazyPage(() => import("./features/settings/NotificationPrefsPage"));
const ReportPage = lazyPage(() => import("./features/settings/ReportPage"));
const GuidePage = lazyPage(() => import("./features/guide/GuidePage"));
const UnsubscribePage = lazyPage(() => import("./features/settings/UnsubscribePage"));
const ThirtyDaysPage = lazyPage(() => import("./features/thirty/ThirtyDaysPage"));
const ShowingUpPage = lazyPage(() => import("./features/showing/ShowingUpPage"));
const AdminLayout = lazyPage(() => import("./features/admin/AdminLayout"));
const AdminMore = lazyPage(() => import("./features/admin/AdminLayout"), "AdminMore");
const AdminOverview = lazyPage(() => import("./features/admin/AdminOverview"));
const AdminMembers = lazyPage(() => import("./features/admin/AdminMembers"));
const AdminMember = lazyPage(() => import("./features/admin/AdminMember"));
const AdminAudit = lazyPage(() => import("./features/admin/AdminAudit"));
const AdminCommunities = lazyPage(() => import("./features/admin/AdminCommunities"));
const AdminRoles = lazyPage(() => import("./features/admin/AdminRoles"));
const AdminAppoint = lazyPage(() => import("./features/admin/AdminAppoint"));
const AdminReports = lazyPage(() => import("./features/admin/AdminReports"));
const AdminEngagement = lazyPage(() => import("./features/admin/AdminEngagement"));
const AdminCampaign = lazyPage(() => import("./features/admin/AdminCampaign"));
const AdminCampaignResults = lazyPage(() => import("./features/admin/AdminCampaignResults"));
const AdminComms = lazyPage(() => import("./features/admin/AdminComms"));
const AdminAutomations = lazyPage(() => import("./features/admin/AdminAutomations"));
const AdminAutomationEdit = lazyPage(() => import("./features/admin/AdminAutomationEdit"));
const AdminAnalytics = lazyPage(() => import("./features/admin/AdminAnalytics"));
const AdminInsights = lazyPage(() => import("./features/admin/AdminInsights"));
const RoleInvitePage = lazyPage(() => import("./features/roles/RoleInvite"));
const VisionBoardsPage = lazyPage(() => import("./features/vision/VisionBoardsPage"));
const VisionEditorPage = lazyPage(() => import("./features/vision/VisionEditorPage"));
const VisionReviewPage = lazyPage(() => import("./features/vision/VisionReviewPage"));
const CommunityLayout = lazyPage(() => import("./features/community/CommunityLayout"));
const ExplorePage = lazyPage(() => import("./features/community/ExplorePage"));
const FeedPage = lazyPage(() => import("./features/community/FeedPage"));
const SavedPage = lazyPage(() => import("./features/community/SavedPage"));
const DiscussionsPage = lazyPage(() => import("./features/community/DiscussionsPage"));
const DiscussionPage = lazyPage(() => import("./features/community/DiscussionPage"));
const CirclesPage = lazyPage(() => import("./features/community/circles/CirclesPage"));
const CircleDetailsPage = lazyPage(() => import("./features/community/circles/CircleDetailsPage"));
const CircleFormPage = lazyPage(() => import("./features/community/circles/CircleFormPage"));
const ConnectionsPage = lazyPage(() => import("./features/community/connections/ConnectionsPage"));
const PartnerPage = lazyPage(() => import("./features/community/connections/PartnerPage"));
const ChallengesPage = lazyPage(() => import("./features/community/challenges/ChallengesPage"));
const ChallengeDetailsPage = lazyPage(() => import("./features/community/challenges/ChallengeDetailsPage"));
const ChallengeFormPage = lazyPage(() => import("./features/community/challenges/ChallengeFormPage"));
const ManageLayout = lazyPage(() => import("./features/community/manage/ManageLayout"));
const MembersPage = lazyPage(() => import("./features/community/manage/MembersPage"));
const RequestsPage = lazyPage(() => import("./features/community/manage/RequestsPage"));
const ModerationPage = lazyPage(() => import("./features/community/manage/ModerationPage"));
const ManageHome = lazyPage(() => import("./features/community/manage/OverviewPage"));
const ManageAnalyticsPage = lazyPage(() => import("./features/community/manage/AnalyticsPage"));
const ManageLogPage = lazyPage(() => import("./features/community/manage/LogPage"));
const ManageActivitiesPage = lazyPage(() => import("./features/community/manage/ActivitiesPage"));
const NotificationsPage = lazyPage(() => import("./features/notifications/NotificationsPage"));
const MessagesPage = lazyPage(() => import("./features/messages/MessagesPage"));
const AILayout = lazyPage(() => import("./features/ai/AILayout"));
const CompanionHome = lazyPage(() => import("./features/ai/CompanionHome"));
const ConversationPage = lazyPage(() => import("./features/ai/ConversationPage"));
const AISettingsPage = lazyPage(() => import("./features/ai/AISettingsPage"));
const MemoryPage = lazyPage(() => import("./features/ai/MemoryPage"));
const InsightsPage = lazyPage(() => import("./features/ai/InsightsPage"));
const AIHistoryPage = lazyPage(() => import("./features/ai/ListPages"), "HistoryPage");
const AISavedPage = lazyPage(() => import("./features/ai/ListPages"), "SavedPage");
const SearchPage = lazyPage(() => import("./features/search/SearchPage"));
const LegalPage = lazyPage(() => import("./features/legal/LegalPage"));
const InvitePage = lazyPage(() => import("./features/invites/InvitePage"));


// Signed in: start fetching Today straight away, while the account loads.
if (getToken()) TodayPage.preload();


export default function App() {
  return (
    <BrowserRouter>
      <AccountProvider>
        <ToastProvider>
          <OfflineBanner />
          <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/organisations" element={<OrganisationsPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/join/:username" element={<InvitePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/confirm-email-change" element={<ConfirmEmailChangePage />} />
            <Route path="/unsubscribe" element={<UnsubscribePage />} />
            <Route path="/m/:slug" element={<MilestonePublicPage />} />
            <Route path="/privacy" element={<LegalPage page="privacy" />} />
            <Route path="/terms" element={<LegalPage page="terms" />} />
            <Route path="/guidelines" element={<LegalPage page="guidelines" />} />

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
              <Route path="/plan/week" element={<PlanWeekPage />} />
              <Route path="/search" element={<SearchPage />} />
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
              <Route path="/settings/report" element={<ReportPage />} />
              <Route path="/guide" element={<GuidePage />} />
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
            </Route>

            <Route path="/dashboard" element={<Navigate to="/home" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </ToastProvider>
      </AccountProvider>
    </BrowserRouter>
  );
}
