# 0086. V2 Slice 9A — Live V2 Dual-Write Sync Bridge, 12-Vendor Drip Runner, V2 Booking FKs (Migration `0020`) & Full V2 Seed

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #111
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-08`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/db/schema/applications.ts`
- `web/db/schema/suppliers.ts`
- `web/drizzle/0020_*`
- `web/drizzle/meta/**`
- `web/db/seed-v2.ts`
- `web/db/seed.ts`
- `web/lib/domain/vendor-registry.ts`
- `web/lib/validations/vendor-sync.ts`
- `web/lib/vendor-sync-runner/**`
- `web/lib/v2-engine/v2-sync-bridge.ts`
- `web/lib/v2-engine/index.ts`
- `web/app/api/admin/vendor-sync/route.ts`
- `web/tests/unit/v2-schema-and-backfill.test.ts`
- `web/tests/unit/v2-engine/v2-sync-bridge.test.ts`
**UI Surface Mode**: None

---

## Summary

Bridge live multi-vendor syncing and database seeding directly into the V2 normalized tables without breaking any legacy V1 routes or tests during soak. Adds additive V2 inventory foreign keys (`applications.{flight_group_id,package_option_id}` and `vendor_sync_items.{published_flight_group_id,published_option_id}`) via chained Drizzle Migration `0020`, expands `VENDOR_REGISTRY` and `web/lib/vendor-sync-runner/` from 8 to all 12 Zero-Chrome Pure-HTTP MCPs (`:8788–:8799`), wires a transactional V2 dual-write sync bridge (`mirrorVendorSyncPayloadToV2Tx`) into `POST /api/admin/vendor-sync` to populate `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `hotel/visa/transport_rate_cards`, and `flight_schedule_alerts` (`SAER-WIN-01`), and adds an idempotent `2×`-safe `web/db/seed-v2.ts` seeding all 12 suppliers and every V2 Admin/Storefront workspace.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As the **Platform Owner**, I want every live sync push from our 12 Zero-Chrome Pure-HTTP MCP daemons (`:8788–:8799`) to populate the V2 normalized tables (`umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `D-10` rate cards, and `flight_schedule_alerts`) automatically alongside V1 during soak so `/admin/inventory`, `/admin/sync`, `/umrah-packages/land-only`, and `/compare` run on real live data.
- As an **Engineer**, I want additive Migration `0020` to provision V2 inventory FKs on `applications` and `vendor_sync_items` and an idempotent `db/seed-v2.ts` so local `.env.audit` testing populates every V2 workspace immediately and prepares the schema safely for Stage 9C's eventual V1 table removal.

**Acceptance criteria**:
- **AC-1 (Additive V2 Booking & Sync FKs — Migration `0020`)**: `applications` shall include nullable `flight_group_id` (`REFERENCES umrah_flight_groups(id) ON DELETE RESTRICT`) and `package_option_id` (`REFERENCES umrah_package_options(id) ON DELETE RESTRICT`), `vendor_sync_items` shall include nullable `published_flight_group_id` and `published_option_id` (`ON DELETE SET NULL`), and chained Drizzle Migration `0020` (`sql`, `meta/0020_snapshot.json`, `_journal.json`) shall pass `verify-cdd.mjs` Gate 9 (`21/21` migrations & snapshots chained) with `0` destructive drops.
- **AC-2 (12-Vendor Registry & Drip Sync Runner Parity)**: `VENDOR_REGISTRY`, `vendor-sync.ts` validations, and `web/lib/vendor-sync-runner/` shall support all `12` Pure-HTTP MCP portals (`upsky :8788`, `saer :8789`, `tfc :8790`, `jinnah :8791`, `rahimia :8792`, `kpt :8793`, `skypass :8794`, `travelnetwork :8795`, `alhaider :8796`, `alsaboor :8797`, `mct :8798`, `amaarshoaib :8799`) with `usesCdp: false` and accurate `D-17`/commission/SAER-alias metadata.
- **AC-3 (Live V2 Dual-Write Sync Bridge in `POST /api/admin/vendor-sync`)**: When `POST /api/admin/vendor-sync` ingests a validated payload, `mirrorVendorSyncPayloadToV2Tx` shall execute inside the same `withTransaction` to upsert `umrah_flight_groups`, `umrah_package_options` (honoring `computePackageOptionPricing`, `D-20` fail-closed `includesZiyarat`, and `P-10` `>= 5000`), `umrah_package_stay_legs` (`distance > 0`), `hotel_rate_cards` (`RT-01`, `RT-18`), `visa_rate_cards` (quarantining values above the TFC `200k PKR`/`2500 SAR` cap), `transport_rate_cards`, and `flight_schedule_alerts` (`SAER-WIN-01`), returning `v2SyncSummary` and revalidating `/admin/inventory`, `/admin/sync`, and `/umrah-packages/land-only`.
- **AC-4 (Idempotent `2×`-Safe V2 Seed)**: `web/db/seed-v2.ts` invoked from `web/db/seed.ts` shall idempotently seed all 12 MCP supplier rows + `direct_adhoc`, `vendor_sync_settings` (`globalEnabled: false`), `vendor_rate_limit_state`, V2 flight groups/options/stay legs (`with_flight` + `land_only` + Flash Deal + honest `D-20` Ziyarat mix), `D-10` hotel/visa/transport rate cards, customers, multi-option quotes (including 1 active shareable token and 1 pending `D-09` discount), live GDS quote, multi-vendor fulfillment lines (including 1 `prepaid_unheld` SAER line), supplier payments/allocations, and 1 unacknowledged schedule alert.
- **AC-5 (Verification & Zero Regression)**: `npm run typecheck`, `tsc --noEmit -p tests/e2e/tsconfig.json`, `eslint`, offline Vitest suites (`v2-sync-bridge.test.ts`, `v2-schema-and-backfill.test.ts`, `vendor-drip-sync-runner.test.ts`, `spec-0073-linux-sync-vm.test.ts`), and `npm run cdd:check` (`9 / 9` PASS) shall all exit `0`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Additive Expand-Phase Bridge (Stage 9A) ahead of live `.env.audit` verification (Stage 9B) and legacy V1 removal (Stage 9C).

Dual-writing into V2 tables inside `POST /api/admin/vendor-sync` while preserving V1 writers avoids any single-PR 148-file big-bang cutover and lets every V2 workspace soak on real vendor data immediately.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
Chained additive Migration `0020_v2_booking_and_sync_fks.sql` (zero drops, `53` interim tables preserved):
- `applications`: add `flight_group_id uuid REFERENCES umrah_flight_groups(id) ON DELETE RESTRICT`, `package_option_id uuid REFERENCES umrah_package_options(id) ON DELETE RESTRICT`, plus B-tree indexes `idx_app_flight_group` and `idx_app_package_option`.
- `vendor_sync_items`: add `published_flight_group_id uuid REFERENCES umrah_flight_groups(id) ON DELETE SET NULL`, `published_option_id uuid REFERENCES umrah_package_options(id) ON DELETE SET NULL`, plus partial indexes `idx_vsi_published_flight_group` and `idx_vsi_published_option`.

### State Transitions
- `POST /api/admin/vendor-sync`: validates envelope & quarantines corrupt rows -> runs legacy `ingestVendorSyncPayloadTx` -> runs `mirrorVendorSyncPayloadToV2Tx` inside the same `withTransaction` -> appends `audit_logs` -> revalidates Admin & Public paths.
- Schedule changes on existing `umrah_flight_groups` create `flight_schedule_alerts` (`acknowledgedAt = null`) visible immediately on `/admin` Command Radar.

### API Surface
| Endpoint | Method | Auth Guard | Zod Schema | Key Outputs |
| :--- | :--- | :--- | :--- | :--- |
| `/api/admin/vendor-sync` | `POST` | Bearer `VENDOR_SYNC_TOKEN` or `super_admin` | `vendorSyncEnvelopeSchema` (12 vendors) | `{ success, ...v1Summary, v2SyncSummary }` |

### Value Sourcing
| Component | Value Produced | Authoritative Source |
| :--- | :--- | :--- |
| `mirrorVendorSyncPayloadToV2Tx` | V2 net/retail 7-tier PKR, `D-20` inclusions, stay legs, `D-10` rate cards, schedule alerts | `computePackageOptionPricing()` (`web/lib/v2-engine/pricing-commission.ts`), `detectFlightScheduleChange()` (`web/lib/v2-engine/delta-ingestor.ts`), `V2_VENDOR_POLICIES` |
| `VENDOR_REGISTRY` & `mcp-transport.ts` | 12 Pure-HTTP daemon endpoints (`:8788–:8799`), tokens, aliases | `web/lib/domain/vendor-registry.ts` + `V2_VENDOR_POLICIES` |
| `seed-v2.ts` | Deterministic dev/audit V2 fixtures | `web/db/seed-v2.ts` (safe `.env.audit` target only per `CONST-SEC-08`) |

### Security, AuthZ, Zod & SAR-Redaction Check
- `POST /api/admin/vendor-sync` keeps constant-time `VENDOR_SYNC_TOKEN` / `super_admin` auth & rate limiting unchanged (`staff` receives `403`).
- `db/seed.ts` keeps `assertSafeScriptTarget` guard blocking accidental writes to live `neon.tech` (`CONST-SEC-08`).
- Visa rate-card ingestion auto-quarantines any active rate exceeding TFC typo caps (`> 200,000 PKR` or `> 2,500 SAR`).

### Configuration Required
- Optional per-daemon env overrides for the 4 new MCPs (`ALHAIDER_MCP_*`, `ALSABOOR_MCP_*`, `MCT_MCP_*`, `AMAARSHOAIB_MCP_*`) matching `web/ops/linux-sync-vm/.env.example`.

---

## Build Plan

- [x] **Task 1**: Add additive V2 FK columns & relations to `web/db/schema/applications.ts` and `web/db/schema/suppliers.ts`, generate chained Migration `0020` (`drizzle-kit generate`), build idempotent `web/db/seed-v2.ts` wired into `web/db/seed.ts`, and extend `web/tests/unit/v2-schema-and-backfill.test.ts` — satisfies **AC-1**, **AC-4**
- [x] **Task 2**: Expand `web/lib/domain/vendor-registry.ts`, `web/lib/validations/vendor-sync.ts`, and `web/lib/vendor-sync-runner/` from 8 to all 12 Zero-Chrome Pure-HTTP MCPs (`:8788–:8799`), build `web/lib/v2-engine/v2-sync-bridge.ts` (`mirrorVendorSyncPayloadToV2Tx`), wire it into `web/app/api/admin/vendor-sync/route.ts`, and write `web/tests/unit/v2-engine/v2-sync-bridge.test.ts` — satisfies **AC-2**, **AC-3**
- [x] **Task 3**: Run `typecheck`, `e2e tsc`, `eslint`, offline Vitest suites (`v2-sync-bridge`, `v2-schema-and-backfill`, `vendor-drip-sync-runner`, `spec-0073-linux-sync-vm`), and `npm run cdd:check` (`9 / 9` PASS) — satisfies **AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-08`, `CONST-DOM-05` | `web/tests/unit/v2-schema-and-backfill.test.ts` | `npm test` + `cdd:check` Gate 9 |
| **AC-2** | `CONST-SYNC-01`, `CONST-SYNC-02` | `web/tests/unit/v2-engine/v2-sync-bridge.test.ts`, `vendor-drip-sync-runner.test.ts` | `npm test` |
| **AC-3** | `CONST-SYNC-03`, `CONST-DOM-05` | `web/tests/unit/v2-engine/v2-sync-bridge.test.ts` | `npm test` |
| **AC-4** | `CONST-SEC-08` | `web/tests/unit/v2-schema-and-backfill.test.ts` | `npm test` |
| **AC-5** | All above | Combined Vitest + `tsc` + `eslint` + `cdd:check` | Exit `0` |

---

## Context, Options Considered & Consequences

### Context
Our pre-Slice-9 footprint audit revealed that `POST /api/admin/vendor-sync` still writes exclusively to V1 tables, `vendor-sync-runner` drives only 8 of the 12 built MCPs, `applications`/`vendor_sync_items` lack V2 FKs, and ~148 files still reference the 5 legacy V1 tables while local audit PG is stopped.

### Options Considered
1. **Option 1 — Staged Cutover (9A Additive V2 Bridge + 12-Vendor Runner + V2 Seed -> 9B `.env.audit` Live Verification -> 9C Legacy Drop)** (Chosen): Zero risk of breaking live bookings/SEO, immediately makes every V2 workspace run on real synced and seeded data.
2. **Option 2 — Immediate blind `DROP TABLE` of 5 legacy V1 tables**: Would break 72 runtime files and 76 test files simultaneously without live PG verification.

### Rationale
Option 1 honors expand-then-contract database safety and Tracer Bullet incremental verification.

### Consequences
- **Positive**: Every V2 workspace and public V2 route now receives live data from all 12 MCPs and local `db:seed`; Migration `0020` prepares the exact FKs needed for Stage 9C.
- **Negative / Tradeoffs**: Legacy V1 tables remain dual-written until Stage 9B soak passes and Stage 9C executes the final drop to `48` tables.
- **Neutral**: Zero impact on live Neon production (`CONST-SEC-08`).
