# LiveMemory — Dependency Health

**Audit date:** 2026-12-20  
**Method:** Read `package.json`, `pnpm-lock.yaml` importers, `renovate.json`, and `pnpm audit` / `pnpm outdated` against the lockfile. **`node_modules` was not installed in this worktree**; `pnpm outdated` therefore reported many packages as `missing` (install-state artifact). Resolved versions below come from the lockfile importers block.

**Legend:** Confirmed | Potential risk | Recommendation | Needs investigation  

**Policy:** Major upgrades and Renovate-flagged framework bumps need **human approval** before implementation. This document does not authorize upgrades.

Skills: Renovate rules in-repo; Nuxt upgrade cautions from `renovate.json` notes; vulnerability data from `pnpm audit` + GHSA-hf59-9xwc-2g4p public advisory.

---

## 1. Direct dependency inventory (Confirmed — lockfile)

### 1.1 Runtime (`dependencies`)

| Package | Specifier (`package.json`) | Locked | Latest observed via `pnpm outdated` | Notes |
| --- | --- | --- | --- | --- |
| `nuxt` | `^4.4.8` | **4.5.2** | 4.7.1 | Below advisory patch floor 4.6.4 (see §3) |
| `@nuxt/ui` | `^4.10.0` | 4.10.0 | 4.13.3 | Grouped with Nuxt in Renovate; no automerge |
| `@nuxtjs/supabase` | `2.0.9` (pinned) | 2.0.9 | 2.2.0 | No automerge; SSR cookie retest required |
| `@supabase/supabase-js` | `^2.117.3` | 2.117.3 | 2.120.1 | Minor/patch automerge eligible |
| `pinia` | `^3.0.4` | 3.0.4 | 4.1.1 | Major gated; must move with `@pinia/nuxt` |
| `@pinia/nuxt` | `^0.11.3` | 0.11.3 | 1.0.4 | Major gated with Pinia 4 |
| `@cursor/sdk` | `^1.0.31` | 1.0.31 | 1.6.1 | Agent feature; treat upgrades carefully |
| `@modelcontextprotocol/sdk` | `^1.32.2` | 1.32.2 | 1.32.3 | Patch available |
| `zod` | `^4.6.7` | 4.6.7 | 4.6.7 | Also pulls transitive zod@3.25.76 for other pkgs |
| `chart.js` | `^4.6.3` | 4.6.3 | 4.6.3 | Souvenirs chart |
| `maplibre-gl` | `^6.22.0` | 6.22.0 | 6.23.0 | Souvenirs map |
| `tailwindcss` | `^4.3.5` | 4.3.5 | 4.3.5 | Via Nuxt UI stack |
| `@iconify-json/lucide` | `^1.2.165` | 1.2.165 | 1.2.168 | Icon set |

### 1.2 Dev (`devDependencies`)

| Package | Specifier | Locked | Latest (outdated) | Notes |
| --- | --- | --- | --- | --- |
| `typescript` | `^6.0.3` | 6.0.3 | 7.1.2 | **Do not** take major — Renovate: vue-tsc / eslint need TS 6 |
| `vitest` | `^3.2.4` | 3.2.7 | 5.1.2 | Major gated with `@nuxt/test-utils` 4 |
| `@nuxt/test-utils` | `^3.21.0` | 3.23.0 | 4.5.0 | Paired with Vitest 5 |
| `@playwright/test` | `^1.64.0` | 1.64.0 | 1.66.1 | E2E |
| `eslint` | `^10.12.0` | 10.12.0 | 10.17.0 | Patch/minor |
| `@nuxt/eslint` | `^1.16.0` | 1.17.0 | 1.17.0 | |
| `supabase` CLI | `^2.76.0` | **2.114.0** | 3.7.0 | CI pin `2.114.0` matches lock; major is 3.x |
| `vue-tsc` | `^3.3.12` | 3.3.12 | 3.4.3 | Typecheck |
| `happy-dom` | `^21.0.4` | 21.0.4 | 21.0.4 | |
| `lint-staged` / `simple-git-hooks` | current | current | — | Pre-commit |

Package manager: `pnpm@11.13.1` (pnpm 12 = major, no automerge).

---

## 2. Renovate posture (Confirmed)

`renovate.json`:

- Extends `github>nuxt/renovate-config-nuxt` and `:enableVulnerabilityAlerts`.
- Non-major updates: automerge PRs when CI green.
- Lockfile maintenance enabled + automerge.
- Custom manager keeps GitHub Actions `supabase/setup-cli` version in sync with npm `supabase`.
- Explicit **human review** gates: Nuxt+UI, Pinia pair, Vitest pair, TypeScript major, `@nuxtjs/supabase`, pnpm major, supabase CLI group.

**Recommendation:** Keep this policy; do not bypass with manual majors in drive-by PRs.

---

## 3. Vulnerabilities (`pnpm audit`)

### 3.1 Totals (Confirmed on this machine)

- `pnpm audit --prod`: **154** findings (20 low / 61 moderate / 68 high / 5 critical) — severity counts as reported by the tool (transitive noise included).
- Full `pnpm audit`: **166** findings (21 low / 67 moderate / 70 high / 8 critical).

Many “critical” paths are **dev/tooling** (Nuxt DevTools → `simple-git` / `shell-quote` / `cross-spawn`; Vitest → `tinypool` / `vite` network-exposed-dev-server class).  

**Potential risk:** Treat npm “critical” labels as a triage queue, not automatic production RCE.  

**Needs investigation:** Which advisories remain reachable in the **Vercel production** Nitro bundle vs local `nuxt dev` / CI only.

### 3.2 Direct framework advisory of note

| Advisory | Package | Locked | Severity (upstream) | Classification |
| --- | --- | --- | --- | --- |
| [GHSA-hf59-9xwc-2g4p](https://github.com/nuxt/nuxt/security/advisories/GHSA-hf59-9xwc-2g4p) (CVE-2026-128076) | `nuxt` / `@nuxt/nitro-server` | 4.5.2 (affected range ≥4.4.6 &lt;4.6.4) | **Low** (CVSS 3.1) | Confirmed affected version; practical impact **Needs investigation** |

Upstream impact requires Nuxt islands / path-keyed caches / attacker-influenced island props. This audit found **no** `NuxtIsland` or `v-html` usage under `app/`.  

**Recommendation (human approval):** Plan Nuxt + `@nuxt/ui` upgrade per Renovate notes (Node engine `^22.22.3 || ^24.15.0 || >=26.0.0`; do not set `future.compatibilityVersion: 5` casually; keep `h3` imports). Prefer landing **≥4.6.4** as part of that reviewed PR.

### 3.3 Transitive “critical” samples (Confirmed paths)

| Package | Via (sample path) | Likely context |
| --- | --- | --- |
| `simple-git` / `@simple-git/argv-parser` | `nuxt` → `@nuxt/devtools` | Devtools |
| `shell-quote` | devtools → `launch-editor` | Devtools |
| `cross-spawn` | `@nuxt/ui` → fonts/icon → `devtools-kit` → `execa` | Build/devtools kit |
| `tinypool` | `@nuxt/test-utils` → `vitest` | Test runner |
| `vite` (network-exposed dev server class) | vitest / unplugin tooling | Dev/test |

**Recommendation:** Prefer framework upgrades that refresh DevTools/Vite rather than manual deep pins, unless Renovate/npm forces a resolution.

---

## 4. Deprecated / unused / simplification

| Topic | Classification | Evidence / note |
| --- | --- | --- |
| Prisma | Confirmed not used; forbidden by conventions | `AGENTS.md` |
| Dual zod majors in tree | Confirmed | Lock has `zod@4.6.7` (direct) and `zod@3.25.76` (transitive) — normal peer tolerance; not unused |
| `@cursor/sdk` | Confirmed used | `server/utils/agent-runner.ts`, `server/api/agent/connection.post.ts` |
| `chart.js` / `maplibre-gl` | Confirmed used | Souvenir components |
| Unused direct deps | **Needs investigation** | No `depcheck`/`knip` run in this audit (would require install + possibly false positives with Nuxt) |
| Supabase CLI major 3 | Potential risk if forced | Latest 3.7.0 vs locked 2.114.0; keep Actions pin grouped |

**Recommendation:** After `pnpm install`, run a dead-export tool (`knip` or similar) in a dedicated chore PR — human approved — before deleting dependencies.

---

## 5. Version skew and ops pins

| Skew | Classification | Detail |
| --- | --- | --- |
| `package.json` `nuxt` `^4.4.8` vs lock `4.5.2` | Confirmed | Expected caret resolution |
| Actions Supabase CLI `2.114.0` vs lock `2.114.0` | Confirmed aligned | Good |
| `supabase` specifier `^2.76.0` vs lock `2.114.0` | Confirmed | Wide caret; Renovate groups CLI |

---

## 6. Suggested upgrade roadmap (Recommendations only)

Priority assumes human approval gates remain:

1. **Security/patch hygiene:** Nuxt (≥4.6.4) + Nuxt UI together; re-run e2e + Vercel build; verify Node version on CI/Vercel.  
2. **Minor/patch automerge:** Let Renovate continue for non-gated packages (`@supabase/supabase-js`, eslint, maplibre, lucide, MCP SDK).  
3. **Auth module:** `@nuxtjs/supabase` → 2.0.10+/2.2.x only with login/confirm cookie retest.  
4. **Test stack major:** Vitest 5 + `@nuxt/test-utils` 4 as one PR.  
5. **State major:** Pinia 4 + `@pinia/nuxt` 1 (+ `@vue/devtools-api` note from Renovate).  
6. **Hold:** TypeScript 7 until vue-tsc/eslint support; pnpm 12; supabase CLI 3 until CI pin strategy is validated.

---

## 7. Blockers needing owner input

1. Approve or defer Nuxt/UI bump given Node engine constraints on hosting.  
2. Decide whether production agent features are in scope (drives `@cursor/sdk` upgrade appetite and secret inventory).  
3. Confirm whether MCP must keep `Access-Control-Allow-Origin: *` (dependency of client ecosystem, not a package bump, but couples to API surface).  
4. Authorize a dedicated “audit transitive vulns for prod reachability” spike — npm counts alone are not actionable.
