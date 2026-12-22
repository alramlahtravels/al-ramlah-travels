# 0065. 5-Vendor Architecture (`VENDOR_REGISTRY`), `rahimia-mcp` (`:8792`), Migration `0015` & `E-111` Cutover

**Date**: 2026-12-21
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #90
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/db/schema/catalog.ts`
- `web/db/schema/suppliers.ts`
- `web/drizzle/0015_*`
- `web/drizzle/meta/*`
- `web/db/seed.ts`
- `web/lib/domain/vendor-registry.ts`
- `web/lib/domain/vendor-sync.ts`
- `web/lib/domain/hotel-canonical.ts`
- `web/lib/validations/vendor-sync.ts`
- `web/lib/validations/catalog.ts`
- `web/lib/umrah/display-formatters.ts`
- `web/lib/umrah/flight-matrix-engine.ts`
- `web/lib/vendor-sync-runner/*`
- `web/app/actions/studio-queries.ts`
- `web/app/actions/vendor-sync.ts`
- `web/app/actions/catalog.ts`
- `web/components/admin/hubs/catalog-hub-client.tsx`
- `web/components/admin/hubs/studio-hub-client.tsx`
- `web/components/admin/studio/vendor-sync-inbox-client.tsx`
- `web/components/admin/studio/package-workbench-client.tsx`
- `web/components/admin/settings/config-health.ts`
- `.mcp.json`
- `web/.mcp.json`
- `.gemini/settings.json`
- `.agents/plugins/al-ramlah-workspace/mcp_config.json`
- `.agents/plugins/al-ramlah-workspace/mcp_config.example.json`
- `web/scripts/verify-cdd.mjs`
- `web/tests/unit/spec-0065-*.test.ts`
- `C:\dev\rahimia-mcp\**`
**UI Surface Mode**: Operate (Admin Catalog & Studio 5-vendor badges/cards, locked to `DESIGN.md`)

---

## Summary

This slice upgrades Al Ramlah Travels from a hardcoded 4-vendor pipeline to a clean single-source **5-vendor architecture** and builds **Rahimia Group (`C:\dev\rahimia-mcp`, `:8792`)** as a direct B2B supplier replacing TFC's `305` resold `ecrm` packages with automatic failover. It introduces `web/lib/domain/vendor-registry.ts` (de-hardcoding all 29 vendor-specific files and eliminating the `orchestrator.ts` `tfc` catch-all fallthrough), lands Drizzle **Migration `0015`** (`uq_hotel_aliases_supplier_vendor_ref`, `hotels.is_verified DEFAULT false`, `vendor_sync_runs` index, `drop_breaker_ratio` `CHECK`, `vendor_sync_items` hot indexes), seeds Rahimia Group (`isActive: false` initially) plus all `12/12` Rahimia `HotelOid` aliases, hardens `hotel-canonical.ts` (`H-02`–`H-07`), generalizes `E-111` to `{ upsky: "upsky_mcp", ecrm: "rahimia_mcp" }` with zero-downtime cutover/failover, extends `verify-cdd.mjs` Gate 3 to enforce 5-MCP parity across all 4 live harness configs, and delivers `C:\dev\rahimia-mcp` implementing all `R-01`–`R-10` data-integrity and masked-auth guarantees.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an Operations Lead, I want Rahimia Group (`rahimia_mcp`, prefix `RHM`) onboarded as a direct 5th supplier via a fast, zero-browser HTTP feed so we eliminate TFC's intermediary markup and broken `ecrm` inclusions while retaining automatic TFC failover if Rahimia is ever deactivated.
- As a Platform Engineer, I want all 5 vendor identities, prefixes, masking regexes, SQL `REGEXP_REPLACE` patterns, commission gates, and `E-111` resale mappings derived from one `VENDOR_REGISTRY`, with `verify-cdd.mjs` Gate 3 enforcing all 5 MCP entries across every harness config so adding future suppliers cannot leak `T-061` prefixes or fall through to the wrong vendor.

**Acceptance criteria**:
- **AC-1 (Migration `0015`, Rahimia Supplier Seed, `12/12` `HotelOid` Aliases & 5-MCP Gate 3 Parity)**:
  - `web/db/schema/catalog.ts` shall default `hotels.isVerified` to `false`.
  - `web/db/schema/suppliers.ts` shall define partial unique index `uq_hotel_aliases_supplier_vendor_ref` (`supplier_id IS NOT NULL AND vendor_hotel_ref IS NOT NULL`), `idx_vendor_sync_runs_run_supplier_phase`, `chk_vendor_sync_settings_drop_ratio_bounds` (`drop_breaker_ratio > 0 AND drop_breaker_ratio <= 1`), `idx_vsi_supplier_status_kind_upstream`, and partial `idx_vsi_published_departure`, chained into Drizzle Migration `0015` (`16/16` parity).
  - `web/db/seed.ts` shall idempotently seed `Rahimia Group` (`slug: "rahimia"`, `codePrefix: "RHM"`, `vendorAdapter: "rahimia_mcp"`, `priorityRank: 15`, `defaultPriceBasis: "b2b_net"`, `commissionDeductionPkr: 0`, `isActive: false`) and all `12/12` verbatim Rahimia `HotelOid` aliases from Report `07` §4.
  - `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config.json`, and `mcp_config.example.json` (portable paths) shall register `"rahimia"` (`rahimia-mcp/dist/index.js`), and `web/scripts/verify-cdd.mjs` Gate 3 shall enforce identical `upsky`, `saer`, `tfctours`, `jinnah`, and `rahimia` resolved paths across all 4 live harness configs.
- **AC-2 (Single-Source `VENDOR_REGISTRY`, 5-Vendor Masking, `E-111` `ecrm` Cutover/Failover & `hotel-canonical.ts` Hardening)**:
  - `web/lib/domain/vendor-registry.ts` shall export the canonical 5-vendor registry (`upsky`, `saer`, `tfctours`, `jinnah`, `rahimia`), generating `VENDOR_PREFIX_SLUG_OR_CODE_RE`, `VENDOR_SUFFIX_SLUG_RE`, `VENDOR_BATCH_PREFIX_RE`, SQL `REGEXP_REPLACE` prefix patterns, `CANONICAL_VENDOR_NAME_SCRUB_RE` (scrubbing `rahimia group` / `rahimiagroup.pk` / `rahimiagroup.com` while preserving `"Rahimia Al Palace"`, `"Fly Jinnah"`, and `"Jinnah International Airport"`), `supportsSupplierCommission()`, and `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` (`{ upsky: "upsky_mcp", ecrm: "rahimia_mcp" }`).
  - `web/lib/validations/vendor-sync.ts` and `web/lib/validations/catalog.ts` shall accept `"rahimia"` / `"rahimia_mcp"`.
  - `web/lib/domain/vendor-sync.ts` shall generalize `E-111` via `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` so TFC `ecrm` rows auto-stage whenever `rahimia_mcp.isActive === true` and automatically publish as failover when `rahimia_mcp.isActive === false`, and shall export `supersedeResoldTfcEcrmPackagesTx()` to cleanly stage non-curated previously published TFC `ecrm` rows during cutover without affecting curated packages.
  - `web/lib/domain/hotel-canonical.ts` shall consume the registry vendor scrubber and strip trailing `" n"`, handle `" + "` / `" x "` split strings, handle `"MERTER"` distance typos, and detect QA placeholder hotel names (`QA_PLACEHOLDER_HOTEL_REGEX`).
  - `display-formatters.ts`, `flight-matrix-engine.ts`, and `studio-queries.ts` shall derive masking regexes, SQL `REGEXP_REPLACE` (`rhm|rahimia`), and commission checks from `VENDOR_REGISTRY`.
- **AC-3 (5-Vendor Drip Runner & Admin UI De-Hardcoding)**:
  - `web/lib/vendor-sync-runner/{types,mcp-transport,orchestrator,state-store}.ts` shall support `"rahimia"` (`:8792`, `x-rahimia-token`, `C:/dev/rahimia-mcp`, `fetchRahimiaSummary(todayPkt)`), apply `filterPayloadDepartureDates(..., todayPkt)` uniformly across all 5 fetchers, replace the `orchestrator.ts` catch-all `tfc` fallthrough with explicit `if (vendor === "rahimia")` and `if (vendor === "tfc")` branches plus an exhaustive `never` check, and schedule `"rahimia"` before `"tfc"`.
  - `web/app/actions/{vendor-sync,catalog}.ts`, `catalog-hub-client.tsx`, `studio-hub-client.tsx`, `vendor-sync-inbox-client.tsx`, `package-workbench-client.tsx`, and `config-health.ts` shall consume `VENDOR_REGISTRY`/`VendorAdapter`, render `Rahimia Group MCP (:8792)` and `"Resold via Rahimia (eCRM)"`, use a responsive 5-card grid (`md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5`), and derive the vendor prefix strip dynamically.
- **AC-4 (`C:\dev\rahimia-mcp` Standalone HTTP MCP Server — `R-01`..`R-10`)**:
  - `C:\dev\rahimia-mcp` shall run as a pure Node 22 HTTP GET MCP server (`127.0.0.1:8792`, `x-rahimia-token`, zero Chrome/Playwright, throwing on `coord.role === "none"`, `SIGINT`/`SIGTERM` `~/.rahimia-mcp/token` cleanup, `concurrency = 1`, `4–8s` human jitter, `0` retries + `60m` persistent `cooldown.json`).
  - Shall implement all 10 mandatory guards (`R-01`..`R-10`): strictly masked `LoginVerify.aspx` GET credentials (zero credential/URL/cookie leaks in logs, errors, or `cooldown.json`), authenticated `/UMR/GetUmrGroupViewData` throwing auth-expired on `302`/HTML/`0` rows (never returning `packages: []` to reconciliation), PKT `UTC+5` `/Date(ms)/` conversion (`/Date(1803495600000)/ === "2027-02-25"` across all host OS timezones), `DepartureFligntNo`/`ArrivalFligntNo` typo guard + airline prefix + `arrivesNextDay`, `UP-101570` 48-day quarantine (`abs(span - nights) > 2`), `UP-101365` `Sharing: 0 -> null` & lowest positive bed lead selection, `commissionDeductionPkr = 0` + `GetTotalDiscount/` canary warning, `includesVisa: true`, `includesTransport: true`, `includesZiyarat: false`, `mealIncluded: null`, verbatim sparse baggage or `null`, `GroupOid` grouping (`rahimia:UG-*` / `rahimia:UP-*` + `HotelOid` `vendorHotelRef` + embedded distance parsing + `orSimilar` on `/` or `SIMILER`), and `/TIK/GetTicketGroupViewData` clustering skipping `FareOnCall`/`AdultFare <= 0`.
  - Shall pass `typecheck`, `lint`, offline Vitest tests covering `R-01`..`R-10`, and `npm run build` (`dist/index.js`).

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Single-Source `VENDOR_REGISTRY` + Pure HTTP `rahimia-mcp` (`:8792`) + Declarative `E-111` Cutover/Failover.

Eliminating hardcoded 4-vendor unions before adding Rahimia guarantees `T-061` masking, SQL `REGEXP_REPLACE`, commission safety, and runner exhaustiveness automatically for Rahimia and any future supplier.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `check` (`web/.agents/skills/check/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
**Migration `0015_rahimia_five_vendor_and_hotel_integrity.sql`** (generated via `npx drizzle-kit generate`, `16/16` parity):
- `hotels.is_verified` default changed from `true` to `false`.
- `CREATE UNIQUE INDEX uq_hotel_aliases_supplier_vendor_ref ON hotel_aliases (supplier_id, vendor_hotel_ref) WHERE supplier_id IS NOT NULL AND vendor_hotel_ref IS NOT NULL`.
- `CREATE INDEX idx_vendor_sync_runs_run_supplier_phase ON vendor_sync_runs (run_id, supplier_id, phase)`.
- `ALTER TABLE vendor_sync_settings ADD CONSTRAINT chk_vendor_sync_settings_drop_ratio_bounds CHECK (drop_breaker_ratio > 0 AND drop_breaker_ratio <= 1)`.
- `CREATE INDEX idx_vsi_supplier_status_kind_upstream ON vendor_sync_items (supplier_id, status, item_kind, upstream_source)`.
- `CREATE INDEX idx_vsi_published_departure ON vendor_sync_items (published_departure_id) WHERE published_departure_id IS NOT NULL`.

### Canonical `VENDOR_REGISTRY` Contract (`web/lib/domain/vendor-registry.ts`)
- Exports `VENDOR_REGISTRY` (readonly array of 5 descriptors), `VENDOR_KEYS`, `RUNNER_VENDOR_KEYS`, `VENDOR_BY_KEY`, `VENDOR_BY_RUNNER_KEY`, `VENDOR_BY_ADAPTER`, `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP`, `supportsSupplierCommission()`, `adapterToVendorKey()`, `resolveVendorAdapter()`, `normalizeRunnerVendorKey()`, `getVendorPrefixRegex()`, `getVendorSuffixRegex()`, `getVendorSqlPrefixPattern()`, `getCanonicalVendorNameScrubRegex()`.

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `rahimia-mcp` Umrah feed | `108` flight groups / `305` options (PKT dates, `HotelOid` refs, `b2b_net`) | Authenticated `GET /UMR/GetUmrGroupViewData` + `GET /UMR/GetTotalDiscount/` canary |
| `E-111` resale guard | Auto-stage TFC `upsky` & `ecrm` when direct supplier is active; auto-failover when inactive | `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` + `suppliers.isActive` |
| `T-061` masking & SQL search | Masks `SAR\|UPK\|TFC\|JNH\|RHM\|SAER\|UPSKY\|JINNAH\|RAHIMIA\|FUP\|UP\|UG\|UPV` | Generated dynamically from `VENDOR_REGISTRY` |
| `verify-cdd.mjs` Gate 3 | Validates all 5 vendor MCP entries + `trigger` + `gsc` across all 4 live configs | `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, plugin `mcp_config.json` |

### Security, AuthZ, Zod & Zero-Secret Check
- **Zero credential leaks (`R-01`)**: `rahimia-mcp` builds `LoginVerify.aspx` URLs in an isolated helper that redacts query params before any error throw, log line, or `cooldown.json` write.
- **Zero live portal scraping**: All `rahimia-mcp` and `web/` tests use deterministic offline fixtures.
- **Zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`**.

### UI & Design Direction
Admin-only Operate mode updates (`catalog-hub-client.tsx`, `studio-hub-client.tsx`, `vendor-sync-inbox-client.tsx`, `package-workbench-client.tsx`): keep locked `DESIGN.md` Haramain light tokens, responsive 5-card grid (`md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5`), zero dark mode.

### Configuration Required
Local operator credentials for Rahimia live in `~/.rahimia-mcp/.env` (never committed to Git). `suppliers` seed inserts Rahimia with `isActive: false` until operator smoke-tests with `--stage-only` and activates in `/admin/catalog`.

---

## Build Plan

- [x] **Task 1 (`65A` — Migration `0015`, Seed & 5-MCP Governance Gate)**: Update `catalog.ts` & `suppliers.ts`, generate Drizzle Migration `0015` (`16/16` parity), seed Rahimia supplier (`isActive: false`) + `12/12` `HotelOid` aliases in `web/db/seed.ts`, register `rahimia` across all 5 MCP config files (fixing `mcp_config.example.json` portable paths), and extend `web/scripts/verify-cdd.mjs` Gate 3 for all 5 vendor MCPs — satisfies **AC-1**
- [x] **Task 2 (`65B` — `VENDOR_REGISTRY`, `E-111` `ecrm` Cutover & `hotel-canonical.ts` Hardening)**: Create `web/lib/domain/vendor-registry.ts`, add `"rahimia"`/`"rahimia_mcp"` to validations, generalize `E-111` + `supersedeResoldTfcEcrmPackagesTx` in `vendor-sync.ts`, harden `hotel-canonical.ts` (`H-02`–`H-07` + Rahimia scrubber preserving `"Rahimia Al Palace"`), and wire `display-formatters.ts`, `flight-matrix-engine.ts`, and `studio-queries.ts` to `VENDOR_REGISTRY` — satisfies **AC-2**
- [x] **Task 3 (`65C` — 5-Vendor Drip Runner & Admin UI De-Hardcoding)**: Wire `"rahimia"` (`:8792`, `fetchRahimiaSummary`, explicit `if (vendor === "rahimia")` / `if (vendor === "tfc")` + `never` exhaustiveness, uniform `filterPayloadDepartureDates` across all 5 fetchers) into `web/lib/vendor-sync-runner/*`, and de-hardcode all 4-vendor lists/copy/grids across `app/actions/{vendor-sync,catalog}.ts` and Admin Studio/Catalog/Settings UI — satisfies **AC-3**
- [x] **Task 4 (`65D` — Build `C:\dev\rahimia-mcp` `:8792`)**: Scaffold, implement (`R-01`..`R-10`), test offline, lint, typecheck, and build `C:\dev\rahimia-mcp\dist\index.js` — satisfies **AC-4**
- [x] **Task 5 (`65E` — Spec 0065 `web/` Unit Suites & Full Release Gates)**: Create `web/tests/unit/spec-0065-five-vendor-registry-and-cutover.test.ts` covering `AC-1`–`AC-4`, reconcile any 4-vendor test assertions, and pass `next typegen`, `typecheck`, `e2e tsconfig`, `lint`, full Vitest unit suite, `npm run build`, and `npm run cdd:check` (`9/9` PASS) — satisfies **AC-1..AC-4**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-08`, `CONST-SYNC-01` | `web/tests/unit/spec-0065-five-vendor-registry-and-cutover.test.ts` | `npm run cdd:check` (`9/9`, `16/16` Drizzle) + `npm test` |
| **AC-2** | `CONST-SEC-03`, `CONST-SEO-03` | `web/tests/unit/spec-0065-five-vendor-registry-and-cutover.test.ts` | `npm test` (`web/`) |
| **AC-3** | `CONST-SYNC-02`, `CONST-SYNC-03` | `web/tests/unit/spec-0065-five-vendor-registry-and-cutover.test.ts` | `npm test` + `npm run build` (`web/`) |
| **AC-4** | `CONST-SEC-04`, `CONST-SYNC-02` | `C:\dev\rahimia-mcp\tests\**` | `npm test` + `npm run build` (`rahimia-mcp`) |

**Release Gates Required**:
- `C:\dev\rahimia-mcp`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` — **0 errors**
- `web/`: `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`, `npm run lint`, full `tests/unit` Vitest suite, `npm run build`, `npm run cdd:check` (`9/9` PASS, `16/16` Drizzle parity, `5/5` vendor MCP parity)
- Independent `/check review` subagent verification across `web/` and `C:\dev\rahimia-mcp` (`0` Blockers, `0` Majors)

---

## Context, Options Considered & Consequences

### Context
Report `07` (`web/docs/audit/sync-system-audit/07-rahimia-onboarding-and-5-vendor-compatibility-audit.md`) identified 29 files with 55+ hardcoded 4-vendor assumptions and documented Rahimia's complete authenticated JSON contract (`305` packages / `108` flight groups / `12` `HotelOid` GUIDs).

### Options Considered
1. **Option 1 — Single-Source `VENDOR_REGISTRY` + Pure HTTP `rahimia-mcp` (Chosen)**: Centralizes all vendor metadata, regexes, SQL masks, and `E-111` resale mappings while onboarding Rahimia with zero browser overhead.
2. **Option 2 — Copy-Paste 5th Branch into All 29 Files**: Fast short-term, but guarantees future prefix leaks and silent catch-all fallthrough bugs on vendor #6.

### Rationale
Option 1 eliminates the entire class of N-vendor hardcoding bugs and unlocks clean direct Rahimia fulfillment with built-in automatic TFC failover.

### Consequences
- **Positive**: 5-vendor parity verified automatically by `cdd:check`, zero-downtime `ecrm` cutover/failover, and 4–5 GET sub-30s Rahimia syncs.
- **Negative / Tradeoffs**: Adds Drizzle Migration `0015` (applied alongside `0014` once Docker / `.env.audit` is online, then production when explicitly deployed).
- **Neutral**: Rahimia seeds `isActive: false` by default until operator runs `--stage-only` verification.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`07-rahimia-onboarding-and-5-vendor-compatibility-audit.md`](../audit/sync-system-audit/07-rahimia-onboarding-and-5-vendor-compatibility-audit.md) · [`12-target-state-sync-architecture-and-migration-blueprint.md`](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md)
- [ ] Proceed to `Spec 0066` (Direct-Beats-Reseller + Lowest-Net Per-Tier Winner Engine & Public Truthfulness) once `Spec 0065` is approved.
