# LiveMemory — Current Architecture

**Audit date:** 2026-12-20  
**Scope:** Read-only observation of `livememory-app` (branch worktree).  
**Legend used in this file:** **Confirmed** = evidenced in repo files; **Potential risk** = plausible concern from evidence; **Recommendation** = proposed, not approved; **Needs investigation** = not verified in this audit.

Skills referenced while planning this audit: project conventions in `AGENTS.md`, architecture-spine awareness from **bmad-architecture** / BMAD delivery notes, RLS expectations from **supabase-postgres-best-practices**, review severity framing aligned with **bmad-review** (adversarial / verification-gap lenses used informally; no full lens run).

---

## 1. Product shape (Confirmed)

LiveMemory is a personal concert attendance log. Users record **Concerts** inside **Events**, track **Attendance**, optionally enable a public **Shared List** at `/u/[username]`, and can expose a user-scoped **MCP** API plus an optional embedded Cursor agent chat.

Domain vocabulary is fixed in root `GLOSSARY.md` (Event, Concert, Bill, Attendance, Place, Stage, Concert identity).

---

## 2. System overview (Confirmed)

```text
Browser (Nuxt 4 / Vue 3)
  ├── Pages + Nuxt UI components
  ├── Pinia stores (remote/shared state)
  ├── Client Supabase JS (anon key + user JWT) ──► Supabase Auth + PostgREST + RLS
  └── $fetch to Nitro routes (agent + OAuth UX helpers)
        │
Nitro server (server/api, server/routes, server/utils)
  ├── /api/mcp (+ OAuth AS metadata under /.well-known)
  ├── /api/oauth/* (register, authorize, token)
  └── /api/agent/* (connection, turn, confirm, embedded MCP)
        │
PostgreSQL 17 via Supabase (supabase/migrations + RLS + SECURITY DEFINER RPCs)
```

Hosting / deploy signals:

| Concern | Evidence |
| --- | --- |
| App framework | `nuxt.config.ts`, `package.json` → Nuxt 4 |
| UI | `@nuxt/ui` ^4.10.0 (lock `4.10.0`) |
| State | Pinia via `@pinia/nuxt` |
| Auth/DB | `@nuxtjs/supabase` `2.0.9` + `@supabase/supabase-js` |
| Production URL | `README.md` → `https://livememory.pierre-reynaud.fr` |
| Vercel build | `pnpm build:vercel` (`nuxt build --preset=vercel`); CI job “Build (Vercel preset)” |
| Schema deploy | `.github/workflows/deploy-migrations.yml` on `main` when migrations change |

---

## 3. Frontend architecture (Confirmed)

### 3.1 Layout and routing

- Entry: `app/app.vue` — chrome (`AppGlassNav`) for authenticated app routes matching `/home|concerts|profile|souvenirs|artists|e`; otherwise `AppHeader` + page.
- Pages under `app/pages/` (file-based routing): landing (`index`), auth (`login`, `confirm`), app surfaces (`home`, `concerts`, `profile`, `souvenirs/*`, `artists/[key]`, `e/[id]`), public shared list (`u/[username]`), OAuth consent (`oauth/authorize`).
- Auth gate: `app/middleware/auth.ts` + `definePageMeta({ middleware: 'auth' })` on protected pages.
- Login redirect hygiene: `app/middleware/login-redirect.global.ts` + `app/utils/safe-redirect.ts` (`getSafeInternalPath` rejects open redirects).

### 3.2 Auto-imports disabled

`nuxt.config.ts` sets `imports.autoImport: false`. Vue APIs come from `vue`; Nuxt helpers from `#imports`; stores from `@/stores/...`; shared domain from `#shared/...`. Documented pitfall: `app/app.config.ts` must import `defineAppConfig` from `#imports`.

### 3.3 State and data access

**Convention (Confirmed in rules + code):** remote/shared data lives in Pinia stores; pages call store actions and hold UI-only refs.

Stores observed under `app/stores/`:

| Store | Role |
| --- | --- |
| `auth.ts` | Sign-in/up/out via `useSupabaseClient` |
| `events.ts` | Large orchestrator for events, concerts, attendance, souvenirs (~1230 LOC) |
| `profile.ts`, `places.ts`, `name-catalog.ts` | Profile and catalog lookups |
| `shared-list.ts` | Public list for `/u/[username]` |
| `artist-page.ts` | Artist surface |
| `oauth-grants.ts` | OAuth grant management UI |
| `agent-chat.ts` | Calls `/api/agent/*` via `$fetch` |
| `add-concert-sheet.ts`, `edit-event-sheet.ts` | Sheet UI state |

Client data path is primarily **Supabase client in stores → PostgREST/RPC under RLS**, not page-level `$fetch` to custom REST for core domain. Exception: agent chat uses Nitro APIs.

### 3.4 Shared domain layer

`shared/domain/*` holds pure(ish) domain logic and typed client adapters (`EventsClient`, `ConcertsClient`, …) with `DomainResult` (`shared/domain/result.ts`: `{ data, error }` + `ruleId`). Large modules: `concerts.ts` (~1880 LOC), `events.ts` (~909 LOC), `attendance.ts` (~421 LOC).

### 3.5 Components and assets

- Presentational / interaction components under `app/components/` (`App*` prefix).
- Maps/charts: `maplibre-gl`, `chart.js` (Vite `optimizeDeps.include` in `nuxt.config.ts`).
- Styles: `app/assets/css/main.css`; color mode preference dark (`nuxt.config.ts`).

### 3.6 Composables

Thin UI helpers: `useConcertListFilters`, `useEventListTabs` — local filter/tab state, not remote fetching.

---

## 4. Backend / server architecture (Confirmed)

Nitro handlers under `server/`:

### 4.1 MCP + OAuth

| Path | Purpose |
| --- | --- |
| `server/api/mcp/index.ts` | MCP Streamable HTTP; Bearer token → hashed lookup → user-scoped Supabase client |
| `server/api/oauth/{register,authorize,token}.post.ts` | OAuth client registration / authorize / token |
| `server/routes/.well-known/*` | Authorization-server and protected-resource metadata (must stay JSON, not `/login`) |

`nuxt.config.ts` `supabase.redirectOptions.exclude` includes `/api/**` and `/.well-known/**` so discovery is not redirected to login.

Access flow (`server/utils/mcp-access.ts`): Bearer opaque token → SHA hash → DB lookup → `userId`. User JWT minting uses service-role configuration (`personal-key-exchange.ts`); missing `SUPABASE_SERVICE_ROLE_KEY` yields the documented 500 message.

CORS on MCP: `Access-Control-Allow-Origin: *` in `server/api/mcp/index.ts` and `server/utils/oauth-http.ts`.

### 4.2 Embedded agent

| Path | Purpose |
| --- | --- |
| `/api/agent/connection` | GET/POST/DELETE Cursor connection |
| `/api/agent/turn` | Agent turn |
| `/api/agent/confirm` | Confirm pending proposal |
| `/api/agent/mcp` | Embedded MCP for the agent |

Crypto: AES-256-GCM for stored credentials (`server/utils/agent-crypto.ts`); HMAC capability tokens with 5-minute expiry (`server/utils/agent-capability.ts`). Runtime secrets via `runtimeConfig` (`supabaseServiceRoleKey`, `agentCredentialEncryptionKey`, `agentCapabilitySecret`, `agentAllowedOrigin`).

Uses `@cursor/sdk` (`agent-runner.ts`, `connection.post.ts`).

---

## 5. Data model and Supabase (Confirmed)

- Migrations: `supabase/migrations/*.sql` (ordered timestamps).
- Seed: `supabase/seed.sql` (local/CI reset only; README: do not push seed to production).
- Types: generated `app/types/database.types.ts` via `pnpm db:types`; CI fails on drift.
- Postgres major: `17` (`supabase/config.toml`).
- API `max_rows`: 1000.

### 5.1 Tables with RLS enabled (Confirmed)

All `create table public.*` migrations observed also enable RLS (16 tables):

`profiles`, `events`, `concerts`, `attendance`, `event_stages`, `event_members`, `name_catalog`, `personal_keys`, `agent_connections`, `agent_pending_proposals`, `oauth_clients`, `oauth_grants`, `oauth_authorization_codes`, `cities`, `venues`, `concert_artists`.

Policies sampled use `(select auth.uid())` form (RLS performance-friendly pattern). Count of `using ((select auth.uid())` occurrences in migrations: 17; bare `using (auth.uid())` policy form: 0 in this scan.

### 5.2 Privileged SQL

Multiple `SECURITY DEFINER` functions for: profile username checks, shared-list public reads by username (no directory), membership/joiner impact, OAuth token lookup/redeem/refresh, personal key exchange. Shared list grants `EXECUTE` to `anon` only on narrow RPCs (`get_shared_list_profile`, `get_shared_list_concerts`), not broad table SELECT.

### 5.3 Auth

Supabase Auth via `@nuxtjs/supabase`. Profile row created on signup (`handle_new_user` trigger; execute revoked from clients in a later migration). Username validation in app + RPC `username_is_taken`.

---

## 6. Build, CI/CD, local toolchain (Confirmed)

### 6.1 Scripts (`package.json`)

`dev`, `build`, `build:vercel`, `lint` / `lint:fix`, `typecheck`, `test:unit`, `test:e2e`, `db:*`, `secret-scan`.

Package manager: `pnpm@11.13.1`. Pre-commit: `simple-git-hooks` → `pnpm lint-staged` → `eslint --fix` on staged JS/TS/Vue.

### 6.2 CI (`.github/workflows/ci.yml`)

On PR and push to `main`, Node 22:

1. `pnpm install --frozen-lockfile`
2. `pnpm secret-scan`
3. lint, typecheck, unit tests
4. `pnpm build:vercel` with local demo Supabase public env (documented Pinia prerender pitfall)
5. Supabase CLI `2.114.0` → start → `db:check-latest-migration` → `db reset` → regenerate types and `git diff --exit-code`
6. Playwright Chromium e2e → upload report on failure → stop Supabase

### 6.3 Migration deploy (`.github/workflows/deploy-migrations.yml`)

`supabase link` + `supabase db push --yes` using secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, variable `SUPABASE_PROJECT_ID`. README documents IPv4 pooler requirement on GitHub runners.

### 6.4 Dependency automation

`renovate.json`: extends Nuxt Renovate config; vulnerability alerts; non-major automerge when CI green; **explicit human review** for Nuxt/UI, Pinia 4, Vitest 5, TypeScript major, `@nuxtjs/supabase`, pnpm major, grouped supabase CLI.

### 6.5 Tests

| Suite | Location | Count (approx.) | Notes |
| --- | --- | --- | --- |
| Unit | `tests/unit/**/*.spec.ts` | 48 specs | Vitest, aliases `@`, `#shared`, `#imports` stub |
| E2E | `tests/e2e/**/*.spec.ts` | 30 specs | Playwright; **local Supabase only** (`assertLocalSupabaseUrl`) |

E2E creates/deletes accounts; Chromium project; webServer on port `4173`.

---

## 7. Data-flow diagrams

### 7.1 Authenticated concert write (Confirmed)

```text
Page/Sheet UI
  → Pinia store action (e.g. events store)
    → shared/domain concert/event helpers
      → supabase.from(...)/rpc under user JWT
        → Postgres RLS policies + constraints
  ← { data, error } store result
  → toast / local UI state
```

### 7.2 Public shared list (Confirmed)

```text
/u/[username] (no auth middleware)
  → shared-list store
    → SECURITY DEFINER RPCs (anon-capable)
  ← empty vs profile+concerts (disabled/unknown look alike)
```

### 7.3 MCP tool call (Confirmed)

```text
External MCP client
  → POST /api/mcp + Bearer opaque token
    → hash + SECURITY DEFINER lookup
    → mint user session (needs service role env)
    → user-scoped supabase-js client
    → domain MCP tools (mcp-server / mcp-log-tools)
```

---

## 8. Gaps and caveats

| Item | Classification | Notes |
| --- | --- | --- |
| `docs/adr/` absent | **Confirmed** gap vs `docs/agents/domain.md` guidance | Glossary exists; ADRs not present |
| Production Vercel env completeness | **Needs investigation** | Repo documents required keys; live dashboard not inspected |
| Whether production uses Nuxt islands / CDN path cache | **Needs investigation** | No `NuxtIsland` / `v-html` usage found in `app/`; lowers practical impact of GHSA-hf59-9xwc-2g4p |
| Hosted RLS drift vs migrations | **Needs investigation** | CI validates local apply; hosted push is separate workflow |
| Splitting `events` store | **Recommendation** only | See `TECHNICAL_DEBT.md`; wait for human validation before refactor |

---

## 9. Architectural invariants to preserve (Confirmed from repo)

1. Auto-imports stay off; explicit imports everywhere (including `defineAppConfig`).
2. Pages do not own remote entity fetching; Pinia + shared domain do.
3. Schema changes are SQL migrations with RLS; no Prisma.
4. Playwright targets local Supabase only.
5. OAuth/MCP well-known and `/api/**` must not redirect to `/login`.
6. Generated `database.types.ts` must stay committed and CI-clean.
7. Product language follows `GLOSSARY.md`.
