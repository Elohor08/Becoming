# Becoming: design handoff for Claude Code

You are building the Becoming web app from these designs. Read this file first, then `DESIGN-SYSTEM.md`, then `SCREENS.md`.

## What's in this folder

- `screens/`: every screen of the design (146 files), grouped by area. Desktop screens have a phone version listed next to them in `SCREENS.md`.
- `DESIGN-SYSTEM.md`: colours, type, spacing, components and rules.
- `SCREENS.md`: the index of every screen, what it shows and which phone screen belongs to which desktop screen.
- `BUILD-PLAN.md`: suggested build order and routes.
- The product owner will also give you `PRD.md` (product requirements) and `AI-BRIEF.md` (Becoming AI brief). Those are the source of truth for behaviour; the screens are the source of truth for look and layout.

## How to read a screen file

Each `.html` file is a design reference, not production code. Do not copy it into the app.

- Everything visible is inside `<x-dc>…</x-dc>`. Styles are inline, so the exact colours, sizes, spacing and radii are right there.
- `<helmet>` holds the font link and a few shared CSS rules (`.i` is the icon style, `.t` is the table style).
- `{{name}}` is a value computed in the `renderVals()` script at the bottom of the file. `<sc-for list="{{items}}" as="item">` is a loop; `<sc-if value="{{flag}}">` is a condition. Read the script to understand the data and the states.
- Links between screens use `href="OtherScreen.html"`. Treat each link as a route in the app (see `BUILD-PLAN.md`).
- The `<script src="./support.js">` line belongs to the design tool and isn't included. The files won't render on their own in a browser; read them as source.
- Icons are simple inline SVG strokes. Use `lucide-react` (already in the project) and pick the closest match.
- People, numbers and messages are realistic sample content. Replace them with real data.

## Also read

- `BACKEND.md`: how to organise the FastAPI backend, the database, background jobs, keys and security.
- `requirements/`: the PRD and the three briefs (AI, engagement, admin roles). The designs show the screens; the requirements are the source of truth for behaviour and data.

## Stack and rules

- Frontend: React + Vite + Tailwind CSS + React Router + lucide-react. Backend: FastAPI + MongoDB Atlas.
- Rebuild the design with reusable React components and Tailwind classes. Put the tokens from `DESIGN-SYSTEM.md` in `tailwind.config.js`.
- Desktop and phone are the same React screens, made responsive. Use the phone designs for small screens: bottom navigation (Home, Journeys, Create, Community, Profile), single column, sheets instead of dialogs, swipeable journey cards, 44 px minimum touch targets.
- Privacy rules are product rules, not decoration: journals and vision boards are private by default; private content must be protected in the API, not only hidden in the UI.
- Becoming AI never creates or changes data without the user confirming an editable preview. AI suggestions use the dashed violet style; confirmed items use the normal style.
- Accessibility: real buttons and links, labels on every input, aria-labels on icon-only buttons, never colour alone for status.
- The existing repo already has a landing page, login and sign-up. Replace the landing page with `screens/02-landing-and-auth/Landing.html`, and restyle login and sign-up to match `Login.html` and `SignUp.html`, keeping the existing auth logic.

- Admin features (Phases 5–7): permissions are enforced in the backend for every request, scoped to the communities a person manages. Admin screens only ever show activity metadata, never private content.

## Working style

Build one area at a time, following `BUILD-PLAN.md`. After each area, compare your screen side by side with the design file at desktop width (1440 px) and phone width (390 px), and fix differences before moving on.
