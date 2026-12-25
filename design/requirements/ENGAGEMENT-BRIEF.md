# ADDITIONAL DESIGN BRIEF: BECOMING USER ENGAGEMENT, RETENTION AND ADMINISTRATION FEATURES

## 1. CONTEXT

The existing Becoming application has already been designed and developed based on the original product requirements and AI integration brief.

I want to introduce additional features that will help me manage the platform, understand how users interact with it, encourage consistent engagement and follow up with users who become inactive.

**IMPORTANT:**
- Do not redesign the entire application.
- Do not rebuild existing features.
- Do not duplicate functionality that is already implemented.
- First inspect the existing application and identify what is already available.
- Only design and integrate the additional features described in this brief.
- Reuse the existing design system, navigation, components and architecture.
- Integrate these additions naturally into the current application.

The objective is to make Becoming a platform that does not simply attract registrations but encourages people to actively participate in their personal development journeys.

# 2. USER ENGAGEMENT AND RETENTION SYSTEM

Introduce a user engagement system that helps members remain active after registration.

The platform should recognise relevant user activity and provide appropriate reminders, encouragement and opportunities to participate.

## 2.1 User Engagement States

Introduce engagement classifications such as:

- Newly registered.
- Onboarding incomplete.
- Active user.
- Needs engagement.
- Inactive user.
- Returning user.
- Consistently active user.

These classifications should be determined using actual user activity and configurable time periods.

They should also be visible in the administration dashboard.

## 2.2 Activity-Based Engagement

The system should recognise activities such as:

- Account creation.
- Onboarding completion.
- Vision board creation.
- Journey creation.
- Goal creation.
- Habit completion.
- Milestone completion.
- Growth Circle participation.
- Workshop registration.
- Challenge participation.
- Return visits.

Use these events to support relevant engagement experiences.

Examples:

- A user who registers but does not complete onboarding receives an onboarding reminder.
- A user who creates a journey but does not take action receives a gentle check-in.
- A user who consistently completes habits receives an achievement notification.
- A user who stops participating in a Growth Circle receives an invitation to reconnect.
- A user who returns after being inactive receives a welcoming message.

Do not send excessive or repetitive notifications.

# 3. AUTOMATED FOLLOW-UP SYSTEM

Introduce configurable automated follow-up workflows.

The platform should be able to send relevant messages based on user activity.

Example scenarios:

**New registration**

Welcome the user and guide them through getting started.

**Incomplete onboarding**

Encourage the user to complete their profile and identify their development priorities.

**No journey created**

Encourage the user to turn their aspirations into a development journey.

**Inactive for 7 days**

Send a friendly reminder to return to their journey.

**Inactive for 14 days**

Send a more personalised re-engagement message.

**Monthly review**

Invite users to review their development and reflect on their progress.

Administrators should be able to configure:

- Trigger conditions.
- Message templates.
- Communication channels.
- Delivery schedules.
- Target user groups.
- Campaign activation and deactivation.

Users must be able to control their communication preferences.

# 4. SMART REMINDERS AND NOTIFICATION MANAGEMENT

Improve the existing notification experience where necessary.

Support reminders for:

- Daily habits.
- Upcoming goals.
- Milestone deadlines.
- Journey activities.
- Weekly reflections.
- Growth Circle discussions.
- Accountability check-ins.
- Workshops.
- Challenges.
- Monthly growth reviews.

Include:

- In-app notifications.
- Email notifications.
- Push notifications where supported.
- Notification preferences.
- Reminder scheduling.
- Notification history.
- Read and unread states.

Allow users to customise reminder frequency and disable notifications they do not want.

# 5. USER COMMUNICATION CENTRE

Create an administration communication centre.

Administrators should be able to communicate with users individually or in groups.

Features:

- Send individual messages.
- Send targeted announcements.
- Send onboarding messages.
- Send programme announcements.
- Send workshop reminders.
- Send re-engagement campaigns.
- Create reusable message templates.
- Schedule communications.
- View communication history.
- Track delivery and engagement where supported.

Allow administrators to segment users based on relevant activity.

Examples:

- Newly registered users.
- Users who have not completed onboarding.
- Users who have not created a journey.
- Users inactive for a selected period.
- Participants in a specific challenge.
- Workshop registrants.
- Active Growth Circle members.

Include appropriate consent, unsubscribe and communication preference controls.

# 6. ADMIN DASHBOARD: USER ENGAGEMENT AND ANALYTICS

Extend the existing administration dashboard or introduce one if it does not exist.

This must be a separate, private administrative experience.

## 6.1 Platform Overview

Display:

- Total registered users.
- New registrations.
- Daily active users.
- Weekly active users.
- Monthly active users.
- Onboarding completion rate.
- User retention.
- Inactive users.
- Returning users.
- Journeys created.
- Goals created.
- Habits completed.
- Growth Circle participation.
- Workshop registrations.
- Challenge participation.

Use meaningful charts, summary cards and date filters.

## 6.2 User Activity Monitoring

Create a user activity section.

Administrators should be able to see relevant activity information, including:

- Registration date.
- Last active date.
- Onboarding status.
- Number of journeys started.
- Number of goals created.
- Habit activity counts.
- Growth Circle participation.
- Workshop participation.
- Engagement classification.

Allow administrators to search, filter and sort users.

Do not expose private journal entries, private vision boards or private conversations.

## 6.3 User Engagement and Follow-Up

Create a dedicated administration section called:

**User Engagement and Follow-Up**

It should identify users who may need attention.

Display groups such as:

- Incomplete onboarding.
- Users without active journeys.
- Users who have not returned recently.
- Users who have stopped participating.
- Returning users.
- Highly engaged users.

Administrators should be able to:

- View relevant activity summaries.
- Filter users by engagement status.
- Select individual users.
- Send follow-up messages.
- Create targeted campaigns.
- Schedule reminders.
- Review communication history.

## 6.4 Analytics and Engagement Trends

Create an analytics experience that helps me understand how people use Becoming.

Include:

- User registration trends.
- Daily, weekly and monthly active users.
- Feature adoption.
- Onboarding completion.
- Journey creation and completion.
- Habit engagement.
- Community participation.
- Workshop participation.
- User retention.
- User drop-off points.

Support date ranges and comparisons over time.

# 7. 30 DAYS OF BECOMING: NEW USER ONBOARDING EXPERIENCE

Introduce an optional guided 30-day experience for new members.

The purpose is to help people move from registration to meaningful participation.

**Week 1: Discover Yourself**
- Complete your profile.
- Define who you want to become.
- Identify development priorities.
- Create your first vision board.

**Week 2: Create Your Direction**
- Create a development journey.
- Set personal goals.
- Identify supporting habits.
- Join a Growth Circle.

**Week 3: Take Action**
- Work on goals.
- Track habits.
- Participate in community discussions.
- Complete a reflection.

**Week 4: Review Your Growth**
- Review progress.
- Celebrate milestones.
- Identify challenges.
- Create the next 30-day plan.

Design this as a guided experience within Becoming, not a replacement for the existing onboarding process.

Users should be able to customise their pace and participate voluntarily.

Include progress tracking, reminders and a completion experience.

Design it so that it can eventually become a recurring programme for new users.

# 8. AI-POWERED ADMINISTRATIVE INSIGHTS

Extend the existing Becoming AI capabilities with an administrative insights experience.

This should be separate from the user's Personal Growth Companion.

AI should help administrators understand aggregate platform engagement patterns.

Examples:

- Many users register but do not complete onboarding.
- Users who create journeys are not consistently recording progress.
- Workshop participants show higher return rates.
- Some Growth Circles have lower participation.
- A particular feature has low adoption.
- Users are dropping off at a particular point in the onboarding process.

AI should provide:

- Engagement observations.
- Potential reasons for low engagement.
- Suggested interventions.
- Recommended programme ideas.
- Suggested follow-up message drafts.
- Aggregate activity summaries.

AI should not automatically make sensitive decisions about users or expose private user content.

Keep administrative AI insights separate from personal user data and ensure access is restricted to authorised administrators.

# 9. PRIVACY AND USER CONTROL

These additional features must respect user privacy.

- Users should control their notification preferences.
- Users should be able to unsubscribe from non-essential emails.
- Automated messages should respect communication permissions.
- Private journals must remain private.
- Private vision boards must remain private.
- Private conversations must remain private.
- Analytics should use activity metadata rather than private content.
- Administrative access must be role-based.
- Users should understand how their activity data is used.

# 10. REQUIRED DESIGN DELIVERABLES

Design only the missing additions after inspecting the existing application.

The required additions are:

1. User engagement states.
2. Activity-based reminders.
3. Automated follow-up workflows.
4. Notification management improvements.
5. Administration communication centre.
6. User activity monitoring.
7. User engagement and follow-up dashboard.
8. Engagement analytics.
9. 30 Days of Becoming guided experience.
10. AI-powered administrative insights.
11. Relevant settings, permissions and system states.

Create responsive desktop and mobile designs.

Include realistic sample data.

Ensure the prototype demonstrates how administrators identify inactive users, create a follow-up campaign and review the results.

# 11. FINAL INSTRUCTION

Do not treat this as a new application or a complete redesign.

This is an extension of the existing Becoming product.

Inspect what has already been built, identify the missing functionality and integrate only the additional features.

Preserve the existing user experience and design language.

The ultimate objective is to help Becoming move beyond user registration and encourage sustained participation, accountability and measurable personal growth.