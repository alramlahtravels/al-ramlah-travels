# 0079. V2 Slice 2 — Centralized `web/lib/v2-engine/` Core & 2-Stage `D-10` Multi-Vendor Rate Resolver

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #104
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-07`, `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/lib/v2-engine/**`
- `web/lib/rates/**`
- `web/tests/unit/v2-engine/**`
**UI Surface Mode**: None

---

## Summary

This slice builds the centralized V2 business engine (`web/lib/v2-engine/`) and the 9-Law Two-Stage multi-vendor rate resolver (`web/lib/rates/resolver.ts`) as the single source of truth for all 13 B2B vendors and manual direct contracts. It codifies the `D-17` anti-ban transactional rate-limit guard (`FOR UPDATE` `90s` lease + live GDS priority yield), all 39 vendor hygiene and quarantine checks (`P-01`–`P-39`) with `D-20` zero-assumption per-package inclusions, single-source commission and retail pricing math, `E-111` v2 per-vertical deduplication with automatic hot failover, safe delta ingestion with `RT-05` non-double-counting seats and `SAER-WIN-01` schedule-change alerts, and multi-room Ramadan peak-aware rate resolution (`RT-01`, `RT-02`, `RT-18`). Done means every module is pure, strongly typed with zero `any`, wired cleanly to Slice 1 V2 Drizzle tables, and proven by an exhaustive Vitest suite covering every red-team and vendor edge case.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want 100% of vendor hygiene, `D-20` inclusions truth, commission deductions, deduplication, and `D-10` hotel/visa/transport pricing centralized inside `web/` so thin Pure-HTTP MCPs never drift or leak margin.
- As an Agency Consultant, I want the `D-10` rate resolver and smart auto-room-splitter to accurately price multi-room family stays across Ramadan peak slabs, Makkah weekend masks, KSA VAT+Municipality tax modes, and directed transport routes without ever letting an `or_similar_pool` beat an `exact` hotel.

**Acceptance criteria**:
- **AC-1**: When `d17-rate-guard.ts` evaluates or acquires a vendor slot (`acquireVendorSlot` / `releaseVendorSlot` / `evaluateSlotAcquisition`), it shall enforce `concurrency = 1` via crash-safe `90s` `in_flight_lease_until`, enforce the `09:00–23:00 PKT` window and SAER `:59–:03` reload guard (`P-32`) for `sync` callers, yield immediately whenever `active_gds_lock_until > now()`, enforce rolling 60-minute caps and `8–15s` randomized delays, and trip `0`-retry circuit-breaker cooldowns (`>= 60m` or `Retry-After + 120s`, `10m` on SAER `:00` `502`) on `403`/`429`/`5xx`/`challenge`/`quota`/`totp`.
- **AC-2**: When `normalizer-quarantine.ts` processes raw vendor payloads across all 13 portals, it shall enforce `P-01`–`P-39` and **`D-20` fail-closed inclusions** (`includesZiyarat = false` everywhere except Jinnah per-row complimentary gifts and MCT explicit `ziarat === true` labeled strictly `"Ziyarat Included"`), strip BOLA PII & leaked `buying*` fields (`P-24`, `P-37`), derive sectors/stops/dates from `legs[]`, clamp `child > adult` on tickets (`P-16`), coerce `distanceMeters <= 0` to `null`, reject MCT `gms_id !== null` (`P-25`), quarantine `< 5,000 PKR` adult prices (`P-10`), past/inverted dates (`SAER 3797`), synthetic hotel names, and TFC `> 200,000 PKR` / `> 2,500 SAR` visa typos (`P-38`).
- **AC-3**: When `pricing-commission.ts` and `dedup-failover.ts` compute net/retail prices and deduplicate overlapping offers, they shall deduct UpSky `-22,000` ONLY when `comTypeFlag === 1` (`P-07`), deduct `0` on SAER (`P-34`), deduct Travel Network `-30,000` / `-3,000` / `-2,000` (`0` CWB), KPT/Rahimia `-25,000`, and Jinnah `-20,000`, preserve `null` (`Not Offered`) and `0` (`On Request`) tiers, enforce `E-111` v2 per-vertical precedence (`direct > consolidator > reseller`, `P-35`) and Single-Tenant-C Governance (`mct` wins over `skypass`, `P-26`/`D-18`), and automatically promote the cheapest healthy `backup_standby` when a direct winner is sold out or in `> 4h` cooldown.
- **AC-4**: When `delta-ingestor.ts` evaluates deltas, seat counts, and schedule diffs, it shall skip unchanged payloads via deterministic SHA-256 hash, block missing-item closures on partial/failed runs or single-scan `> 50%` drops (`2`-scan breaker `SG-V2-04`), compute `effectiveSellableSeats = GREATEST(0, vendorAvailableSeats - localUnconfirmedHolds)` for vendor rows (`RT-05`), and detect flight number/date/time changes for `flight_schedule_alerts` (`SAER-WIN-01`).
- **AC-5**: When `web/lib/rates/resolver.ts` resolves multi-room hotel stays (`RT-02`), visas, directed transport routes, smart family room mixes (`SAER-WIN-03` / `D-16`), and quote drift (`Law #9`), Stage 1 shall enforce 100% night coverage and intra-supplier precedence (`isPeakOverride > dated_slab > narrowest window`, NEVER `MIN` during Ramadan!), apply `RT-18` KSA `15% VAT + 5% Muni` (`× 1.2075`) on `exclusive_ksa_vat_muni` cards, and Stage 2 shall select the cheapest complete `exact` supplier while separating `or_similar_pool` alternatives (`RT-01`).
- **AC-6**: When running `npx next typegen`, `npm run typecheck`, `npx tsc --noEmit -p tests/e2e/tsconfig.json`, `npm run lint`, Vitest (`tests/unit/v2-engine/**`), and `npm run cdd:check`, all gates shall exit `0` with `0` `any`, `0` `@ts-ignore`/`@ts-expect-error`, and `0` `eslint-disable`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure-Core + Thin-Drizzle-Shell Modular V2 Engine (`web/lib/v2-engine/` + `web/lib/rates/`)

Separates pure deterministic business logic (testable in milliseconds without DB mocks) from thin transactional Drizzle helpers (`withTransaction()` + `SELECT ... FOR UPDATE`), reusing existing `canonicalizeHotelName`, `isQaPlaceholderHotelName`, `normalizeCanonicalFlightCodeToken`, and `buildStopToken` helpers with zero code duplication.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `sync` (`web/.agents/skills/sync/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No schema changes required — consumes Slice 1 (`Spec 0078` / Migration `0019`) Drizzle tables (`suppliers`, `vendor_rate_limit_state`, `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `group_tickets`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`, `vehicle_aliases`, `flight_schedule_alerts`, `vendor_sync_items`, `applications`).

### State Transitions
- **`vendor_rate_limit_state` (`RT-10`)**: `idle` → `leased (in_flight_owner, in_flight_lease_until = now + 90s)` → `released (ok -> rolling timestamp appended)` OR `cooldown (cooldown_until >= now + 60m, 0 retries)`. Crashed leases auto-expire after `90s`.
- **`umrah_flight_groups` / `group_tickets` (`RT-07`, `SG-V2-04`)**: `live` ↔ `backup_standby` via `E-111` v2 failover; `open` → `closed (closed_reason = 'vendor_missing', archived_at = now())` ONLY after `2` consecutive clean full scans when drop ratio `> 50%` (never hard-deleted).

### API Surface (Server Actions & Route Handlers)
None yet (pure internal library & Drizzle domain engine; wired into MCP sync ingestion, Live GDS orchestrator, and Admin Server Actions in Slices `3`–`7`).

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| Vendor commission & `D-17` rate policy | Per-vendor deduction PKR, hourly cap, `skipMinutesOfHour`, `supplyRoleByVertical` | `web/lib/v2-engine/vendor-policy.ts` (`D-14`, `D-17`–`D-19`, `P-07`, `P-32`–`P-35`) |
| `includesZiyarat` & `giftedInclusions` | Fail-closed `false` / `[]` except Jinnah per-row gifts & MCT `ziarat === true` | `web/lib/v2-engine/normalizer-quarantine.ts` (`D-20`) |
| Effective sellable seats (`RT-05`) | `GREATEST(0, vendorAvailableSeats - localUnconfirmedHolds)` (vendor) / `GREATEST(0, totalSeats - bookedSeats)` (`direct_adhoc`) | `web/lib/v2-engine/delta-ingestor.ts` |
| Multi-room hotel stay net total (`D-10`) | Stage 1 night-by-night peak/slab/weekday/tax sum → Stage 2 cross-supplier `MIN` over `exact` | `web/lib/rates/resolver.ts` (`D-10`, `RT-01`, `RT-02`, `RT-18`) |
| Smart family room split (`SAER-WIN-03`) | Balanced `room_mix` enforcing `>= 1` adult/room with children | `web/lib/rates/resolver.ts` `buildSmartFamilyRoomMix()` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Internal library slice; no new public endpoints or unauthenticated routes.
- **Input & XSS/SSRF Hygiene**: `normalizer-quarantine.ts` actively strips BOLA third-party `bookings`/`passengers`/`passport`/`cnic` fields (`P-24`), leaked `buying*` vendor internals (`P-37`), broken placeholder video URLs, and invalid Mongo ObjectIds (`P-36`).
- **Wholesale Cost & PII Redaction**: Pricing outputs separate `net*` vs `retail*` fields strictly and expose `belowMinMargin` for Slice 6–8 `T-061` / `D-09` enforcement.

### UI & Design Direction
N/A (backend domain engine slice; `UI Surface Mode: None`).

### Configuration Required
None — no new environment variables or secrets required.

---

## Build Plan

- [x] **Task 1**: Create `web/lib/v2-engine/types.ts` and `web/lib/v2-engine/vendor-policy.ts` codifying all 13 portals + `direct_adhoc` (`P-35`, `D-14`, `D-17`–`D-19`, SAER 5/7 portal hash map, exact commission schedules) — satisfies **AC-1**, **AC-3**
- [x] **Task 2**: Implement `web/lib/v2-engine/d17-rate-guard.ts` (PKT `09:00–23:00` window, SAER `:59–:03` guard, `90s` crash-safe `FOR UPDATE` lease, interactive GDS priority yield, rolling 60m cap, `8–15s` delay, `0`-retry circuit breaker) — satisfies **AC-1**
- [x] **Task 3**: Implement `web/lib/v2-engine/normalizer-quarantine.ts` (`P-01`–`P-39` hygiene, `P-24` BOLA strip, leg-derived flights/stops/baggage, `D-20` zero-assumption inclusions, hard quarantine gates for MCT `gms_id`, `P-10` `< 5,000`, `P-16` child>adult clamp, `SAER 3797` dates, `distance <= 0`, TFC `450k` visa typo, synthetic hotels) — satisfies **AC-2**
- [x] **Task 4**: Implement `web/lib/v2-engine/pricing-commission.ts`, `web/lib/v2-engine/dedup-failover.ts` (`E-111` v2 + `P-26` Single-Tenant-C + `>4h` cooldown failover), `web/lib/v2-engine/delta-ingestor.ts` (SHA-256 delta skip, `2`-scan `>50%` breaker, `RT-05` seats, `SAER-WIN-01` schedule-change alerts, Drizzle upsert shells), and `web/lib/v2-engine/index.ts` barrel — satisfies **AC-3**, **AC-4**
- [x] **Task 5**: Implement `web/lib/rates/resolver.ts` (`D-10` 2-stage multi-room peak/weekday/`RT-18` tax hotel resolver, visa resolver, directed transport resolver, `SAER-WIN-03` smart auto-room-splitter, Law #9 quote drift check, Drizzle query wrappers) + `web/lib/rates/index.ts` — satisfies **AC-5**
- [x] **Task 6**: Author exhaustive Vitest suites under `web/tests/unit/v2-engine/` covering every `P-*`, `D-10`, `D-17`, `D-20`, `RT-01..18`, `SAER-WIN-01..06`, and `SG-V2-01..06` invariant, then run typecheck, lint, Vitest, and `cdd:check` — satisfies **AC-1**–**AC-6**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-02`, `D-17` | `web/tests/unit/v2-engine/d17-rate-guard.test.ts` | `npx vitest run tests/unit/v2-engine` |
| **AC-2** | `CONST-SYNC-03`, `D-20` | `web/tests/unit/v2-engine/normalizer-quarantine.test.ts` | `npx vitest run tests/unit/v2-engine` |
| **AC-3** | `CONST-SEC-04`, `D-11`, `D-18` | `web/tests/unit/v2-engine/pricing-and-dedup.test.ts` | `npx vitest run tests/unit/v2-engine` |
| **AC-4** | `CONST-SYNC-02`, `RT-05`, `SAER-WIN-01` | `web/tests/unit/v2-engine/delta-ingestor.test.ts` | `npx vitest run tests/unit/v2-engine` |
| **AC-5** | `D-10`, `RT-01`, `RT-02`, `RT-18`, `SAER-WIN-03` | `web/tests/unit/v2-engine/rates-resolver.test.ts` | `npx vitest run tests/unit/v2-engine` |
| **AC-6** | `CONST-SEC-02` | Full typecheck, ESLint, Vitest & `verify-cdd.mjs` | All static + CDD gates |

**Critical Test Scenarios**:
- **Happy Path**: Multi-vendor packages/tickets normalize, deduct exact commissions, deduplicate via `E-111` v2, and resolve cheapest complete exact hotel/visa/transport stays cleanly, covers **AC-2**, **AC-3**, **AC-5**.
- **Failure / Concurrency / Ramadan Peak**: Ramadan peak slab overrides broad cheap base slab inside same supplier; `or_similar_pool` never beats `exact`; `exclusive_ksa_vat_muni` multiplies by `1.2075`; `sync` yields to `active_gds_lock_until` and SAER `:59–:03`; expired `90s` lease recovers cleanly; `>50%` single-scan drop trips breaker without closing inventory; `SAER-WIN-01` detects flight time shift, covers **AC-1**, **AC-4**, **AC-5**.
- **Reputation & Hygiene (`D-20`, `P-*`)**: Jinnah per-row Ziyarat gifts populate while Rahimia/UpSky/KPT/TN/SAER stay `includesZiyarat = false`; MCT `ziarat: true` labels strictly `"Ziyarat Included"`; MCT `gms_id !== null` hard-rejected; TFC `450k` visa quarantined; Amaar `child > adult` clamped; BOLA `bookings`/`buyingRate` stripped, covers **AC-2**.

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npx vitest run tests/unit/v2-engine`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
In V1, 8 MCP repos each implemented divergent pricing math, commission deductions, hotel alias normalizers, and formatting logic, while component rates (`hotels`, `visa_rates`, `transport_rates`, `vendor_catalog_rates`) were split-brain and lacked Ramadan peak precedence, multi-room allocation, and KSA tax-mode awareness. Centralizing 100% of business rules inside `web/lib/v2-engine/` and `web/lib/rates/` lets Slices 3–4 thin out all 12 Pure-HTTP MCPs safely while giving Slices 5–8 battle-tested, unit-proven engines.

### Options Considered
1. **Option 1 — Pure Functional Cores + Thin Drizzle Persistence Wrappers in `web/lib/v2-engine/` & `web/lib/rates/`** *(Chosen)*:
   - *Pros*: Instant deterministic Vitest coverage of all 76 safeguards without flaky DB mocks; reusable identically by Sync Runner, Admin Desk, Quote Builder, Poster Studio, and Public Family Compare.
   - *Cons*: Requires explicit DTO boundaries between pure cores and Drizzle query shells.
2. **Option 2 — Inline SQL Queries & Business Math Directly Inside Server Actions / Route Handlers**:
   - *Pros*: Fewer files initially.
   - *Cons*: Re-creates V1's 10,000-line `vendor-sync.ts` monolith and makes edge-case testing impossible without live Postgres.

### Rationale
Option 1 matches `ponytail` modular clarity and `D-11` single-source-of-truth goals while making every edge case in the 76-safeguard ledger directly verifiable in unit tests.

### Consequences
- **Positive**: Slices 3–8 become thin wiring layers over proven pure functions.
- **Negative / Tradeoffs**: Legacy V1 `lib/domain/vendor-sync.ts` coexists untouched until Slice 6–9 cutover.
- **Neutral**: Zero changes to existing public routes, admin routes, or DB schema.

### References & Follow-Up
- [`14-cross-vendor-master-synthesis.md`](../redesign-notebook/14-cross-vendor-master-synthesis.md) · [`15-v2-target-database-and-rate-engine.md`](../redesign-notebook/15-v2-target-database-and-rate-engine.md) · [`16-v2-sync-and-gds-architecture.md`](../redesign-notebook/16-v2-sync-and-gds-architecture.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
