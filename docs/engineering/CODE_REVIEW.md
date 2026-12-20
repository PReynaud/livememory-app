# LiveMemory — Code Review Rules and Quality Criteria

**Audit date:** 2026-12-20  
**Language:** English (matches repo artifact language).  
**Severity labels:** `CRITICAL` | `HIGH` | `MEDIUM` | `LOW`

This guide is for human and agent reviewers of LiveMemory PRs. It is derived from existing repo rules and observed architecture. Informal alignment with **bmad-review** lenses (adversarial, edge-case, verification-gap): prefer concrete, evidenced findings; empty lists are valid when nothing is wrong.

**Classification reminder for findings written into review comments:**

| Label | Meaning |
| --- | --- |
| Confirmed defect | Broken or rule-violating relative to current repo standards |
| Potential risk | Not proven exploitable/broken; needs owner judgment |
| Recommendation | Improvement; not a merge blocker unless severity says otherwise |
| Needs investigation | Insufficient evidence in the PR/diff |

---

## 1. When to block merge

### CRITICAL

Block merge. Examples grounded in this repo:

- RLS missing or weakened on a new/altered table; `anon` granted broad table DML; `SECURITY DEFINER` without locked `search_path` / overly broad grants.
- Service role key, agent encryption key, or capability secret committed, logged, or exposed as `NUXT_PUBLIC_*`.
- Auth bypass: protected page without `auth` middleware; open redirect (must use `getSafeInternalPath` pattern).
- MCP/OAuth `/.well-known` or `/api/**` accidentally pulled into Supabase login redirect.
- Destructive data migration without rollback story or without `db:check-latest-migration`-class validation on existing rows.
- Skipping required tests for a behavioral change with no compensating coverage.
- Using `--no-verify` to land lint failures (repo forbids).

### HIGH

Usually block unless explicitly accepted by owner with a tracked follow-up:

- Pages/components fetching remote entity state instead of Pinia (`data-fetching-state` rule).
- Auto-import reliance / missing `#imports` for macros (`defineAppConfig`, `definePageMeta`, …).
- Store async actions that omit `{ data, error }` contract or leave `loading` stuck.
- Playwright pointed at remote Supabase URL.
- Schema change without regenerating/committing `app/types/database.types.ts`.
- Introducing Prisma or a second ORM.
- Agent/MCP auth changes that broaden token power or disable hashing/lookup checks.
- Major dependency upgrade without following `renovate.json` review notes (Nuxt Node engine, Pinia 4 pair, Vitest 5 pair, TS 7).

### MEDIUM

Request changes or accept with follow-up issue:

- Large new logic in a page that belongs in `shared/domain` or a store.
- Growing `events` store / mega-module without seams or tests at the new boundary.
- Inconsistent error mapping (raw Supabase errors shown to users).
- CORS or caching behavior changes on MCP without documenting intent.
- Missing Notion/ADR note for a cross-cutting product or security decision (process debt).
- Test coverage that only asserts happy path for membership/RLS-sensitive flows.

### LOW

Nits; do not block unless cumulative:

- Naming drift from `GLOSSARY.md` synonyms the glossary avoids.
- Style already covered by ESLint stylistic (prefer lint over debate).
- Comment noise; minor copy inconsistencies.
- File organization preferences that do not affect boundaries.

---

## 2. Review checklist by layer

### 2.1 Product / domain

- [ ] Terms match `GLOSSARY.md`.
- [ ] Behavior matches issue/spec; no silent scope expansion.
- [ ] Shared-list privacy model preserved (opt-in; no user directory; unknown ≈ disabled).

### 2.2 Vue / Nuxt UI

- [ ] Explicit imports; no new auto-import dependency.
- [ ] UI-only state local; remote state in stores.
- [ ] Dark-mode / Nuxt UI patterns consistent with existing components.
- [ ] No `v-html` on untrusted content (none found today — keep it that way).

### 2.3 Pinia / shared domain

- [ ] Actions return `{ data, error }`; `loading` cleared in `finally`.
- [ ] Domain rules live in `shared/domain` with `DomainResult` / `ruleId` where applicable.
- [ ] Offline write paths use existing helpers (`notifyOfflineWrite` pattern) when touching writes.

### 2.4 Supabase / SQL

- [ ] Migration ordered, idempotent enough for hosted `db push`.
- [ ] RLS enabled; policies use `(select auth.uid())` style.
- [ ] Grants least-privilege; seed not assumed on production.
- [ ] Types regenerated; CI type-diff would pass.
- [ ] Existing-row migration risk considered (`db:check-latest-migration`).

### 2.5 Nitro / MCP / agent

- [ ] Bearer handling via shared helpers; no plaintext token storage in new tables without hashing story.
- [ ] Service role confined to existing exchange/mint paths.
- [ ] Capability tokens remain short-lived and HMAC-verified for confirmations.
- [ ] Well-known routes return JSON 200 without auth redirect.
- [ ] Secrets read from `runtimeConfig` / server env only.

### 2.6 Tests and CI

- [ ] Unit and/or e2e updated for behavior change.
- [ ] E2E still local-only.
- [ ] Secret scan still meaningful (no new skip paths without cause).
- [ ] Workflow pins (Supabase CLI) stay aligned with `package.json` / Renovate grouping when touching CLI.

---

## 3. Quality criteria (what “good” looks like here)

| Dimension | Good (Confirmed bar) | Weak |
| --- | --- | --- |
| Correctness | Domain helpers + RLS enforce rules; UI reflects `ruleId` outcomes | UI-only validation of security rules |
| Testability | Logic in `shared/domain` / utils with Vitest; journeys in Playwright | Logic trapped in `.vue` SFCs |
| Security | RLS default deny; hashed tokens; safe redirects; secret scan | Trusting client checks; public table grants |
| Operability | Migrations deployable; types committed; CI green including e2e | Manual prod SQL; lockfile drift |
| Consistency | Explicit imports; store `{ data, error }`; English artifacts | Mixed patterns in the same feature |
| Size | New modules stay reviewable; seams for large domains | Unbounded growth of `events` store without tests |

---

## 4. How to write review findings

Use this shape (compatible with adversarial review habits):

1. **Severity** — CRITICAL / HIGH / MEDIUM / LOW  
2. **Classification** — Confirmed / Potential risk / Recommendation / Needs investigation  
3. **Location** — `path` + symbol or migration name  
4. **Evidence** — what the diff does  
5. **Impact** — user/data/security/ops consequence  
6. **Ask** — fix now, follow-up issue, or owner decision  

Do not demand architectural refactors in the same PR unless the PR itself introduced the tangle. Major refactors wait for human validation (`TECHNICAL_DEBT.md`).

---

## 5. Agent-assisted review

Allowed: apply this checklist; cite files; run lint/tests when the environment allows.  
Disallowed without task scope: rewriting application code during a “review-only” engagement; inventing standards not grounded in this repo.

When using **bmad-review**, map lens outputs onto the severity table above and drop speculative padding.
