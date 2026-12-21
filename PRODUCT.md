# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are concert-goers who keep a private log of nights they went to, plan to go to, or want to remember. They use the app after shows and while planning upcoming Events. Secondary audience: anyone given a read-only shared list or public profile link.

## Product Purpose

LiveMemory is a personal concert attendance log. People record Concerts, group them into Events (single nights or festivals), mark Attendance (Going / Attended), and optionally share a read-only list. Success is a trustworthy private history that stays easy to scan and update, not a social feed or discovery product.

## Positioning

LiveMemory is a private music product in the dark streaming-app family: Event → Bill → Concert vocabulary, Attendance as Going/Attended, and Place/Stage — not a spreadsheet of “gigs,” not RSVP software, and not a social network. Domain language is locked in `GLOSSARY.md`.

## Operating Context

Signed-in web app (production: https://livememory.pierre-reynaud.fr). Core surfaces: Home, Concerts, Event detail, Souvenirs, artist pages, Profile, Add Concert sheet, and optional AI assistant sheet. Auth and data via Supabase. Agents and humans follow BMAD workflows; Design owns non-trivial UI compositions before worker implementation.

## Capabilities and Constraints

- Record Events and Concerts; move Concerts between Events; mark Attendance.
- Shared read-only lists and public profiles where enabled.
- Shipped UI copy is English; Attendance `going` label is **Going**.
- No album art as a v1 product non-goal on list surfaces; type and contrast carry hierarchy.
- Held product surfaces (do not invent in UI): friends, tickets, photos, Setlist/Details/Memories tabs, favorites, genre chips, discovery search, filled/glowing primary buttons as the default CTA.
- Design still owns compositions before non-trivial UI work; workers implement validated briefs.
- Visual identity is the incumbent **Live Pulse** system (`lm-*` classes and CSS variables in `app/assets/css/main.css`). Do not invent a replacement brand.

## Brand Commitments

- Product name: **LiveMemory** (UI/app config may say LiveMemory App).
- Visual system name: **Live Pulse** — navy canvas, cyan focus/active chrome, pink Going primary.
- Typography: Public Sans.
- Class prefix: `lm-*` for Live Pulse primitives (cards, rows, sheets, chips, chrome, sound-wave atmosphere).
- Authoritative token tests: `tests/unit/design-tokens.spec.ts`.
- Longer UX spine (IA + component rules): `_bmad-output/planning-artifacts/ux-designs/ux-livememory-2026-08-15/`.
- Impeccable command vocabulary for briefs/critiques: Design skill `impeccable-live` (layout, typeset, distill/quieter, polish, critique, audit, harden, shape).

## Evidence on Hand

- Live tokens and `lm-*` primitives: `app/assets/css/main.css`
- Live Pulse handoff: `_bmad-output/design/handoff-live-pulse.md`
- UX design system (Epic 4 Live Pulse): `_bmad-output/planning-artifacts/ux-designs/ux-livememory-2026-08-15/DESIGN.md`
- Domain glossary: `GLOSSARY.md`
- Product/spec spine: `_bmad-output/specs/spec-livememory/`
- Production site for detect/audit: https://livememory.pierre-reynaud.fr

## Product Principles

1. Preserve Live Pulse identity — navy, cyan focus, pink Going — on every surface.
2. Prefer domain language (Event, Concert, Bill, Attendance, Place, Stage) over casual synonyms.
3. Keep private history scannable: dense rows, clear hierarchy, frosted chrome — not marketing clutter.
4. Extend the incumbent system; do not rebrand or invent a second palette.
5. Design validates composition; engineering ships the approved brief.

## Accessibility & Inclusion

- WCAG AA contrast for text pairs on canvas and card surfaces; cyan focus rings remain visible on every surface (`tests/unit/design-tokens.spec.ts`).
- Prefer 44px minimum hit targets on interactive chrome, tabs, and chips.
- Honor `prefers-reduced-motion`: pause or drop atmosphere/sound-wave motion and chip glow.
