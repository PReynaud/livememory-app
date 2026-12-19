---
name: LiveMemory artist page
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: layered-nuxt-postgres-kernel
scope: Private first-class artist page v0 (SPEC-artist-page)
status: final
created: 2026-12-19
updated: 2026-12-19
binds: [CAP-1, CAP-2]
sources:
  - /home/ubuntu/orca/workspaces/livememory-app/artist-page-spec/_bmad-output/specs/spec-artist-page/SPEC.md
  - /home/ubuntu/.orca/bots/livememory-leader/memory/artist-page-go-decisions.md
  - _bmad-output/planning-artifacts/architecture/architecture-livememory-2026-08-17/ARCHITECTURE-SPINE.md
companions: []
---

# Architecture — LiveMemory artist page (v0)

Lean feature spine. Inherits the parent LiveMemory spine; this note only fixes what two implementers of this story could choose incompatibly.

## Inherited invariants (read-only)

Parent `ARCHITECTURE-SPINE.md` AD-1…AD-14 remain binding — especially: pages → Pinia → `shared/domain` → user-scoped Supabase (RLS); no Prisma; no service-role domain reads; attendance effective semantics; civil Europe/Paris dates; auth middleware on journal surfaces.

## Locked product defaults (Pierre 2026-12-19)

1. **Key:** `placeNameKey(artist)` for URL and grouping.
2. **Co-artists:** only other artists the owner also **attended** that calendar day on that same Event bill.
3. **Entry links:** artist name is tappable even when attendance is still `going` / unset (history may be empty).

## Design paradigm (this slice)

Journal assembly module + dedicated Pinia adapter. The page is first-class (not under souvenirs). Souvenirs may link in; it does not own the concept.

```mermaid
flowchart LR
  page["app/pages/artists/[key].vue"]
  store["useArtistPageStore"]
  domain["shared/domain/artist-page.ts"]
  concerts["shared/domain/concerts.ts"]
  attendance["shared/domain/attendance.ts"]
  db["Postgres + RLS"]
  page --> store
  store --> domain
  store --> concerts
  store --> attendance
  concerts --> db
  attendance --> db
  domain -.->|"pure build"| store
```

## AD-AP-1 — Domain module owns the fold [ADOPTED]

- **Binds:** CAP-1 history, preferred name, count, co-artists
- **Prevents:** Vue or store inventing grouping/co-artist rules; coupling to `shared/domain/souvenirs.ts` as owner
- **Rule:** Add `shared/domain/artist-page.ts` with a pure builder (e.g. `buildArtistPage`). Inputs are journal concerts (with `event_id`) + the owner's attendance map + the route `key`. Outputs are the page view-model. Reuse `placeNameKey` from `#shared/domain/events` (same as souvenirs). Preferred spelling = majority attended spelling for that key (same idea as souvenirs `preferredSpelling`). Do **not** change `sameIdentityArtist` whitespace rules in this story.

### Input shape (builder)

```ts
type ArtistPageConcertInput = {
  id: string
  event_id: string
  artist: string
  date: string      // civil YYYY-MM-DD
  place: string     // effective place text already on the Concert
}

// attendanceByConcertId: concert id → 'going' | 'attended' | 'missed' | null/absent
```

### Sighting fold

- Include a concert as a **page-artist sighting** only when `placeNameKey(artist) === key` **and** attendance is `attended`.
- Sort sightings by `date` ascending (then stable by `id` if needed).
- `attendedCount` = sighting length.
- Preferred name from attended spellings for that key; if zero sightings, fall back to the best spelling among any journal concerts matching the key, else a display derived from the raw key (never invent catalog copy).

### Co-artists (per sighting)

- Candidates: other concerts with the **same `event_id`** and the **same `date`**, whose `placeNameKey(artist) !== key`.
- Keep only candidates the owner also **attended**.
- Display names: preferred spelling per co-artist key among those attended rows.
- Omit non-attended bill mates in v0.

### Row / enrichment view-model (nullable seams)

```ts
type ArtistEnrichment = {
  imageUrl: string | null
  description: string | null
  genre: string | null
  // room for similar nullable fields later
}

type ArtistSightingRow = {
  concertId: string
  eventId: string
  date: string
  place: string
  coArtists: Array<{ key: string; name: string }>
  // deferred journal facts — typed null/optional, not required in v0 UI
  notesSnippet?: string | null
  stageName?: string | null
}

type ArtistPage = {
  key: string
  preferredName: string
  attendedCount: number
  enrichment: ArtistEnrichment  // all null in v0
  sightings: ArtistSightingRow[]
}
```

v0 never populates `enrichment.*`. Layout reserves stacked slots (image → description → genre) that stay inert / non-announced as content.

## AD-AP-2 — Store and read seams [ADOPTED]

- **Binds:** remote load, loading/error/retry, CAP-1
- **Prevents:** page `$fetch` / direct Supabase; relying on windowed `useEventsStore` concert slices (incomplete for full history + bill mates)
- **Rule:** Add `app/stores/artist-page.ts` (`useArtistPageStore`). Async actions return `{ data, error }` and clear `loading` in `finally`.

### Reads

1. **Concerts for assembly** — one RLS-scoped list that includes at least `id, event_id, artist, date, place` for concerts the signed-in user may see (owned + joined Events). Prefer a dedicated domain list in `shared/domain/concerts.ts` (e.g. extend the souvenirs select with `event_id`, or a narrowly named `listArtistJournalConcerts`). Do **not** N+1 `listConcertsForEvent` per sighting if the flat list already contains bill mates.
2. **Attendance** — existing `listMyAttendance` (effective attended semantics stay in the attendance domain / board as today).
3. **Enrichment** — no store action and no API in v0. Future story may add a seam without changing `/artists/[key]` or the history contract.

### Store state (minimal)

- `page: ArtistPage | null` (or last built for `key`)
- `key`, `loading`, `error`
- `load(key)` / `retry()` → fetch concerts + attendance → `buildArtistPage` → set `page`
- Pages call store actions only; local refs for UI chrome only.

`useEventsStore` stays the Event/Concert mutation + list surface. Artist page may later share cached attendance if useful, but v0 correctness must not depend on Home/Concerts having already loaded every bill.

## AD-AP-3 — Route, auth, key resolution [ADOPTED]

- **Binds:** CAP-1, CAP-2, auth-only
- **Prevents:** public `/artists` / Shared List artist URL; souvenirs nesting; divergent keys between entry points
- **Rule:**
  - Page: `app/pages/artists/[key].vue` with `definePageMeta({ middleware: 'auth' })`.
  - Path: `/artists/{key}` — first-class; not under `/souvenirs`.
  - Resolve `key` from `route.params.key`: decode URI component, then normalize with `placeNameKey` (trim, collapse inner spaces, lower-case). Empty key → empty/error UI, not a public catalog lookup.
  - Entry links from Home, Concerts, Event bill (and optional souvenirs returning) use the **same** helper, e.g. `/artists/${encodeURIComponent(placeNameKey(artistName))}` (or a tiny util wrapping that). Tap is allowed for `going` / unset / `attended`.
  - Sighting Event control → `/e/{eventId}` (existing opaque Event URL).
  - Back navigation: browser/history back to the previous journal surface — do not hard-wire “back to souvenirs.”
  - App chrome: extend `showAppChrome` regex in `app/app.vue` to include `artists` so nav/chrome match other journal pages. Add `surfaceNameForRoute` label (e.g. preferred name when known, else a generic “Artist”).
  - No Shared List / anonymous artist route in v0. Auth redirect continues to send signed-out users to `/login?redirect=…`.

## AD-AP-4 — Test seams [ADOPTED]

- **Binds:** SPEC test plan; repo test discipline
- **Prevents:** untested co-artist / key / auth edges
- **Rule:**

### Unit (`tests/unit`)

- `artist-page` domain: preferred name + count; attended-only sightings; chronological order; `placeNameKey` space collapse; co-artists same Event + same day + attended-only; exclude page artist; exclude `going`/`missed`/unset for page-artist rows.
- Store: load success/failure/retry; enrichment fields remain null; no enrichment fetch invoked.
- Route/chrome/entry: page declares `middleware: 'auth'`; artist name links on Home / Concerts / Event bill (and optional souvenirs) resolve via `placeNameKey`; chrome allows `/artists`.

### E2E (`tests/e2e`, local Supabase only)

- Signed-in owner: open artist from an Event bill name → sees attended history and co-artists from that night’s bill → opens Event via sighting link.
- Signed-out: `/artists/{key}` redirects to login.
- Isolation: another user’s journal is not visible (RLS).
- Empty history: tappable when only `going` → page loads with empty history copy + empty enrichment region.

## AD-AP-5 — Migration [ADOPTED]

- **Binds:** schema constraint “no catalog table in v0 if avoidable”
- **Prevents:** premature artist catalog / enrichment tables
- **Rule:** **No migration expected for v0.** Assembly is app-side over existing `concerts` + `attendance` (+ Event membership visibility via RLS). Enrichment stays nullable view-model fields. Call out only if implementation discovers an unavoidable need (none known: `event_id` already on concerts; attendance already listed).

## Consistency conventions (this slice)

| Concern | Convention |
| --- | --- |
| Module | `shared/domain/artist-page.ts` (pure); concert list helper in `concerts.ts` |
| Store | `app/stores/artist-page.ts` |
| Page | `app/pages/artists/[key].vue` |
| Key | `placeNameKey` only; encode in URLs |
| Attendance fold | `attended` only for page sightings and co-artists |
| Enrichment | null slots; no fetch |
| Copy / a11y | one `h1`; history as a list; enrichment not announced as real content; skeleton + `aria-busy`; error + retry |

## Structural seed (files to add)

```text
shared/domain/artist-page.ts
app/stores/artist-page.ts
app/pages/artists/[key].vue
tests/unit/artist-page.spec.ts          # domain (+ store/route assertions as needed)
tests/e2e/artist-page.spec.ts
# small touch-ups: app/app.vue chrome regex, surface-name.ts, entry link sites
```

## Deferred

- Catalog / external enrichment fetch and persistence.
- Public or Shared List artist URL.
- Unifying `sameIdentityArtist` whitespace with `placeNameKey`.
- MCP artist tools; admin merge of artist identity.
- Genres/catalog UUID as route key.
- Notes snippet / stage on the sighting row UI (model may reserve fields).

## Open questions

None for build — Pierre locked the three SPEC open questions on 2026-12-19.
