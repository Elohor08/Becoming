# Suggested build plan

This follows the PRD's phases. Build the shared layout and components first, then one area at a time.

## Step 0: Foundations

- Tailwind theme with the tokens from `DESIGN-SYSTEM.md`; Bricolage Grotesque (headings) and Figtree (text) fonts; the sun logo and the landscape scene component.
- Shared components: Button, Pill, Card, Avatar, Input, Select, Textarea, Checkbox, Switch, Tabs, SegmentedControl, ProgressSegments, ProgressBar, HabitDayGrid, Dialog / BottomSheet, Toast, EmptyState, Skeleton.
- App shell: desktop top navigation, phone bottom navigation, responsive page container.

## Phase 1: Core personal development (MVP)

| Route | Desktop design | Phone design |
|---|---|---|
| `/` | `Landing.html` | `LandingM.html` |
| `/organisations` | `ForOrganisations.html` | `ForOrganisationsM.html` |
| `/signup`, `/login`, `/forgot-password` | `SignUp.html`, `Login.html`, `ForgotPassword.html` | `SignUpM.html`, `LoginM.html`, `ForgotPasswordM.html` |
| `/onboarding` | `OnboardingFlow.html`, `Onboarding.html` | `OnboardingFlowM.html`, `OnboardingM.html` |
| `/home` | `Main.html` | `Mobile.html` |
| `/my-becoming` | `MyBecoming.html` | `MyBecomingM.html` |
| `/vision` | `VisionBoards.html`, `CreateBoard.html` | `VisionBoardsM.html`, `CreateBoardM.html` |
| `/vision/:id` | `VisionEditor.html`, `VisionAI.html`, `VisionReview.html` | `VisionEditorM.html`, `VisionAIM.html`, `VisionUploadM.html`, `VisionReviewM.html` |
| `/journeys` | `JourneysList.html` | `JourneysListM.html` |
| `/journeys/new` | `CreateJourney.html` | `CreateJourneyM.html` |
| `/journeys/:id` | `JourneyDetails.html` | `JourneyDetailsM.html` |
| `/goals/:id` | `GoalDetails.html`, `CreateGoal.html`, `MilestoneDialog.html` | `GoalDetailsM.html`, `CreateGoalM.html`, `MilestoneDialogM.html` |
| `/habits` | `HabitsOverview.html`, `CreateHabit.html` | `HabitsOverviewM.html`, `CreateHabitM.html` |
| `/habits/:id` | `HabitDetails.html` | `HabitDetailsM.html` |
| `/tasks` | `Tasks.html`, `CreateTask.html` | `TasksM.html`, `CreateTaskM.html` |
| `/journal`, `/journal/:id` | `JournalList.html`, `JournalEntry.html` | `JournalListM.html`, `JournalEntryM.html` |
| `/timeline` | `Timeline.html`, `TimelineDetail.html` | `TimelineM.html`, `TimelineDetailM.html` |
| `/u/:username`, `/profile/edit` | `Profile.html`, `EditProfile.html`, `ChangePhoto.html` | `ProfileM.html`, `EditProfileM.html`, `ChangePhotoM.html` |
| `/settings` | `Settings.html` | `SettingsM.html` |

Also build every state in `SystemStates.html` (empty, loading, error, success, confirm).

## Phase 2: Community

Feed, Explore, Growth Circles (directory, details, create), discussions and posts, member profiles with Message, notifications, moderation and member management:
`CommunityFeed`, `Explore`, `CirclesDirectory`, `CircleDetails`, `CreateCircle`, `DiscussionDetails`, `CreatePost`, `ProfileChat*`, `Notifications`, `Moderation`, `CircleMembers`, `CircleJoinRoles`, `MemberActionDialog`.

## Phase 3: Collective growth and messaging

Challenges, accountability partners and private messages:
`ChallengesList`, `ChallengeDetails`, `Connections`, `AccountabilityPartner`, `Messages`, `MessagesManage`, `MessagesSelect`, `NewMessage`, `MessageThreadM`.

## Phase 4: Becoming AI

Everything in `screens/09-becoming-ai/`, plus the AI entry points already drawn into existing screens (dashboard suggestion card, "With Becoming AI" on Create journey, "Ask Becoming AI" on journeys and goals, "Suggest habits", "Reflect with Becoming AI" in the journal, "Summarise my month" on the timeline).
The AI calls go through FastAPI; the model never gets direct database access. Every AI action that creates or edits data needs the user's confirmation.

## Phase 5: Engagement and retention (members)

`screens/11-engagement-for-members/`
- **30 Days of Becoming** (`ThirtyDays`, `ThirtyDaysJoin`, `ThirtyDaysDone`): an optional programme offered once after onboarding (it doesn't replace onboarding). Pace options (Steady, Gentle, My own pace), pause, daily reminder, progress over 30 days, a completion screen. Model it as a reusable programme with cohorts (e.g. "December cohort") so it can run every month.
- **Reminders and notifications** (`NotificationPrefs`): extends the existing Settings → Notifications. Per category: frequency, in-app/email/push. Quiet hours, pause, daily summary, one-click unsubscribe from non-essential email, and a plain explanation of how activity data is used. Linked from Settings and from the Notifications page.
- **Engagement moments** (`WelcomeBack`, `EngagementMessages`): returning-member welcome, and examples of achievement, check-in, circle, workshop and monthly-review notifications in the existing Notifications list (same read/unread states).
- Entry point: the "30 Days of Becoming · Day 9" card on the Today dashboard (`Main.html`, `Mobile.html`).

Backend:
- Record activity events (account created, onboarding completed, vision board/journey/goal created, habit completed, milestone completed, circle post or check-in, workshop registration, challenge check-in, return visit). Store metadata only (type, user, time, object id), never private content.
- Compute each member's engagement state from those events with configurable rules (see `AdminAutomations.html`, "Engagement state rules"): Newly registered, Onboarding incomplete, Active, Consistently active, Needs engagement, Inactive, Returning.
- A scheduler runs the automations. Before every send it checks: the member's preferences, consent for that channel, quiet hours in their time zone, the platform-wide cap (max 2 engagement messages per week), and "stop when they come back".

## Phase 6: Super admin console

`screens/12-super-admin/`: a separate, private area (e.g. `/admin`) with its own sidebar layout.
Overview, Members and member activity, Communities (create, edit, suspend, archive, appoint), Engagement and follow-up, campaign builder and results, Automations and state rules, Communication centre (individual messages, announcements, templates, scheduling, history, segments), Analytics (active members, registrations, feature adoption, onboarding drop-off, retention cohorts), AI insights (aggregate only), Reports and escalations, Roles and permissions, Audit log.
The key flow to get right first: Engagement and follow-up → select "Gone quiet" → Create follow-up campaign → schedule → Campaign results.

## Phase 7: Community admins and moderators

`screens/13-community-admin-and-moderators/`, together with the existing `CircleMembers`, `CircleJoinRoles`, `Moderation` and `MemberActionDialog` (their tabs now include Overview, Activities and events, Analytics and Activity log).
Community admins manage their communities inside the normal app ("Manage community" on `CircleDetails`), with a switcher between the communities they're assigned. Moderators get `ModeratorHome`. `RoleExperiences.html` shows what each role sees and the access-denied, role-ended and community-suspended states. `AdminAppoint` → `AdminRoleInvite` is the appointment flow: the role starts only when the person accepts.

## Roles, permissions and privacy (applies to Phases 5–7)

- Roles: `super_admin`, `analyst` (read-only analytics and AI insights), `community_admin` (scoped to a list of community ids), `moderator` (scoped, with permissions set by the community admin). Default permissions are in `AdminRoles.html`; per-community overrides are set when appointing.
- Enforce every permission in FastAPI on every endpoint (a dependency that checks role + community scope). Hiding buttons in React is never the only protection. Requests for another community return 403 and show the "You don't have access" state.
- Admin roles require two-step sign-in. Revoking a role takes effect immediately.
- Write an append-only audit log entry for: role granted/changed/revoked, member warned/suspended/restored/removed, content hidden/removed, report resolved/escalated, community settings changed, community suspended/archived. Fields: action, actor, actor role, target (user/community/content), time, reason. Super admins see all; community admins see their communities only.
- Admin views use activity metadata only. No admin role can read journals, private vision boards, private journeys or private conversations. AI insights use aggregates over groups of at least 20 members and never act on a member automatically.
- Workshops: the brief tracks workshop registrations, but the app has no workshop feature designed yet. The designs show workshops as events (see `CommActivities`) and as metrics. Treat a workshop as an event type until a dedicated feature is designed.

## Phase 8: Year plan ("implementation board")

`screens/14-year-plan-and-install/`: `PlanFocus` → `PlanQuarters` → `PlanWeekly` (setup, about 20 minutes), `YearPlan` (the plan page), `PlanCheckin` (monthly check-in), `PlanQuarterEnd` (end of quarter). Entry points: the "Plan your 2027" card on Today and "My 2027 plan" on Journeys.
- It reuses existing data: vision board items, journeys, milestones, habits, tasks, weekly reflection and the monthly review. New data is only `year_plans` (user, year, focus journey ids, "later this year" ids) and `plan_checkins` (month, answers, adjustments chosen). Milestones get a `quarter` field.
- Encourage 2–3 focus journeys; a 4th shows a gentle note but is allowed.
- Becoming AI may suggest which quarter each milestone goes in (dashed suggestion style). Nothing is saved until the user confirms.
- Weekly actions are normal habits, so "This week" on the plan page reads the habit tracker. Nothing is logged twice.
- Check-ins are private and go into the timeline as a private entry. The AI summary uses habit ticks and milestones, and the journal only if the user allows it in AI settings.

## Make it a PWA (installable web app)

Becoming is used daily, so build it as a Progressive Web App from the start (vite-plugin-pwa):
- Web app manifest: name "Becoming", short name "Becoming", theme colour #14213D, background #FFF7EE, standalone display, icons from the sun logo (192, 512 and maskable).
- Service worker: cache the app shell and today's data so Today and habit ticking open fast and work on a weak connection; queue ticks made offline and sync them when back online.
- Install prompts: `InstallPromptM` (Android/Chrome: use the `beforeinstallprompt` event), `InstallPromptIOSM` (iPhone: show the Share → Add to Home Screen steps, because iPhone only allows web push after the app is added to the home screen), `InstallPrompt` (desktop banner). Show them only after a meaningful moment (first habit ticked), never on the first visit, and not again for 30 days after "Not now".
- Web push with VAPID keys for reminders (see BACKEND.md). Ask for notification permission in context (when someone sets a reminder), not on page load.

## Consistency: showing up, badges and partner nudges

`screens/11-engagement-for-members/`: `Consistency` (days showed up this month, month-by-month, badges, preferences), `BadgeEarned`, `PartnerNudge` (sender), `NudgeReceived` (receiver). Linked from the week card on Today and from the accountability partner page.
- A "showed up" day = at least one meaningful action that day in the member's time zone (habit, task, check-in, journal line). Count per calendar month; it never resets mid-month and there are no streaks to lose. No leaderboards; counts are private unless shared.
- Badges are awarded by rules over activity events (first habit, 10 and 20 days in a month, 3 steady months, first milestone, halfway, summit, came back after 14+ days, 4 circle check-ins in a row, 10 partner cheers). Store in `badges` (user, badge, earned_at). Members can turn off celebrations and choose which badges show on their profile.
- Partner nudges: after 6 PM, if a partner has a planned habit not yet ticked, the other partner may get "Tunde might need a nudge today" (only if Tunde allows it). One nudge per partner per day, from 4 presets or a short note. The receiver sees it on Today and as a push if allowed, with quick replies that go into shared check-ins. Either partner can turn nudges off. Nudges count toward the platform message cap.

## Sharing milestones to social media

Screens: `MilestoneShare` (opens after "Save milestone" in `MilestoneDialog`), `MilestoneShareM`, the share images `ShareImageSquare` (1080×1080), `ShareImageStory` (1080×1920) and `ShareImageAnon`, and `MilestonePublic` (the page a shared link opens).
- No social login or API keys needed. Don't post on people's behalf; let them share from their own apps:
  - Phones: the Web Share API (`navigator.share` with the image file and caption) opens the phone's share sheet, which includes WhatsApp, Instagram, LinkedIn, X and anything else installed.
  - Desktop: share links (WhatsApp `https://wa.me/?text=`, X `https://x.com/intent/post?text=&url=`, LinkedIn `https://www.linkedin.com/sharing/share-offsite/?url=`, Facebook `https://www.facebook.com/sharer/sharer.php?u=`), plus "Download image" and "Copy link". Instagram has no web share link: on desktop, offer Download image with a note to post it from the phone.
- Generate the share image on the backend (e.g. render an HTML/SVG template to PNG with Playwright or Pillow, or Satori/resvg) in square and story sizes, store it with the file storage service, and reuse it as the link preview image.
- `MilestonePublic` lives at a public URL like `/m/{short_id}`, with Open Graph and Twitter card tags (title, description, image) so WhatsApp, LinkedIn and X show a rich preview. It shows only what the member chose to show.
- Privacy defaults: name and journey shown (both can be turned off), evidence files never included unless switched on, private journeys can't be shared publicly, and the member can delete a shared link (the page then says "This milestone is no longer shared").
- Count shares as an activity event (for admin analytics), never the content.
