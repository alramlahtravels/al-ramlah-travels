# 0083. V2 Slice 6 — 5-Workspace Admin OS Part A (Command Radar, Customers CRM, Multi-Option Quote Builder & Multi-Vendor Fulfillment/Payables)

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #108
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-08`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/domain/v2-admin-ops.ts`
- `web/lib/validations/v2-admin-ops.ts`
- `web/lib/queries/command-radar.ts`
- `web/app/actions/customers.ts`
- `web/app/actions/customer-quotes.ts`
- `web/app/actions/fulfillment-payables.ts`
- `web/components/admin/shell/client-safe-mode-context.tsx`
- `web/components/admin/dashboard/command-radar-panel.tsx`
- `web/components/admin/desk/**`
- `web/components/admin/applications/v2-fulfillment-and-travellers-panel.tsx`
- `web/app/admin/(dashboard)/layout.tsx`
- `web/app/admin/(dashboard)/page.tsx`
- `web/app/admin/(dashboard)/desk/customers/**`
- `web/app/admin/(dashboard)/desk/quotes/**`
- `web/app/admin/(dashboard)/desk/payables/**`
- `web/app/admin/(dashboard)/applications/[id]/page.tsx`
- `web/components/layout/admin-sidebar.tsx`
- `web/components/layout/admin-topbar.tsx`
- `web/tests/unit/v2-admin-ops/**`
**UI Surface Mode**: Operate

---

## Summary

Upgrade the Admin Control Plane with Part A of the V2 5-Workspace Admin OS (`D-05`, `D-06`, `D-09`, `D-13`). Adds a live Command Radar on `/admin` (airline schedule-change alerts with one-click WhatsApp customer notifications, expiring seat hold timers, overdue balances, `180d` passport expiry warnings, and pending discount approvals), a unified Customers CRM with multi-SIM merging (`/admin/desk/customers`), a Multi-Option Family Quote Builder (`/admin/desk/quotes`) combining synced packages, group tickets, `D-10` Hotels-Only/Custom rate resolution, embedded Slice 5 Live GDS quotes, and 1-click Live Seat/Price Verify, plus Multi-Vendor Booking Fulfillment, per-traveller e-Visa/e-Ticket tracking, and a `super_admin` Lump-Sum Supplier Payables ledger with unique bank TRN protection (`/admin/desk/payables` and `/admin/applications/[id]`). All surfaces enforce strict server-side `T-061` staff redaction and provide a global `super_admin` Client-Safe Mode switch (`UX-RT-01`).

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an **Agency Operator**, I want `/admin` to surface actionable live risks first (airline schedule changes, expiring supplier holds, overdue deposits, `180d` passport expiries) so that nothing slips before pilgrim departure.
- As a **Quoting Consultant (`staff`)**, I want to manage unified customer profiles and assemble Multi-Option Family Quotes (`Option A / B / C`) across synced packages, group tickets, `D-10` Hotels-Only/Custom stays, and Live GDS fares — running 1-click Live Verify before quoting — while remaining strictly shielded from wholesale net costs and supplier identities (`T-061`).
- As a **Super Admin**, I want to merge duplicate multi-SIM customer records (`RT-09`), approve below-floor quote discounts (`D-09`), track multi-vendor booking fulfillment lines (`P-33` SAER unheld warnings, hold timers, FX variance), allocate lump-sum bank transfers across multiple booking lines (`RT-03`) with duplicate TRN blocking (`SAER-WIN-07`), and toggle global **Client-Safe Mode** (`UX-RT-01`) during walk-in family visits.

**Acceptance criteria**:
- **AC-1 (Command Radar & `SAER-WIN-01` / `RT-04` / `RT-14` / `RT-15`)**: When `/admin` loads, `queryCommandRadarData(isSuperAdmin)` shall return unacknowledged `flight_schedule_alerts` with affected applications and sanitized `wa.me` links, expiring `booking_fulfillment_lines.hold_expires_at` holds sorted soonest first, overdue/unpaid customer balances, `180d` passport expiry warnings (`evaluatePassport180DayRule`), and (`super_admin` only) pending `below_min_margin` quotes and supplier payable totals, redacting all supplier/net figures when `!isSuperAdmin`.
- **AC-2 (Customers CRM & Atomic Multi-SIM Merge `RT-09`)**: When an admin creates or updates a customer, `phoneE164` shall be normalized via `normalizePhoneE164`. When `super_admin` invokes `mergeCustomersAction(sourceId, targetId)`, the system shall atomically repoint all `applications`, `customer_quotes`, `generated_documents`, and `contact_messages`, append the source phone into `target.secondaryPhonesJson`, mark `source.mergedIntoCustomerId = targetId`, and record an immutable `audit_logs` entry inside `withTransaction` (`staff` receives `403`).
- **AC-3 (Multi-Option Quote Builder, `D-10` Custom/Hotels-Only & `D-09` Margin Gate)**: When an admin builds a `customer_quotes` sheet, `addCustomerQuoteOptionAction` shall resolve authoritative wholesale net costs server-side (from `umrah_package_options`, `group_tickets`, `live_gds_quotes`, or `web/lib/rates/resolver.ts`), compute `room_mix_json` (`suggestSmartFamilyRoomSplit`) and `RT-16` early-arrival advisories, persist `immutableSnapshotJson`, and flag `below_min_margin = true` whenever retail drops below floor. `sendCustomerQuoteAction` shall block `staff` from sending any quote containing an unapproved `below_min_margin` option (`UX-RT-02`), while `super_admin` can approve via `approveCustomerQuoteDiscountAction`.
- **AC-4 (Multi-Vendor Fulfillment, Lump-Sum Payables `RT-03`, Duplicate TRN `SAER-WIN-07` & Per-Traveller `180d` Check)**: When `super_admin` records a lump-sum `supplier_payments` transfer with `allocations[]`, the transaction shall reject duplicate non-voided `bankReference` unless explicitly overridden, guarantee `sum(allocations) <= amountPkr`, store remaining balance in `unallocatedPkr`, recalculate each fulfillment line's `paidToSupplierPkr` and `payableStatus`, and support atomic voids (`voidReason >= 5` chars) and later wallet allocations. On `/admin/applications/[id]`, `updateApplicationTravellerOpsAction` shall persist per-traveller `visaStatus`, `eVisaNumber`, `eTicketNumber`, `roomGroupLabel`, and enforce `180d` passport expiry warnings requiring `expiryOverrideReason` when overridden (`chk_app_traveller_override_reason`).
- **AC-5 (`Operate`-Mode UI, Global `UX-RT-01` Client-Safe Mode, `UX-RT-03` SAER Banner & Verification)**: All Slice 6 pages (`/admin`, `/admin/desk/customers`, `/admin/desk/quotes`, `/admin/desk/payables`, `/admin/applications/[id]`) and global topbar `Client-Safe Mode` toggle shall adhere strictly to `DESIGN.md` light Haramain `Operate` tokens (`@base-ui/react`, zero `asChild`, `tabular-nums`, zero `dark:`), render the `UX-RT-03` SAER prepaid-unheld warning banner on `prepaid_unheld` lines, keep existing `admin-operate-alignment.test.ts` green, and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest suites, and `cdd:check`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Domain + Validations + Server Actions Layer (`web/lib/domain/v2-admin-ops.ts`, `web/app/actions/{customers,customer-quotes,fulfillment-payables}.ts`) paired with Modular `Operate`-Mode Desk Workspaces and Global `ClientSafeModeProvider`.

Keeping all financial, margin-floor, lump-sum allocation, `180d` passport, and `T-061` redaction logic in pure unit-tested helpers guarantees zero calculation drift between UI previews, Server Actions, and PostgreSQL constraints.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)
- `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `hallmark` (`web/.agents/skills/hallmark/SKILL.md`) · `shadcn` (`web/.agents/skills/shadcn/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No schema changes required. Uses existing Slice 1 (`Spec 0078`) tables: `customers`, `customer_quotes`, `customer_quote_options`, `live_gds_quotes`, `booking_fulfillment_lines`, `supplier_payments`, `supplier_payment_allocations`, `flight_schedule_alerts`, `applications`, `application_payments`, `application_travellers`, `suppliers`, `umrah_flight_groups`, `umrah_package_options`, `group_tickets`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`, `audit_logs`.

### State Transitions
- **Customer Quote**: `draft -> sent -> viewed -> accepted | expired | superseded`. Sending blocked if any option has `belowMinMargin && !approvedDiscountAt` for `staff`.
- **Fulfillment Line Payable**: `unpaid -> partial_paid -> paid` (and `refund_pending -> refunded` on supplier cancellations/refunds), guarded by optimistic `version` check.
- **Supplier Payment**: `active` (`unallocatedPkr` decrements as allocated to fulfillment lines) -> `voided` (`voidedAt`, `voidReason >= 5`, reverses all allocations inside `withTransaction`).
- **Schedule Alert**: `unacknowledged -> acknowledged` (`acknowledgedAt`) + optional `customersNotifiedAt`.

### API Surface (Server Actions)
| Action | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `createCustomerAction` / `updateCustomerAction` | `requireAdmin()` | `createCustomerSchema` / `updateCustomerSchema` | `fullName`, `phone`, `whatsapp?`, `email?`, `city?`, `customerType` | `{ ok, data: CustomerSummary }` | `401`, `409`, `422` |
| `mergeCustomersAction` | `requireSuperAdmin()` | `mergeCustomersSchema` | `sourceCustomerId`, `targetCustomerId` | `{ ok, data: MergeSummary }` | `401`, `403`, `404`, `422` |
| `createCustomerQuoteAction` / `addCustomerQuoteOptionAction` / `sendCustomerQuoteAction` | `requireAdmin()` | `createCustomerQuoteSchema` / `addQuoteOptionSchema` | `customerId`, `title`, `pax`, `sourceKind`, `sourceRecordId?`, `customD10Input?`, `totalRetailPkr` | `{ ok, data: RedactedCustomerQuote }` | `401`, `403` (`D-09`), `404`, `422` |
| `approveCustomerQuoteDiscountAction` | `requireSuperAdmin()` | `approveQuoteDiscountSchema` | `quoteId`, `approvalNote?` | `{ ok, data: { quoteId, approvedDiscountAt } }` | `401`, `403`, `404` |
| `resolveD10CustomRateEstimateAction` | `requireAdmin()` | `d10CustomQuoteEstimateSchema` | `cityStays[]`, `adults`, `children`, `infants`, `includeVisa`, `includeTransport` | `{ ok, data: RedactedD10Estimate }` | `401`, `422` |
| `createFulfillmentLineAction` / `updateFulfillmentLineAction` | `requireSuperAdmin()` (financials) / `requireAdmin()` (ops cues) | `createFulfillmentLineSchema` / `updateFulfillmentLineSchema` | `applicationId`, `supplierId`, `lineKind`, `netPayableAmount`, `roeAtBooking`, `holdExpiresAt?`, `expectedVersion` | `{ ok, data: RedactedFulfillmentLine }` | `401`, `403`, `409` (version), `422` |
| `recordSupplierPaymentAction` / `allocateSupplierPaymentAction` / `voidSupplierPaymentAction` | `requireSuperAdmin()` | `recordSupplierPaymentSchema` / `allocateSupplierPaymentSchema` / `voidSupplierPaymentSchema` | `supplierId`, `amountPkr`, `bankReference`, `allocations[]`, `duplicateBankRefOverride?`, `voidReason` | `{ ok, data: SupplierPaymentSummary }` | `401`, `403`, `409` (dup TRN), `422` |
| `updateApplicationTravellerOpsAction` | `requireAdmin()` | `updateTravellerOpsSchema` | `travellerId`, `visaStatus`, `eVisaNumber?`, `eTicketNumber?`, `roomGroupLabel?`, `passportExpiryDate?`, `expiryOverrideByStaff?`, `expiryOverrideReason?` | `{ ok, data: TravellerOpsSummary }` | `401`, `404`, `422` |
| `acknowledgeFlightScheduleAlertAction` | `requireAdmin()` | `acknowledgeScheduleAlertSchema` | `alertId`, `markCustomersNotified?` | `{ ok, data: { alertId, acknowledgedAt } }` | `401`, `404` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `CommandRadarPanel` | Schedule change alerts, hold countdowns, overdue balances, `180d` passport flags | `flight_schedule_alerts`, `booking_fulfillment_lines`, `applications`, `application_travellers`, `customer_quotes` via `queryCommandRadarData()` |
| `CustomersCrmClient` | Normalized E.164 phone, secondary SIMs, UTM pills, quote/booking counts | `customers` + `normalizePhoneE164()` (`web/lib/phone.ts`) |
| `QuoteBuilderClient` | Option totals, `room_mix_json`, early-arrival warning, live drift | `customer_quotes` + `customer_quote_options` + `web/lib/rates/resolver.ts` + Slice 5 `LiveGdsDesk` / `LiveVerifyDriftModal` |
| `SupplierPayablesClient` | Running supplier payable, unallocated wallet credit, allocated line status | `booking_fulfillment_lines` + `supplier_payments` + `supplier_payment_allocations` + `computeFulfillmentLinePayableState()` |
| `V2FulfillmentAndTravellersPanel` | Per-traveller e-Visa/e-Ticket, `180d` passport status, `P-33` SAER warning | `application_travellers` + `booking_fulfillment_lines` + `evaluatePassport180DayRule()` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Every page calls `requireAdminPageSession()`; `/admin/desk/payables` additionally requires `super_admin` (redirects or renders `403` for `staff`). Every Server Action calls `requireAdmin()` or `requireSuperAdmin()` and validates payloads via `zod`.
- **Wholesale Cost & Supplier Redaction (`T-061`, `CONST-SEC-04`)**: Server-side redactors strip `supplierId`, `supplierName`, `netPayablePkr`, `netPayableAmount`, `roeAtBooking`, `fxVariancePkr`, `totalNetCostPkr`, `marginPkr`, `minAllowedRetailPkr`, and supplier payment balances before crossing the RSC/Server-Action boundary for `staff`. `super_admin` also gets global `Client-Safe Mode` (`UX-RT-01`) in the topbar.
- **Duplicate TRN & Optimistic Locking**: Duplicate non-voided `bankReference` is blocked by PostgreSQL partial unique index (`uq_supplier_payments_non_voided_bank_ref`) and caught cleanly with actionable override flow for `super_admin` only; fulfillment updates check `version` to prevent lost updates.

### UI & Design Direction
- **Surface Mode**: `Operate` (`../../DESIGN.md`, `../../PRODUCT.md`)
- **Theme & Token Discipline**: Forced light Haramain palette (`#0A2433`, `#FAF9F6`, `--gold-text` `#8A6420`, semantic `--status-{success,warning,danger,info}` pills), `tabular-nums`, `@base-ui/react` (`render` prop, zero `asChild`), unkeyed `<Dialog>` / `<Sheet>` wrappers with keyed inner body, zero `dark:`, zero Lenis/scroll-reveal in `/admin`.

### Configuration Required
- None — no new environment variables or secrets required.

---

## Build Plan

- [x] **Task 1**: Build `web/lib/domain/v2-admin-ops.ts`, `web/lib/validations/v2-admin-ops.ts`, and `web/lib/queries/command-radar.ts` (pure `180d` passport check, fulfillment payable math, lump-sum allocation math, `D-09` floor evaluator, duplicate TRN guard, `wa.me` schedule alert builder, `T-061` redactors, and Command Radar SQL query) — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 2**: Build `web/app/actions/customers.ts`, `web/app/actions/customer-quotes.ts`, and `web/app/actions/fulfillment-payables.ts` with `requireAdmin()` / `requireSuperAdmin()`, Zod validation, `withTransaction` atomic merges/allocations/voids, `D-10` custom rate resolution, `D-09` discount gating, `180d` passport override check, and `audit_logs` — satisfies **AC-1**–**AC-4**
- [x] **Task 3**: Write offline Vitest suites under `web/tests/unit/v2-admin-ops/` proving pure domain invariants, AuthZ gates, `T-061` zero-leak redaction, `D-09` margin blocking, `RT-03` lump-sum wallet allocations, `SAER-WIN-07` duplicate TRN protection, and `RT-14` `180d` passport rules — satisfies **AC-1**–**AC-4**
- [x] **Task 4**: Build `ClientSafeModeProvider` (`UX-RT-01`), `CommandRadarPanel` (`/admin`), `CustomersCrmClient` (`/admin/desk/customers`), `QuoteBuilderClient` (`/admin/desk/quotes` embedding Slice 5 `LiveGdsDesk` & `LiveVerifyDriftModal`), `SupplierPayablesClient` (`/admin/desk/payables`), `V2FulfillmentAndTravellersPanel` (`/admin/applications/[id]`), and wire sidebar/topbar navigation — satisfies **AC-5**
- [x] **Task 5**: Run `next typegen`, `typecheck`, `e2e tsc`, `eslint`, `ui:lint`, Vitest (`tests/unit/v2-admin-ops/`, `tests/unit/gds/`, `tests/unit/v2-engine/`, `tests/unit/admin-operate-alignment.test.ts`), and `npm run cdd:check` — satisfies **AC-1**–**AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-04`, `CONST-DOM-08` | `web/tests/unit/v2-admin-ops/v2-admin-domain.test.ts` | `npm test` |
| **AC-2** | `CONST-SEC-02`, `CONST-SEC-03` | `web/tests/unit/v2-admin-ops/v2-admin-actions.test.ts` | `npm test` |
| **AC-3** | `CONST-DOM-03`, `CONST-SEC-04` | `web/tests/unit/v2-admin-ops/v2-admin-actions.test.ts` | `npm test` |
| **AC-4** | `CONST-DOM-05`, `CONST-SEC-02` | `web/tests/unit/v2-admin-ops/v2-admin-domain.test.ts`, `v2-admin-actions.test.ts` | `npm test` |
| **AC-5** | `CONST-UI-01`..`05` | `web/tests/unit/admin-operate-alignment.test.ts` + `sloplint` | `npm run ui:lint`, `typecheck`, `eslint` |

**Release Gates Required**:
- `node ./node_modules/next/dist/bin/next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm run ui:lint -- components/admin/desk components/admin/dashboard/command-radar-panel.tsx components/admin/applications/v2-fulfillment-and-travellers-panel.tsx`
- `npx vitest run tests/unit/v2-admin-ops/ tests/unit/admin-operate-alignment.test.ts`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
V1's Admin panel lacked a Customer CRM, Multi-Option Family Quoting, Multi-Vendor Booking Fulfillment, Lump-Sum Supplier Payables, Per-Traveller e-Visa/e-Ticket tracking, `180d` passport expiry guards, and an actionable Command Radar for airline schedule changes and expiring seat holds.

### Options Considered
1. **Option 1 — Additive V2 Workspaces & Dossier Panels Preserving Existing V1 Admin Routes Until Slice 9** (Chosen): Mounts Command Radar on `/admin`, new dedicated workspaces at `/admin/desk/{customers,quotes,payables}`, and V2 Fulfillment + Per-Traveller Ops panels on `/admin/applications/[id]` without breaking existing V1 Desk/Studio/Catalog flows or E2E suites during transition.
2. **Option 2 — Hard-delete V1 Desk/Studio tabs immediately**: Would break V1 tests and leave operators stranded before Slice 7 (Inventory & 3-Template Poster Studio) completes.

### Rationale
Option 1 delivers immediate end-to-end V2 daily desk workflows while maintaining 100% backward compatibility and green verification gates across the entire phased migration.

### Consequences
- **Positive**: Every V2 CRM, Multi-Option Quote, Live GDS embed, Live Verify modal, Multi-Vendor Fulfillment, and Supplier Payable workflow is live and testable locally immediately after Slice 6.
- **Negative / Tradeoffs**: Legacy `/admin/studio` and `/admin/catalog` coexist until Slice 7 replaces them with `/admin/inventory` and `/admin/sync`.
- **Neutral**: Zero database migration needed because all tables were created in Slice 1 (`Spec 0078`).

### References & Follow-Up
- [`17-v2-admin-os-and-storefront-blueprint.md`](../redesign-notebook/17-v2-admin-os-and-storefront-blueprint.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
- [ ] Wire `"Open in Poster/PDF Studio"` button on `QuoteBuilderClient` directly to Slice 7's Native 3-Template Branded Poster & Quotation PDF Studio (`/admin/inventory/studio`).
