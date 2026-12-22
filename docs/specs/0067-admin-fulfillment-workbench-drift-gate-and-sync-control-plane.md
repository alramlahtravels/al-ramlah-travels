# Spec 0067: Admin Fulfillment Workbench, Drift Gate, Reassign/Swap, Studio Sync Control Plane & Catalog Wholesale Benchmarks

- **Status**: Accepted
- **Date**: 2026-12-21
- **Workflow Tier**: Beta
- **Scope Feature**: `#92` (`Slice 88`) — final slice (`6 / 6`) of the Sync & Storefront Hardening Roadmap (`Specs 0062–0067`)
- **Audit Traceability**: Closes remaining defects `ADM-04`, `ADM-05`, `ADM-06`, `ADM-08`, `ADM-09`, `ADM-11`, `ADM-12` from [09-inquiry-booking-traceability-and-post-edit-forensics.md](../audit/sync-system-audit/09-inquiry-booking-traceability-and-post-edit-forensics.md), [10-admin-studio-desk-catalog-and-pricing-cascade-audit.md](../audit/sync-system-audit/10-admin-studio-desk-catalog-and-pricing-cascade-audit.md), and [12-target-state-sync-architecture-and-migration-blueprint.md](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md).
- **Schema Dependency**: Zero new Drizzle migrations required — all backing columns and tables (`inquiry_snapshot_json`, `vendor_external_ref_snapshot`, `raw_option_ref_snapshot`, `upstream_source_snapshot`, `supplier_pnr`, `vendor_sync_runs`, `vendor_sync_settings`, `suppliers.auto_publish_new_items`, `vendor_catalog_rates`) landed in Migrations `0013`–`0015`.

## Problem Statement

After landing canonical snapshots (`Spec 0062`), runner telemetry/quarantine (`Spec 0063`), 5-vendor MCP unification (`Specs 0064–0065`), and truthful multi-vendor public storefront selection (`Spec 0066`), the Admin Portal still has operational blind spots:

1. **Desk Dossier & Quick Drawer (`ADM-04`, `ADM-05`)**: `application-dossier.tsx` still displays `groupPackage.makkahHotel`/`madinahHotel` (option `#1`) and hardcoded fallback rates (`258299`/`275000`/`295000`/`325000`) instead of the immutable Tier-0 `inquiry_snapshot_json` hotels, stays (`MAK->MAD->MAK`), `orSimilar` flags, room tier, and pax breakdown; `super_admin` cannot inspect upstream vendor IDs (`vendorExternalRef`, `rawOptionRef`, `upstreamSource`, `supplierPnr`), live vendor drift, or backup competing vendors in one click.
2. **Pre-Approval Deadlock, Incomplete Swap & Missing Drift Gate (`ADM-06`)**: Unapproved bookings (`pending_quote`, `quoted`, `revision_requested`) whose departure or ticket closed/sold out cannot be reassigned; `swapApprovedApplicationInventoryAction` fails to update `supplierId`, `supplierNetCostPkr`, `commissionPkr`, `selectedHotelOptionCode`, snapshot refs, `departureCityId`, ticket dates, and `inquiry_snapshot_json.swapHistory[]`; approving a booking never warns if live vendor net rose or the selected option vanished.
3. **Studio Control Plane, Quarantined/Staged Inspection & Health URL (`ADM-08`, `ADM-09`)**: `/admin/studio` hides paused suppliers (`eq(suppliers.isActive, true)`), does not surface `vendor_sync_settings`, `vendor_sync_runs`, or quarantined rows (`quarantineReason`), leaves `getFlightGroupHotelOptionsAction` unwired, silently truncates matrix options in `curateAndPublishStagedFlightGroupAction` (`slice(0, 10)`), displays misleading `autoUpdatePublishedOnSync` copy without toggles, and `config-health.ts` prints the wrong `/api/vendor-sync` URL.
4. **Catalog Wholesale Benchmarks & Hotel Rename/Merge (`ADM-11`, `ADM-12`)**: `vendor_catalog_rates` has zero `SELECT` queries in the app; renaming a hotel via `upsertHotel` forgets to preserve its old name/canonical key in `hotel_aliases`; `mergeHotelsAction` does not mark curated targets verified or refresh `group_packages` hotel name snapshots.

## Acceptance Criteria (EARS)

- **AC-1 (Tier-0 Fulfillment Dossier, Drift Gate & Backup Vendors — `ADM-04`, `ADM-05`, `CONST-SEC-04`/`T-061`)**:
  - When an admin opens `/admin/applications/[id]` or the `/admin/desk` Quick Drawer for a booking with `inquiry_snapshot_json`, the UI MUST render the booked Tier-0 hotels (including 3-leg split stays and `orSimilar` badges), selected room tier, pax breakdown (`adults`, `childrenWithBed`, `childrenWithoutBed`, `infants`), flight/baggage/inclusions, and exact snapshot pricing without hardcoded fallback prices (`258299`/`275000`/`295000`/`325000`).
  - When `role === "super_admin"`, `/admin/applications/[id]` MUST additionally show upstream vendor fulfillment metadata (`vendorExternalRef`, `rawOptionRef`, `upstreamSource`, `priceBasis`, `supplierPnr` edit), live sync drift evaluation (`evaluateApplicationVendorDrift`), and a Backup Vendors Drawer combining `inquirySnapshot.backupVendors` with live competing offers on the same `canonicalFlightKey` / `canonicalTicketKey`.
  - When `role === "staff"`, ALL supplier names/IDs, wholesale net costs, margins, upstream vendor refs, drift net deltas, backup vendors, `vendor_sync_runs`, `vendor_sync_settings`, and `vendor_catalog_rates` MUST remain strictly redacted server-side (`T-061`).
- **AC-2 (Drift Approval Gate, Pre-Approval Reassignment & Complete Approved Swap — `ADM-06`, `CONST-DOM-07`)**:
  - When transitioning a booking to `approved` via `saveDirectBookingPricingAction` or `updateApplicationStatus` while live vendor drift exists (live net cost increased above snapshot/recorded net, selected option removed upstream, or assigned departure/ticket closed/inactive), the server MUST block approval with `code: "VENDOR_DRIFT_CONFIRMATION_REQUIRED"` and structured drift details unless a `super_admin` explicitly passes `confirmVendorDrift: true` (recorded in `audit_logs`); non-`super_admin` staff cannot bypass drift blocks.
  - Admins MUST be able to reassign an unapproved booking (`pending_quote`, `quoted`, `revision_requested`) to an active future departure/ticket via `reassignUnapprovedApplicationInventoryAction` (requiring `super_admin` if changing supplier or overriding net cost) AND swap an approved booking via `swapApprovedApplicationInventoryAction` under deterministic UUID-sorted `SELECT ... FOR UPDATE` locks, atomically updating `supplierId`, `supplierNetCostPkr`, `commissionPkr`, `selectedHotelOptionCode`, `vendorExternalRefSnapshot`, `rawOptionRefSnapshot`, `upstreamSourceSnapshot`, `departureCityId`, dates, and appending an immutable `InquirySnapshotSwapEvent` to `inquiry_snapshot_json.swapHistory[]` (both wired in `ApplicationDossier`).
- **AC-3 (Studio Sync Control Plane, Quarantined/Staged Inspection & Health Check — `ADM-08`, `ADM-09`)**:
  - `/admin/studio` (`super_admin`) MUST load all non-manual suppliers (active AND paused), render the global `vendor_sync_settings` control plane (`globalEnabled`, `windowStartPkt`–`windowEndPkt`, `cadenceMinutes`, `dropBreakerRatio`, `dropBreakerConfirmations`) editable via `updateVendorSyncSettingsAction`, expose per-supplier toggles (`isActive`, `autoUpdatePublishedOnSync`, `autoPublishNewItems`) via `toggleSupplierSyncFlagsAction` with truthful copy, display recent `vendor_sync_runs` history + active cooldown/drop-breaker alerts, wire `getFlightGroupHotelOptionsAction` into a Staged Options Inspection Drawer supporting full/selective `selectedOptionRefs` publish without silent 10-option truncation, and provide a Quarantined Items view (`loadQuarantinedVendorSyncItemsPageAction`) displaying each row's `quarantineReason`.
  - `config-health.ts` MUST reference `/api/admin/vendor-sync` (not `/api/vendor-sync`) and reflect latest `vendor_sync_runs` cooldown/breaker health when present.
- **AC-4 (Catalog Wholesale Benchmarks & Hotel Rename/Merge Integrity — `ADM-11`, `ADM-12`)**:
  - `/admin/catalog` MUST load `vendor_catalog_rates` strictly for `super_admin` and render a Wholesale Benchmarks tab filterable by `hotel_nightly`, `umrah_visa`, and `transport_route` (hidden and unserialized for `staff`), and `quote-hints.ts` MUST accept optional `vendorCatalogRates` benchmarks for `super_admin` quote hints.
  - `upsertHotel` MUST preserve the hotel's previous `name` and `canonicalKey` in `hotel_aliases` (`ON CONFLICT DO NOTHING`) on rename; `mergeHotelsAction` MUST refresh `group_packages.makkahHotelNameSnapshot` / `madinahHotelNameSnapshot` to `target.name` and set `isVerified: true` when merging into a curated target (preserving existing `isVerified` if already `true` or setting `true` when `verifyTarget !== false`).

## Owned Paths (Disjoint Parallel Slices)

- **Slice `67A` (Backend Drift Engine, Reassign/Swap Actions, Studio Queries & Catalog Integrity)**:
  - NEW `web/lib/domain/application-drift.ts`
  - `web/app/actions/quotes.ts`
  - `web/lib/validations/quote.ts` (if schema extensions live here)
  - `web/app/actions/vendor-sync.ts`
  - `web/app/actions/studio-queries.ts`
  - `web/app/actions/catalog.ts`
  - `web/lib/domain/quote-hints.ts`
- **Slice `67B` (Admin Desk Dossier & Quick Drawer Fulfillment Workbench)**:
  - `web/app/admin/(dashboard)/applications/[id]/page.tsx`
  - `web/app/admin/(dashboard)/desk/page.tsx`
  - `web/components/admin/applications/application-dossier.tsx`
  - `web/components/admin/applications/booking-pricing-and-payment-card.tsx`
  - `web/components/admin/applications/application-quick-drawer.tsx`
  - `web/components/admin/hubs/desk-hub-client.tsx` (only if prop type updates are needed for `DeskApplicationItem`)
- **Slice `67C` (Admin Studio Sync Control Plane, Quarantined/Staged Inspector, Catalog Benchmarks & Health)**:
  - `web/app/admin/(dashboard)/studio/page.tsx`
  - `web/components/admin/hubs/studio-hub-client.tsx`
  - `web/components/admin/studio/vendor-sync-inbox-client.tsx`
  - `web/app/admin/(dashboard)/catalog/page.tsx`
  - `web/components/admin/hubs/catalog-hub-client.tsx`
  - `web/components/admin/settings/config-health.ts`
  - `web/app/admin/(dashboard)/settings/page.tsx` (if passing `vendorSyncRunHealth` into `buildSystemConfigHealthReport`)
- **Slice `67D` (Tests & Release Gates)**:
  - NEW `web/tests/unit/spec-0067-admin-workbench-and-control-plane.test.ts`

## Value Sourcing

| Value | Source |
|---|---|
| Tier-0 booked hotels, room tier, pax, pricing, vendor refs | `applications.inquiry_snapshot_json` (`parseInquirySnapshotJsonb`), never hardcoded fallback prices |
| Live drift & competing backup vendors | Live DB rows in `group_departures`, `group_packages`, `group_tickets`, `vendor_sync_items`, `suppliers` |
| Sync control plane & telemetry | `vendor_sync_settings` (`id = 'default'`) & `vendor_sync_runs` (latest runs per supplier) |
| Wholesale benchmarks | `vendor_catalog_rates` (`hotel_nightly`, `umrah_visa`, `transport_route`) |

## Build Plan

- [x] `67A`: Implement `application-drift.ts`, `confirmVendorDrift` approval gate, `reassignUnapprovedApplicationInventoryAction`, complete `swapApprovedApplicationInventoryAction` (with `swapHistory[]` + `supplierId`/`net`/`refs`), `updateVendorSyncSettingsAction`, `toggleSupplierSyncFlagsAction`, `curateAndPublishStagedFlightGroupAction` full-option support, `loadQuarantinedVendorSyncItemsPageAction` + `getStudioSyncControlPlaneData`, `upsertHotel` rename alias preservation, `mergeHotelsAction` snapshot refresh & `isVerified`, and `quote-hints.ts` `vendorCatalogRates` benchmarks (`satisfies AC-1, AC-2, AC-3, AC-4`)
- [x] `67B`: Upgrade `/admin/applications/[id]`, `/admin/desk`, `ApplicationDossier`, `BookingPricingAndPaymentCard`, and `ApplicationQuickDrawer` for Tier-0 snapshot rendering, `super_admin` upstream vendor metadata / `supplierPnr` / Drift Banner / Backup Vendors Drawer / Reassign & Swap Inventory Dialog / drift confirmation gate, with strict `T-061` staff redaction (`satisfies AC-1, AC-2`)
- [x] `67C`: Upgrade `/admin/studio`, `StudioHubClient`, `VendorSyncInboxClient`, `/admin/catalog`, `CatalogHubClient`, and `config-health.ts` for Sync Control Plane, recent `vendor_sync_runs`, paused suppliers + toggles, Staged Options Inspector Drawer, Quarantined Items tab, Wholesale Benchmarks tab (`super_admin` only), and `/api/admin/vendor-sync` health fix (`satisfies AC-3, AC-4`)
- [x] `67D`: Add executable `spec-0067-admin-workbench-and-control-plane.test.ts` (`covers: AC-1..AC-4`) and verify all release gates (`ui:lint` `0` FAIL, `next typegen`, `tsc`, `tests/e2e tsc`, `lint`, Vitest `22/22` + full `60`-file suite, `cdd:check` `9/9`)
- [x] Independent `/check review` written to `web/docs/reviews/2026-12-21-spec-0067.md` with `0` Blockers and `0` Majors (Pass 2: `Approve with nits`)
