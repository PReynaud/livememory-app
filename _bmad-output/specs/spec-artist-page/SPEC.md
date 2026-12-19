---
id: SPEC-artist-page
status: accepted
accepted: 2026-12-19
companions: []
sources:
  - ../../specs/spec-livememory/SPEC.md
  - ../../../shared/domain/souvenirs.ts
  - ../../../shared/domain/concert-identity.ts
---

> **Canonical contract.** Lean accepted SPEC for the private, first-class artist page. Pierre go 2026-12-19 locked the three open defaults below. Implement only after design and architecture (do not skip into blind coding).

# LiveMemory — internal artist page (v0)

## Why

A signed-in fan needs a first-class private surface for one artist in their journal: every time they saw that artist, with enough night context to remember the show, and a layout that can later hold catalog enrichment without rebuilding the page. Souvenirs returning may link here; the page is not a souvenirs sub-feature.

## Capabilities

- **CAP-1**
  - **intent:** A signed-in owner can open `/artists/[key]` and see the preferred journal name, attended count, a reserved enrichment region (empty in v0), and a chronological history of attended sightings.
  - **success:** For concerts matching the key under the attended fold, the page shows preferred spelling + count; each sighting lists date, place, co-artists (same Event bill, same calendar day, owner also attended), and an Event link; the enrichment region renders as empty reserved slots (no external fetch).
- **CAP-2**
  - **intent:** The owner reaches that page from primary journal surfaces (and optionally souvenirs), and can open the Event from a sighting.
  - **success:** Tapping an artist name on Home, Concerts, or an Event bill (and optionally souvenirs returning) navigates to `/artists/{key}` even when that artist’s attendance is still `going` / unset; tapping a sighting’s Event control opens `/e/{eventId}`.

## Journeys

1. **From Home / Concerts / Event bill** — Tap an artist name → `/artists/{key}` for that artist’s journal key (tappable regardless of attendance status).
2. **From souvenirs (optional)** — From You went back (`/souvenirs` or `/souvenirs/returning`), tap an artist → same `/artists/{key}` (souvenirs stays an entry, not the owner of the concept).
3. **Recall a night** — On the artist page, scan history; open the Event from a sighting when more bill detail is needed.

## Page shape (v0)

| Region | v0 content |
| --- | --- |
| Header | Preferred name (`h1`), attended count |
| Enrichment | Reserved empty slots / seams only: image, short description, music style/genre (and similar). No fetch, no fake catalog copy. Layout and data types leave room so a later story can fill without redoing the page. |
| History | Chronological attended sightings |

### Sighting row

- Date
- Place (city / effective place)
- **Co-artists:** other Concert artists on the **same Event bill** whose Concert **date is the same calendar day** as this sighting, and that the owner also **attended** that day on that bill (exclude the page artist). Omit bill mates the owner did not attend.
- Event link → `/e/{eventId}`
- Room for later journal facts on the row (notes snippet, stage, etc.) — not required in v0 UI, but the row model should not paint into a dead end

## Constraints

- Auth-only (`middleware: 'auth'`). No Shared List / public artist URL in v0.
- **Route:** `/artists/[key]` — first-class, not under `/souvenirs`.
- **Identity (locked):** **`placeNameKey(artist)`** is the URL + grouping key so souvenirs returning keys and journal taps stay aligned without a catalog UUID. Preferred display name = majority spelling among this owner’s attended rows for that key (same idea as souvenirs `preferredSpelling`).  
  **Whitespace drift:** `placeNameKey` collapses inner spaces; concert-identity `sameIdentityArtist` only trims + lowercases. Artist page follows `placeNameKey`. Do not “fix” concert-identity in this story.
- **Entry links (locked):** Artist names on Home, Concerts, and Event bills are tappable even when attendance is still `going` / unset. The page may show empty history until the owner has attended nights for that key.
- **Journal-first fold:** history includes only concerts where this user’s attendance is `attended` (`going` / `missed` / unset excluded), consistent with souvenirs’ attended semantics — but the page owns its domain assembly (concerts + bills + attendance), not a souvenirs sub-route module.
- **No DB schema / catalog table in v0** if avoidable. Domain may join `event_id`, bill mates, and attendance in app code. Enrichment fields are optional nullable seams on a view-model (or future table) — unused in v0.
- Empty / loading / error: skeleton + `aria-busy`; error + retry; empty when the key has no attended sightings (still show header name from key/spelling if resolvable, enrichment empty, history empty copy). Back navigation to the previous journal surface, not “back to souvenirs” only.
- A11y: one `h1`, list semantics for history, co-artist and Event links with clear names, keyboard reachability. Enrichment placeholders must not be announced as real content (e.g. decorative/empty region, not fake “Loading biography”).
- Responsive: single-column; enrichment slots stack (image → text → genre) so later content drops in without a layout rewrite.
- Pinia for remote data; pages call store actions. Unit + e2e required.

## Non-goals

- Shared List / public deep links to an artist.
- Fetching or displaying external/catalog artist image, bio, genre in v0 (slots only).
- Genres/catalog UUID as the route key in v0.
- MCP artist tools; admin merge/edit of artist identity.
- Unifying concert-identity whitespace with `placeNameKey` in this story.

## Empty / loading / error

| State | Behavior |
| --- | --- |
| Loading | Skeleton for header + history; enrichment region collapsed or inert empty |
| Load failed | Error + retry |
| Zero attended sightings | Empty history copy; enrichment still reserved empty (including when opened via a `going` / unset entry link) |
| Has history | Header + empty enrichment + sighting list |

## Test plan sketch

- **Unit:** given attended concerts + bill mates, build artist page model: preferred name, count, sorted sightings with date/place/`event_id`/co-artists (same Event + same day, owner also attended); exclude non-attended page-artist rows and non-attended bill mates; `placeNameKey` collapse.
- **Unit/UI:** `/artists/[key]` renders enrichment placeholders without claiming catalog data; entry links from Home/Concerts/Event bill (and optional souvenirs) use the same key and remain tappable when attendance is `going` / unset.
- **E2E (local Supabase):** signed-in user opens artist from an Event bill name (including a `going` row), sees empty or attended history as appropriate, sees co-artists only for also-attended same-day bill mates, opens Event; signed-out redirected; no other user’s journal.

## Acceptance criteria

- [ ] Auth-only `/artists/[key]`; not nested under souvenirs conceptually or by default route.
- [ ] Entry from Home and/or Concerts and/or Event bill artist name even when attendance is `going` / unset; souvenirs returning may also link.
- [ ] Preferred name + attended count from journal fold.
- [ ] History rows: date, place, Event link, co-artists (same Event bill, same calendar day, owner also attended).
- [ ] Attended-only fold for the page artist’s sightings; going/missed/unset omitted from history.
- [ ] Enrichment region present as empty reserved slots/seams (image, description, genre); no external fetch in v0.
- [ ] Identity key is `placeNameKey`.
- [ ] No public/Shared List artist page.
- [ ] No schema/catalog dependency required for v0.
- [ ] Empty, loading, error + basic a11y/responsive.
- [ ] Unit + e2e cover primary journeys.

## Success signal

From an Event bill (or Home/Concerts), the owner opens an artist (even before attending), sees every attended night with also-attended co-artists and Event links, and an empty enrichment band ready for a later catalog story — all private.

## Assumptions

- Co-artists are scoped to the **same Event** and **same Concert calendar date**, not “any show worldwide that civil day.”
- Stage/Scene and owner notes are deferred journal facts on the row model, not v0 UI must-haves.
- Filling enrichment later may add a store/API seam without changing `/artists/[key]` or the history contract.

## Locked defaults (Pierre go 2026-12-19)

1. **`placeNameKey`** is the first-class `/artists/[key]` identity (URL + grouping).
2. **Co-artists** on a sighting: only other artists the owner also **attended** that calendar day on that same Event bill.
3. **Entry links:** artist name is tappable even when attendance is still `going` / unset (page may show empty history until attended).

## Open Questions

None — the three former open questions are resolved by the locked defaults above.
