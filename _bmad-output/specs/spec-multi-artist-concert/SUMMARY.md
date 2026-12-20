# Multi-artist Concerts — summary (accepted Go 2026-12-19)

1. Path: `_bmad-output/specs/spec-multi-artist-concert/` — SPEC.md (accepted), SUMMARY.md, ARCHITECTURE.md (feature spine).
2. Trigger: real collabs on one performance (ArcTanGent “Cult of Luna and Julie Christmas”, “Jo Quail and The Crossbones Ensemble”) — not band names with `&` / `and`.
3. Locked model: ordered `concert_artists` junction; Attendance per User × Concert; each named artist gets an artist-page sighting when attended.
4. Locked defaults: dense joined `"A and B"` label (names tappable); different artist sets create (no partial attach); migration = manual Edit only (no soft suggest, never auto-split Zeal & Ardor).
5. Soirée “Add another artist → N Concerts” unchanged; collab uses multi-artist fields on one Concert; MCP `artists[]` + singleton `artist` compat.
6. Architecture: `_bmad-output/specs/spec-multi-artist-concert/ARCHITECTURE.md` — schema/RLS, domain + Pinia seams, ordered-set identity, artist-page/souvenirs impact, MCP parity (AD-MA-1…AD-MA-6). Ready for implementation stories; this architecture pass was docs only.
