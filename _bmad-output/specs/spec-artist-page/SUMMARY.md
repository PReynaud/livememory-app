<<<<<<< HEAD
# Artist page — summary (docs pack 2026-12-19)

1. Path: `_bmad-output/specs/spec-artist-page/` — SPEC (accepted), UX, ARCHITECTURE, memlog.
2. Why: first-class private artist surface — journal history + room for later enrichment.
3. Route: `/artists/[key]` (not under `/souvenirs`); auth middleware; chrome + surface name.
4. Entry: Home / Concerts / Event bill artist name (tappable even when `going` / unset); souvenirs returning optional.
5. History row: date, place, Event link, co-artists (same Event bill + same calendar day, owner also attended).
6. v0 journal-first attended fold; enrichment slots empty (image, description, genre seams, `aria-hidden`).
7. Identity: locked `placeNameKey` for URL + grouping; domain builder in `shared/domain/artist-page.ts`.
8. Store: `useArtistPageStore` assembles via flat RLS concert list + attendance (no migration).
9. No Shared List public artist page; no external fetch in v0.
10. Open questions closed by Pierre go (key, co-artists attended-only, tappable when not yet attended).
=======
# Artist page SPEC — summary (accepted 2026-12-19)

1. Path: `_bmad-output/specs/spec-artist-page/SPEC.md` (Pierre go; status accepted).
2. Why: first-class private artist surface — journal history + room for later enrichment.
3. Route: `/artists/[key]` (not under `/souvenirs`).
4. Entry: Home / Concerts / Event bill artist name (tappable even when `going` / unset); souvenirs returning optional.
5. History row: date, place, Event link, co-artists (same Event bill + same calendar day, owner also attended).
6. v0 journal-first attended fold; enrichment slots empty (image, description, genre seams).
7. Identity: locked `placeNameKey` for URL + grouping.
8. No Shared List public artist page; no external fetch in v0.
9. Open questions closed by Pierre go (key, co-artists attended-only, tappable when not yet attended).
10. Next process: design agent, then/with architecture, then implement, then review — no blind coding.
>>>>>>> origin/main
