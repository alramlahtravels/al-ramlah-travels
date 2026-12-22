# 0063. Drip Sync Runner Hardening, Per-Row Quarantine, Multi-Lambda Cache Coherence & Expiry Sweep

**Date**: 2026-12-21
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #88
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-04`, `CONST-SEC-02`, `CONST-SEC-08`, `CONST-SEO-02`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/lib/vendor-sync-runner/*`
- `web/scripts/vendor-sync.ts`
- `web/app/api/admin/vendor-sync/**`
- `web/lib/validations/vendor-sync.ts`
- `web/lib/domain/vendor-sync.ts`
- `web/lib/umrah/flight-matrix-engine.ts`
- `web/lib/seo/revalidate-public.ts`
- `web/app/api/public/umrah-flights/route.ts`
- `web/app/sitemap.ts`
- `web/trigger/schedules.task.ts`
- `web/tests/unit/spec-0063-*.test.ts`
- `web/tests/unit/phase2-runner-hardening.test.ts`
**UI Surface Mode**: None

---

## Summary

This slice hardens the end-to-end vendor sync execution pipeline and eliminates stale cross-lambda storefront caches before drip syncing resumes. It fixes the stale-lock TOCTOU race, UpSky empty hotel-rate infinite polling loop, band-based drop-ratio breaker deadlock, `--stage-only` SHA-256 hash poisoning, fail-open live config fetch, untimeouted `LocalCore` fallback, over-broad cooldown regex, and `3.5MB` chunk budget accounting in the drip runner; upgrades `/api/admin/vendor-sync` with `maxDuration = 60`, per-row Zod quarantine (preventing 1 corrupt row from dropping 600 sibling items), server-side `vendor_sync_runs` telemetry, `publish-staged` advisory locking, and `group_tickets.is_active = false` closure parity; replaces `globalThis` split-brain staleness with an atomic `agency_settings.inventory_revision` cache key across Vercel lambdas; adds national duration hubs to revalidation and fixes `sitemap.ts` `umrahUpdatedAt`; and adds a Trigger.dev nightly PKT expiry sweep while preserving dismissed sync rows.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an Operations Lead, I want `npm run vendor:sync` to enforce strict single-runner lock ownership, fail closed on config errors, avoid wasteful polling, never poison delta hashes on `--stage-only`, and confirm genuine inventory drops across 2 consecutive runs so vendor portals are never overloaded and syncs never deadlock.
- As a Platform Engineer, I want `POST /api/admin/vendor-sync` to validate and quarantine corrupt vendor rows individually (expired dates, inverted return dates, `abs((ret - dep) - nights) > 2`, QA junk hotel names) without aborting healthy sibling rows, serialize `publish-staged` with the same vendor advisory lock, set `is_active = false` when tickets close, and log every sync run to `vendor_sync_runs`.
- As a Pilgrim, I want `/umrah-packages` and `/api/public/umrah-flights` to reflect post-sync prices, seats, and closures across all Vercel lambdas within seconds via `inventory_revision`, and I want past-dated flights and tickets closed cleanly every night without resurrecting previously dismissed items.

**Acceptance criteria**:
- **AC-1 (Runner Lock, Polling, Fail-Closed Config, Timeouts & Cooldown Hygiene)**: `state-store.ts` shall verify `lockId`/PID before removing a stale `sync.lock` (atomic rename-before-unlink, preventing Runner B from deleting Runner A's live lock) and `scripts/vendor-sync.ts` shall release the lock cleanly on `SIGINT`/`SIGTERM`. `orchestrator.ts` shall always stamp `lastHotelRatesAtIso` on successful UpSky hotel-rate fetches even when `extraHotels.length === 0`, fail closed (skip live scraping) when `GET /api/admin/vendor-sync/config` fails, and refuse to evict SAER flights on a silent empty `200` Phase 2 response. `mcp-transport.ts` shall wrap `LocalCore` calls in an explicit `Promise.race` timeout and restrict cooldown regexes to HTTP status/Cloudflare error patterns (never tripping on bare numbers like `500` in data).
- **AC-2 (Post-Fit Hashing, Band Drop-Breaker, `--stage-only` Safety & `3.5MB` Chunk Budget)**: `delta-ingestor.ts` shall run `fitPackageToChunkBudget()` before computing SHA-256 `itemHashes`, track drop-ratio confirmation as a band counter (`2` consecutive runs with `curr / prev < 0.50` regardless of 1-item seasonal drift), skip committing live `itemHashes` when `stageOnly === true` so subsequent live pushes still sync, and include `calculatorCatalog` and `reconciliation` byte sizes in the `3.5MB` chunk budget check.
- **AC-3 (API `maxDuration = 60`, Per-Row Quarantine, `publish-staged` Lock, `vendor_sync_runs` & Ticket Closure Parity)**: All routes under `web/app/api/admin/vendor-sync/` shall export `maxDuration = 60`. `POST /api/admin/vendor-sync` and `ingestVendorSyncPayloadTx` shall validate packages and tickets per-row, quarantining corrupt rows (`departureDate < todayPKT`, `returnDate < outboundDate`, `abs((returnDate - departureDate) - durationNights) > 2`, QA placeholder hotel names `/^(?:abc|xyz)\b|\btesting\b/i`) as `status: "quarantined"` with `quarantineReason` in `vendor_sync_items` without aborting valid sibling rows. `autoPublishStagedSyncItemsTx` shall acquire the per-supplier PostgreSQL advisory lock (`pg_advisory_xact_lock`). Closing a `group_tickets` row on reconciliation shall set both `status = "closed"` and `isActive = false`. `POST /api/admin/vendor-sync/runs` shall persist runner telemetry into `vendor_sync_runs`, and `GET /api/admin/vendor-sync/config` shall include `serverPktNowIso` and `syncSettings` from `vendor_sync_settings`.
- **AC-4 (Cross-Lambda `inventory_revision` Cache Coherence & Revalidation/Sitemap Hygiene)**: `flight-matrix-engine.ts` shall coalesce a `<1ms` read of `agency_settings.inventory_revision` (at most once per `5s` window) and invalidate/re-key its warm in-process flight matrix cache whenever `inventory_revision` changes, and shall never store `isSlimFallback === true` responses in the warm cache. `/api/public/umrah-flights` shall use `s-maxage=30, stale-while-revalidate=60`. `revalidate-public.ts` shall include `/umrah-packages/7-days`, `/umrah-packages/10-days`, `/umrah-packages/15-days`, and `/umrah-packages/21-days` in `INVENTORY_REVALIDATED_HUBS` and `indexNowPaths`. `sitemap.ts` shall compute `umrahUpdatedAt` across all active `group_packages` (synced + curated).
- **AC-5 (Trigger.dev `dismissed` Preservation & Nightly PKT Expiry Sweep)**: `web/trigger/schedules.task.ts` shall preserve `vendor_sync_items` rows with `status = "dismissed"` during the 14-day hygiene purge (pruning only old `staged` or unlinked `removed_upstream`/`quarantined` rows), and shall execute a daily PKT expired-inventory closure sweep marking `group_departures` with `departureDate < todayPKT` (`status IN ('open','filling_fast')`) as `status = 'closed', closedReason = 'expired'` and `group_tickets` with `outboundDate < todayPKT` (`isActive = true`) as `status = 'closed', isActive = false, closedReason = 'expired'`, bumping `agency_settings.inventory_revision` whenever rows close.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Per-Row Quarantine Envelope + Atomic `inventory_revision` Cache Key + Single-Transaction Advisory Locks.

Replacing all-or-nothing array parsing with per-row quarantine and keying warm lambda caches on PostgreSQL `inventory_revision` eliminates both data-drop outages and multi-lambda cache split-brain without introducing external Redis infrastructure.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `trigger-authoring-tasks` (`web/.agents/skills/trigger-authoring-tasks/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No new Drizzle migration required — `Spec 0063` consumes the `quarantined` enum value, `vendor_sync_runs`, `vendor_sync_settings`, and `agency_settings.inventory_revision` landed in Migration `0014` (`Spec 0062`).

### State Transitions
- **`vendor_sync_items` Quarantine**: Corrupt rows -> `status = 'quarantined'` (never auto-published to `group_packages`/`group_tickets`, never aborting valid sibling items in the same chunk).
- **Drop-Ratio Breaker**: `currCount / prevCount < dropRatio` increments `consecutiveLowRatioRuns` (resetting to `0` only when `currCount / prevCount >= dropRatio`); confirms reconciliation closure once `consecutiveLowRatioRuns >= 2`.
- **Nightly Expiry Sweep**: `open | filling_fast` (`departureDate < todayPKT`) -> `closed` (`closedReason = 'expired'`); `group_tickets` (`outboundDate < todayPKT`, `isActive = true`) -> `status = 'closed', isActive = false, closedReason = 'expired'`.

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/admin/vendor-sync` | `POST` (`maxDuration=60`) | Bearer `VENDOR_SYNC_TOKEN` or `requireSuperAdmin()` | Per-row `vendorSyncEnvelopeSchema` | `vendor`, `packages[]`, `tickets[]`, `reconciliation` | `{ success, summary: { ..., quarantinedCount } }` | `400`, `401`, `403`, `429` |
| `/api/admin/vendor-sync/runs` | `POST` (`maxDuration=60`) | Bearer `VENDOR_SYNC_TOKEN` or `requireSuperAdmin()` | `vendorSyncRunLogSchema` | `runId`, `vendor`, `triggerKind`, `phase`, `status`, metrics | `{ success, id }` | `401`, `403`, `413`, `422`, `429` |
| `/api/admin/vendor-sync/config` | `GET` (`maxDuration=60`) | Bearer `VENDOR_SYNC_TOKEN` or `requireSuperAdmin()` | — | — | `{ success, vendors, syncSettings, serverPktNowIso, inventoryRevision }` | `401`, `403`, `429` |
| `/api/admin/vendor-sync/publish-staged` | `POST` (`maxDuration=60`) | Bearer `VENDOR_SYNC_TOKEN` or `requireSuperAdmin()` | `publishStagedVendorSyncSchema` | `vendor?`, `supplierId?` | `{ success, published, summary }` | `401`, `403`, `404`, `413`, `422`, `429` |
| `/api/public/umrah-flights` | `GET` | Public | existing | query filters | `{ flights, meta }` (`s-maxage=30`) | `400` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `getFlightMatrixIndex()` | Fresh flight matrix cache version | `agency_settings.inventory_revision` via `getCurrentInventoryRevision(db)` (`5s` coalesced check) |
| `POST /api/admin/vendor-sync` | Per-row quarantine verdict | `evaluatePackageQuarantineReason()` / `evaluateTicketQuarantineReason()` against `todayPKT` (`Asia/Karachi`) |
| `POST /api/admin/vendor-sync/runs` | Persisted run telemetry | `vendor_sync_runs` table (`Spec 0062` Migration `0014`) |
| `sitemap.ts` | `umrahUpdatedAt` lastModified | `MAX(group_packages.updated_at)` across all active `group_packages` |
| `schedules.task.ts` | Expired departures & tickets closed | `group_departures.departure_date < todayPKT` & `group_tickets.outbound_date < todayPKT` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: `/api/admin/vendor-sync/runs` enforces identical timing-safe `VENDOR_SYNC_TOKEN` or `super_admin` session guard + unauth rate limiting as `/api/admin/vendor-sync`.
- **Input & Quarantine Hygiene**: Envelope + per-row Zod validation prevents single malformed upstream items from DoS-ing an entire vendor sync while logging bounded `quarantineReason` text without raw secrets.
- **Zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`**.

### UI & Design Direction
N/A (runner, ingestion, cache, sitemap, and Trigger.dev backend hardening slice).

### Configuration Required
None — reuses existing `VENDOR_SYNC_TOKEN` and Trigger.dev project config.

---

## Build Plan

- [x] **Task 1 (`63A` — Drip Sync Runner Hardening)**: Fix stale-lock TOCTOU (`state-store.ts`), `SIGINT`/`SIGTERM` lock release (`scripts/vendor-sync.ts`), UpSky `lastHotelRatesAtIso` infinite polling (`orchestrator.ts`), fail-closed `/config` (`orchestrator.ts`), SAER silent-empty `200` eviction guard (`orchestrator.ts`), `LocalCore` timeout & tightened cooldown regex (`mcp-transport.ts`), band-based drop-ratio breaker, post-fit SHA-256 hashing, `--stage-only` hash isolation, `3.5MB` chunk budget with `calculatorCatalog`/`reconciliation`, and optional run telemetry POST (`delta-ingestor.ts` / `orchestrator.ts`) — satisfies **AC-1**, **AC-2**
- [x] **Task 2 (`63B` — API `maxDuration=60`, Per-Row Quarantine, Advisory Lock, `runs` Endpoint & Ticket Closure Parity)**: Add `maxDuration = 60` across `web/app/api/admin/vendor-sync/**`, implement per-row Zod & domain quarantine helpers (`web/lib/validations/vendor-sync.ts`, `web/app/api/admin/vendor-sync/route.ts`, `web/lib/domain/vendor-sync.ts`), acquire per-supplier advisory lock in `autoPublishStagedSyncItemsTx`, set `isActive = false` when reconciliation closes `group_tickets`, add `POST /api/admin/vendor-sync/runs`, and expose `serverPktNowIso` + `syncSettings` + `inventoryRevision` in `GET /api/admin/vendor-sync/config` — satisfies **AC-3**
- [x] **Task 3 (`63C` — Cross-Lambda `inventory_revision` Cache, Revalidation, Sitemap & Trigger.dev Nightly Expiry Sweep)**: Key `flight-matrix-engine.ts` warm cache by `5s`-coalesced `getCurrentInventoryRevision(db)` and skip caching `isSlimFallback`, lower `/api/public/umrah-flights` `s-maxage` to `30`, add `/umrah-packages/{7,10,15,21}-days` to `INVENTORY_REVALIDATED_HUBS` & `indexNowPaths` in `revalidate-public.ts`, fix `sitemap.ts` `umrahUpdatedAt` across all active `group_packages`, preserve `dismissed` items in `schedules.task.ts` 14-day purge, and add nightly PKT expiry closure sweep in `schedules.task.ts` — satisfies **AC-4**, **AC-5**
- [x] **Task 4 (`63D` — Spec 0063 Automated Test Suites & Full Release Gates)**: Create unit test suites covering `AC-1`–`AC-5` (`web/tests/unit/spec-0063-runner-hardening.test.ts`, `web/tests/unit/spec-0063-quarantine-and-locks.test.ts`, `web/tests/unit/spec-0063-cache-sitemap-and-expiry.test.ts`), update `phase2-runner-hardening.test.ts` if any band-breaker/stage-only assertions evolved, run `next typegen`, `typecheck`, `e2e tsconfig`, `lint`, Vitest, `npm run build`, and `npm run cdd:check` — satisfies **AC-1..AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-01`, `CONST-SYNC-02` | `web/tests/unit/spec-0063-runner-hardening.test.ts` | `npm test` |
| **AC-2** | `CONST-SYNC-02`, `CONST-SYNC-03` | `web/tests/unit/spec-0063-runner-hardening.test.ts` | `npm test` |
| **AC-3** | `CONST-SEC-02`, `CONST-DOM-01` | `web/tests/unit/spec-0063-quarantine-and-locks.test.ts` | `npm test` |
| **AC-4** | `CONST-SEO-02`, `CONST-DOM-01` | `web/tests/unit/spec-0063-cache-sitemap-and-expiry.test.ts` | `npm test` |
| **AC-5** | `CONST-DOM-04`, `CONST-SYNC-03` | `web/tests/unit/spec-0063-cache-sitemap-and-expiry.test.ts` | `npm test` |

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- Vitest unit suites (all `spec-0063*` + `phase2-runner-hardening` + `vendor-sync-engine` + `spec-0062*`)
- `npm run build`
- `npm run cdd:check` (`9/9` PASS)
- Independent `/check review` subagent verification (`0` Blockers, `0` Majors)

---

## Context, Options Considered & Consequences

### Context
Reports `03`, `04`, `05`, and `08` of `web/docs/audit/sync-system-audit/` proved that resuming scheduled vendor sync before fixing runner lock races, infinite empty hotel polling, band drop-breaker deadlocks, `--stage-only` hash poisoning, all-or-nothing array Zod aborts, and `75`-minute multi-lambda `globalThis` staleness would risk portal bans, dropped batches, and stale storefront pricing.

### Options Considered
1. **Option 1 — DB-Backed `inventory_revision` + Per-Row Quarantine + Atomic Lock Verification (Chosen)**: Zero new infrastructure, `<1ms` revision check, deterministic per-row isolation.
   - *Pros*: Works immediately across Vercel `sin1` serverless lambdas and local dev without Redis cost or failure modes.
   - *Cons*: Adds one tiny coalesced PK query per lambda every `5s` under traffic.
2. **Option 2 — Introduce External Upstash Redis for Flight Matrix Cache**: Adds external billing, env vars, and serialization overhead for a `<15ms` query that PostgreSQL already serves.

### Rationale
Option 1 solves all `R3-01`..`R3-18`, `L5-02`/`04`/`08`, and `PUB-01`/`12` defects cleanly using the `0014` tables and columns already landed in `Spec 0062`.

### Consequences
- **Positive**: Safe scheduled drip sync, resilient partial-bad-row ingestion, sub-5s cross-lambda storefront freshness, and clean nightly expired departure/ticket cleanup.
- **Negative / Tradeoffs**: Runner requires live `/config` to succeed before scraping (explicit `--offline-fallback` or local test mocks used only in unit tests).
- **Neutral**: `vendor_sync_runs` ingestion is best-effort/non-blocking if the runner targets an older server lacking `/runs`.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`03-sync-runner-and-orchestration-audit.md`](../audit/sync-system-audit/03-sync-runner-and-orchestration-audit.md) · [`05-lifecycle-mutations-removals-and-scraping-edge-cases.md`](../audit/sync-system-audit/05-lifecycle-mutations-removals-and-scraping-edge-cases.md) · [`12-target-state-sync-architecture-and-migration-blueprint.md`](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md)
- [ ] Proceed to `Spec 0064` (4-MCP Data-Integrity & Contract Unification across `upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp`) once `Spec 0063` is approved.
