# 0069. Booking, Swap, Voucher Safety, Admin Desk, Storefront, and SEO Truthfulness

**Date**: 2026-12-23
**Status**: Accepted (Implemented)
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #94 (Slice 90)
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-04`, `CONST-DOM-05`, `CONST-DOM-07`, `CONST-DOM-08`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SEO-01`, `CONST-SEO-02`, `CONST-SEO-03`, `CONST-SEO-04`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/docs/specs/0069-booking-swap-voucher-storefront-and-seo-truthfulness.md`
- `web/db/schema/jsonb-parsers.ts`
- `web/lib/domain/{inquiry-snapshot,application-drift,voucher-itinerary,date-chaining}.ts`
- `web/lib/umrah/{flight-matrix-engine,display-formatters}.ts`
- `web/lib/validations/{application,quote,catalog}.ts`
- `web/lib/seo/{public-queries,json-ld,corridor-queries,umrah-facets,revalidate-public}.ts`
- `web/app/sitemap.ts`
- `web/app/actions/{public-booking,applications,groups,quotes,vendor-sync}.ts`
- `web/app/(public)/umrah-packages/[slug]/page.tsx`
- `web/app/(public)/umrah-packages/[slug]/[facet]/page.tsx`
- `web/app/(public)/voucher/[token]/{page,forbidden}.tsx`
- `web/app/admin/(dashboard)/applications/[id]/{page,voucher/page}.tsx`
- `web/components/public/{voucher-loader.ts,group-ticket-booking-modal.tsx,group-tickets-explorer.tsx,group-booking-modal.tsx,umrah-package-card.tsx,status-tracker.tsx}`
- `web/components/public/{booking/umrah-option-booking-drawer.tsx,umrah/umrah-package-detail-showcase.tsx,umrah/umrah-flight-board.tsx}`
- `web/components/seo/{umrah-package-booking-cta.tsx,umrah-pricing-helpers.ts}`
- `web/components/planner/**`
- `web/components/admin/applications/{voucher-gate.ts,application-dossier.tsx,application-quick-drawer.tsx,booking-pricing-and-payment-card.tsx}`
- `web/components/admin/hubs/applications-kanban-board.tsx`
- `web/components/admin/studio/{package-builder-sheet.tsx,package-workbench-client.tsx}`
- `web/tests/unit/spec-0069-*.test.ts`
**UI Surface Mode**: Persuade (Public storefront, ticket explorer, booking modals, flight board, status tracker, and confirmation voucher) + Operate (Admin Dossier, Quick Drawer, Kanban drift link, and printable voucher)

---

## Summary

This specification closes every remaining booking, inventory reassignment, QR voucher safety, admin desk, public storefront, and SEO truthfulness gap discovered in the Pass 2 audit before onboarding SAER v2, SkyPass, and KPT Travels. It enforces adult only ticket eligibility with child friendly failover, unifies room occupancy multiples, child without bed pricing, and Land Only travel inputs across all four public Umrah booking flows, refreshes immutable inquiry snapshots on admin reassign and swap, and adds a prepaid supplier QR voucher issuance hold gate with audited super admin override. It also preserves one stop connecting segments, Madinah first itineraries, nullable meal states, super admin portal booking references, and valid ISO 8601 JSON LD across every corridor and duration spoke. Done means all seven acceptance criteria pass deterministic unit, SEO, redaction, and UI lint gates with zero schema migrations required beyond Migration 0016.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Pilgrim, I want accurate Adult-Only ticket notices, child-friendly backup offers, consistent Umrah room/CWB/Land-Only booking rules, true 1-Stop and Madinah-first itinerary displays, and honest QR voucher issuance updates so I never receive wrong pricing, hidden stopovers, or premature unissued vouchers.
- As a Staff Consultant, I want clear booking passenger counts (Adults, Children With Bed, Children Without Bed, Infants), accurate Hotel Bed vs Flight Seat totals, safe fulfillment status cues, and direct Kanban drift links without exposing wholesale net costs or vendor identities.
- As a Super Admin, I want copyable upstream portal booking references, UpSky gross-payable vs commission-credit visibility, fully snapshot-refreshed Reassign/Swap flows (including Land-Only and Flight-Matrix targets), active Supplier PNR cancellation protection, and an audited early-unlock override for prepaid supplier vouchers.

**Acceptance criteria**:
- **AC-1 (Adult-Only Tickets, Child Failover & Ticket Unit Child Fare — `FLOW-01`, `FLOW-02`, `FLOW-03`)**:
  - When a `group_ticket` has `allowsChildren === false` or `allowsInfants === false`, public ticket DTOs (`PublicGroupTicketDto` / `PublicGroupTicketBackupOfferDto`), client offer resolution (`resolveMatchedTicketOffer`), `createInstantCatalogBookingAction`, `submitGroupTicketApplication`, `evaluateApplicationVendorDrift`, and Admin Reassign/Swap actions shall reject child/infant selections on Adult-Only allotments and automatically prefer or expose eligible family-friendly backup offers sharing the canonical flight when available.
  - When a group ticket booking is captured in `inquiry_snapshot_json`, the system shall preserve explicit `pricing.childRetailPkr`, `pricing.childNetPkr` (redacted from staff/public), and `pricing.pax.children` without conflating ticket child seats with hotel `childrenWithBed`.
- **AC-2 (Unified Umrah Booking Rules, Zero-Sharing Smart Defaults, CWB & Land-Only — `FLOW-04`, `FLOW-21`, `FLOW-22`, `FLOW-24`)**:
  - Across all four public Umrah booking interfaces (`GroupBookingModal`, `UmrahPackageBookingCta`, `UmrahOptionBookingDrawer`, `UmrahPackageDetailShowcase`) and both booking Server Actions (`public-booking.ts`, `applications.ts`), the system shall select the first priced occupancy tier on zero-sharing packages, snap initial and switched `adults` to valid whole-room multiples (`roomOccupancyRules`), enforce identical server/client `childrenWithoutBed` pricing and steppers, refresh `makkahOrSimilar`, `madinahOrSimilar`, and `hotelMealPlan` via `tierWinners` on tier switches, and display the preview/winning option infant fare on Flight Board headers.
  - When booking a `land_only` (`without_flight`) package, the system shall collect optional `preferredArrivalDate` (`YYYY-MM-DD`) and `ownFlightDetails`, derive `ksaArrivalDate`/`ksaDepartureDate` from `preferredArrivalDate` + `durationDays`, omit phantom `JED` flight snapshots (`inquirySnapshotJson.flight = null`, populating `inquirySnapshotJson.landOnly`), remove bogus `"flight seat(s)"` copy, and never render `"Scheduled -> Scheduled"` voucher dates.
- **AC-3 (Reassign/Swap Hardening, Full Snapshot Refresh, Per-Option Preservation & Drift Accuracy — `FLOW-05`, `FLOW-06`, `FLOW-07`, `FLOW-08`, `FLOW-13`, `FLOW-17`, `FLOW-18`)**:
  - `reassignUnapprovedApplicationInventoryAction` and `swapApprovedApplicationInventoryAction` shall validate target room-tier availability, `roomOccupancyRules`, CWB pricing, and Adult-Only ticket eligibility, support `land_only` targets (`targetPackageId` enabling `with_flight <-> land_only` seat release/reservation) and synced Flight-Matrix options (via `getCompatibleInventoryTargetsForApplicationAction` even when `multiHotelOptions` is empty), re-capture a fresh `inquiry_snapshot_json` carrying forward `swapHistory[]`, clear `supplierPnr` and any prior `voucherOverride` when supplier or flight changes, and recompute `totalKsaDays`, `entryAirport`, `exitAirport`, `citySequence`, `preferredAirlineId`, `flightRouteType`, `includeFlights`, and `customerPriceNotes`.
  - `multiHotelOptionSchema`, `groups.ts`, `vendor-sync.ts`, and `flight-matrix-engine.ts` shall preserve per-option CWB/infant retail+net, `stays[]`, `makkahNights`/`madinahNights`, and `makkahOrSimilar`/`madinahOrSimilar`; `resolveServerBookingOptionPricing` shall fail over to canonical sibling options when the requested package has a zero price on the selected room tier; the hardcoded `65,000` infant eraser shall be removed; Studio curation shall preserve `giftedInclusions`, Migration 0014/0016 columns, `comtype=1`, and CWB/infant markups; and `toggleInventoryActiveAction` shall never overwrite `removed_upstream` or `quarantined` sync items back to `"published"`.
  - `evaluateApplicationVendorDrift` shall treat a dropped room tier on a matched hotel option as unavailable (never silently falling back to lead package net), normalize blank `optionRef` hashes consistently (`opt-${idx}`), and prevent offline `0` infant net values from triggering false `NET_COST_DECREASED` drift. Kanban drag-to-approve drift rollbacks shall deep-link directly to `/admin/applications/[id]`.
- **AC-4 (Super-Admin Portal Booking Refs, UpSky Gross/Commission Cashflow, Strict Redaction & Voucher Masking — `FLOW-09`, `FLOW-10`, `FLOW-11`, `FLOW-12`, `FLOW-15`)**:
  - `captureGroupPackageSnapshotTx` and `captureGroupTicketSnapshotTx` shall filter `vendor_sync_items` strictly to active (`published` | `staged`) rows with deterministic `lastSyncedAt DESC` ordering, capture all upstream portal identifiers into `vendor.upstreamRefs`, capture `vendor.fulfillmentPolicy`, and compute `pricing.pricingBreakdown` (`priceBasis`, gross payable vs commission deduction vs effective net for UpSky `comtype=1`).
  - All `vendor`, `vendor.upstreamRefs`, `pricing.pricingBreakdown`, and `*NetPkr` fields shall be strictly redacted from `staff` and `public` payloads (`CONST-SEC-04` / `T-061` / `CONST-SEO-03`). Admin printable vouchers (`/admin/applications/[id]/voucher`) shall always mask raw vendor batch/ticket prefixes to `ART-...` via `maskPublicVendorCode`, even when printed by `super_admin`. Admin Dossier and Quick Drawer shall show `childrenWithoutBed` explicitly alongside accurate Hotel Beds vs Flight/Coach Seats counts.
- **AC-5 (Prepaid/Unheld QR Voucher Safety Gate, Audited Early-Unlock, Active-PNR Cancel Guard & Quote Expiry — `FLOW-14`, `FLOW-16`)**:
  - While `seatFulfillmentMode === "prepaid_unheld"` or `bankSettlementReady === false`, if an application is `approved` with verified deposit/full payment but lacks `supplierPnr` and lacks an active `voucherOverride.earlyUnlocked === true`, `evaluateAdminVoucherGate`, `resolvePublicVoucherByToken`, and `lookupApplicationStatus` shall hold the public QR voucher behind `"Approved · Confirming Airline & Hotel Issuance"` (`reason / voucherGateState: "awaiting_supplier_issuance"`), leaving `held_allotment` and `on_request` bookings unchanged.
  - `setVoucherEarlyUnlockOverrideAction` (`requireSuperAdmin()`) shall validate a mandatory reason (`min 5`), persist `inquirySnapshotJson.voucherOverride`, and write an immutable `audit_logs` entry. Cancelling or rejecting a booking with a non-empty `supplierPnr` without `confirmActiveSupplierPnrCancel: true` shall return `ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED`. Pilgrim `respondToApplicationQuoteAction` shall reject quote acceptance if the linked departure or ticket date `< todayPktIso` (`DEPARTURE_EXPIRED` / `TICKET_EXPIRED`).
- **AC-6 (1-Stop Segments, Madinah-First & 3-Leg Sequences, and Tri-State Meal Integrity — `FLOW-19`, `FLOW-20`, `FLOW-23`)**:
  - Across `public-queries.ts`, `flight-matrix-engine.ts`, `inquiry-snapshot.ts`, `voucher-itinerary.ts`, `voucher-loader.ts`, `applications.ts`, and all public/admin UI surfaces, 1-Stop flights shall preserve `isDirect`, `stopsCount`, `viaAirportCode`, `segments`, and full connecting sector codes (never stripping transit hubs like `MCT` or `DXB` and never labeling 1-Stop flights `"Direct"`).
  - `date-chaining.ts`, Custom Journey Builder (`components/planner/**`), `validations/application.ts`, `flight-matrix-engine.ts`, `inquiry-snapshot.ts`, `voucher-itinerary.ts`, and `group_booking` persistence shall support `madinah_makkah` and `madinah_makkah_madinah` (`entryAirport: "MED"`, `exitAirport: "MED"`, true Madinah-first stay ordering, zero hardcoded `"JED"` fallback).
  - Nullable tri-state `mealIncluded: boolean | null` shall propagate end-to-end without coercing `null` to `false` (`true` = Meal Included, `false` = No Meal Included, `null` = Airline Meal Policy / On Request).
- **AC-7 (SEO JSON-LD ISO-8601 Normalization, Corridor/Airport/Carrier Coverage, `/umrah-packages/28-days` & IndexNow — `DEDUP-15`, `DEDUP-16`)**:
  - `lib/seo/json-ld.ts` shall normalize both `HH:MM` and `HH:MM:SS` times so JSON-LD never emits malformed ISO-8601 strings such as `2027-01-02T23:55:00:00+05:00`, and shall reflect true 1-Stop and Madinah-first itinerary details.
  - `lib/seo/corridor-queries.ts`, `lib/seo/umrah-facets.ts`, `app/(public)/umrah-packages/[slug]/page.tsx`, `app/sitemap.ts`, and `lib/seo/revalidate-public.ts` shall add missing Saudi/Gulf/Pakistan/international airports (`HAS`, `ABT`, `RKT`, `AAN`, `FJR`, `SLL`, `OHS`, `GWD`, `SKZ`, `BHV`, `IST`, `BHX`, `EDI`, `DGK`, `RYK`) and carriers (`RX`, `F3`, `GF`, `WY`), ensure 1-stop `destinationCode` is always the final destination, read real DB `isDirect`/`stopsCount`, raise hub/sitemap discovery ceilings, add `/umrah-packages/28-days` and close duration facet holes (`17–18d`, `24d`, `28d`), eliminate hardcoded `"JED"` fallback, and include regional gateways (`from-multan`, `from-sialkot`, `from-faisalabad`, `from-peshawar`, `from-quetta`) plus `/umrah-packages/28-days` in IndexNow revalidation.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Additive JSONB Contract Extension & End-to-End Backend/UI Truthfulness Alignment (Zero New SQL Migrations).

All PostgreSQL columns introduced in Spec 0068 (Migration `0016`) are already in place (`suppliers.seat_fulfillment_mode`, `bank_settlement_ready`, `hold_policy_summary`, `requires_portal_2fa`, `group_departures.{is_direct,stops_count,via_airport_code,segments_json,seats_plus}`, `group_tickets.{allows_children,allows_infants,is_direct,stops_count,via_airport_code,segments_json,seats_plus,meal_included}`, `city_sequence += 'madinah_makkah_madinah'`). Storing `vendor.upstreamRefs`, `vendor.fulfillmentPolicy`, `pricing.pricingBreakdown`, `landOnly`, and `voucherOverride` inside the existing `applications.inquiry_snapshot_json` JSONB column keeps Migration `0016` untouched while giving full runtime Zod safety and atomic auditability.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `hallmark` (`web/.agents/skills/hallmark/SKILL.md`) · `seo-technical` (`web/.agents/skills/seo-technical/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
**No new SQL schema migration required.** All relational columns already exist from Migration `0016` (`Spec 0068`). Additive Zod JSONB parsers in `web/db/schema/jsonb-parsers.ts` extend:
- `multiHotelOptionSchema`: optional `childWithoutBedPricePkr`, `infantPricePkr`, `netChildWithoutBedPkr`, `netInfantPkr`, `makkahNights`, `madinahNights`, `makkahOrSimilar`, `madinahOrSimilar`, `stays`.
- `inquirySnapshotVendorSchema`: optional `upstreamRefs: Record<string, string>`, `fulfillmentPolicy: { seatFulfillmentMode, bankSettlementReady, holdPolicySummary, requiresPortal2fa }`.
- `inquirySnapshotFlightSchema`: optional `isDirect`, `stopsCount`, `viaAirportCode`, `segments`, `sector`, `isRoundTrip`, `allowsChildren`, `allowsInfants`.
- `inquirySnapshotPricingSchema`: optional `childRetailPkr`, `childNetPkr`, `pax.children`, and `pricingBreakdown` (`priceBasis`, `grossPayablePerPaxPkr`, `grossPayableTotalPkr`, `commissionDeductionPerPaxPkr`, `commissionDeductionTotalPkr`, `effectiveNetTotalPkr`).
- `inquirySnapshotSchema`: optional `packageMode`, `citySequence`, `landOnly: { preferredArrivalDate, calculatedDepartureDate, ownFlightDetails }`, and `voucherOverride: { earlyUnlocked, reason, overriddenByUserId, overriddenAtIso }`.

### State Transitions
1. **Prepaid/Unheld QR Voucher Safety Gate (`FLOW-14`)**:
   - `unapproved` / `awaiting_deposit`: blocked (`HTTP 403` `forbidden()`).
   - `approved` + verified payment + (`seatFulfillmentMode === "prepaid_unheld"` OR `bankSettlementReady === false`) + no `supplierPnr` + no active `voucherOverride.earlyUnlocked`: held in calm confirmation state (`awaiting_supplier_issuance`, `"Approved · Confirming Airline & Hotel Issuance"`).
   - Once `supplierPnr` is saved OR `super_admin` enables `voucherOverride.earlyUnlocked = true` via `setVoucherEarlyUnlockOverrideAction`: transitions immediately to `unlocked`.
   - On inventory Reassign/Swap changing supplier or flight: `supplierPnr` and `voucherOverride` reset to `null`.
2. **Approved Swap (`with_flight <-> land_only`)**:
   - Acquires deterministic UUID-ordered `SELECT ... FOR UPDATE` locks on `applications` and any touched `group_departures` / `group_tickets`, releases seats if leaving a departure, reserves seats if entering a departure, re-captures full `inquiry_snapshot_json` with appended `swapHistory[]`, and clears `supplierPnr`/`voucherOverride` on supplier or flight change.

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `createInstantCatalogBookingAction` | Server Action | Public + Rate Limit | `instantCatalogBookingSchema` | `kind`, `packageId`/`ticketId`, `roomType`, `childrenWithoutBed`, `preferredArrivalDate?`, `ownFlightDetails?` | `{ success, referenceNumber, agreedTotalPkr, statusPath, whatsappHref }` | Adult-Only rejection, room multiple violation, CWB unavailable, expired/sold-out |
| `submitGroupBookingApplication` & `submitGroupTicketApplication` | Server Action | Public + Rate Limit | `strictGroupBookingSchema` / `strictGroupTicketSchema` | `groupPackageId`/`groupTicketId`, `passengers`, `preferredArrivalDate?`, `ownFlightDetails?` | `{ success, referenceNumber, estimatedTotalPkr, whatsappUrl }` | Adult-Only rejection, room multiple violation, CWB unavailable |
| `respondToApplicationQuoteAction` | Server Action | Public + Phone Match + Rate Limit | `strictRespondToQuoteSchema` | `referenceNumber`, `customerPhone`, `decision` | `{ success, status, voucherUrl, voucherGateState, code? }` | `DEPARTURE_EXPIRED`, `TICKET_EXPIRED`, insufficient seats |
| `reassignUnapprovedApplicationInventoryAction` & `swapApprovedApplicationInventoryAction` | Server Action | `requireAdmin()` (`super_admin` for supplier/net changes) | `reassign/swap` schemas | `applicationId`, one of `targetDepartureId` / `targetPackageId` (`land_only`) / `targetTicketId`, `targetOptionCode?`, `targetRoomType?`, `preferredArrivalDate?`, `ownFlightDetails?` | `{ success, status, ..., supplierPnrCleared }` | `ROOM_TIER_UNAVAILABLE`, `ROOM_OCCUPANCY_RULE_VIOLATION`, `CWB_PRICING_UNAVAILABLE`, `TICKET_ADULT_ONLY_*`, `FORBIDDEN` |
| `getCompatibleInventoryTargetsForApplicationAction` | Server Action | `requireAdmin()` | `uuid` | `applicationId` | `{ success, candidates: CompatibleInventoryCandidate[] }` | `NOT_FOUND`, `VALIDATION_ERROR` |
| `setVoucherEarlyUnlockOverrideAction` *(NEW)* | Server Action | `requireSuperAdmin()` | `setVoucherEarlyUnlockOverrideSchema` | `applicationId`, `earlyUnlocked`, `reason` (`min 5`) | `{ success, applicationId, voucherOverride, voucherToken }` | `401`, `403`, `VALIDATION_ERROR`, `NOT_FOUND` |
| `updateApplicationStatus` & `saveDirectBookingPricingAction` | Server Action | `requireAdmin()` | `applicationStatusUpdateSchema` / `saveDirectBookingPricingSchema` | `+ confirmActiveSupplierPnrCancel?: boolean` | `{ success, status, ... }` | `ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED`, `VENDOR_DRIFT_CONFIRMATION_REQUIRED` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `PublicGroupTicketDto` / `resolveMatchedTicketOffer` | `allowsChildren`, `allowsInfants`, `isDirect`, `stopsCount`, `viaAirportCode`, `segments`, `mealIncluded`, `hasChildFriendlyBackup` | `group_tickets` Migration 0016 columns + `deduplicatePublicGroupTickets` canonical backup offers |
| `captureGroupPackageSnapshotTx` / `captureGroupTicketSnapshotTx` | `vendor.upstreamRefs`, `vendor.fulfillmentPolicy`, `pricing.pricingBreakdown` | Active `vendor_sync_items.payload_json` (`status IN ('published','staged') ORDER BY last_synced_at DESC`) + `suppliers` governance columns + `pricing` math |
| `evaluateAdminVoucherGate` / `resolvePublicVoucherByToken` / `lookupApplicationStatus` | `awaiting_supplier_issuance` vs `unlocked` | `suppliers.{seat_fulfillment_mode, bank_settlement_ready}` + `applications.supplier_pnr` + `applications.inquiry_snapshot_json.voucherOverride` |
| `PublicFlightHotelOptionDto.tierWinners[tier]` | `makkahOrSimilar`, `madinahOrSimilar`, `hotelMealPlan` | Winning sibling candidate's option/package attributes in `flight-matrix-engine.ts` |
| `PublicFlightGroupCardDto` / `voucher-itinerary.ts` | 1-Stop sector, connecting segments, Madinah-first stay order, Land-Only arrival/own-flight summary | `group_departures.{is_direct,stops_count,via_airport_code,segments_json,arrival_airport_code}`, `group_tickets.*`, `inquiry_snapshot_json.{flight,hotels.stays,landOnly}` |
| `lib/seo/json-ld.ts` & `corridor-queries.ts` & `umrah-facets.ts` | Valid ISO-8601 departure/arrival datetimes, corridor airports/carriers, `/umrah-packages/28-days` | Normalized `HH:MM[:SS]` helper, expanded IATA/carrier registries, DB `isDirect`/`stopsCount`, `UMRAH_NATIONAL_DURATION_SPOKES` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: `setVoucherEarlyUnlockOverrideAction` enforces `requireSuperAdmin()` with immutable `audit_logs`. Supplier switches, net overrides, and paid cancellations remain `super_admin`-gated (`CONST-SEC-02`).
- **Input & XSS Hygiene**: Every new field (`preferredArrivalDate`, `ownFlightDetails`, `targetPackageId`, `confirmActiveSupplierPnrCancel`, `reason`) validates strictly via Zod with `0` `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable` (`CONST-SEC-03`). JSON-LD remains serialized through `serializeJsonLd()` (`CONST-SEO-04`).
- **Wholesale Cost & Vendor Redaction (`CONST-SEC-04`, `T-061`, `CONST-SEO-03`)**: `vendor`, `vendor.upstreamRefs`, `pricing.pricingBreakdown`, `pricing.childNetPkr`, and all `*NetPkr` fields are strictly stripped for `staff` and `public`. Operational fulfillment cues (`seatFulfillmentMode`, `bankSettlementReady`, `requiresPortal2fa`) are exposed without vendor identity or costs. Printable admin vouchers mask all vendor prefixes to `ART-...`.

### UI & Design Direction
- **Surface Modes**: Public storefront/booking/tracker/voucher (`Persuade`) and Admin Desk/Dossier/Kanban (`Operate`), locked to `web/DESIGN.md` light Haramain palette (`#0A2433` petrol teal, `#FAF9F6` warm canvas, `#FFFFFF` card, `--gold-text` `#8A6420`, `tabular-nums`, `<ArabicText lang="ar" dir="rtl">`, `@base-ui/react` `render` prop).
- **Responsive & Slop Gates**: Pass `npm run ui:lint` across all modified UI surfaces and maintain zero horizontal overflow at `375×812` and `320×640`.

### Configuration Required
- None — no new environment variables, secrets, or SQL migrations required.

---

## Build Plan

- [x] **Task 1 (Backend Core — `@backend-core`)**: Extend `jsonb-parsers.ts`, `date-chaining.ts`, `display-formatters.ts`, `public-queries.ts`, `flight-matrix-engine.ts`, `inquiry-snapshot.ts`, `application-drift.ts`, `voucher-itinerary.ts`, `voucher-gate.ts`, `voucher-loader.ts`, `validations/{application,quote,catalog}.ts`, and `app/actions/{public-booking,applications,groups,quotes,vendor-sync}.ts` covering `FLOW-01`..`FLOW-10`, `FLOW-13`..`FLOW-17`, `FLOW-19`..`FLOW-24` + unit tests (`web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`) — satisfies **AC-1**..**AC-6**.
- [x] **Task 2 (SEO & Public Storefront UI — `@seo-public-ui`)**: Implement `DEDUP-15` & `DEDUP-16` across `json-ld.ts`, `corridor-queries.ts`, `umrah-facets.ts`, `revalidate-public.ts`, `sitemap.ts`, `[slug]/page.tsx`, `[slug]/[facet]/page.tsx`, Custom Builder `madinah_makkah_madinah` (`components/planner/**`), unified 4 Umrah booking UIs, Adult-Only/1-Stop/tri-state meal Ticket Explorer & Modal, Flight Board/Card, Status Tracker, and Public Voucher hold UI + unit tests (`web/tests/unit/spec-0069-storefront-and-seo.test.ts`) — satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-7**.
- [x] **Task 3 (Admin Desk, Dossier, Kanban & Printable Voucher UI — `@admin-desk-ui`)**: Implement `FLOW-09`, `FLOW-11`, `FLOW-12`, `FLOW-13`–`15`, `FLOW-17`–`23` across `[id]/page.tsx`, `[id]/voucher/page.tsx`, `application-dossier.tsx`, `application-quick-drawer.tsx`, `booking-pricing-and-payment-card.tsx`, `applications-kanban-board.tsx`, and Studio curation sheets + unit tests (`web/tests/unit/spec-0069-admin-desk-and-redaction.test.ts`) — satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**.

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-05`, `CONST-SEC-03` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-storefront-and-seo.test.ts` | `npx vitest run` |
| **AC-2** | `CONST-DOM-03`, `CONST-DOM-05`, `CONST-UI-04` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-storefront-and-seo.test.ts` | `npx vitest run` + `npm run ui:lint` |
| **AC-3** | `CONST-DOM-07`, `CONST-SEC-02`, `CONST-SEC-03` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-admin-desk-and-redaction.test.ts` | `npx vitest run` |
| **AC-4** | `CONST-SEC-04`, `CONST-SEO-03` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-admin-desk-and-redaction.test.ts` | `npx vitest run` |
| **AC-5** | `CONST-DOM-08`, `CONST-SEC-02`, `CONST-SEC-03` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-admin-desk-and-redaction.test.ts`, `spec-0069-storefront-and-seo.test.ts` | `npx vitest run` |
| **AC-6** | `CONST-DOM-04`, `CONST-SEO-03` | `web/tests/unit/spec-0069-booking-swap-and-voucher.test.ts`, `spec-0069-storefront-and-seo.test.ts` | `npx vitest run` |
| **AC-7** | `CONST-SEO-01`, `CONST-SEO-02`, `CONST-SEO-04` | `web/tests/unit/spec-0069-storefront-and-seo.test.ts` | `npx vitest run` + `npm run build` |

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm run ui:lint`
- `npm test` (hermetic `.env.audit` on `127.0.0.1:54329`)
- `npm run build`
- `npm run cdd:check` (`node scripts/verify-cdd.mjs`)
