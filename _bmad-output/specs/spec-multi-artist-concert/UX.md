---
name: Multi-artist Concert UX note
status: draft
date: 2026-12-19
sources:
  - SPEC.md (canonical SPEC-multi-artist-concert; accepted Go 2026-12-19)
  - locked: dense joined "A and B" label; names tappable; manual Edit migration; soirée N Concerts unchanged
  - ../spec-artist-page/UX.md (entry hit split + co-artist row)
  - ../../planning-artifacts/ux-designs/ux-livememory-2026-08-15/EXPERIENCE.md
---

# Multi-artist Concerts — UX note (v1)

Lean design pass for collaborative multi-artist Concerts. Extends Add/Edit Concert, dense list/card labels, and artist-page history. Does not redesign Home, Concerts chrome, Event layout, or soirée create.

## Intent (one picture)

Pierre saw Cult of Luna and Julie Christmas share one ArcTanGent slot — one performance, two names. He opens Add Concert, keeps the soirée path for separate acts, and uses a distinct **same-bill collaborators** control so both names live on **one** Concert. He marks Attended once. Cult of Luna’s page and Julie Christmas’s page both show that night; Zeal & Ardor stays one field forever.

## Two intents, two controls (critical)

Today’s sheet already grows artist rows via **Add another artist**, and Save creates **N Concerts** (soirée / lineup). That stays. Collab must not reuse that mental model.

| Intent | Control | Result |
| --- | --- | --- |
| Separate performances same night | **Add another artist** (unchanged copy + behavior) | N Concert rows; shared Event/date/time/Place/Stage as today |
| One collaborative performance | **Add collaborator** (new) | Extra artist fields on the **same** Concert; one Save → one Concert id |

### Add sheet — artist panel

Structure (create mode, single Concert draft):

1. Section label stays **Artist** (uppercase meta, existing pattern).
2. **Primary artist** field (required) — same `UInputMenu` autocomplete as today.
3. Optional ordered **collaborator** fields under the primary (labels **Collaborator**, **Collaborator 2**, …). Each has remove (X). Minimum one primary; collaborators optional.
4. Link-style control **Add collaborator** — appears once the primary artist has a non-empty trimmed value. Adds one empty collaborator row. Disabled while identity choice pending (same as today).
5. Link-style control **Add another artist** — **unchanged** soirée affordance. Remains create-mode only. Still creates additional Concert rows on Save. Visually separate from **Add collaborator** (see Distinction below).

**Edit mode:** show primary + collaborator fields for the Concert being edited. **No** **Add another artist** (soirée) in Edit — Edit is one Concert. **Add collaborator** and remove stay available. Loading a legacy single string fills one primary field; migration is the owner adding collaborators and clearing the concatenated blob themselves (no soft suggest in v1).

### Distinction (copy + layout)

- Place **Add collaborator** directly under the collaborator stack (same panel).
- Place **Add another artist** one quiet step below, with a one-line helper so the two jobs cannot be confused:

| Slot | English copy |
| --- | --- |
| Collaborator field label (first) | `Collaborator` |
| Collaborator field label (nth) | `Collaborator {n}` |
| Add same-Concert artist | `Add collaborator` |
| Collaborator helper (optional, muted) | `Same performance — one attendance.` |
| Soirée control (unchanged) | `Add another artist` |
| Soirée helper (muted, create only) | `Separate set — another concert on this night.` |

Do not rename **Add another artist**. Do not merge the two into a mode toggle in v1.

### Validation / feedback (sheet)

| Case | UI |
| --- | --- |
| Empty primary | Existing required-artist error on primary field |
| Empty collaborator rows | Ignored on Save (trim); do not block |
| Duplicate names (case-insensitive) on same Concert | Inline form error: `Artists must be different.` Focus first duplicate field |
| Save failure / identity choice | Existing attach-or-create / place-impossible patterns; artist set is the ordered list |

No auto-split of `&` / `and` / `+`. Catalog suggestions stay whole-name matches.

## Dense list / card label (locked)

Keep a **joined display string** for dense surfaces (Home compact, Concerts groups, Event bill primary line when space is tight, Shared List text): e.g. `Cult of Luna and Julie Christmas`.

### Joiner rules (display only)

| Artist count | Joined label |
| --- | --- |
| 1 | `{A}` |
| 2 | `{A} and {B}` |
| 3+ | `{A}, {B}, and {C}` (Oxford comma) |

Display cache may store this string; order follows junction position.

### Tappable names

Where artist-page entry links exist today (Home, Concerts, Event bill, souvenirs returning), **each named artist** is tappable → `/artists/{placeNameKey}` — not only the concatenated string as one link.

**Hit split (extends artist-page UX):**

- Render the dense label as inline text with separators (` and ` / `, `) as plain text.
- Wrap **each artist name** in its own link (`View {name}` accessible name).
- Surrounding card chrome / Event open / owner Edit keep their existing jobs (same split rules as `spec-artist-page/UX.md`).
- Attendance chip unchanged; stop propagation.

When only a single artist, behavior matches today’s single name link.

**Filter / search:** artist query matches **any** named artist on the Concert (not only the joined string). Chip label can still show the user’s query text.

## Artist page history

No new page chrome. Behavior delta only:

| Rule | UX consequence |
| --- | --- |
| Attending a multi-artist Concert credits every named artist | Opening Cult of Luna **and** Julie Christmas each lists the same night when Attendance is `attended` |
| Same-Concert collaborators are co-artists | On Cult of Luna’s sighting, secondary line includes **Julie Christmas** (link); reverse on Julie’s page |
| Plus existing bill co-artists | Same Event + same calendar day + also attended, exclude page artist — unchanged |
| `going` / unset | Entry links still work; history stays empty until attended (artist-page UX) |

Sighting row layout unchanged: date · place; co-artist links; **Open event**.

Do not show the joined billing string as the page `h1`. Preferred spelling remains the **single** artist for that key.

## Empty / error / loading

| Surface | State | Treatment |
| --- | --- | --- |
| Add/Edit sheet | No collaborators | Primary field alone — same as today’s singleton; no empty collaborator row by default |
| Add/Edit sheet | Validation | Quiet inline field/form errors; no toast spam |
| Lists / Event bill | Loading | Existing skeletons; joined label appears with content |
| Lists / Event bill | Error | Existing load-error + Retry |
| Artist page | Multi-artist night, not yet attended | Empty history copy unchanged |
| Artist page | Load error | `Couldn't load.` + **Retry** |
| Legacy unmigrated `"X and Y"` string | Still one junction/display name until Edit | One fake key on artist page (known); migration = Edit → collaborators. No banner/soft suggest in v1 |

## Responsive

| Breakpoint | Behavior |
| --- | --- |
| `< lg` | Bottom sheet / full-width form. Artist + collaborator fields stack; remove X stays on the row. Hit targets ≥ 44px on add/remove and name links where practical. |
| `≥ lg` | Same panel structure in sheet/dialog; `max-w` unchanged. No side-by-side “primary \| collaborator” columns — keep one vertical stack so order stays obvious. |

Dense labels on narrow cards: allow wrap; do not truncate mid-name if avoidable. Links stay independently tappable after wrap.

## What stays unchanged

- Soirée / lineup **Add another artist** → N Concerts on Save.
- One Attendance per User × Concert (chip UX unchanged).
- Event Bill as multi-Concert night model.
- Artist page enrichment empty band, Back, History heading, Open event.
- No soft “looks like two artists” prompt.
- No auto-split of band names (Zeal & Ardor, Pil & Bue).
- MCP is out of this UX note beyond parity expectation: same ordered artists as the sheet once API lands.

## Microcopy (English)

Align with EXPERIENCE voice: short, named, no emoji.

| Slot | Copy |
| --- | --- |
| Section | `Artist` |
| Primary label | `Artist` |
| Collaborator label | `Collaborator` / `Collaborator {n}` |
| Add collaborator | `Add collaborator` |
| Collaborator helper | `Same performance — one attendance.` |
| Add another artist | `Add another artist` |
| Soirée helper | `Separate set — another concert on this night.` |
| Duplicate artists | `Artists must be different.` |
| Remove collaborator (a11y) | `Remove collaborator` |
| Artist link (a11y) | `View {artist}` |
| Required artist | Existing required-artist message |

Do **not** use: “Featured guests”, “Split bill”, “Auto-detect collaborators”, “Looks like two artists”.

## Key flow (named)

1. Pierre opens Add Concert on ArcTanGent day; Event already chosen.
2. He types **Cult of Luna**, then taps **Add collaborator**, types **Julie Christmas**.
3. He does **not** tap **Add another artist** (that would invent a second Concert).
4. Save → one Concert; dense bill shows `Cult of Luna and Julie Christmas` with two links.
5. He marks **Attended** once.
6. Cult of Luna history shows the night with co-artist Julie Christmas; her page shows the reverse.

Climax: one attendance, two honest artist memories — without breaking Zeal & Ardor or soirée create.

## Visual / product non-goals (explicit)

Out of this design pass:

- Redesigning glass nav, Home featured layout, or Event page structure beyond name hit-targets.
- Soft migration suggestion UI; bulk rewrite tools.
- Per-artist Attendance chips or notes on one Concert.
- Mode toggle that replaces soirée with multi-artist.
- Full `DESIGN.md` / `EXPERIENCE.md` rewrite — inherit LiveMemory tokens and patterns.
- Public Shared List artist pages.

## Handoff

- Canonical product contract: `SPEC.md` in this folder.
- Implement after architecture as needed; this note is interaction intent for Add/Edit, dense labels, and artist-page delta.
- Next natural: architecture / epics for `concert_artists`, then `bmad-build`.
- Verify with unit + e2e: collab create (one id), soirée still N Concerts, tappable split names, artist-page double sighting + same-Concert co-artist, Zeal & Ardor unsplit via Edit.
