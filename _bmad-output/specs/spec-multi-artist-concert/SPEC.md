---
id: SPEC-multi-artist-concert
status: accepted
accepted: 2026-12-19
companions: []
sources:
  - ../spec-livememory/SPEC.md
  - ../spec-livememory/entities.md
  - ../spec-artist-page/SPEC.md
  - ../../../shared/domain/concert-identity.ts
  - ../../../shared/domain/artist-page.ts
  - ../../../shared/domain/souvenirs.ts
  - ../../../app/components/AppAddConcertSheet.vue
  - ../../../server/utils/mcp-server.ts
---

> **Canonical contract.** Lean accepted SPEC for multi-artist Concerts. Pierre go 2026-12-19 locked the three open defaults below. Parent contracts stay authoritative for single-artist Concerts, Attendance, and Event Bill rules unless this SPEC explicitly amends them. Implement only after design/architecture as needed — this pass is the locked product contract, not code.

# LiveMemory — multi-artist Concerts (v1)

## Why

Some real shows are one Concert with two (or more) distinct named artists billed together — not two separate performances, and not a band whose legal name contains `&` or `and`. Triggering ArcTanGent cases: **"Cult of Luna and Julie Christmas"** and **"Jo Quail and The Crossbones Ensemble"**. Today `concerts.artist` is a single free-text string, so those nights fold as one fake artist key on the artist page and souvenirs; splitting them into two Concert rows would invent two attendable slots for one performance. Pierre chose the **real multi-artist Concert** model (one Concert row, multiple named artists).

## Current model (brownfield)

| Area | Today |
| --- | --- |
| Storage | `concerts.artist text not null` — one free-text name |
| Attendance | `attendance` unique `(user_id, concert_id)` — one status per User per Concert |
| Identity | Owner journal: case-insensitive artist + date + clock + Stage/Scene; timed match attaches; Place mismatch refuses; untimed overlap asks attach-or-create (`shared/domain/concert-identity.ts`; unique index on timed rows) |
| Add sheet | After first Artist, **Add another artist** adds rows; **one Save creates N Concerts** (soirée / lineup), not N artists on one Concert |
| Edit sheet | Single artist field; no multi-artist control |
| Artist page / souvenirs | Fold by `placeNameKey(concert.artist)`; co-artists = other **Concert rows** same Event + same calendar day + owner also attended |
| MCP | `create_concert` / `update_concert` take a single `artist` string |

Parent SPEC already allows multi-act **nights** as many Concerts on one Event. This SPEC covers the rare case where **one performance** has multiple distinct artists.

## Data model (locked v1)

Options considered: junction table, ordered JSON/array, primary+secondary columns, heuristic string split. **Locked: Option A — ordered `concert_artists` junction** (`concert_id`, `position` 1-based, `name`).

- Keep **one Concert** for the collaborative performance.
- Keep a denormalized joined display string on `concerts` (e.g. `"Cult of Luna and Julie Christmas"`) written from the ordered list for dense lists / Shared List; singleton writes the single name. Drop bare `concerts.artist` as source of truth only after every reader uses the junction — v1 may keep it as that display cache.
- Singleton Concerts remain one junction row (or equivalent) so all readers share one path.
- Do **not** auto-parse or auto-split band names.

## Attendance

**Still one Attendance per User per Concert.** Marking `going` / `attended` / unset applies to the whole performance. There is no per-artist-line Attendance in v1 — that would recreate the split-row model.

Consequence: attending a multi-artist Concert credits **every named artist** on that Concert for artist-page history and souvenirs attended counts (one night, multiple sightings keys).

## Artist page

- Each named artist on a multi-artist Concert produces a **sighting for that night** when the owner’s Attendance on that Concert is `attended`.
- `placeNameKey` remains the URL + grouping key **per artist name**, not per concatenated billing string.
- **Co-artists** on a sighting: (1) other artists listed on the **same Concert**, plus (2) other Concert artists on the same Event bill and same calendar day that the owner also attended — same attended-only rule as SPEC-artist-page. Exclude the page artist.
- Entry taps from Home / Concerts / Event bill remain tappable per **named** artist (not only the concatenated display string).

## Concert identity / attach

Amend parent identity so the artist side of the key is the **ordered multi-artist set**, not a single free-text blob:

- Same owner + **same ordered artist names** (case-insensitive per name) + date + clock + Stage/Scene → attach (do not insert a second Concert).
- Same owner/date/time/stage with a **different** artist set → **create** a distinct Concert (do not attach a singleton onto a multi-artist Concert, and do not refuse). Subject to existing Place rules.
- Unique timed index must cover the multi-artist identity (implementation detail: stable normalized key from ordered lowercased names, or equivalent constraint via junction).
- Soirée / festival lineups stay **separate Concert rows** (unchanged). Multi-artist is only when the owner intentionally lists collaborators on **one** Concert.

## Migration of existing `"X and Y"` rows

| Approach | v1 stance |
| --- | --- |
| **Manual owner edit** | **Locked:** owner opens Edit, replaces the single string with two (or more) artist fields; Save rewrites junction + display. |
| Soft “looks like two artists” suggestion | **Out of v1.** |
| Auto-split on `&` / `and` | **Forbidden** — would destroy band names (Zeal & Ardor, Pil & Bue, etc.). |

No bulk silent rewrite. No import from old LiveMemory DBs (parent non-goal).

## UI — Add / Edit sheet

- **Collab on one Concert:** multiple artist fields on a **single** Concert (ordered). First field required; control to add/remove collaborator rows (minimum copy distinction from soirée).
- **Soirée / multiple acts:** keep today’s behavior — **Add another artist** (or equivalent) creates **additional Concerts** sharing Event/date/time/Place/Stage.
- Edit Concert: support the same ordered multi-artist fields; editing artists re-runs identity against the ordered set; this is the v1 migration path for legacy collab strings.
- Required validation: at least one non-empty artist; empty collaborator rows ignored; duplicate names on the same Concert rejected (case-insensitive).
- **Dense bill / Shared List label (locked):** keep a joined display string (e.g. `"A and B"`); individual names remain tappable where entry links exist.

## MCP parity

After UI CRUD exists for multi-artist Concerts:

- `create_concert` / `update_concert` accept an ordered `artists: string[]` (length ≥ 1). A lone `artist` string remains accepted as a singleton for compatibility and maps to `artists: [artist]`.
- Identity outcomes (`created`, `attached`, `needs_choice`, `impossible_place`) use the ordered artist set; different sets create, not attach.
- `list_concerts` (and Shared List payloads) expose ordered artists, not only the legacy single string.
- Same access control and validation as the acting User’s UI rights (parent CAP-6).

## Capabilities

- **CAP-1**
  - **intent:** An Event owner can record one Concert that names two or more distinct artists for a single collaborative performance.
  - **success:** Saving ordered artists persists one Concert id; Attendance remains one row per User; each artist’s `placeNameKey` page lists that night when attended.
- **CAP-2**
  - **intent:** Concert create/attach identity and MCP mutations treat the ordered artist set as the artist side of the journal key, matching the UI.
  - **success:** Timed same-set + stage attaches; different set creates (including singleton vs multi-artist); UI and MCP offer the same attach-or-create choice when untimed overlap applies to the same set.
- **CAP-3**
  - **intent:** Owners can migrate a legacy single-string collab billing into real multi-artist fields without the product auto-splitting band names.
  - **success:** Manual Edit can turn `"Cult of Luna and Julie Christmas"` into two named artists on one Concert; strings like `"Zeal & Ardor"` are never auto-split by `&` / `and` heuristics.

## Constraints

- One Concert = one performance = one Attendance per User (v1).
- Ordered artist list is authoritative; dense display string is derived/cached joined form (e.g. `"A and B"`).
- Do not auto-parse or auto-split band names on `&`, `and`, `+`, or similar.
- Different ordered artist sets at the same identity slot create a new Concert; they do not attach or refuse solely for partial-name overlap.
- Multi-act nights remain multiple Concerts; this feature does not replace Event Bills.
- Artist page / souvenirs fold each named artist via `placeNameKey`; concatenated legacy strings stop being a single fake artist once migrated.
- Factory stack and test discipline unchanged (Nuxt 4, Pinia, SQL migrations + RLS, Vitest + Playwright on local Supabase).
- Parent Concert identity Place / Stage / Event rules still apply.

## Non-goals

- Auto-splitting free-text `"X and Y"` / `"X & Y"` / `"X + Y"` into artists (band-name hazard).
- Soft “looks like two artists” Edit suggestion in v1.
- Per-artist Attendance, notes, or Stage on the same Concert.
- Canonical artist database, merge UI, or MCP artist-admin tools.
- Changing festival / soirée “many Concerts on one Event” into one multi-artist Concert.
- Forcing every historical `"… and …"` row to migrate in v1.
- Public / Shared List artist pages (still SPEC-artist-page non-goal).

## Acceptance checklist

- [x] Pierre go with Option A (`concert_artists`) and the three locked defaults (2026-12-19).
- [ ] Schema: ordered artists per Concert; singleton path shared; RLS follows Concert ownership.
- [ ] Attendance remains `(user_id, concert_id)` only; attending credits every named artist for folds.
- [ ] Artist page: each named artist gets an attended sighting; co-artists include same-Concert collaborators + same-day attended bill mates.
- [ ] Identity + unique timed constraint use ordered artist set; different sets create; UI and MCP parity.
- [ ] Dense lists keep joined `"A and B"` label; names tappable where entry links exist.
- [ ] Add sheet: collab fields on one Concert **and** preserved multi-Concert soirée flow (no silent merge of the two intents).
- [ ] Edit sheet: multi-artist fields; manual migration of legacy collab strings works (no soft suggest in v1).
- [ ] No auto-split of Zeal & Ardor / Pil & Bue–class names.
- [ ] MCP `artists[]` (with singleton `artist` compat) lists/returns ordered names.
- [ ] Unit + e2e cover collab create, identity create-on-different-set, artist-page double sighting, and non-split band name.

## Success signal

Owner logs **"Cult of Luna and Julie Christmas"** as one Concert with two artists, sets Attendance once, and both Cult of Luna and Julie Christmas artist pages show that ArcTanGent night — while **"Zeal & Ardor"** remains a single artist.

## Assumptions

- Collab multi-artist Concerts are rare relative to single-artist rows and multi-Concert soirées.
- Two artists cover the triggering cases; v1 still allows more than two on the ordered list.
- Parent entities.md wording “one artist or group” is amended by this SPEC.

## Locked defaults (Pierre go 2026-12-19)

1. **Dense bill label:** keep a joined display string (e.g. `"A and B"`) in lists; names remain tappable where entry links exist.
2. **Partial identity:** timed singleton vs Concert with a different artist set (e.g. `Cult of Luna` vs `[Cult of Luna, Julie Christmas]`) → **create** a new Concert; do not attach.
3. **Migration:** manual Edit only in v1 (no silent rewrite; no auto-split of band names like Zeal & Ardor). Soft “looks like two artists” suggestion is out of v1.

## Open Questions

None — the three former open questions are resolved by the locked defaults above.
