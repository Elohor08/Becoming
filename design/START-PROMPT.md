# Prompts to paste into Claude Code

Open Claude Code inside your Becoming project folder (with this handoff unzipped into a `design/` folder). Paste one prompt at a time and let it finish before moving on.

---

## Prompt 1: foundation, app shell and landing page

I'm building Becoming. The designs are in the `design/` folder of this repo. Read `design/CLAUDE.md` first, then `design/BACKEND.md`, `design/DESIGN-SYSTEM.md`, `design/SCREENS.md` and `design/BUILD-PLAN.md`. The full requirements are in `design/requirements/` (PRD, AI brief, engagement brief, admin roles brief): use them for anything the designs don't show, such as validation rules and data fields.

Start with Step 0 of the build plan: set up the Tailwind theme from the design tokens, add the Bricolage Grotesque and Figtree fonts, build the shared components (including the sun logo and the landscape scene component), and build the app shell (desktop top navigation and phone bottom navigation). Then build the new landing page from `design/screens/02-landing-and-auth/Landing.html` and `LandingM.html`, replacing the current one, and restyle login and sign-up to match the designs while keeping the existing auth logic.

Before writing code, tell me your plan and which files you'll create or change. After each screen, compare it with the design at 1440 px and 390 px wide and list any differences you couldn't match.

---

## Prompts 2 to 5: the app, one phase at a time

Continue with Phase N of `design/BUILD-PLAN.md`. For each feature, build the backend first (models, endpoints with permission checks, tests), following `design/BACKEND.md` and the requirements in `design/requirements/`, then connect the screens to it with real data. Tell me your plan first, then build each screen and compare it with its design at 1440 px and 390 px. Tell me whenever you need an API key or account from me.

(Replace N with 1, 2, 3, then 4.)

---

## Prompt 6: roles, permissions and activity events (do this before the admin screens)

Read the "Roles, permissions and privacy" section and Phase 5 of `design/BUILD-PLAN.md`. Before building any admin screen, add to the FastAPI backend: the roles (super_admin, analyst, community_admin, moderator) with community scopes, a permission check dependency used on every admin endpoint, an append-only audit log, and activity events (metadata only, never private content) with engagement states computed from configurable rules. Write tests that prove a community admin gets 403 for a community they don't manage and that no admin endpoint returns journal, private vision board, private journey or message content. Show me the plan first.

---

## Prompts 7 to 9: engagement, Super admin, community admins

Build Phase 5 (then 6, then 7) of `design/BUILD-PLAN.md` from the screens in `design/screens/11-…`, `12-…` and `13-…`. For Phase 6, build the follow-up flow first: Engagement and follow-up → Create follow-up campaign → Campaign results. Tell me your plan first and compare each screen with its design.
