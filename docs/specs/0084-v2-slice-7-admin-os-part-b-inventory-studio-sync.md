# 0084. V2 Slice 7 — 5-Workspace Admin OS Part B (Grouped Inventory, `D-10` Rate Cards, Native 3-Template Branded Poster/PDF Studio & 12-Daemon Sync Control Plane)

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #109
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/studio/**`
- `web/lib/validations/v2-studio.ts`
- `web/lib/validations/v2-inventory-sync.ts`
- `web/lib/queries/v2-inventory-sync.ts`
- `web/app/actions/studio-documents.ts`
- `web/app/actions/v2-inventory.ts`
- `web/app/actions/v2-sync-control.ts`
- `web/app/api/admin/studio/render/**`
- `web/components/admin/inventory/**`
- `web/components/admin/studio/v2-poster-pdf-studio-client.tsx`
- `web/components/admin/sync/**`
- `web/components/admin/desk/quote-builder-client.tsx`
- `web/app/admin/(dashboard)/inventory/**`
- `web/app/admin/(dashboard)/sync/**`
- `web/components/layout/admin-sidebar.tsx`
- `web/components/layout/admin-topbar.tsx`
- `web/tests/unit/v2-studio/**`
- `web/tests/unit/v2-inventory-sync/**`
**UI Surface Mode**: Operate

---

## Summary

Complete the V2 5-Workspace Admin OS (`D-06`, `D-09`, `D-10`, `D-12`, `D-13`, `D-17`, `D-20`) by delivering three core workspaces: (1) `/admin/inventory` featuring Jinnah/SAER-style Flight-Group grouped Umrah packages with lazy child expansion (`UX-RT-04`), Flash Deal controls (`SAER-WIN-06`), Group Tickets, and unified `D-10` Hotels/Visas/Transport rate-card management (`RT-01`, `RT-18` VAT/Muni gross-up, Ramadan peak overrides, quarantine inspector); (2) `/admin/inventory/studio`, a zero-Chrome native 3-Template Branded Poster & Quotation PDF Studio powered by `sharp` + `qrcode` adapting all 3 Al Ramlah brand templates (Single-Package Spotlight `1080×1520` / 4K / `4:5` / `9:16`, Multi-Package Rate Sheet `1–6` standard & `7–10` dense, and Multi-Option Luxury A4 Quotation PDF) with KPT selective room columns, 2-leg & 3-leg stays, `D-20` exact inclusion/Ziyarat fidelity, `POST REF` + QR codes, 1-click Copy PNG, and `generated_documents` persistence; and (3) `/admin/sync`, a `super_admin`-only 12-Daemon Pure-HTTP Sync Control Plane (`:8788–:8799`) displaying `D-17` rolling hourly meters, active leases, cooldown timers, supplier wallet balances, per-vertical supply roles, quarantined items, and the master Global Sync Pause/Resume switch.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a **Super Admin**, I want a Flight-Group grouped inventory view (`/admin/inventory`) and unified `D-10` rate-card manager so that I can expand hotel combos lazily without slow tables, toggle Flash Deals, inspect quarantined rates, and push selected packages straight into the Poster Studio.
- As an **Agency Consultant (`staff` or `super_admin`)**, I want a native 3-Template Branded Poster & Quotation PDF Studio (`/admin/inventory/studio`) that renders exact Al Ramlah brand 4K PNGs and print-ready Vector PDFs without Chrome or manual Canva work, enforces `D-20` Ziyarat/inclusion honesty, supports KPT selective room columns and 1-click Copy PNG for WhatsApp, and blocks unapproved below-floor discounts (`D-09`) with zero wholesale cost exposure (`T-061`).
- As the **Platform Owner (`super_admin`)**, I want a dedicated 12-Daemon Sync Control Plane (`/admin/sync`) showing live `D-17` rolling hourly usage, active `FOR UPDATE` leases, cooldown timers, 2-scan drop ratios, supplier wallet credit balances, quarantined item review, and a master Pause/Resume switch so every vendor stays safe from bans.

**Acceptance criteria**:
- **AC-1 (Native 3-Template Poster & PDF Engine — Zero Chrome, `D-20` & `T-061`)**: `web/lib/studio/{types,templates,rasterizer}.ts` shall generate XSS-escaped HTML and vector SVG posters/quotations faithful to `umrah-single-package-poster`, `umrah-package-posters`, and `umrah-quotation-pdf` (`#0C2633`, `#C9A25B`, `#FDFBF6`, Islamic diamond lattice, Lahore HQ footer), rasterize SVG to PNG via `sharp` (up to `3240×4560` 4K) with inline `qrcode` `POST REF` codes, support dynamic KPT room columns (`sharing | quint | quad | triple | double | cwb | infant`) and 2-leg/3-leg stays, never hallucinate Ziyarat inclusions when `includesZiyarat === false && giftedInclusions.length === 0` (`D-20`), omit Bank IBAN unless `ibanVerified === true`, and reject/strip any wholesale cost keys (`net*`, `commission*`, `margin*`, `supplier*`).
- **AC-2 (Studio Persistence, `D-09` Floor Gate & Authenticated Render Route)**: `generateStudioDocumentAction` and `/api/admin/studio/render` shall require authenticated admin sessions (`requireAdmin()` / `getAuthenticatedAdminOrNull`), block `staff` from generating/exporting any `customer_quotes` PDF containing an unapproved `belowMinMargin` option (`403` without leaking wholesale figures), persist `generated_documents` (`ART-POST-...` / `ART-PDF-...`, zero wholesale keys in `renderSnapshotJson`) + `audit_logs`, and return PNG/SVG/HTML with `Cache-Control: no-store`.
- **AC-3 (Grouped Flight-Group Inventory & `D-10` Rate Cards — `UX-RT-04`, `SAER-WIN-06`, `RT-01`, `RT-18`)**: `queryGroupedUmrahInventory` shall paginate `umrah_flight_groups` (`25`/page) with lazy child option loading (`loadFlightGroupOptionsAction`) and server-side `T-061` staff redaction. `super_admin` mutations (`togglePackageOptionPublishAction`, `updatePackageOptionFlashDealAction`, `overridePackageOptionPricesAction`, `upsertHotelRateCardAction`, `upsertVisaRateCardAction`, `upsertTransportRateCardAction`, `setRateCardHygieneStatusAction`) shall enforce `requireSuperAdmin()`, validate `RT-01` (`exact` vs `or_similar_pool`), `RT-18` (`taxMode`/`taxMultiplier`), `P-10` (`>= 5000`), and TFC `200k PKR`/`2500 SAR` visa typo caps, write `audit_logs`, and trigger `revalidateInventorySeoPaths()` on storefront-facing package changes.
- **AC-4 (12-Daemon Sync Control Plane — `super_admin` ONLY, `D-17`)**: `queryTwelveDaemonSyncHealth` and `/admin/sync` shall be restricted exclusively to `super_admin` (`staff` redirected to `/admin`; all `v2-sync-control.ts` actions enforce `requireSuperAdmin()`), display all `12` Pure-HTTP MCP daemons (`:8788–:8799`) with live rolling 60-minute usage (`pruneRollingHourTimestamps`), active `inFlightOwner`/`activeGdsLockUntil` leases, cooldown status + `clearSupplierCooldownAction`, latest run 2-scan drop ratio, supplier wallet credit balances, quarantined review queue, per-vertical `supplyRoleByVerticalJson` & commission editor, and master `vendor_sync_settings.globalEnabled` pause/resume control.
- **AC-5 (`Operate`-Mode UI & Full Verification)**: All Slice 7 routes (`/admin/inventory`, `/admin/inventory/studio`, `/admin/sync`), sidebar/topbar navigation, and `"Open in PDF Studio"` link from `/admin/desk/quotes` shall respect global `Client-Safe Mode` (`UX-RT-01`), adhere to `DESIGN.md` (`@base-ui/react`, zero `asChild`, `tabular-nums`, zero `dark:`), keep `admin-operate-alignment.test.ts` green, and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest suites, and `cdd:check`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Zero-Chrome Server-Side SVG + `sharp` 4K PNG + Print-Ready Vector A4 HTML/PDF Engine (`web/lib/studio/`) paired with Lazy-Expanded Grouped Inventory (`/admin/inventory`) and 12-Daemon Sync Control Plane (`/admin/sync`).

Using `sharp` + `qrcode` (both already in `web/package.json`) delivers crisp 4K PNGs, 1-click clipboard PNG copy, and vector A4 quotation PDFs with zero browser binaries, zero Chrome RAM overhead (`D-12`), and 100% deterministic unit-testable templates.

**Implementation skills**:
- `umrah-single-package-poster` (`skills/umrah-single-package-poster/SKILL.md`) · `umrah-package-posters` (`skills/umrah-package-posters/SKILL.md`) · `umrah-quotation-pdf` (`skills/umrah-quotation-pdf/SKILL.md`)
- `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `hallmark` (`web/.agents/skills/hallmark/SKILL.md`) · `shadcn` (`web/.agents/skills/shadcn/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No schema changes required. Uses existing Slice 1 (`Spec 0078`) tables: `generated_documents`, `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `group_tickets`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`, `suppliers`, `vendor_rate_limit_state`, `vendor_sync_settings`, `vendor_sync_runs`, `vendor_sync_items`, `supplier_payments`, `customer_quotes`, `customer_quote_options`, `agency_settings`, `audit_logs`.

### State Transitions
- **Studio Export**: Authoritative retail data -> `D-20` inclusion derivation -> `D-09` floor check (`staff` blocked if `belowMinMargin && !approvedDiscountAt`) -> `assertNoWholesaleFieldsInStudioSnapshot` -> `generated_documents` insert + `audit_logs` -> `sharp` PNG / SVG / Vector HTML stream (`Cache-Control: no-store`).
- **Rate Card Hygiene**: `quarantined <-> active -> expired` (mutated strictly by `super_admin` + `audit_logs`).
- **Global Sync Control**: `vendor_sync_settings.globalEnabled` (`false` paused by default) toggled strictly by `super_admin` + `audit_logs`.

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `generateStudioDocumentAction` | Server Action | `requireAdmin()` | `generateStudioDocumentSchema` | `templateKind`, `aspectRatio`, `optionIds[]` or `quoteId`, `selectedRoomColumns[]`, `validUntilIso?`, `showBankIban?` | `{ ok, data: GeneratedDocumentSummary }` | `401`, `403` (`D-09`), `404`, `422` |
| `/api/admin/studio/render` | `GET` / `POST` | `getAuthenticatedAdminOrNull()` | `previewStudioDocumentSchema` | `docId` or draft payload, `format: png \| svg \| html`, `scale: 1 \| 2 \| 3` | Binary `image/png`, `image/svg+xml`, or print `text/html` | `401`, `403`, `404`, `422` |
| `loadFlightGroupOptionsAction` | Server Action | `requireAdmin()` | `z.string().uuid()` | `flightGroupId` | `{ ok, data: RedactedPackageOptionRow[] }` | `401`, `422` |
| `togglePackageOptionPublishAction` / `updatePackageOptionFlashDealAction` / `overridePackageOptionPricesAction` | Server Action | `requireSuperAdmin()` | `v2-inventory-sync.ts` | `optionId`, publish / promo / retail tiers | `{ ok, data }` + `revalidateInventorySeoPaths()` | `401`, `403`, `404`, `422` |
| `upsertHotelRateCardAction` / `upsertVisaRateCardAction` / `upsertTransportRateCardAction` / `setRateCardHygieneStatusAction` | Server Action | `requireSuperAdmin()` | `v2-inventory-sync.ts` | `D-10` rate card fields / hygiene status | `{ ok, data }` + `audit_logs` | `401`, `403`, `422` |
| `updateGlobalSyncSettingsAction` / `updateSupplierSyncPolicyAction` / `clearSupplierCooldownAction` / `resolveQuarantinedSyncItemAction` | Server Action | `requireSuperAdmin()` | `v2-inventory-sync.ts` | Global window/cadence/enabled, supplier policy, cooldown reset, item resolution | `{ ok, data }` + `audit_logs` | `401`, `403`, `404`, `422` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `renderSingleSpotlight*` / `renderMultiPackageSheet*` | Retail room prices, flight legs, 2/3-leg hotels, `POST REF` QR, `D-20` inclusions | `umrah_package_options` + `umrah_flight_groups` + `umrah_package_stay_legs` + `agency_settings` (ZERO wholesale fields) |
| `renderQuotationPdfHtml` | Customer name, pax, Option A/B/C `+PKR` delta, `room_mix_json`, `ibanVerified` IBAN | `customer_quotes` + `customer_quote_options` + `customers` + `agency_settings` |
| `InventoryWorkspaceClient` | Paginated flight groups, lazy hotel combos, `D-10` rate cards (`taxMode`, `isPeakOverride`) | `queryGroupedUmrahInventory()` + `queryD10RateCardsSnapshot()` |
| `SyncControlPlaneClient` | 12-daemon `D-17` rolling hour meter, lease/cooldown status, drop ratios, wallet credits | `V2_VENDOR_POLICIES` + `vendor_rate_limit_state` + `vendor_sync_runs` + `vendor_sync_settings` + `supplier_payments` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: `/admin/sync` and all `v2-sync-control.ts` + rate-card/pricing mutation actions enforce `requireSuperAdmin()`. `/admin/inventory` and `/admin/inventory/studio` enforce `requireAdmin()` with strict server-side `T-061` redaction for `staff`.
- **XSS & Zero-Wholesale Template Lock**: All strings injected into SVG/HTML poster & quotation templates pass through `escapeHtml()`. `assertNoWholesaleFieldsInStudioSnapshot()` enforces zero wholesale/supplier/net keys ever persist into `generated_documents.renderSnapshotJson` or cross into rendered PNGs/PDFs.
- **Bank IBAN Guard**: Quotation PDF prints agency bank IBAN ONLY when `agency_settings.ibanVerified === true` (`OD-03`).

### UI & Design Direction
- **Surface Mode**: `Operate` (`../../DESIGN.md`, `../../PRODUCT.md`)
- **Theme & Token Discipline**: Forced light Haramain palette (`#0A2433`, `#FAF9F6`, `--gold-text` `#8A6420`, semantic `--status-*` pills), `tabular-nums`, `@base-ui/react` (`render` prop, zero `asChild`), unkeyed `<Dialog>` wrappers with keyed inner body, zero `dark:`, zero Lenis.

### Configuration Required
- None — uses existing `sharp`, `qrcode`, and PostgreSQL tables.

---

## Build Plan

- [x] **Task 1**: Build `web/lib/studio/{types,templates,rasterizer,index}.ts`, `web/lib/validations/v2-studio.ts`, `web/app/actions/studio-documents.ts`, `web/app/api/admin/studio/render/route.ts`, and `web/tests/unit/v2-studio/studio-templates-and-actions.test.ts` (zero-Chrome `sharp` + `qrcode` 3-template engine, `D-20`, `D-09`, `T-061`) — satisfies **AC-1**, **AC-2**
- [x] **Task 2**: Build `web/lib/validations/v2-inventory-sync.ts`, `web/lib/queries/v2-inventory-sync.ts`, `web/app/actions/v2-inventory.ts`, `web/app/actions/v2-sync-control.ts`, and `web/tests/unit/v2-inventory-sync/inventory-and-sync.test.ts` (grouped flight-group queries, `D-10` rate cards, 12-daemon sync control plane) — satisfies **AC-3**, **AC-4**
- [x] **Task 3**: Build `Operate`-mode UI for `/admin/inventory` (`InventoryWorkspaceClient`), `/admin/sync` (`SyncControlPlaneClient`), and update `admin-sidebar.tsx` + `admin-topbar.tsx` — satisfies **AC-3**, **AC-4**, **AC-5**
- [x] **Task 4**: Build `Operate`-mode UI for `/admin/inventory/studio` (`V2PosterPdfStudioClient` w/ 3 templates, KPT room columns, live preview, 1-click Copy PNG, 4K PNG download, Vector PDF print) and wire `"Open in PDF Studio"` from `quote-builder-client.tsx` — satisfies **AC-1**, **AC-2**, **AC-5**
- [x] **Task 5**: Run `next typegen`, `typecheck`, `e2e tsc`, `eslint`, `ui:lint`, Vitest (`tests/unit/v2-studio/`, `tests/unit/v2-inventory-sync/`, `tests/unit/v2-admin-ops/`, `tests/unit/gds/`, `tests/unit/v2-engine/`, `tests/unit/admin-operate-alignment.test.ts`), and `npm run cdd:check` — satisfies **AC-1**–**AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-05`, `CONST-SEC-04` | `web/tests/unit/v2-studio/studio-templates-and-actions.test.ts` | `npm test` |
| **AC-2** | `CONST-SEC-02`, `CONST-SEC-03` | `web/tests/unit/v2-studio/studio-templates-and-actions.test.ts` | `npm test` |
| **AC-3** | `CONST-DOM-03`, `CONST-SEC-04` | `web/tests/unit/v2-inventory-sync/inventory-and-sync.test.ts` | `npm test` |
| **AC-4** | `CONST-SYNC-01`..`03`, `CONST-SEC-02` | `web/tests/unit/v2-inventory-sync/inventory-and-sync.test.ts` | `npm test` |
| **AC-5** | `CONST-UI-01`..`05` | `web/tests/unit/admin-operate-alignment.test.ts` + `sloplint` | `npm run ui:lint`, `typecheck`, `eslint` |

**Release Gates Required**:
- `node ./node_modules/next/dist/bin/next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm run ui:lint -- components/admin/inventory components/admin/studio/v2-poster-pdf-studio-client.tsx components/admin/sync`
- `npx vitest run tests/unit/v2-studio/ tests/unit/v2-inventory-sync/ tests/unit/admin-operate-alignment.test.ts`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
V1 required external Python/Chrome scripts or manual Canva edits to produce Al Ramlah posters and client quotations, loaded flat multi-hotel lists slowly, lacked a `D-10` rate-card admin surface, and lacked a unified 12-daemon `D-17` sync control plane.

### Options Considered
1. **Option 1 — Native SVG + `sharp` 4K PNG + Print-Ready A4 HTML/PDF + Lazy Grouped Inventory + 12-Daemon Sync Plane** (Chosen): Zero Chrome dependency, fast `< 100ms` grouped inventory queries, exact Al Ramlah brand typography/colors/lattice, and single-screen `D-17` oversight across all 12 daemons.
2. **Option 2 — Spawn headless Chromium inside Next.js API routes for PNG/PDF generation**: Reintroduces `400–700 MB` RAM spikes and violates `D-12`'s zero-Chrome discipline on the droplet/Vercel serverless runtime.

### Rationale
Option 1 achieves identical visual polish to the 3 retained Al Ramlah poster/PDF skills while remaining 100% compatible with both Vercel serverless and standalone Droplet runtimes.

### Consequences
- **Positive**: 1-click Copy PNG & 4K downloads directly inside Admin; zero Ziyarat hallucinations (`D-20`); `< 100ms` grouped inventory; full visibility over all 12 Pure-HTTP daemons.
- **Negative / Tradeoffs**: Vector A4 PDF relies on native print-to-PDF `@page` styling rather than server-side headless Chrome PDF printing (producing crisp, infinite-resolution vector PDFs with zero server RAM footprint).
- **Neutral**: Legacy `/admin/studio` and `/admin/catalog` remain accessible during transition until Slice 9 cutover.

### References & Follow-Up
- [`17-v2-admin-os-and-storefront-blueprint.md`](../redesign-notebook/17-v2-admin-os-and-storefront-blueprint.md) · [`skills/umrah-single-package-poster/SKILL.md`](../../../skills/umrah-single-package-poster/SKILL.md) · [`skills/umrah-package-posters/SKILL.md`](../../../skills/umrah-package-posters/SKILL.md) · [`skills/umrah-quotation-pdf/SKILL.md`](../../../skills/umrah-quotation-pdf/SKILL.md)
