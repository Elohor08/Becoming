# Becoming design system

The full visual reference is `screens/10-system-states-and-design-system/DesignSystem.html`.

## Identity

A sunrise over a horizon: becoming is dawn, the moment something new starts. Journeys are drawn as illustrated landscapes with a winding path. Milestones are stops on the path, with a "you are here" marker and a flag at the summit. Each journey gets a time of day (sunrise, day, dusk, night) so they are easy to tell apart. The logo is the sun mark plus a lowercase "becoming" wordmark in Bricolage Grotesque 800. The SVG is in any screen header.

## Colour

| Token | Hex | Use |
|---|---|---|
| navy | `#14213D` | Headings, text, primary buttons, active nav, night scenes |
| ink | `#1F1D2B` | Body text on light backgrounds |
| ink-2 | `#4A4656` | Secondary text |
| ink-3 | `#5B5866` | Meta text, labels, placeholders |
| coral | `#E8553A` | Main accent: Create, "Start your journey", completed steps, progress |
| coral-tint | `#FCE4DA` | Success pills, light accent backgrounds |
| amber | `#F2A93B` | Sun, eyebrows on dark backgrounds, highlights |
| blush | `#FCD9C4` | Active tab pill on phone, dusk scenes |
| sage | `#8FB996` | Daytime landscapes, health category |
| cream | `#FFF7EE` | App background, header background |
| line | `#EADFD3` | Card edges, header border |
| divider | `#F2E8DD` | Row dividers inside cards |
| surface | `#FFFFFF` | Cards |
| danger | `#B42318` | Destructive actions, errors |
| ai | `#4C1D95` | Becoming AI text and icon (on navy cards use amber) |
| ai-tint | `#F0EAFB` | Becoming AI tags and buttons |

Landscape palettes (sky top, sky bottom, sun, three hill layers):
- sunrise: `#FBD3B9`, `#FFF1E4`, `#F2A93B`, `#F4A57F` / `#E0705A` / `#14213D`
- day: `#CFE6DD`, `#F4F8EF`, `#FFF7EE`, `#B5DCC4` / `#8FB996` / `#2E5E4E`
- dusk: `#F6C6B5`, `#FBE3D3`, `#FFF7EE`, `#D99A9A` / `#A8637A` / `#3B2A4D`
- night: `#14213D`, `#2C3D6B`, `#FCD9C4`, `#3A4C7D` / `#26355E` / `#0D1630`, with small cream stars

These can start as the SVG scenes used in the designs and be replaced later by commissioned illustration in the same palettes.

Development categories appear only as small dots (6–8 px), never as large colour blocks:

| Category | Hex |
|---|---|
| Career and Professional Development | `#2F5FD0` |
| Education and Learning | `#6D28D9` |
| Health and Fitness | `#C2410C` |
| Financial Growth | `#A16207` |
| Personal Development | `#0F766E` |
| Spiritual Growth | `#7C3AED` |
| Relationships and Family | `#BE185D` |
| Lifestyle and Experiences | `#0369A1` |
| Creativity and Skills | `#B45309` |
| Leadership and Impact | `#0F766E` |

## Type

Two families from Google Fonts: **Bricolage Grotesque** (500, 700, 800) for headings and the wordmark, and **Figtree** (400–700) for everything else.

| Role | Size / weight | Notes |
|---|---|---|
| Landing display | 96 px / Bricolage 800 | letter-spacing −0.045em, line-height 0.95 (48 px on phone) |
| Landing section title | 52 px / Bricolage 800 | letter-spacing −0.035em (36 px on phone) |
| Page title | 52 px / Bricolage 800 on hero scenes, 28–32 px elsewhere | |
| Section title | 20–28 px / Bricolage 800 | |
| Body | 15 px / Figtree 400 | line-height 1.5 (marketing body 19–21 px) |
| Meta | 13 px / Figtree 400 | ink-3 |
| Eyebrow | 14 px / Figtree 700 | coral on light, amber on dark |

Use tabular numbers in tables and counts.

## Spacing, shape and depth

- Spacing scale: 4, 8, 12, 16, 20, 24, 28, 32 px.
- Cards: white, no hard border (a faint `#F1E6DA` edge), 20–28 px radius, soft shadow `0 6px 22px rgba(20,33,61,.05)`. Hero cards use `0 30px 70px rgba(20,33,61,.15)`.
- Hero scenes: 32 px radius, full width of the content column.
- Daily step rows: 18 px radius, a 44 px rounded colour tile on the left, a 36 px round check on the right (coral when done).
- Dialogs: 20 px radius. On phone they become bottom sheets with a 24 px top radius.
- Buttons and pills: fully rounded. Heights: 40 (nav, compact), 44–48 (default), 52–60 (landing).
- Inputs: 12 px radius.
- App content max width: 1240 px.
- Touch targets on phone: at least 44 px.

## Components

- **Top navigation (desktop):** cream bar with the logo, then pill links Today, Journeys, Vision, Community, Companion (active = navy pill with cream text), then search, round Messages and Notifications buttons with coral badges, the avatar, and a coral Create button.
- **Bottom navigation (phone):** Today, Journeys, Create (coral rounded square), Community, Me. The active item sits in a blush pill.
- **Buttons:** primary (navy), accent (coral), secondary (white), ghost (text), light (cream on dark), danger (red).
- **Pills:** status (Active, In progress, Not started, Completed, Overdue), visibility (globe + "Public", lock + "Only you"). Always icon plus words, never colour alone.
- **Journey landscapes:** journey cards show a small scene with "Stop X of Y"; the journey page opens with a large scene and labelled stops.
- **Progress:** milestone segments (one segment per milestone), thin bars, habit day squares (filled = done, hollow = missed, dashed = today, grey = not scheduled). Missed days are never red.
- **Cards:** journey card, goal row, habit row, circle card, post, challenge card, person row, timeline entry, file chip for evidence.
- **Becoming AI:** "Becoming AI" tag with the two-circle icon; suggestions in a dashed violet card (`ai-border`, background `#FCFAFF`); "Based on" source chips; every action goes through an editable preview with Confirm and Cancel.
- **States:** skeleton loading shaped like the content; errors that say what happened and reassure about saved work; toasts at the bottom; confirmations only for destructive or visibility-changing actions. See `SystemStates.html` and `AIStates.html`.

## Tone

Warm, plain and encouraging. Talk like a friend walking with the person: "Missed Thursday. The path doesn't mind." Avoid slogan patterns like "Not X. Not Y." Never shame missed days. Examples are in the empty states in `SystemStates.html`.
