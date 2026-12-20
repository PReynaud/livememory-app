# LiveMemory — Technical Debt Register

**Audit date:** 2026-12-20  
**Rule:** Items below are **proposals and observations**. Do **not** implement major refactors or architectural changes without human validation.

**Legend:** Confirmed | Potential risk | Recommendation | Needs investigation  

**Priority** combines impact × urgency (1 = address soonest in planning).

Skills: architecture-spine awareness (**bmad-architecture**), review prioritization (**bmad-review**), RLS expectations (**supabase-postgres-best-practices**).

---

## P1 — Monolithic events orchestration

| Field | Content |
| --- | --- |
| **Classification** | Confirmed size/complexity; Recommendation to split |
| **Evidence** | `app/stores/events.ts` ~1230 LOC; couples events, concerts, attendance, souvenirs, membership helpers; `shared/domain/concerts.ts` ~1880 LOC |
| **Impact** | High regression cost; hard reviews; onboarding friction; mixed failure modes in one store |
| **Urgency** | Medium–High as features continue (artists, multi-artist, souvenirs) |
| **Proposal** | Extract bounded Pinia stores or domain facades (concerts, attendance, souvenirs) keeping `{ data, error }` API; add characterization tests before moves |
| **Owner decision needed** | Yes — approve seam boundaries before coding |

---

## P2 — Framework / advisory upgrade lag (Nuxt &lt; 4.6.4)

| Field | Content |
| --- | --- |
| **Classification** | Confirmed locked on `nuxt@4.5.2`; advisory Low severity; practical exploitability Needs investigation |
| **Evidence** | Lockfile; GHSA-hf59-9xwc-2g4p; no `NuxtIsland`/`v-html` found in `app/` |
| **Impact** | Security hygiene + access to patched Nitro; Renovate already blocks automerge |
| **Urgency** | Medium (Low CVSS but patch exists; Node engine constraints) |
| **Proposal** | Human-approved Nuxt + `@nuxt/ui` PR per `renovate.json` notes; run full CI/e2e |
| **Owner decision needed** | Yes — Node/Vercel engine readiness |

---

## P3 — MCP / OAuth / agent surface complexity

| Field | Content |
| --- | --- |
| **Classification** | Confirmed large surface; Potential risk if misconfigured in prod |
| **Evidence** | `server/api/mcp`, `server/api/oauth/*`, `server/api/agent/*`, many `SECURITY DEFINER` OAuth RPCs, CORS `*`, service-role minting, AES credential at rest, 30-day access tokens (`20261114180000_oauth_access_token_thirty_days.sql`) |
| **Impact** | High blast radius if secrets missing/wrong or token theft; operational 500s without service role (documented) |
| **Urgency** | Medium ongoing |
| **Proposal** | Security design review checklist (secrets on Vercel, token lifetime, CORS, refresh reuse tests already present — extend threat model doc); optional ADR for token lifetime |
| **Owner decision needed** | Yes — product need for 30-day tokens and open CORS |

---

## P4 — Dependency major backlog + noisy audit totals

| Field | Content |
| --- | --- |
| **Classification** | Confirmed gated majors; Potential risk from untriaged transitive advisories |
| **Evidence** | `renovate.json` gates; `pnpm audit` 150+ findings mostly tooling |
| **Impact** | Future forced upgrades become emergency work; alert fatigue |
| **Urgency** | Medium |
| **Proposal** | Quarterly human-approved upgrade trains (test stack, Pinia, supabase CLI); triage prod-reachable vulns only |
| **Owner decision needed** | Yes — schedule and risk appetite |

---

## P5 — Missing ADRs despite domain-doc guidance

| Field | Content |
| --- | --- |
| **Classification** | Confirmed `docs/adr/` absent; Notion used for decisions per `AGENTS.md` |
| **Evidence** | `docs/agents/domain.md` expects ADRs; `ls docs/adr` fails |
| **Impact** | Agents/humans rediscover security and schema decisions; Notion may not be visible to all tooling |
| **Urgency** | Low–Medium |
| **Proposal** | When next cross-cutting decision lands, start `docs/adr/` **or** formally document “Notion is SoT, no ADR folder” |
| **Owner decision needed** | Yes — choose source of truth |

---

## Additional debt items

### D6 — Agent encryption secret fallback to service role material

| Field | Content |
| --- | --- |
| **Classification** | Confirmed code path; Potential risk if dedicated key unset in prod |
| **Evidence** | `resolveAgentEncryptionSecret(dedicated, fallback)` in `agent-crypto.ts` / connections using `serviceRoleKey` as fallback candidate |
| **Impact** | Couples DB admin secret to credential encryption if misconfigured |
| **Urgency** | Medium |
| **Proposal** | Require dedicated `AGENT_CREDENTIAL_ENCRYPTION_KEY` in production; fail closed (already throws on placeholders) |
| **Owner decision needed** | Confirm Vercel env set |

### D7 — Vitest resolves Vue/h3 via scanning `.pnpm` store

| Field | Content |
| --- | --- |
| **Classification** | Confirmed fragile helper in `vitest.config.ts` (`pnpmPackage`) |
| **Impact** | Unit tests break if store layout changes or packages missing |
| **Urgency** | Low until it flakes |
| **Proposal** | Prefer stable aliases / `vite-tsconfig-paths` once Nuxt test-utils major lands |

### D8 — Color mode / product always dark

| Field | Content |
| --- | --- |
| **Classification** | Confirmed `colorMode.preference: 'dark'` and `html` class dark in `app.vue` |
| **Impact** | Product choice, not defect; debt only if light mode is demanded later |
| **Urgency** | None unless roadmap says otherwise |

### D9 — E2E single browser (Chromium only)

| Field | Content |
| --- | --- |
| **Classification** | Confirmed `playwright.config.ts` projects |
| **Impact** | WebKit/Firefox issues undetected |
| **Urgency** | Low for personal app; raise if public shared-list traffic grows |
| **Proposal** | Optional secondary project in CI (cost tradeoff) |

### D10 — Shared-list security_invoker view + definer RPCs

| Field | Content |
| --- | --- |
| **Classification** | Confirmed intentional pattern in migrations |
| **Impact** | Correct if grants stay tight; easy to break in future migrations |
| **Urgency** | Review whenever touching shared-list SQL |
| **Proposal** | Checklist item in `CODE_REVIEW.md` (already mirrored) |

---

## Explicitly not debt

| Item | Why |
| --- | --- |
| Explicit imports / no auto-import | Intentional invariant |
| Pinia-for-fetch rule | Intentional invariant |
| Local-only Playwright | Intentional safety |
| English-only artifacts | Intentional |
| Strong unit+e2e presence (48+30 specs) | Asset, not debt |

---

## Suggested planning order (Recommendations)

1. Owner validates P3 secrets/CORS/token policy for production.  
2. Schedule P2 Nuxt/UI patch train.  
3. Charter P1 store/domain split with tests-first seams.  
4. Decide P5 ADR vs Notion-only.  
5. Keep P4 on Renovate cadence.
