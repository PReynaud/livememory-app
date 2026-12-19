---
name: Artist page UX note
status: draft
date: 2026-12-19
sources:
  - SPEC.md (canonical SPEC-artist-page; also artist-page-spec worktree)
  - ../../planning-artifacts/ux-designs/ux-livememory-2026-08-15/DESIGN.md
  - ../../planning-artifacts/ux-designs/ux-livememory-2026-08-15/EXPERIENCE.md
  - locked: placeNameKey; attended-only co-artists; entry links even when going/unset
---

# Artist page — UX note (v0)

Lean design pass for a private, first-class `/artists/[key]` surface. Extends Live Pulse; does not redesign Home, Concerts, Event, or chrome.

## Intent (one picture)

Pierre taps an artist name in the journal. He lands on a quiet private page: the name he uses for them, how many nights he attended, an empty band that is obviously *reserved* not broken, and a chronological list of those nights with enough place and co-artist context to remember the show — then one clear path into the Event.

## Page layout (single column)

Top → bottom. Same content column as lists / Event: `{spacing.page-x}` / `{spacing.page-x-md}`, desktop `max-w-3xl`, glass nav / left rail unchanged. Artist page is **not** a nav item.

| Region | Role | v0 treatment |
| --- | --- | --- |
| Chrome back | Return to previous journal surface | Quiet text/ghost control: **Back**. Prefer `history.back()` when there is in-app history; otherwise fall back to Concerts. Never “Back to souvenirs” only. |
| Header | Identity | One `h1`: preferred spelling (`{typography.display}` or `{typography.display-sm}` if long). One muted meta line: attended count (`{typography.meta}`). No Attendance chip, no edit pencil, no share. |
| Enrichment | Future catalog seam | Always present in the success / empty-history compositions as a **reserved empty band** (see Enrichment). Collapsed/inert while the page is loading. |
| History | Journal fold | Section heading **History** (`h2`, quiet uppercase meta style used elsewhere). Chronological list of attended sightings (newest first unless architecture proves otherwise — UX only needs one consistent order). |

### Sighting row

Not a card-in-a-card. Prefer transparent concert-row family (`{components.concert-row}`): title/meta density matching Event bill rows.

- **Primary line:** date · place (city / effective place) — `{typography.title}` or strong body for date, `{typography.meta}` `{colors.muted}` for place.
- **Secondary line:** co-artists (attended-only, same Event + same calendar day, exclude page artist). Comma-separated names; each name is a link to that artist’s page. If none, omit the line (do not show “—”).
- **Trailing / tertiary control:** **Open event** — text link or quiet button with accessible name including the Event context when available (e.g. “Open event, {event name or date}”). Navigates to `/e/{eventId}`.
- Leave horizontal room for later journal facts (notes snippet, stage) — do not fill the row edge-to-edge with chrome in v0.

List semantics: one `ul` / `li` (or equivalent with `role="list"`) for sightings.

## Enrichment band (empty on purpose)

Three stacked seams, mobile and desktop the same order: **image → short description → genre**. Single column always; do not invent a side-by-side portrait layout in v0.

**Visual (must not fake content):**

- Region landmark: `section` with accessible name **About** (or visually hidden label). Do **not** put visible “About”, “Biography”, “From catalog”, or “Coming soon” in v0 — those imply product claims.
- Seams are **structural gutters**, not skeleton bones and not gray “missing image” tiles. Use a short fixed min-height band with a hairline or very subtle surface step so layout does not jump when a later story fills the slots. Prefer collapsed visual weight: enough that engineers see the reservation; not enough that fans think the app failed to load art.
- No placeholder glyphs, no album-square silhouette, no lorem, no genre chips, no “Add photo”.
- Contrast with Live Pulse rule “no empty squares for covers”: this page **explicitly** reserves a seam for a later catalog story. Keep it a quiet band, not a Tidal-style empty cover frame.

**A11y:**

- Entire enrichment content decorative / empty: `aria-hidden="true"` on the visual seams **or** an empty region with no text nodes that claim data.
- Never announce “Loading biography”, “Image unavailable”, or fake titles.
- While page loading: do not expose enrichment skeletons that look like content loading; keep enrichment **collapsed or inert** (SPEC). Header + history use `USkeleton` + `aria-busy` on the main content region.

## Responsive

| Breakpoint | Behavior |
| --- | --- |
| `< lg` | Bottom glass nav. Chrome-safe bottom padding on the list. Full-bleed single column. Back + header + enrichment + history stack. |
| `≥ lg` | Left rail. Same stack in `max-w-3xl`. No second column, no sticky enrichment sidebar. |

Phone and desktop share one composition. Desktop does not gain catalog chrome.

## Entry affordances (Home / Concerts / Event bill)

Goal: artist name is tappable → `/artists/{placeNameKey}` **without** stealing Event open or Concert edit. Locked: tappable even when attendance is `going` / unset (page may show empty history).

### Shared rule

- **Artist name** = link to artist page (underline on focus/hover optional; inherit foreground, not pink fill).
- **Everything else that today opens Event or Edit** keeps that job.
- Hit targets ≥ 44px tall where practical; artist link can be the text line with padded hit area, not a tiny underline only.

### Home + Concerts

| Surface | Today | v0 change |
| --- | --- | --- |
| Compact Event (1 concert) | Whole title block opens Event | Split: **artist name** → artist page; **meta / rest of card / Event name line** still open Event. Attendance chip unchanged (does not navigate). |
| Multi-concert group rows | Artist text is inert; header opens Event | Artist name on each row → artist page. Day header / Event header / card chrome still open Event. Chip unchanged. |
| Featured Home (1 concert) | Artist as large title → Event | Same split as compact: name → artist; surrounding featured chrome → Event. |
| Featured Home (2+ concerts) | Rows under Event name | Same as multi-concert rows. |

Do not wrap the entire compact card in the artist link.

### Event bill (`/e/[id]`)

Owner today: entire concert main button opens **Edit**. That must not break.

Recommended hit split:

1. **Artist name** — `NuxtLink` (or button-as-link) to `/artists/{key}`, accessible name **{Artist}** or **View {Artist}**.
2. **Remaining row affordance for owner** — separate control for edit: either a quiet **Edit** text control, or the meta/notes block as the edit hit target, or a trailing edit icon button. Prefer a clear **Edit** control over an invisible second hit zone.
3. **Joiner / read-only rows** — artist name links to artist page; no edit control. Meta stays non-navigating (or Event-level navigation stays on page chrome, not on the name).

Attendance / Seen chips stay exclusive hit targets (stop propagation).

### Souvenirs (optional entry)

Returning lists may link the artist name the same way (key already `placeNameKey`). Souvenirs stay an entry, not owner of the concept. No new souvenirs IA.

## States

| State | UI |
| --- | --- |
| Loading | Page region `aria-busy="true"`. Skeletons for header (title + count) and 2–3 history rows. Enrichment collapsed/inert. |
| Error | Existing quiet pattern: “Couldn't load.” + **Retry** (`AppLoadError` family). Back still available. |
| Success, zero attended sightings | Header shows resolvable preferred name (or best spelling from key/journal). Count **0 nights attended** (see microcopy). Enrichment reserved empty. History section shows empty copy — not a skeleton. |
| Success, has sightings | Header + empty enrichment + history list. |

Auth: middleware redirects signed-out users (no public empty shell).

## Microcopy (English)

Align with EXPERIENCE voice: short, named, no emoji, no “Get started!”.

| Slot | Copy |
| --- | --- |
| Attended count (n = 0) | `0 nights attended` |
| Attended count (n = 1) | `1 night attended` |
| Attended count (n > 1) | `{n} nights attended` |
| History empty | `No attended nights yet.` |
| History empty helper (optional one line) | `Mark a concert Attended and it will show up here.` |
| Load error | `Couldn't load.` |
| Retry | `Retry` |
| Back | `Back` |
| History heading | `History` |
| Open Event control | `Open event` |
| Artist link (accessible name, when useful) | `View {artist}` |
| Owner edit control (Event bill) | `Edit` |
| Enrichment visible marketing | *(none in v0)* |

Do **not** use: “No data”, “Biography loading”, “Image coming soon”, “Discover this artist”, “Follow”, share CTAs.

## Visual / product non-goals (explicit)

Out of this design pass and out of v0 UI:

- Public / Shared List artist URL or open-graph card.
- Fetched catalog image, bio, genre, Spotify/Tidal embeds, or fake stand-ins for them.
- Artist as a fifth glass-nav item; discovery search; “similar artists”.
- Pink/cyan decoration on the enrichment band; filled primary hero CTA on the page.
- Album-art frame that looks like a failed cover load.
- Stats dashboards, year charts, maps of tours.
- Editing artist identity / merge UI; MCP artist tools.
- Unifying concert-identity whitespace with `placeNameKey` (identity stays key rule from SPEC).
- Redesigning Home/Concerts/Event chrome beyond the entry hit-target split above.
- Notes, stage, or photos on the sighting row in v0 (model may leave room; UI does not ship them).

## Implementation cues (for architecture / build — not Vue here)

- Route `/artists/[key]`, `middleware: 'auth'`.
- Pinia owns fetch/assembly; page is presentational + local UI only.
- Entry links encode `placeNameKey(artist)`; display spelling stays the row’s concert spelling on source surfaces, preferred spelling on the artist header.
- Unit/UI: enrichment never claims catalog text; entry links do not open Edit/Event when the name is activated.
- E2E: Event bill name → artist page → co-artists → Open event; signed-out redirected.

## Acceptance checklist (UX)

- [ ] One `h1`; history is a list; enrichment not announced as real content.
- [ ] Back returns to prior journal surface, not souvenirs-only.
- [ ] Home/Concerts/Event: artist name → artist page; Event open and owner Edit still work via separate targets.
- [ ] Empty / loading / error match the table; enrichment collapsed while loading.
- [ ] No catalog chrome; no public artist surface; microcopy matches the table.
