# 0062. Sync Data Integrity, Immutable Inquiry Snapshots & Pricing Safety

**Date**: 2026-12-21
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #87
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-04`, `CONST-DOM-07`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SEO-03`, `CONST-SYNC-01`
**Owned Paths (Touch Boundary)**:
- `web/db/schema/*`
- `web/drizzle/0014_*`
- `web/drizzle/meta/*`
- `web/lib/domain/vendor-sync.ts`
- `web/lib/domain/voucher-itinerary.ts`
- `web/lib/domain/voucher-loader.ts`
- `web/lib/domain/pg-error-diagnostics.ts`
- `web/lib/domain/inquiry-snapshot.ts`
- `web/app/actions/vendor-sync.ts`
- `web/app/actions/catalog.ts`
- `web/app/actions/groups.ts`
- `web/app/actions/tickets.ts`
- `web/app/actions/public-booking.ts`
- `web/app/actions/public-tracking.ts`
- `web/app/actions/command-lookup.ts`
- `web/app/actions/studio-queries.ts`
- `web/app/admin/(dashboard)/desk/page.tsx`
- `web/app/admin/(dashboard)/applications/page.tsx`
- `web/app/admin/(dashboard)/applications/[id]/page.tsx`
- `web/components/seo/trust-home-overview.tsx`
- `web/app/(public)/custom-umrah/page.tsx`
- `web/tests/unit/spec-0062-*.test.ts`
- `web/tests/integration/spec-0062-*.test.ts`
**UI Surface Mode**: None

---

## Summary

This slice eliminates the critical P0 data integrity, pricing corruption, voucher substitution, and security redaction defects proven in the Sync System Audit. It lands additive Drizzle migration `0014` across suppliers, packages, departures, tickets, applications, sync control tables, and cache revisioning, locks manual Studio prices and hotels against sync overwrites, restricts commission deductions strictly to commissionable UpSky stock while unifying recalculation into one canonical code path, freezes every new pilgrim booking into a write-once `inquiry_snapshot_json` used authoritatively by vouchers and trackers, strips wholesale visa SAR columns from public RSC payloads, removes an unauthenticated Server Action export, and enforces staff batch/vendor masking across Admin Desk and lookup endpoints.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want `group_packages` to track `upstream_source`, `price_basis`, `lock_retail_prices`, and `lock_curated_hotels` so that updating UpSky's commission deduction never undercuts `non_commission` Air Sial net rows, manual Studio price or hotel edits are never silently overwritten by the next vendor sync, and approved `E-111` tickets stay published.
- As a Pilgrim and Operations Lead, I want every submitted booking or quote to freeze its exact hotel legs, flight details, room tier, pax split (`childrenWithoutBed`), pricing, inclusions, and vendor metadata into a write-once `applications.inquiry_snapshot_json` so that subsequent upstream vendor edits or hotel-option removals can never silently substitute a different hotel onto an official voucher.
- As a Security & Compliance Officer, I want zero wholesale visa `*Sar` columns serialized into public RSC payloads (`CONST-SEO-03`), zero unauthenticated Server Action diagnostic exports (`CONST-SEC-02`), and consistent `ART-` vendor/batch masking for `staff` across Admin Desk, Applications, Dossier, Command Lookup, and Voucher Loader (`T-061`, `CONST-SEC-04`).

**Acceptance criteria**:
- **AC-1 (Migration `0014` & Drizzle Parity)**: When Drizzle schema changes and SQL migration `0014` are applied to PostgreSQL (`.env.audit`), all new enums (`rahimia_mcp`, `quarantined`, `supplier_tier`, `vendor_price_basis`, `inventory_visibility_mode`), columns (`suppliers.*`, `group_packages.upstream_source`, `price_basis`, `visibility_mode`, `lock_retail_prices`, `lock_curated_hotels`, `makkah_or_similar`, `madinah_or_similar`, `stay_legs_json`, `hotel_meal_plan`, `in_flight_meal_included`, `room_occupancy_rules_json`, `group_departures.*`, `group_tickets.*`, `applications.inquiry_snapshot_json`, `children_without_bed`, `vendor_external_ref_snapshot`, `raw_option_ref_snapshot`, `upstream_source_snapshot`, `supplier_pnr`, `agency_settings.inventory_revision`), tables (`vendor_sync_runs`, `vendor_sync_settings`), indexes, and `CHECK` constraints shall exist cleanly and `npm run cdd:check` Gate 9 shall pass `15/15` migration/snapshot parity.
- **AC-2 (`G-01` / `ADM-02` / `ADM-07` Unified Commission-Safe Pricing Cascade)**: When Super Admin updates supplier markups or `commissionDeductionPkr` via Studio (`updateSupplierMarkupAndRecalculateAction`) or Catalog (`upsertSupplier`), the system shall execute a single canonical recalculation path, apply `commissionDeductionPkr` **strictly** to `group_packages` rows where `upstreamSource === "commission"` (never subtracting from `non_commission`, `ecrm`, or non-commissionable rows), preserve `group_departures` room-tier overrides and manual `childWithoutBedPricePkr` unless explicitly overwritten, and bump `agency_settings.inventory_revision`.
- **AC-3 (`ADM-01` / `L5-01` Manual Price & Hotel Lock Preservation + `ADM-03` `E-111` Ticket Fix)**: When Super Admin manually edits flat retail prices or hotels on a synced package or ticket, the system shall persist `lockRetailPrices = true` (and `lockCuratedHotels = true` when hotels change); on subsequent `ingestVendorSyncPayloadTx` runs, locked retail prices and curated hotels shall remain untouched while net costs and seats refresh. Furthermore, already-`published` TFC-UpSky tickets (`existingSync.status === "published"` with `publishedTicketId`) shall NOT be reverted to `"staged"` on re-sync.
- **AC-4 (`DB-02` Immutable Inquiry Snapshot & `Tier 0` Voucher/Tracker Resolution)**: When a pilgrim submits an inquiry or booking via `createInstantCatalogBookingAction`, `submitGroupBooking`, `submitGroupTicketBooking`, or `submitCustomJourney`, the system shall atomically write `applications.inquiry_snapshot_json` (`schemaVersion: 1` validated by `inquirySnapshotSchema` in `jsonb-parsers.ts`), `childrenWithoutBed`, `vendorExternalRefSnapshot`, `rawOptionRefSnapshot`, and `upstreamSourceSnapshot`. `resolveVoucherItinerary()` in `voucher-itinerary.ts` shall read `Tier 0` (`inquiry_snapshot_json`) authoritatively first and **never** fall back to `Tier 4` lead master hotel substitution when a hotel option is removed upstream (failing closed with `snapshotUnavailable` instead).
- **AC-5 (`PUB-05` Public Wholesale Visa `*Sar` Redaction)**: When `sanitizeHomePlannerCatalog()` (`trust-home-overview.tsx`) or `custom-umrah/page.tsx` projects `visaRates` to client components, all 6 wholesale SAR columns (`priceSar`, `withoutMasarPriceSar`, `withMasar10DaysSar`, `withMasar15DaysSar`, `withMasar21DaysSar`, `withMasar28DaysSar`) shall be omitted (`undefined`/absent) from serialized public props (`CONST-SEO-03`).
- **AC-6 (`ADM-10` AuthZ & `T-061` Staff Redaction)**: `inspectPgErrorCodeForDiagnostics` shall be moved out of `"use server"` `web/app/actions/catalog.ts` into a pure server library `web/lib/domain/pg-error-diagnostics.ts` (never exposed as a public Server Action endpoint). For non-`super_admin` (`staff`) and public callers, `desk/page.tsx`, `applications/page.tsx`, `applications/[id]/page.tsx`, `command-lookup.ts`, `studio-queries.ts`, `public-tracking.ts`, and `voucher-loader.ts` shall mask raw vendor/batch codes via `maskPublicVendorCode()` and strip `inquiry_snapshot_json.vendor` wholesale fields and `backupVendors`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Additive Zero-Backfill Migration `0014` + Write-Once `inquiry_snapshot_json` + Single Canonical Recalculator.

Because live PostgreSQL holds `0` `applications` rows, we land the complete `0014` schema once, eliminate duplicate recalculation paths immediately, and anchor vouchers/trackers on write-once JSONB snapshots without risky legacy backfill heuristics.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
Additive Drizzle migration `0014` implementing every enum, column, table (`vendor_sync_runs`, `vendor_sync_settings`), index, and `CHECK` constraint specified in [12-target-state-sync-architecture-and-migration-blueprint.md §3.1](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md). Generated via `npx drizzle-kit generate` and verified against `.env.audit` (`127.0.0.1:54329`) and `verify-cdd.mjs` Gate 9.

### State Transitions
- **`group_packages` / `group_tickets` Lock Flags**: `lockRetailPrices: false -> true` on explicit Studio/Catalog flat retail edit; `lockCuratedHotels: false -> true` on explicit Studio/Catalog hotel edit; reset only via explicit "Unlock / Reset to Vendor Pricing" action.
- **`applications.inquiry_snapshot_json`**: Write-once at insert (`schemaVersion: 1`); only `swapHistory[]` may be appended during authorized Super Admin inventory swaps.
- **Voucher Resolution**: `Tier 0 (inquiry_snapshot_json)` -> `Tier 1 (legacy curated multiHotelOptions)` -> `Tier 2 (legacy published vendor_sync_items)` -> `Tier 3 (legacy customerPriceNotes)` -> **Fail-Closed** (Tier 4 lead master hotel substitution deleted).

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `updateSupplierMarkupAndRecalculateAction` | Server Action | `requireSuperAdmin()` | `updateSupplierMarkupSchema` | `supplierId`, markups, `commissionDeductionPkr` | `{ success, updatedPackages, updatedTickets }` | `401`, `403`, `422` |
| `upsertSupplier` | Server Action | `requireSuperAdmin()` | `supplierSchema` | supplier fields | `{ success, id }` (delegates recalc to canonical helper) | `401`, `403`, `422` |
| `createInstantCatalogBookingAction` | Server Action | Public + Rate Limit | `instantCatalogBookingSchema` | package/departure/option/ticket + pax | `{ success, referenceNumber }` + write-once snapshot | `422`, `429` |
| `submitGroupBooking` / `submitGroupTicketBooking` | Server Action | Public + Rate Limit | existing Zod schemas | booking payload | `{ success, referenceNumber }` + write-once snapshot | `422`, `429` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `updateSupplierMarkupAndRecalculateAction` & `upsertSupplier` | Recalculated retail PKR tiers | `group_packages.net*Pkr`, `suppliers.*Markup*`, `suppliers.commissionDeductionPkr` gated strictly on `group_packages.upstreamSource === "commission"` |
| `ingestVendorSyncPayloadTx` | `group_packages.upstreamSource`, `priceBasis`, retail/net prices | Incoming `item.upstreamSource` (`"commission"` -> `"commission_gross"`, else `"b2b_net"` / `"public_retail"`), respecting `lockRetailPrices` & `lockCuratedHotels` |
| `createInstantCatalogBookingAction` & public booking actions | `applications.inquiry_snapshot_json`, `childrenWithoutBed`, `vendorExternalRefSnapshot`, `rawOptionRefSnapshot`, `upstreamSourceSnapshot` | Live matched DB `group_packages` + `group_departures` + `group_tickets` + `vendor_sync_items` + `suppliers` + submitted pax inside creation transaction |
| `resolveVoucherItinerary()` | Official voucher Makkah/Madinah hotels, flights, dates, baggage, inclusions | `Tier 0` `applications.inquiry_snapshot_json` (fail-closed if missing in Tiers 0–3; zero Tier-4 master hotel fallback) |
| `sanitizeHomePlannerCatalog()` & `custom-umrah/page.tsx` | Public `visaRates` DTO | `visa_rates.{id, tier, label, maxDays, pricePkr, notes, updatedAt}` (all 6 `*Sar` columns stripped) |
| Admin Desk / Applications / Command Lookup / Voucher Loader | Masked batch/ticket codes & redacted snapshot | `maskPublicVendorCode()` + `sanitizeInquirySnapshotForRole(snapshot, role)` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: `inspectPgErrorCodeForDiagnostics` removed from `"use server"` file; all supplier markup/recalculation actions enforce `requireSuperAdmin()`.
- **Input & XSS Hygiene**: `inquirySnapshotSchema` validates all persisted/read JSONB snapshots via Zod; zero `any` or `@ts-ignore`.
- **Wholesale Cost & PII Redaction**: Public RSC strips all 6 visa `*Sar` fields (`CONST-SEO-03`); `staff` and public views strip `inquiry_snapshot_json.vendor` wholesale metadata, `backupVendors`, and raw vendor prefixes (`CONST-SEC-04`, `T-061`).

### UI & Design Direction
N/A (backend, schema, projection, and security hardening slice; existing UI contracts preserved).

### Configuration Required
None — no new environment variables or secrets required.

---

## Build Plan

- [x] **Task 1 (`62A` — Schema & Migration `0014`)**: Update `web/db/schema/{suppliers,packages,applications,settings,jsonb-parsers,index}.ts`, generate Drizzle SQL migration `0014` (`npx drizzle-kit generate`), verify clean application on `.env.audit` (`127.0.0.1:54329`), and add `bumpInventoryRevisionTx()` helper — satisfies **AC-1**
- [x] **Task 2 (`62B` — Unified Commission-Safe Pricing Cascade, Locks & `E-111` Ticket Fix)**: Persist `upstreamSource` & `priceBasis` in `web/lib/domain/vendor-sync.ts`, honor `lockRetailPrices` / `lockCuratedHotels` during sync & set them on manual edits (`groups.ts`, `tickets.ts`, `vendor-sync.ts`), fix `E-111` published ticket re-staging (`vendor-sync.ts:4367-4386`), delete duplicate `recalculateSupplierInventoryInCatalogTx` in `catalog.ts` and delegate to canonical `recalculateSupplierInventoryTx` in `vendor-sync.ts` (strictly gating `commissionDeductionPkr` to `upstreamSource === "commission"` & preserving departure overrides/manual CWB), and bump `inventory_revision` — satisfies **AC-2**, **AC-3**
- [x] **Task 3 (`62C` — Immutable Inquiry Snapshot & Tier-0 Voucher/Tracker Safety)**: Create `web/lib/domain/inquiry-snapshot.ts` (`buildInquirySnapshot`, `sanitizeInquirySnapshotForRole`), wire write-once `inquiry_snapshot_json` + `childrenWithoutBed` + `vendorExternalRefSnapshot` + `rawOptionRefSnapshot` + `upstreamSourceSnapshot` into `public-booking.ts` (and `groups.ts` / `applications.ts` booking paths), upgrade `voucher-itinerary.ts` to read `Tier 0` authoritatively and hard-delete `Tier 4` lead master hotel substitution, and wire sanitized `Tier 0` display in `voucher-loader.ts` & `public-tracking.ts` — satisfies **AC-4**
- [x] **Task 4 (`62D` — `CONST-SEO-03` Visa `*Sar` Redaction & `ADM-10` / `T-061` Hardening)**: Strip all 6 `*Sar` fields in `trust-home-overview.tsx` & `custom-umrah/page.tsx`, move `inspectPgErrorCodeForDiagnostics` out of `"use server"` `catalog.ts` into `web/lib/domain/pg-error-diagnostics.ts`, and enforce `maskPublicVendorCode()` + snapshot vendor stripping for `staff` across `desk/page.tsx`, `applications/page.tsx`, `applications/[id]/page.tsx`, `command-lookup.ts`, and `studio-queries.ts` — satisfies **AC-5**, **AC-6**
- [x] **Task 5 (`62E` — Automated Tests, Typecheck, Lint, Build & CDD Verification)**: Write comprehensive unit & hermetic PG integration tests (`web/tests/unit/spec-0062-*.test.ts`, `web/tests/integration/spec-0062-*.test.ts`) covering AC-1 through AC-6, run full `next typegen` + `typecheck` + E2E `tsconfig` + `lint` + `npm test` (`.env.audit`) + `npm run build` + `npm run cdd:check` — satisfies **AC-1..AC-6**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-08`, `CONST-DOM-01` | `web/tests/integration/spec-0062-schema-and-snapshot.test.ts` | `npm test` + `npm run cdd:check` Gate 9 |
| **AC-2** | `CONST-DOM-01`, `CONST-SEC-02` | `web/tests/unit/spec-0062-pricing-locks-and-e111.test.ts` | `npm test` |
| **AC-3** | `CONST-SYNC-01`, `CONST-DOM-04` | `web/tests/unit/spec-0062-pricing-locks-and-e111.test.ts` | `npm test` |
| **AC-4** | `CONST-DOM-07`, `CONST-DOM-01` | `web/tests/unit/spec-0062-inquiry-snapshot-and-voucher.test.ts` | `npm test` |
| **AC-5** | `CONST-SEO-03` | `web/tests/unit/spec-0062-redaction-and-authz.test.ts` | `npm test` |
| **AC-6** | `CONST-SEC-02`, `CONST-SEC-04` | `web/tests/unit/spec-0062-redaction-and-authz.test.ts` | `npm test` |

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm test` (hermetic `.env.audit` on `127.0.0.1:54329`)
- `npm run build`
- `npm run cdd:check` (`9/9` PASS)

---

## Context, Options Considered & Consequences

### Context
The 14-report Sync System Audit (`web/docs/audit/sync-system-audit/`) proved live P0 pricing corruption (`G-01` UpSky `non_commission` exposure), silent manual price overwrites (`ADM-01`), `E-111` ticket re-staging (`ADM-03`), silent voucher hotel substitution (`Tier 4`), public visa `*Sar` RSC leaks (`PUB-05`), and an unauthenticated `"use server"` helper (`ADM-10`). Because live PostgreSQL currently has `0` `applications`, landing `Spec 0062` first prevents real customer or financial corruption before any subsequent sync/MCP upgrades.

### Options Considered
1. **Option 1 — Additive `0014` Migration + Write-Once Snapshot + Unified Recalculator (Chosen)**: Lands complete foundational schema once, eliminates duplicate recalculation code, and protects vouchers & bookings immediately.
   - *Pros*: Zero legacy backfill risk; single Drizzle migration covers `Spec 0062`–`0064` columns cleanly.
   - *Cons*: Slightly larger migration SQL file (`0014`), requiring careful `.env.audit` migration testing.
2. **Option 2 — Patch code only without DB columns**: Attempt to infer `upstream_source` and snapshots from `vendor_sync_items` joins at runtime.
   - *Pros*: Avoids migration.
   - *Cons*: Fails whenever `vendor_sync_items` transitions to `removed_upstream` or gets pruned, leaving vouchers and commission gates permanently fragile.

### Rationale
Option 1 enforces all invariants structurally in PostgreSQL and eliminates entire classes of runtime coupling bugs.

### Consequences
- **Positive**: 100% immunity to voucher hotel substitution, `non_commission` price corruption, manual price overwrites, and public visa `*Sar` leakage.
- **Negative / Tradeoffs**: Existing Drizzle table/enum/check count docs (`web/db/AGENTS.md`, `AGENTS.md`, `web/AGENTS.md`) must be reconciled in `/sync` once verified.
- **Neutral**: Production PostgreSQL will require running `0014` migration only when the user explicitly authorizes deployment/migration.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`00-EXECUTIVE-AUDIT-REPORT.md`](../audit/sync-system-audit/00-EXECUTIVE-AUDIT-REPORT.md) · [`12-target-state-sync-architecture-and-migration-blueprint.md`](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md)
- [ ] Proceed to `Spec 0063` (Runner Hardening, Per-Row Quarantine, Multi-Lambda Cache Coherence & Trigger Expiry Sweep) after `Spec 0062` passes all gates.
