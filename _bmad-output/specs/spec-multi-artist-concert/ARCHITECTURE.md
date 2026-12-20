---
name: LiveMemory multi-artist Concerts
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: layered-nuxt-postgres-kernel
scope: Multi-artist Concerts v1 (SPEC-multi-artist-concert CAP-1..CAP-3)
status: final
created: 2026-12-19
updated: 2026-12-19
binds: [CAP-1, CAP-2, CAP-3]
sources:
  - _bmad-output/specs/spec-multi-artist-concert/SPEC.md
  - /home/ubuntu/.orca/bots/livememory-leader/memory/multi-artist-go-decisions.md
  - _bmad-output/planning-artifacts/architecture/architecture-livememory-2026-08-17/ARCHITECTURE-SPINE.md
  - _bmad-output/specs/spec-artist-page/ARCHITECTURE.md
companions: []
---

# Architecture — LiveMemory multi-artist Concerts (v1)

Lean feature spine. Inherits the parent LiveMemory spine and the artist-page spine; this note only fixes what two implementers of multi-artist Concerts could choose incompatibly.

## Inherited invariants (read-only)

| Inherited | From parent | Binds here |
| --- | --- | --- |
| AD-1 shared domain + Postgres kernel; pages → Pinia → `shared/domain` → user-scoped Supabase | LiveMemory `ARCHITECTURE-SPINE.md` | All Concert / Attendance / MCP mutations |
| AD-2 Shared List public view; no notes on public list | LiveMemory spine | Dense label still from Concert display string |
| AD-3 effective Attendance (going→attended on read) | LiveMemory spine | One Attendance per User×Concert; folds use effective `attended` |
| AD-4 / AD-15 MCP + embedded agent as adapters over domain | LiveMemory spine | MCP parity after UI CRUD |
| AD-7 civil Europe/Paris dates; UUID ids | LiveMemory spine | Unchanged |
| AD-9 Stages are rows; identity includes Stage/Scene | LiveMemory spine | Timed unique key still includes stage |
| AD-10 Concert identity outcomes (`created` / `attached` / `needs_choice` / `impossible_place`) | LiveMemory spine | Artist side of key becomes ordered set (AD-MA-2) |
| AD-AP-* artist page fold / store / route | artist-page `ARCHITECTURE.md` | Sightings expand to per-name junction (AD-MA-5) |

## Locked product defaults (Pierre 2026-12-19)

1. **Dense bill label:** keep a joined display string (e.g. `"A and B"`); names tappable where entry links exist.
2. **Partial identity:** different ordered artist sets at the same date/time/stage → **create** (no partial attach of singleton onto multi-artist).
3. **Migration:** manual Edit only; never auto-split `&` / `and` / `+` (Zeal & Ardor). Soft “looks like 2 artists” out of v1.
4. **Soirée:** “Add another artist → N Concerts” unchanged; collab is multi-artist fields on **one** Concert.

## Design paradigm (this slice)

Same layered Nuxt + Postgres kernel. Junction table is the artist-side source of truth; `concerts.artist` is a denormalized dense-label cache. Identity, MCP, and artist-page all read the ordered name list (or an equivalent domain projection), never invent a second split of the display string.

```mermaid
flowchart LR
  ui["Add/Edit sheets"]
  store["useEventsStore + sheet stores"]
  domain["shared/domain/concerts + concert-identity"]
  mcp["MCP create/update/list"]
  pageStore["useArtistPageStore"]
  artistDom["shared/domain/artist-page + souvenirs"]
  db["concerts + concert_artists + attendance + RLS"]
  ui --> store
  store --> domain
  mcp --> domain
  pageStore --> artistDom
  pageStore --> domain
  domain --> db
  artistDom -.->|"pure fold"| pageStore
```

```mermaid
erDiagram
  concerts ||--o{ concert_artists : has
  concerts ||--o{ attendance : "one per user"
  concert_artists {
    uuid concert_id
    int position
    text name
  }
```

## AD-MA-1 — Schema: ordered junction + display cache [ADOPTED]

- **Binds:** CAP-1, CAP-3; migrations; RLS
- **Prevents:** JSON/array-only artist storage; primary/secondary columns; display string as source of truth; silent auto-split backfills
- **Rule:**
  - Add `public.concert_artists` (`concert_id` FK → `concerts.id` ON DELETE CASCADE, `position` int 1-based, `name` text not null). Unique `(concert_id, position)`. Unique case-insensitive `(concert_id, lower(btrim(name)))` so duplicate names on one Concert are rejected at the kernel.
  - **Authoritative artists** = ordered junction rows. Every Concert has ≥1 row (singleton = one row at position 1).
  - Keep `concerts.artist text not null` as the **dense display cache** only. Domain (or a trigger owned by the same write path) sets it from ordered names joined with `" and "` (English, matching SPEC examples). Readers that need a single label (Shared List, dense Home/Concerts rows) continue to use `concerts.artist`. Readers that need named artists (identity, artist page, tappable names, MCP list) use the junction / domain projection.
  - **SQL backfill (required, non-product):** for each existing Concert, insert one junction row `(concert_id, 1, btrim(artist))`. Do **not** parse `&` / `and` / `+`. Legacy collab strings stay one junction name until the owner manually Edits (CAP-3).
  - Replace timed unique index `concerts_owner_artist_date_time_stage_idx` so the artist side is a **stable normalized identity key** derived from the ordered lowercased trimmed names (e.g. generated/maintained column `artist_identity_key` on `concerts`, delimiter that cannot appear in a normalized name, or equivalent). Do **not** unique-guard on the display cache alone (would diverge from ordered-set identity).
  - After cutover, no code path may treat bare `concerts.artist` as the identity or fold key for named artists.

### RLS

- Enable RLS on `concert_artists`. SELECT/INSERT/UPDATE/DELETE for `authenticated` only when the caller may mutate/select the parent Concert under existing concert policies (owner journal; same Event visibility as today for SELECT). Prefer policies that `exists (select 1 from concerts where …)` rather than duplicating Event rules.
- `attendance` stays `unique (user_id, concert_id)` — no per-artist Attendance table or columns in v1.
- Shared List view continues to project `concerts.artist` (cache). No requirement to expose junction rows publicly in v1.

## AD-MA-2 — Identity uses the ordered artist set [ADOPTED]

- **Binds:** CAP-2; AD-10 amendment; UI + MCP
- **Prevents:** attach via partial name overlap; string-blob identity on the display cache; UI/MCP divergence
- **Rule:**
  - Amend `shared/domain/concert-identity.ts` (and callers in `concerts.ts`) so the artist side of the key is the **ordered list of names**, compared case-insensitively per position (`sameIdentityArtists(left[], right[])`). Length or any position mismatch → different set.
  - Candidate load for identity must filter/compare by that ordered set (or `artist_identity_key`), not `sameIdentityArtist(singleString)`.
  - Outcomes unchanged: timed same-set + stage → attach / impossible_place by Place; untimed same-set overlap → `needs_choice`; **different set at same slot → `created`** (Pierre partial-identity default).
  - `concertIdentityUnchanged` compares ordered sets + date + clock + stage.
  - Soirée / multi-Concert create stays N domain `createConcert` calls (one artist each). Collab is one call with `artists.length ≥ 2`.

## AD-MA-3 — Domain APIs and Pinia seams [ADOPTED]

- **Binds:** CAP-1..CAP-3; AD-1
- **Prevents:** sheet/MCP writing junction SQL; two create paths with different artist shapes
- **Rule:**
  - Extend `CreateConcertInput` / `UpdateConcertInput` in `shared/domain/concerts.ts` to accept `artists: string[]` (length ≥ 1 after trim/filter). Keep `artist?: string` as singleton compat: if only `artist` is provided, treat as `artists: [artist]`. Prefer `artists` when both appear.
  - Validation in domain: ≥1 non-empty name; drop empty collaborator slots; reject case-insensitive duplicate names on the same Concert; never split a single field on `&` / `and` / `+`.
  - Persist: write/replace junction rows in position order + set display cache + maintain `artist_identity_key` in the same domain write (transactional via sequential client calls acceptable if unique races still use existing attach retry). Catalog autocomplete continues to record **each** named artist string (not only the joined label).
  - Concert list/select shapes used by UI expose `artists: string[]` (ordered) plus `artist` display cache for dense labels. Update `CONCERT_VISIBLE_COLUMNS` / mappers accordingly (join or secondary select — domain owns the assembly).
  - **Pinia:** mutations stay on `useEventsStore` (`createConcert` / `updateConcert`). `useAddConcertSheetStore` / Add sheet distinguish **collab** (multiple artists → one Concert) from **soirée** (multiple artists → N Concerts) with explicit UI control copy — do not silently merge the two intents. Edit sheet gains the same ordered multi-artist fields; that Edit path is the only v1 collab-string migration.
  - Pages/components do not query `concert_artists` directly.

## AD-MA-4 — MCP parity [ADOPTED]

- **Binds:** CAP-2, CAP-6 parity; AD-4
- **Prevents:** MCP-only single-string identity after UI supports multi-artist
- **Rule:** After UI CRUD exists:
  - `create_concert` / `update_concert` accept ordered `artists: string[]` (min 1). Lone `artist` remains accepted and maps to `artists: [artist]`.
  - Tool handlers call the same domain inputs as the store (no parallel SQL).
  - Identity outcomes use the ordered set (AD-MA-2).
  - `list_concerts` (and any Shared List MCP payloads that include Concerts) expose ordered `artists` in addition to the legacy `artist` display string.

## AD-MA-5 — Artist page and souvenirs query impact [ADOPTED]

- **Binds:** CAP-1 success; AD-AP-1/2 amendment
- **Prevents:** folding on concatenated display string; missing same-Concert co-artists; N+1 per artist name without a shared projection
- **Rule:**
  - Expand `ArtistPageConcertInput` / journal list rows to carry `artists: string[]` (ordered). `listArtistJournalConcerts` (and souvenirs list) must return named artists from the junction, not only `concerts.artist`.
  - **Sighting:** include a Concert when attendance is `attended` and **any** named artist’s `placeNameKey(name) === page key`.
  - **Preferred spelling / counts:** aggregate per named artist key across junction names (same majority-spelling idea as today).
  - **Co-artists on a sighting:** (1) other names on the **same Concert** junction, plus (2) names from other Concerts on the same `event_id` + same `date` that the owner also attended — exclude the page artist key. Attended-only rule unchanged for (2).
  - Entry links: each **named** artist is tappable via `placeNameKey(name)`; dense row may still show the joined `artist` label.
  - `shared/domain/souvenirs.ts` folds attended counts / returning artists by each junction name the same way (stop treating unmigrated `"A and B"` display strings as one fake key once the owner splits them; until then one junction name keeps today’s behavior).

## AD-MA-6 — Tests [ADOPTED]

- **Binds:** SPEC acceptance checklist; repo test discipline
- **Prevents:** untested create-on-different-set; auto-split regressions; artist-page double sighting gaps
- **Rule:**
  - **Unit:** junction validation; display join; identity same-set attach / different-set create (singleton vs multi); unique-key normalization; artist-page double sighting + same-Concert co-artists; souvenirs per-name fold; band-name strings not split by domain helpers.
  - **Migration check:** latest migration applies on representative existing Concert rows (backfill + index rebuild; catch SQLSTATE 55006).
  - **E2E (local Supabase):** collab create one Concert + one Attendance credits two artist pages; Edit migrates a legacy single-string row into two names; soirée still creates N Concerts; Zeal & Ardor remains one artist through Add/Edit.

## Consistency conventions (this slice)

| Concern | Convention |
| --- | --- |
| Source of truth | `concert_artists` ordered by `position` |
| Dense label | `concerts.artist` = `names.join(' and ')` |
| Identity compare | ordered case-insensitive names / `artist_identity_key` |
| Attendance | still `(user_id, concert_id)` only |
| Domain entry | `shared/domain/concerts.ts` + `concert-identity.ts` |
| Stores | `useEventsStore`; sheet stores for UI protocol; `useArtistPageStore` for folds |
| MCP | `artists[]` + singleton `artist` |
| No auto-split | no heuristic parse of `&` / `and` / `+` anywhere in v1 |

## Structural seed

```text
supabase/migrations/<timestamp>_concert_artists.sql
  # table + RLS + backfill + artist_identity_key + replace timed unique index
  # refresh shared_list_concerts only if column list/types require it
shared/domain/concert-identity.ts   # ordered-set compare
shared/domain/concerts.ts           # create/update/list + junction writes
shared/domain/artist-page.ts        # multi-name sighting + co-artists
shared/domain/souvenirs.ts          # per-name fold
app/stores/events.ts                # pass artists[]
app/stores/add-concert-sheet.ts     # collab vs soirée protocol
app/components/AppAddConcertSheet.vue / Edit sheet
server/utils/mcp-server.ts + mcp-log-tools.ts
app/types/database.types.ts         # pnpm db:types
tests/unit/* + tests/e2e/*
```

## Deferred

- Soft “looks like two artists” Edit suggestion.
- Auto-split / bulk rewrite of historical `"X and Y"` rows.
- Per-artist Attendance, notes, or Stage on one Concert.
- Public Shared List exposure of junction `artists[]` (dense `artist` string enough for v1).
- Canonical artist DB / merge UI.
- Changing soirée multi-Concert create into multi-artist Concerts.

## Open questions

None for build — Pierre locked the product defaults on 2026-12-19. Implementers pick only mechanical details inside AD-MA-1 (exact identity-key representation and whether display cache is trigger-maintained vs domain-written), without changing the invariants above.
