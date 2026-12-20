# LiveMemory — Technical Audit Summary

**Audit date:** 2026-12-20  
**Worker scope:** Read-only application audit; writes only under `docs/engineering/`.  
**Repo:** `livememory-app` (observed stack Nuxt 4 / Pinia / Supabase / Vitest / Playwright).

### Skills used

| Skill / source | How used |
| --- | --- |
| `AGENTS.md` + `.cursor/rules/*` | Ground truth for conventions |
| **bmad-architecture** (spine awareness) | Structure of ARCHITECTURE.md invariants |
| **bmad-review** (informal severity / no-padding) | CODE_REVIEW.md severity model |
| **supabase-postgres-best-practices** (RLS expectations) | Security & DB assessment lens |
| `renovate.json` + `pnpm audit` | DEPENDENCIES.md |

No application code was modified.

---

## Deliverables

| File | Purpose |
| --- | --- |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Current system architecture |
| [`CODING_STANDARDS.md`](./CODING_STANDARDS.md) | Proposed standards from existing conventions |
| [`CODE_REVIEW.md`](./CODE_REVIEW.md) | Review rules + CRITICAL/HIGH/MEDIUM/LOW |
| [`DEPENDENCIES.md`](./DEPENDENCIES.md) | Dependency and advisory health |
| [`TECHNICAL_DEBT.md`](./TECHNICAL_DEBT.md) | Prioritized debt register |
| [`AUDIT_SUMMARY.md`](./AUDIT_SUMMARY.md) | This executive summary |

---

## Overall code quality assessment

| Area | Rating (auditor judgment) | Basis |
| --- | --- | --- |
| Architecture clarity | **Strong** | Clear Nuxt app / shared domain / Nitro MCP-agent / SQL migrations split |
| Convention adherence | **Strong** | Auto-imports off, Pinia fetching, English artifacts, glossary |
| Domain modeling | **Strong / heavy** | Rich `shared/domain` + RLS; some modules very large |
| Security baseline | **Strong with ops caveats** | RLS on all public tables; hashed tokens; safe redirects; secret scan |
| Tests | **Strong** | ~48 unit + ~30 e2e; CI runs both + migration-on-existing-rows |
| Dependency hygiene | **Mixed** | Renovate mature; Nuxt below 4.6.4; noisy transitive audit |
| Docs for agents | **Good with gap** | AGENTS + glossary + Notion; no `docs/adr/` |

**Confirmed strengths**

- End-to-end CI: lint, typecheck, unit, Vercel build, Supabase reset, type drift check, Playwright.
- RLS enabled on every created `public` table observed; policies prefer `(select auth.uid())`.
- Shared-list privacy designed as opt-in RPCs for `anon`, not a public directory.
- Pre-commit ESLint fix; secret scan script in CI.
- Playwright refuses non-local Supabase URLs.

**Confirmed weaknesses / costs**

- `app/stores/events.ts` and `shared/domain/concerts.ts` are very large orchestration surfaces.
- MCP/OAuth/agent stack is a second product surface with elevated privilege requirements.
- Framework version lag vs available patches; major upgrades intentionally manual.

---

## Security and database practices

### Confirmed

- Auth via Supabase; route middleware + session check.
- Open-redirect guard (`getSafeInternalPath`).
- RLS + least-privilege grants in migrations reviewed at summary level.
- MCP Bearer → hash → lookup; user-scoped client after mint.
- Agent credentials AES-256-GCM; capability HMAC with timing-safe compare and 5-minute TTL.
- CI secret scan; `.env.example` marks service role / agent secrets as non-public.
- OAuth well-known excluded from auth redirect (JSON discovery).

### Potential risks

- MCP/OAuth `Access-Control-Allow-Origin: *` — appropriate for many MCP clients; broad for browser abuse scenarios.
- OAuth access token lifetime extended to thirty days — longer theft window.
- Agent encryption may fall back to service-role-derived material if dedicated key unset.
- `pnpm audit` criticals largely in devtools/test tooling — still need prod reachability triage.
- Nuxt island advisory on 4.5.2 — likely low practical impact (no islands/`v-html` found) but version still in affected range.

### Needs investigation (owner / prod)

- Vercel env completeness: `SUPABASE_SERVICE_ROLE_KEY`, `AGENT_*` secrets, allowed origin.
- Whether any CDN caches `/__nuxt_island/*` by path (advisory context).
- Hosted schema equals migration history after failed/partial deploys.

### Recommendations (not approved work)

- Document threat model for MCP + agent in ADR or Engineering Notion.
- Require dedicated agent encryption key in production (fail closed).
- Schedule Nuxt ≥4.6.4 with UI under human review.

---

## Tests and CI/CD assessment

| Pipeline piece | Assessment |
| --- | --- |
| Lint + typecheck + unit | Solid gate |
| Secret scan | Lightweight but present |
| Vercel preset build in CI | Catches prerender/Pinia env pitfalls early |
| Migration-on-existing-data check | Above average discipline |
| Type file drift check | Prevents silent schema/client skew |
| Playwright e2e on local Supabase | Strong authenticity; slower CI |
| Deploy migrations workflow | Separated from app deploy; secret-gated |
| Renovate | Well configured; protects dangerous majors |

**Gaps (Potential / Recommendation)**

- Chromium-only e2e.
- No evidence in-repo of production synthetic monitoring.
- Audit/outdated tooling not wired as a CI job (Renovate covers much of this).

---

## Top 5 prioritized issues

1. **Production secrets & MCP/agent configuration validation** (Potential risk → HIGH until verified) — service role, agent keys, CORS/token policy.  
2. **Nuxt upgrade to ≥4.6.4 with `@nuxt/ui`** (Confirmed version lag; Low advisory; HIGH process priority) — human-approved, Node engine check.  
3. **Split / seam the events store and mega domain modules** (Confirmed complexity; HIGH maintainability) — wait for owner-approved design.  
4. **Triage npm audit noise vs production-reachable issues** (Confirmed noisy totals; MEDIUM) — avoid blind deep pins.  
5. **Decide ADR vs Notion-only for architectural memory** (Confirmed missing `docs/adr/`; MEDIUM process) — reduces agent drift.

---

## Recommended improvement roadmap

Phases are **planning suggestions**; each needs human validation before implementation PRs.

### Phase A — Verify (1–2 days owner/ops)

- Confirm Vercel secrets and agent feature on/off.  
- Confirm migration deploy secrets still valid.  
- Spot-check hosted RLS with a staging project if available.

### Phase B — Patch train (human-approved)

- Nuxt + Nuxt UI to patched line; full CI.  
- Let Renovate clear safe minors/patches.

### Phase C — Harden docs & review

- Adopt `CODE_REVIEW.md` / `CODING_STANDARDS.md` in PR template or agent instructions.  
- Start ADR folder **or** document Notion as sole SoT.

### Phase D — Structural (only after approval)

- Characterize and split `events` store / concert domain seams with tests first.  
- Optional: depcheck/knip chore; Playwright browser matrix.

### Phase E — Major platforms (scheduled)

- Vitest 5 + Nuxt test-utils 4; Pinia 4 pair; supabase CLI 3 — one concern per PR per Renovate notes.

---

## Blockers needing owner input

1. Approve/defer Nuxt/UI upgrade given Node engine constraints on CI/Vercel.  
2. Confirm production agent/MCP is enabled and which secrets are set.  
3. Accept or revise 30-day OAuth access tokens and MCP CORS `*`.  
4. Approve any store/domain split charter before agents implement it.  
5. Choose ADR directory vs Notion-only for long-lived decisions.

---

## Evidence boundaries

- Did not run the app, e2e, or install `node_modules` in this worktree.  
- Did not access Notion, Vercel, or hosted Supabase dashboards.  
- Dependency “latest” columns come from registry via `pnpm outdated`/`audit` at audit time.  
- Findings marked **Needs investigation** must not be treated as confirmed defects.
