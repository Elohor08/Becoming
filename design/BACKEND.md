# Becoming backend guide

The requirements are in `requirements/` (PRD, AI brief, engagement brief, admin roles brief). This file explains how the backend should be organised so every screen in `screens/` has real data behind it.

## What exists today

`backend/app/` has FastAPI with MongoDB (pymongo), `main.py` (app, `/` and `/health`), `database.py` (connection from `MONGODB_URL`, `DATABASE_NAME`) and `auth.py` (register, login, `/me`, JWT with `JWT_SECRET_KEY`, argon2 password hashing). The frontend stores the token in localStorage as `becoming_token`.

Keep what works. Extend it; don't start again.

## Structure to grow into

```
backend/app/
  main.py, database.py, config.py (all settings from env)
  auth.py            # existing; add refresh tokens, email verification, password reset (ForgotPassword screen)
  deps.py            # get_current_user, require_role(...), require_community_permission(...)
  models/            # Pydantic models per domain
  routers/           # one router per domain, all under /api
    users.py profiles.py onboarding.py
    visions.py journeys.py goals.py milestones.py habits.py tasks.py journal.py timeline.py
    circles.py posts.py comments.py challenges.py events.py connections.py partners.py messages.py notifications.py
    ai.py            # Becoming AI (companion, suggestions, reviews, vision images)
    programmes.py    # 30 Days of Becoming
    admin/           # super admin: overview, members, communities, engagement, campaigns, automations, comms, analytics, ai_insights, escalations, roles, audit
    community_admin/ # scoped to the communities a person manages
  services/          # email, push, storage, ai, scheduler, events, engagement_states, audit
  tests/
```

## Collections (MongoDB)

users, profiles, onboarding, visions (boards + items), journeys, goals, milestones (with evidence files), habits, habit_logs, tasks, journal_entries, timeline_items, circles, circle_members (role per circle), join_requests, posts, comments, reactions, reports, moderation_actions, challenges, challenge_checkins, events (workshops are an event type), event_registrations, follows, connections, partnerships, conversations, messages, notifications, notification_prefs, ai_conversations, ai_memories, ai_usage, programmes, programme_enrolments, activity_events, engagement_states, automations, campaigns, campaign_deliveries, message_templates, admin_roles, audit_log.

Add indexes for every query a screen makes (for example `habit_logs` on user + date, `activity_events` on user + time, `circle_members` on circle + user).

## Privacy rules (must be enforced in the API)

- Every object has an owner and a visibility (`private`, `circle`, `public`). Every read checks it on the server.
- Journals are always private. Vision boards and journeys are private unless the owner changes it.
- Admin and analytics endpoints read `activity_events` and counts only. They never return journal text, private boards, private journeys or messages, for any role.
- Becoming AI only reads what the user allows in AI settings, and never writes data without the user confirming a preview.

## Services that need accounts and keys

These need real accounts, which you set up yourself. Put the keys in `.env` and never commit it.

| Need | Used for | Env vars (suggested names) |
|---|---|---|
| MongoDB Atlas | Database (already set up) | `MONGODB_URL`, `DATABASE_NAME` |
| JWT | Sign-in (already set up) | `JWT_SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES` |
| Email provider (e.g. Resend, Postmark, SendGrid) | Verification, password reset, reminders, campaigns | `EMAIL_API_KEY`, `EMAIL_FROM` |
| Web push (VAPID keys) | Push reminders | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` |
| File storage (e.g. Cloudinary, S3, Cloudflare R2) | Profile photos, covers, evidence, vision images | `STORAGE_*` |
| AI model API | Becoming AI companion, suggestions, reviews, admin insights | `AI_API_KEY`, `AI_MODEL` |
| Image generation API | AI vision board images | `IMAGE_API_KEY` |

## AI providers: start free, switch later

Put all AI calls behind one small interface in `services/ai.py` (for example `chat()`, `suggest()`, `summarise()`, `generate_image()`), with the provider chosen by env vars (`AI_PROVIDER`, `AI_MODEL`, `IMAGE_PROVIDER`). The rest of the app must not know which provider is used, so moving from a free provider to a paid one is a config change, not a rewrite.

- Start (building and beta): Groq free tier for text, Cloudflare Workers AI free daily allocation for images (FLUX) and as a text fallback. Neither needs a card.
- When free limits are hit, providers return a 429 error: catch it and show the "Becoming AI is resting" state from `AIStates.html`. Never show a raw error.
- Enforce per-user daily limits on our side (the design shows "18 of 30 messages left today"), so one person can't use up the shared free allowance.
- Privacy: before sending journal entries or reflections to any provider, check its data policy. Don't send private content to a free tier that may use prompts for training; for those features, use a provider whose terms say prompts aren't used for training, or keep the feature off until you switch to a paid plan.

## Messaging (no outside service needed)

Screens: `Messages`, `MessagesManage`, `MessagesSelect`, `NewMessage`, `MessageThreadM`, `ProfileChat*` (message someone from their profile, message requests, limited accounts), `ChatOptionsM`.

- Real-time delivery with FastAPI WebSockets (the `websockets` package is already in requirements.txt). One socket per signed-in user at `/ws`, authenticated with their token. New messages, typing and read receipts are pushed over it.
- Every message is saved to MongoDB first (`conversations`, `messages`), then pushed. If the socket is closed, the app loads new messages when it reconnects (and polls every 30 seconds as a fallback), so nothing is lost.
- If the person is offline, send a push notification, then an email digest only if they allow it in Reminders and notifications. Never put message text in emails or on the lock screen unless they choose to; default to "New message from Tunde".
- Message requests: people who don't follow each other or share a circle land in Requests (accept, decline, block), as in `ProfileChatRequest`. Accounts with warnings get the limited state (`ProfileChatLimited`).
- Manage chats: archive, mute, mark unread, delete for me, block, report, select several at once (`MessagesManage`, `MessagesSelect`).
- Privacy: only the people in a conversation can read it. No admin, community admin or moderator role can open private conversations. When someone reports a message, they choose which messages to include, and only those are shared with reviewers.
- Safety: rate-limit new conversations and messages per user, block links from brand-new accounts for 24 hours, and limit attachments by type and size (upload through the same storage service as photos).
- Hosting note: WebSockets need an always-on backend. On Render's free tier the server sleeps after 15 minutes idle, so live delivery pauses until it wakes (messages still arrive on reconnect). The $7 Starter plan fixes this before launch.

## Background jobs

A scheduler (APScheduler in the FastAPI process to start, or a worker later) runs:
- habit and goal reminders at each member's chosen times, in their time zone
- engagement state updates (nightly) from `activity_events`
- automations and scheduled campaigns, with the checks in BUILD-PLAN.md (preferences, consent, quiet hours, max 2 engagement messages a week, stop when they come back)
- weekly and monthly reviews

## Security checklist

- `require_role` and `require_community_permission` dependencies on every admin route; tests for 403 on other communities.
- Rate limits on login, register, password reset, AI and messaging.
- Validate and size-limit uploads; never trust file types from the browser.
- CORS limited to your frontend's domain.
- Consider moving the token from localStorage to an httpOnly cookie before launch.
- Audit log entries for every admin action (see BUILD-PLAN.md).

## Before launch (things Claude Code can't do for you)

- Create the accounts above and add the keys to `.env` on your computer and on your hosting.
- Choose hosting for the frontend (e.g. Vercel, Netlify) and backend (e.g. Render, Railway, Fly.io), and set up a domain.
- Run the app yourself and try every main flow on a laptop and a phone.
- Check costs: AI and image generation are charged per use; set spending limits.
- Write a privacy policy and terms (the app links to them), and make sure email follows unsubscribe rules.
