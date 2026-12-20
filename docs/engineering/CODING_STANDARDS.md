# LiveMemory — Coding Standards (Proposed)

**Audit date:** 2026-12-20  
**Status:** Proposed standards **grounded in existing conventions**. They document what the repo already enforces or practices. They are not a mandate to invent new layers.

**Legend:** **Confirmed convention** | **Proposed clarification** | **Recommendation** | **Needs investigation**

Skills: conventions from `AGENTS.md`, `.cursor/rules/*`, `docs/project-context.md`; delivery expectations from BMAD/`bmad-build` discipline as described in repo agents docs.

---

## 1. Language and artifacts

| Rule | Status | Evidence |
| --- | --- | --- |
| Chat may be English or French; **all artifacts English** (code, comments, commits, PRs, BMAD docs, tests, UI copy, errors) | Confirmed | `AGENTS.md`, `README.md`, `docs/project-context.md` |
| Domain terms follow `GLOSSARY.md` (Event/Concert/Bill/Attendance/Place/Stage) | Confirmed | `GLOSSARY.md`, `docs/agents/domain.md` |

---

## 2. Stack boundaries

| Rule | Status | Evidence |
| --- | --- | --- |
| Nuxt 4 + Vue Composition API + Nuxt UI 4 + Pinia | Confirmed | `package.json`, `nuxt.config.ts` |
| Schema via `supabase/migrations` + RLS; **do not add Prisma** | Confirmed | `AGENTS.md`, migrations tree |
| Package manager pnpm; lockfile committed | Confirmed | `packageManager`, `pnpm-lock.yaml` |

**Recommendation:** Treat major upgrades (Nuxt/UI together, Pinia 4 + `@pinia/nuxt` 1, Vitest 5 + `@nuxt/test-utils` 4, TypeScript 7, pnpm 12, supabase CLI 3) as **human-approved** workstreams — already encoded in `renovate.json` `packageRules`.

---

## 3. Imports and Nuxt config

**Confirmed:**

- `imports.autoImport: false` in `nuxt.config.ts`.
- Import Vue from `vue`; Nuxt helpers and macros from `#imports`; stores from `@/stores/...`; utils from `@/utils/...`; shared domain from `#shared/...`.
- Always import `defineAppConfig` in `app/app.config.ts` (build prerender fails otherwise).

**Stylistic (Confirmed via ESLint Nuxt stylistic):**

- Semicolons: on
- Trailing commas: never
- Brace style: `1tbs`

Source: `nuxt.config.ts` → `eslint.config` stylistic block; `@nuxt/eslint` module.

---

## 4. Frontend layering

### 4.1 Pages and components

**Confirmed:**

- Pages/components render UI, hold **ephemeral UI state** (toggles, sheets open, one-off feedback).
- Do not fetch remote/shared entity state in pages; call Pinia actions instead (`.cursor/rules/data-fetching-state.mdc`).
- Prefer Nuxt UI primitives (`UButton`, `UCard`, `UApp`, …) already used in `app/app.vue` and components.

**Proposed clarification:**

- Name shared app components with the existing `App*` prefix unless a stronger local pattern appears.
- Keep composables for UI-only coordination (`useConcertListFilters`, `useEventListTabs`); put reusable domain rules in `shared/domain`.

### 4.2 Pinia stores

**Confirmed pattern** (`AGENTS.md`):

```ts
// Async actions return { data, error } and reset loading in finally
loading.value = true
error.value = null
try { /* ... */ return { data, error: null } }
catch { /* ... */ return { data: null, error: errorMessage } }
finally { loading.value = false }
```

- Use `getErrorMessage` from `@/utils/error-message` for user-facing errors.
- Type Supabase with `Database` from `@/types/database.types`.
- Prefer calling `#shared/domain/*` helpers rather than inlining PostgREST shapes in UI.

**Recommendation (await human validation before large refactors):** Split oversized stores (notably `app/stores/events.ts`) by bounded context (events vs concerts vs attendance vs souvenirs) while keeping the same `{ data, error }` contract — see `TECHNICAL_DEBT.md`.

### 4.3 Auth and redirects

**Confirmed:**

- Protect private routes with `middleware: 'auth'`.
- Use `getSafeInternalPath` for redirect query params (`app/utils/safe-redirect.ts`).
- Keep Supabase redirect exclusions for `/`, `/login`, `/confirm`, `/u/**`, `/api/**`, `/.well-known/**`.

---

## 5. Server (Nitro) conventions

**Confirmed from code:**

- Handlers import from `h3` (`defineEventHandler`, `createError`, header helpers) — Renovate notes warn to keep this on Nuxt upgrades.
- Put MCP/OAuth/agent logic in `server/utils/*`; keep route files thin.
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, `AGENT_CREDENTIAL_ENCRYPTION_KEY`, or `AGENT_CAPABILITY_SECRET` as `NUXT_PUBLIC_*` (`.env.example`, `AGENTS.md`).
- Reject placeholder secrets (`agent-crypto.ts` `PLACEHOLDER_SECRETS` set).

**Proposed clarification:**

- New public HTTP endpoints under `/api` or `/.well-known` must remain usable without Supabase auth redirect (extend `redirectOptions.exclude` if needed).
- Prefer user-scoped Supabase clients after token resolution; service role only for minting/lookup paths that already exist.

---

## 6. Database and SQL

**Confirmed:**

- One concern per migration file; timestamp prefixes.
- Enable RLS on every new table; grant only required privileges.
- Prefer `(select auth.uid())` in policies (existing migrations).
- Use `SECURITY DEFINER` sparingly with `set search_path = public` and tight `REVOKE`/`GRANT EXECUTE`.
- After schema change: `pnpm db:types` and commit `app/types/database.types.ts`.
- Validate migrations on existing rows via `pnpm db:check-latest-migration` (CI already runs this).

**Recommendation:** Before non-trivial schema work, load **supabase-postgres-best-practices** skill; record decisions in Notion Engineering page per `AGENTS.md` (and consider adding `docs/adr/` when a decision is stable).

---

## 7. Testing standards

**Confirmed:**

- Every story/product change updates `tests/unit` and/or `tests/e2e`.
- Prefer red-green-refactor for BMAD build workflows.
- Vitest for stores, utils, server helpers; Playwright for journeys against **local** Supabase only.
- Do not skip pre-commit (`--no-verify`).
- E2E accounts created per test and deleted afterwards.

**Proposed clarification:**

- Unit tests may stub `#imports` via `tests/unit/helpers/nuxt-imports-stub.ts` (as Vitest config does).
- New RLS or membership rules should include an e2e or SQL-backed unit assertion when behavior is security-sensitive (pattern already exists: `concerts-rls.spec.ts`, oauth/mcp specs).

---

## 8. Security hygiene in code

**Confirmed practices to keep:**

- `pnpm secret-scan` in CI (`scripts/secret-scan.mjs`).
- Safe internal redirects.
- Capability tokens HMAC + timing-safe compare + short TTL for agent write confirmations.
- Opaque MCP tokens looked up by hash, not stored raw in lookup path.

**Recommendation:** Treat CORS `*` on MCP as intentional for multi-client MCP but review whether tighter origin rules are needed for browser-based callers (`TECHNICAL_DEBT.md` / security section in `AUDIT_SUMMARY.md`).

---

## 9. Documentation and delivery

**Confirmed:**

- Plan/implement product features through BMAD workflows (not ad-hoc dumps) — `AGENTS.md`.
- Log product/design/delivery decisions on the matching Notion page (English).
- Issues live on GitHub; triage labels documented under `docs/agents/`.

**Proposed clarification:**

- Engineering-only investigations and standards live under `docs/engineering/` (this audit).
- When a durable architectural decision is accepted, add an ADR under `docs/adr/` (folder currently missing — **Confirmed** absence).

---

## 10. What this standards doc is not

- Not approval to refactor the events store, upgrade Nuxt to 4.6+, or change OAuth token lifetimes.
- Not a generic industry checklist; if a practice is not evidenced here, mark it **Recommendation** or **Needs investigation** before enforcing it in review.
