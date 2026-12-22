# Admin Portal (`/admin/studio`, `/admin/desk`, `/admin/catalog`, `/admin/settings`), Pricing Cascade & Operations Forensic Audit

**Auditor**: `audit-admin-ops`  
**Audit Date**: `2026-12-21 UTC`  
**Scope**: Exhaustive line-by-line forensic code audit of `web/app/admin/**`, `web/app/actions/**`, `web/app/api/admin/vendor-sync/**`, `web/components/admin/**`, `web/lib/domain/vendor-sync.ts`, `web/lib/umrah/flight-matrix-engine.ts`, `web/lib/domain/payment-ledger.ts`, `web/lib/domain/hotel-canonical.ts`, `web/components/public/voucher-loader.ts`, and `web/db/schema/{suppliers,packages,catalog,applications}.ts`.  
**Cross-References**: [Master Cross-Vendor Comparison](../../vendors/_cross-vendor-comparison.md) · [Current Repo Sync & CDD Audit](../../vendors/_current-repo-sync-and-cdd-audit.md) · [Admin Control Plane Rulebook](../../../app/admin/AGENTS.md)  
**Compliance**: Strictly read-only code audit. Zero credentials, tokens, hashes, or PII recorded.

---

## 1. Executive Summary & Severity-Ranked Findings Register

Al Ramlah Travels' Admin Control Plane implements strong foundational controls — live PostgreSQL `isActive` session revocation (`web/lib/auth-guard.ts:20-53`), server-paginated Studio queries (`web/app/actions/studio-queries.ts`), `SELECT ... FOR UPDATE` atomic seat locks (`web/app/actions/quotes.ts:487-754`), deterministic payment-ledger math (`web/lib/domain/payment-ledger.ts`), and 3-tier canonical Haramain hotel matching (`web/lib/domain/hotel-canonical.ts`).

However, line-by-line execution tracing across every Server Component, Server Action, ingestion branch, and pricing cascade uncovered **15 concrete defects and operational blind spots** — including **3 P0 data-corruption / silent-overwrite bugs** (two of which were previously undiscovered), **6 P1 fulfillment / workflow / redaction gaps**, and **6 P2 architectural / dead-data defects**:

| ID | Severity | Area | Root Cause (Exact File & Lines) | Operational & Financial Impact |
| :--- | :--- | :--- | :--- | :--- |
| **ADM-01** | **P0 Bug** | Studio Manual Price Override Lock | `resolveInventoryMarkupRule()` (`web/lib/domain/vendor-sync.ts:713-741`) sets `preserveFlatCustomPrices = Boolean(hasCustomMarkup && !hasExplicitRule)`. Every auto-published package/ticket stores non-null `markupMode` + `markupValue` (`vendor-sync.ts:4150-4151`, `4620-4621`), and Studio edit forms (`package-builder-sheet.tsx:926-964`, `group-tickets-workbench-client.tsx:326-360`) never clear them when flat retail prices are edited (`groups.ts:466-573`, `1946-2052`). | **100% of manual single-package & single-ticket flat retail price overrides edited in `/admin/studio` are SILENTLY OVERWRITTEN on the very next vendor sync!** Curated hotel IDs/snapshots are also overwritten (`vendor-sync.ts:3820-3835`). |
| **ADM-02** | **P0 Bug** | Pricing Cascade (`G-01` Dual Blast Sites) | `group_packages` lacks an `upstream_source` column (`web/db/schema/packages.ts:72-202`). **BOTH** `updateSupplierMarkupAndRecalculateAction` (`web/app/actions/vendor-sync.ts:868-975, 1122-1150`) **AND** duplicate `recalculateSupplierInventoryInCatalogTx` in `upsertSupplier` (`web/app/actions/catalog.ts:3340-3385, 3771-3795`) blindly subtract `commissionDelta` from ALL UpSky packages and `multiHotelOptions`. | Editing UpSky `commissionDeductionPkr` subtracts `PKR 22,000` from **49 UpSky Air Sial `comtype=0` (`non_commission`) true-net cards (`140` hotel combos)**, driving selling prices below wholesale invoice cost and diverging from `computeMatrixOptionCommissionDeltaPkr()` (`flight-matrix-engine.ts:1241-1247`), which skips `non_commission`. |
| **ADM-03** | **P0 Bug** | Staged Queue (`E-111`) Ticket Approval | `ingestVendorSyncPayloadTx()` (`web/lib/domain/vendor-sync.ts:4343-4386`) checks `if (!effectiveTicketAutoPublish)` (`forceStageResoldUpskyTicket === true`) **without** checking `existingSync?.status === "published"` or `Boolean(publishedTicket)`. | When Super Admin approves a staged TFC-UpSky (`E-111`) ticket via `publishStagedGroupTicketsAction` (`app/actions/vendor-sync.ts:2560-2567`), **the very next TFC sync flips `vendor_sync_items.status` back to `"staged"` and sets `publishedTicketId = null` (`L4378-4379`)**, detaching the live ticket from future seat/price updates and looping it back into the review queue forever. |
| **ADM-04** | **P1 Gap** | Admin Desk & Dossier Fulfillment Blind Spots | `applications/[id]/page.tsx:61-100`, `application-dossier.tsx:253-260, 612-879`, `application-quick-drawer.tsx:35-85`, `public-booking.ts:720`, `flight-matrix-engine.ts:463-471, 6823`. | Agents **cannot** see upstream vendor IDs (`UP-*`, `UG-*`, `UPV*`, `fixid`, `vendorExternalRef`, `upstreamSource`), booking-time vs live vendor price drift, or alternate/backup vendors. For multi-option matrix bookings (`selectedHotelOptionCode = "OPT-<8hex>"` from `buildOptionCode()`), the raw upstream `optionRef` is **never persisted** on `applications`. |
| **ADM-05** | **P1 Bug** | Dossier Wrong Hotel & Fake Fallback Prices | `application-dossier.tsx:800-876` renders `groupPackage.makkahHotel` / `madinahHotel` (option `#1`) and lead prices with hardcoded fallbacks (`258299 / 275000 / 295000 / 325000`), completely ignoring `application.selectedHotelOptionCode` (unlike `voucher-loader.ts:270`). | For any pilgrim who booked hotel option `#2..#512`, the Admin Dossier card shows the **wrong Makkah & Madinah hotels and wrong room rates**; the real hotels are buried only inside free-text `customerPriceNotes`. |
| **ADM-06** | **P1 Bug** | Pre-Approval Inventory Deadlock & Unwired/Faulty Swap | `adjustSeatInventoryOnTransitionTx` (`quotes.ts:565-595, 670-702`) blocks approval if a synced departure/ticket closed after inquiry. `swapApprovedApplicationInventoryAction` (`quotes.ts:2339-2840`) rejects non-`approved` rows (`L2396`), has **0 UI callers**, and fails to update `supplierId`, `supplierNetCostPkr`, `selectedHotelOptionCode`, or ticket dates (`L2726-2764`). | If a vendor closes or recreates a flight/ticket while an inquiry is `quoted`, the booking is **permanently deadlocked** unless manually cancelled and recreated. Even on `approved` swaps across suppliers, `supplierId` and `commissionPkr` become corrupted. |
| **ADM-07** | **P1 Bug** | Bulk Recalc Clobbers Departure Overrides & CWB | `updateSupplierMarkupAndRecalculateAction` (`app/actions/vendor-sync.ts:1075-1081, 1165-1206`) & `recalculateSupplierInventoryInCatalogTx` (`app/actions/catalog.ts:3481-3487, 3569-3610`). | Vendor-wide markup saves overwrite every custom non-null `group_departures.*PriceOverridePkr` with the package base price, and silently zero out manual `childWithoutBedPricePkr` whenever `netChildWithoutBedPkr` is `null`. |
| **ADM-08** | **P1 Gap** | Staged Review Queue Truncation & No Comparison | `vendor-sync-inbox-client.tsx:868-879` publishes staged packages without `selectedOptionRefs`; `curateAndPublishStagedFlightGroupAction` (`app/actions/vendor-sync.ts:1625-1627`) silently slices `pkg.hotelOptions.slice(0, 10)` when `> 50` options exist. `getFlightGroupHotelOptionsAction` (`L587`) is dead code. | Super Admin cannot inspect individual hotel options inside a staged flight group, cannot compare competing vendors side-by-side, and clicking Publish on a `>50`-option flight silently discards up to `502` hotel options. |
| **ADM-09** | **P1 Gap** | Missing Vendor Sync Control Plane & False Pause Copy | No `vendor_sync_runs` table exists. `studio/page.tsx:169` filters `suppliers.isActive = true` (hiding paused vendors); `vendor-sync-inbox-client.tsx:433-443` renders `autoUpdatePublishedOnSync` read-only and falsely claims (`L1733-1737`) pausing it sends items to Staged Queue (`vendor-sync.ts:4110-4165, 4564-4646` still auto-publish brand-new items!). | Zero admin visibility into sync run history, drop-breaker trips, cooldowns, or global drip pause/unpause. `web/components/admin/settings/config-health.ts:502-516` only checks env var + supplier count, cites wrong URL `/api/vendor-sync`, and omits Jinnah/Rahimia. |
| **ADM-10** | **P1 Sec** | `T-061` Staff Masking Leaks & Unauthed `"use server"` Export | Raw unmasked `batchCode` / `ticketCode` exposed to `staff` in `desk/page.tsx:263-268`, `applications/page.tsx:249-254`, `applications/[id]/page.tsx:407-427` (plus `multiHotelOptions.pkgCode`), `command-lookup.ts:289,421,485,530`, and publicly in `voucher-loader.ts:351,357`. `catalog.ts:150` exports `inspectPgErrorCodeForDiagnostics` with zero auth/Zod. | Legacy pre-`ART-` vendor codes (`SAR-`, `UPK-`, `TFC-`, `JNH-`) leak vendor provenance to `staff` and public voucher links; `inspectPgErrorCodeForDiagnostics` is an unauthenticated Next.js Server Action endpoint. |
| **ADM-11** | **P2 Data** | `vendor_catalog_rates` 100% Write-Only Dead Data | Upserted in `vendor-sync.ts:2681` and migrated on merge in `catalog.ts:640`; **0 `SELECT` queries exist anywhere in `web/`**. | TFC's 24 Haramain nightly SAR/PKR hotels, 2 Basma Emaar visas, and 62 transport/Ziyarat routes are continuously synced and stored in PostgreSQL but never displayed in Catalog, Quote Hints, or Custom Builder. |
| **ADM-12** | **P2 Bug** | Hotel Rename Drops Old Alias & Merge Leaves Target Unverified | `upsertHotel` (`catalog.ts:379-435`) overwrites `canonicalKey` on rename without persisting `before.name` / `before.canonicalKey` into `hotel_aliases`. `mergeHotelsAction` (`catalog.ts:720-731`) does not set `isVerified: true` on target and leaves stale `makkahHotelNameSnapshot`/`madinahHotelNameSnapshot` on `group_packages`. | Renaming a manually seeded hotel can cause next sync to recreate a duplicate under the old name; merging into an unverified target keeps it excluded from `/hotels/[city]/[slug]` spokes and sitemap. |
| **ADM-13** | **P2 Arch** | Duplicate Recalculation Engine Drift (`Studio` vs `Catalog`) | `updateSupplierMarkupAndRecalculateAction` (`actions/vendor-sync.ts:832-1342`) vs `recalculateSupplierInventoryInCatalogTx` (`actions/catalog.ts:3300-3703`). | Two copy-pasted bulk pricing engines diverge (`overwriteCustomMarkups` exists only in Studio; Catalog UI lacks it), doubling maintenance surface and `G-01` blast radius. |
| **ADM-14** | **P2 Arch** | Hardcoded 4-Vendor Unions & Commission Lock | `commissionDeductionPkr` hard-gated to `upsky_mcp \|\| jinnah_mcp` across 5 files; `VENDOR_BATCH_PREFIX_RE` (`display-formatters.ts:175`) and SQL `REGEXP_REPLACE` (`studio-queries.ts:523,892`) hardcode `sar\|upk\|tfc\|jnh\|saer\|upsky\|jinnah`. | Onboarding Rahimia (`rahimia_mcp`) or any new vendor requires touching 12+ files; missing regex tokens will leak vendor names/codes to `staff`. |
| **ADM-15** | **P2 Hygiene** | Dead Server Actions & Incompatible Infant Markup Defaults | `getFlightGroupHotelOptionsAction` (`actions/vendor-sync.ts:587`), `resetToSupplierMarkup` (`actions/groups.ts:42,46`), and `swapApprovedApplicationInventoryAction` (`actions/quotes.ts:2339`) have 0 UI callers. `group_packages.infant_price_pkr` SQL default is `65000` (`packages.ts:121`), ingest writes `0` for null nets, recalc preserves prior value. | Dead server-action endpoints increase attack surface; infant prices vary unpredictably between manual creates (`65,000`), synced packages (`0` on UpSky), and MCP previews. |

---

## 2. Admin Studio (`/admin/studio`), Pricing Cascade & Staged Review Queue Audit

### 2.1 Server Pagination, Filtering & `ART-` Masking (`super_admin` vs `staff`)

`/admin/studio` (`web/app/admin/(dashboard)/studio/page.tsx:63-429`) is backed by three server-paginated loaders in `web/app/actions/studio-queries.ts` (`50` rows/page default, Zod max `100`):

1. **Umrah Packages (`loadStudioPackagesPageInternal`, `studio-queries.ts:426-831`)**:
   - **Filters**: `statusFilter` (`active`/`inactive`/`all`), `modeFilter` (`with_flight`/`land_only`), `airlineId`, `gateway` (`EXISTS` subquery on `group_departures` + `departure_cities`), `search` (`ILIKE` across title, slug, hotel snapshots, airlines, hotels, flight numbers, cities, and batch code).
   - **RBAC Enforcement**: `effectiveSupplierId` is forced to `"all"` for non-`super_admin` (`L446`), supplier-name search clause is excluded (`L534-548`), `supplier` relation is omitted from Drizzle `with` (`L608-619`), and `net*Pkr`, `supplierId`, `vendorExternalRef`, `markupMode`, `markupValue`, `hasCustomMarkup`, `lastSyncedAt` are nulled/zeroed (`L780-807`).
   - **Batch Masking (`E-064`)**: For `staff`, SQL search runs `REGEXP_REPLACE(batch_code, '^(sar|upk|tfc|jnh|saer|upsky|jinnah)-', 'ART-', 'i')` (`L523`), and returned `departures[].batchCode` passes through `maskPublicVendorCode()` (`L726-728`, defense-in-depth repeated at `studio/page.tsx:261`).
   - **Payload Slimming (`Spec 0048`)**: Initial SSR strips bulk uncurated `multiHotelOptions` JSONB via SQL `CASE WHEN vendor_external_ref IS NOT NULL AND is_curated_in_studio = false THEN '[]'::jsonb ELSE multi_hotel_options END` (`L590-594`) and computes `multiOptionsDbCount` + `optionsCount` from `vendor_sync_items` (`L595-598, 665-686`).
   - **Minor Staff Gap**: `multiHotelOptions[].pkgCode` (`L797-807`) is NOT passed through `maskPublicVendorCode()` for `staff` (safe for `ART-OPT-*` rows, leaky if legacy `pkgCode` holds a vendor prefix).
2. **Group Tickets (`loadStudioTicketsPageInternal`, `studio-queries.ts:833-1067`)**:
   - **Filters**: `statusFilter`, `category`, `ticketStatus`, `originCode`, `airlineName`, `supplierId` (forced `"all"` for `staff` at `L880`), `search` (with SQL `REGEXP_REPLACE` on `ticketCode` for `staff` at `L892`).
   - **RBAC Enforcement**: Strips `supplierId`, `supplier`, `vendorExternalRef`, `upstreamSource`, `netAdultPkr`, `netChildPkr`, `netInfantPkr`, `markupMode`, `markupValue`, `hasCustomMarkup`, `lastSyncedAt` (`L1039-1054`) and masks `ticketCode` (`L1014-1016`, repeated at `studio/page.tsx:272`).
3. **Staged Review Queue (`loadStagedVendorSyncItemsPageInternal`, `studio-queries.ts:1069-1243`)**:
   - Strictly gated by `requireSuperAdmin()` (`L1279, L1350`) and skipped during SSR for `staff` (`studio/page.tsx:103-114`).
   - Filters `vendor_sync_items.status = 'staged'` by `supplierId`, `itemKind`, and JSONB-extracted `search` fields (`L1085-1099`), computing `optionCount` and `leadNetPkr` without shipping raw `payloadJson` blobs to the browser.
4. **Expanded Flight Options (`getAdminFlightOptionsAction`, `app/actions/vendor-sync.ts:659-692` → `queryAdminFlightHotelOptions`, `flight-matrix-engine.ts:6836-6899`)**:
   - `requireAdmin()` (`L660`), passes `includeWholesale = (role === "super_admin")` (`L670`), which cleanly nulls all `net*Pkr` and `profit*Pkr` fields for `staff` (`flight-matrix-engine.ts:6867-6895`) while passing `{ includeInactive: true, includeWithoutFutureDepartures: true }` so hidden flights remain inspectable.

---

### 2.2 Line-by-Line Pricing & Commission Recalculation Cascade (Proving `G-01` & Silent Sync Overwrite!)

There are **THREE** distinct code paths that mutate retail PKR pricing on synced inventory, and they **disagree with each other** in catastrophic ways:

```mermaid
flowchart TD
  SA["Super Admin Pricing Action"] --> P1["Path A: Studio Supplier Markup Card\nupdateSupplierMarkupAndRecalculateAction\n(app/actions/vendor-sync.ts:832)"]
  SA --> P2["Path B: Catalog Supplier Dialog\nupsertSupplier -> recalculateSupplierInventoryInCatalogTx\n(app/actions/catalog.ts:3705 / 3300)"]
  SA --> P3["Path C: Studio Single Package / Ticket Edit\nupsertGroupPackageWithBatches / upsertGroupTicket\n(app/actions/groups.ts:1053 / 1846)"]

  P1 --> G01["P0 BUG ADM-02 (G-01): Subtracts commissionDelta from ALL\ngroup_packages for supplier (NO upstream_source check!)\nCorrupts 49 UpSky Air Sial comtype=0 net cards"]
  P2 --> G01
  P1 --> CLOBBER["P1 BUG ADM-07: Overwrites non-null\ngroup_departures.*PriceOverridePkr with base price\n+ zeros CWB when netChildWithoutBedPkr is NULL"]
  P2 --> CLOBBER

  P1 --> VSI_UNTOUCHED["vendor_sync_items.payload_json NOT updated\n(relies on flight-matrix-engine dynamic delta)"]
  VSI_UNTOUCHED --> SPLIT["SPLIT-BRAIN DIVERGENCE:\nflight-matrix-engine.ts:1245 SKIPS non_commission\nwhile group_packages DB lead prices ARE subtracted -22,000!"]

  P3 --> LOCK_SET["Sets hasCustomMarkup = true, isCuratedInStudio = true\nBUT leaves markupMode + markupValue NON-NULL!"]
  LOCK_SET --> NEXT_SYNC["Next Vendor Sync:\ningestVendorSyncPayloadTx -> resolveInventoryMarkupRule\n(lib/domain/vendor-sync.ts:713-741)"]
  NEXT_SYNC --> OVERWRITE["P0 BUG ADM-01: hasExplicitRule === true\n-> preserveFlatCustomPrices = Boolean(true && !true) = FALSE!\nSILENTLY OVERWRITES ALL MANUAL FLAT RETAIL PRICES!"]
```

#### Proof 1: Exact `G-01` Blast Radius Across BOTH Recalculation Engines (`ADM-02`)
1. **Schema Gap**: `web/db/schema/packages.ts:72-202` defines `groupPackages` with `supplierId` (`L122`) and `vendorExternalRef` (`L125`), but **NO `upstreamSource` column** (compare `groupTickets` at `L312` which *does* have `upstreamSource`).
2. **Blast Site #1 — Studio Recalc (`web/app/actions/vendor-sync.ts:861-975`)**:
   - `L868-873`: `supportsCommissionDeduction = (vendorAdapter === "upsky_mcp" || vendorAdapter === "jinnah_mcp")`; `commissionDelta = nextCommission - prevCommission`.
   - `L891-895`: Selects **every** `group_packages` row where `supplierId = input.supplierId`.
   - `L926-945`: Unconditionally calls `adjustNetCostForCommissionDelta(pkg.netSharingPkr..netDoublePkr, commissionDelta)` — subtracting `commissionDelta` (e.g., `22,000`) from **every** UpSky package, including all **49 Air Sial `comtype=0` (`upstreamSource: "non_commission"`) cards (`140` hotel combos)** whose live portal margin is only `+PKR 7,000 – 14,102` (proved in `_cross-vendor-comparison.md` §2.2).
   - `L956-975`: Repeats the exact same unconditional subtraction across every entry in `pkg.multiHotelOptions`.
   - **Numeric Impact Example**: Suppose an UpSky Air Sial `comtype=0` card is ingested at true net `PKR 240,400` (`commissionDeltaDeduction` was properly skipped at ingest in `vendor-sync.ts:3078` because `upstreamSource === "non_commission"`), published at `240,400 + 20,000 = 260,400`. If Super Admin changes UpSky `commissionDeductionPkr` from `0 -> 22,000` (or `22,000 -> 25,000`), `updateSupplierMarkupAndRecalculateAction` subtracts `22,000` (or `3,000`) from `netSharingPkr`, dropping `netSharingPkr` to `218,400` and `sharingPricePkr` to `238,400` — **PKR 2,000 BELOW Al Ramlah's actual B2B invoice cost (`240,400`)!**
3. **Blast Site #2 — Catalog Recalc (`web/app/actions/catalog.ts:3340-3611, 3771-3795`)**:
   - Previously missed in earlier audits: editing UpSky or Jinnah inside `/admin/catalog?tab=suppliers` invokes `upsertSupplier()` → `recalculateSupplierInventoryInCatalogTx()`, a copy-pasted duplicate of the Studio loop that executes the **exact same unconditional `commissionDelta` subtraction** at `catalog.ts:3340-3385`!
4. **Live Split-Brain Against `flight-matrix-engine.ts`**:
   - Neither Studio recalc nor Catalog recalc updates `vendor_sync_items.payload_json`. Instead, expanded `#1..#512` matrix options compute `computeMatrixOptionCommissionDeltaPkr()` at read time (`web/lib/umrah/flight-matrix-engine.ts:1209-1260`), which **explicitly checks `if (rawUpstreamSource === "non_commission") return 0`** (`L1241-1247`).
   - Result: Immediately after a commission tweak, the flight card's DB lead price (`group_packages.sharingPricePkr`) is corrupted `-22,000 PKR` lower than the exact same hotel option rendered inside the expanded matrix drawer!

#### Proof 2: Manual Single-Package & Single-Ticket Retail Price Overrides Are SILENTLY OVERWRITTEN on Next Sync (`ADM-01`)
Tracing a real operator editing a synced package or ticket in `/admin/studio`:
1. **Initial Auto-Publish**:
   - `ingestVendorSyncPayloadTx()` inserts new `group_packages` with `markupMode: "fixed_pkr"`, `markupValue: 20000`, `hasCustomMarkup: false`, `isCuratedInStudio: false` (`web/lib/domain/vendor-sync.ts:4150-4153`).
   - New `group_tickets` insert with `markupMode: "fixed_pkr"`, `markupValue: 4000`, `hasCustomMarkup: false` (`web/lib/domain/vendor-sync.ts:4620-4622`).
2. **Super Admin Manual Edit in Studio**:
   - `PackageBuilderSheet` (`web/components/admin/studio/package-builder-sheet.tsx:926-964`) submits `sharingPricePkr..infantPricePkr` to `upsertGroupPackageWithBatches` (`groups.ts:1053`) — **it never submits `markupMode`, `markupValue`, or `resetToSupplierMarkup`**.
   - `GroupTicketFormBody` (`web/components/admin/studio/group-tickets-workbench-client.tsx:326-360`) submits `adultPricePkr`, `childPricePkr`, `infantPricePkr` to `upsertGroupTicket` (`groups.ts:1846`) — **it never submits `markupMode`, `markupValue`, or `resetToSupplierMarkup`**.
   - In `upsertGroupPackageInTx` (`web/app/actions/groups.ts:466-573`): `retailPriceChanged` is `true` → sets `hasCustomMarkup: true` (`L502-503, L573`) and `isCuratedInStudio: true` (`L535-536`). Because `validated.markupMode === undefined` and `validated.markupValue === undefined` (`L567-572`), the existing non-null `markupMode: "fixed_pkr"` and `markupValue: 20000` remain **unchanged (NON-NULL)** in PostgreSQL!
   - Identical behavior in `upsertGroupTicket` (`web/app/actions/groups.ts:1946-2052`): `hasCustomMarkup` becomes `true`, while `markupMode` and `markupValue` remain **NON-NULL**!
3. **Next Vendor Sync Runs (`ingestVendorSyncPayloadTx`)**:
   - Calls `resolveInventoryMarkupRule(entity, defaultMode, defaultValue)` (`web/lib/domain/vendor-sync.ts:713-741`):
     ```ts
     const hasExplicitRule =
       entity?.markupMode !== null &&
       entity?.markupMode !== undefined &&
       entity?.markupValue !== null &&
       entity?.markupValue !== undefined
     return {
       mode: hasExplicitRule ? entity.markupMode! : defaultMode,
       value: hasExplicitRule ? entity.markupValue! : defaultValue,
       preserveFlatCustomPrices: Boolean(
         entity && entity.hasCustomMarkup === true && !hasExplicitRule
       ),
     }
     ```
   - Because `markupMode` and `markupValue` are **non-null**, `hasExplicitRule === true`, forcing `preserveFlatCustomPrices` (`keepCustomMarkup` / `keepCustomTicketMarkup`) to **`false`**!
   - **Packages (`vendor-sync.ts:3676-3690` for `multiHotelOptions` & `L3761-3804` for lead tiers)**: Enters the `else` branch and **overwrites all 7 retail price columns** (`sharingPricePkr`, `quintPricePkr`, `quadPricePkr`, `triplePricePkr`, `doublePricePkr`, `childWithoutBedPricePkr`, `infantPricePkr`) with `net + markupValue`!
   - **Tickets (`vendor-sync.ts:4402-4413`)**: Enters the `else` branch and **overwrites `adultPricePkr`, `childPricePkr`, and `infantPricePkr`**!
   - **Additional Curated Package Clobber (`vendor-sync.ts:3820-3835`)**: Even when `isCuratedInStudio === true`, the curated-package sync branch unconditionally overwrites `makkahHotelId`, `madinahHotelId`, `makkahHotelNameSnapshot`, `makkahDistanceMeters`, `makkahStars`, `makkahIsShuttle`, `madinahHotelNameSnapshot`, `madinahDistanceMeters`, `madinahStars`, and `madinahIsShuttle`! (Title, slug, highlights, and giftedInclusions are preserved on curated rows, but hotels and prices are NOT.)

#### Proof 3: Additional Cascade Defects (`ADM-07`, `ADM-15`)
- **Departure Price Override Clobber**: Both `updateSupplierMarkupAndRecalculateAction` (`app/actions/vendor-sync.ts:1165-1206`) and `recalculateSupplierInventoryInCatalogTx` (`app/actions/catalog.ts:3569-3610`) execute `SET sharing_price_override_pkr = CASE WHEN sharing_price_override_pkr IS NOT NULL THEN NULLIF(v.sharing_price_pkr, 0) ELSE NULL END` — destroying any departure-specific peak-season price override whenever supplier markup is saved!
- **Silent CWB Zeroing**: At `app/actions/vendor-sync.ts:1075-1081` (and `catalog.ts:3481-3487`), if `hasAnyNet` is true and `pkg.netChildWithoutBedPkr` is `null` (true on UpSky, TFC, and Rahimia), `computeVendorRetailPricePkr(null, ...)` returns `0`, overwriting any manually entered `childWithoutBedPricePkr` on non-custom packages.
- **Infant Markup Formula & Default Mismatch**:
  - `group_packages.infant_price_pkr` DB default is `65000` (`web/db/schema/packages.ts:121`), and `PackageBuilderSheet` defaults new packages to `65000` (`package-builder-sheet.tsx:348`).
  - `ingestVendorSyncPayloadTx` writes `0` whenever `netInfant` is `null` (100% of UpSky & TFC packages), whereas `updateSupplierMarkupAndRecalculateAction` (`L1082-1089`) preserves prior `pkg.infantPricePkr` when `netInfantPkr` is `null`.
  - When `netInfantPkr > 0`, `computeVendorInfantRetailPricePkr` adds `max(2500, round(umrahMarkupValue * 0.25))` (for `fixed_pkr`) — there is **NO separate `infantMarkupPkr` setting** on `suppliers`, and this formula diverges from `tfctours-mcp` (`max(2500, markupPkr)`) and `jinnah-travels-mcp` (`+2500`).

---

### 2.3 Staged Review Queue (`staged` / `E-111` / Approval / Dismissal Lifecycle)

#### What Enters the Staged Review Queue?
1. **Explicit Staged Ingestion (`!autoPublish`)**: `POST /api/admin/vendor-sync?autoPublish=false` or `x-auto-publish: 0` (`web/app/api/admin/vendor-sync/route.ts:16-30`) forces all incoming packages (`vendor-sync.ts:3474-3501`) and tickets (`L4367-4386`) into `vendor_sync_items.status = "staged"`.
2. **Automatic Reseller De-duplication (`E-111`, `vendor-sync.ts:3090-3118, 3404-3407, 4343-4347`)**: When `payload.vendor === "tfctours"` and `upstreamSource?.toLowerCase() === "upsky"` AND an active `upsky_mcp` supplier row exists in `suppliers`, non-curated packages and ALL tickets are forced to `status = "staged"`. *(Note: TFC's 305 `ecrm` Rahimia packages are NOT staged yet because `rahimia_mcp` does not exist yet.)*

#### Exact Next-Sync Behavior After Super Admin Decision

| Super Admin Action | Entity | DB Write Performed | What Happens on the NEXT Vendor Sync? | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Dismiss** (`dismissVendorSyncItemsAction`, `app/actions/vendor-sync.ts:2615-2733`) | Package or Ticket | Sets `vendor_sync_items.status = "dismissed"`, deactivates linked `group_packages` / `group_tickets`, closes open departures with `closedReason = "manual_admin"`. | `vendor-sync.ts:3454-3470` (packages) & `L4349-4365` (tickets) check `if (existingSync?.status === "dismissed")`, refresh `payloadJson` + `lastSyncedAt`, **preserve `status = "dismissed"`**, and `continue` (never re-stages or re-publishes!). | **PASS** (Remembered permanently) |
| **Publish** (`curateAndPublishStagedFlightGroupAction`, `app/actions/vendor-sync.ts:1561-2266`) | Staged Package (incl. `E-111` TFC-UpSky) | Inserts/updates `group_packages` with **`isCuratedInStudio: true`** (`L1996`), sets `vendor_sync_items.status = "published"`, `publishedPackageId = packageRow.id` (`L2217-2225`). | Because `isCuratedInStudio === true`, `vendor-sync.ts:3505-3512` matches BEFORE `if (!effectiveAutoPublish)` (`L3897`)! So it stays `"published"` and updates in place. **HOWEVER**: (1) clicking Publish in UI without `selectedOptionRefs` silently truncates `>50` options to `slice(0, 10)` (`L1625-1627`); (2) next sync overwrites curated hotel links (`L3820-3835`) and flat price overrides (`ADM-01`). | **PARTIAL** (Survives re-stage, suffers truncation & overwrite) |
| **Publish** (`publishStagedGroupTicketsAction`, `app/actions/vendor-sync.ts:2271-2610`) | Staged Ticket (`E-111` TFC-UpSky) | Inserts/updates `group_tickets`, sets `vendor_sync_items.status = "published"`, `publishedTicketId = savedId` (`L2560-2567`). | **P0 BUG (`ADM-03`)**: On next TFC sync, `vendor-sync.ts:4367-4386` hits `if (!effectiveTicketAutoPublish)` (`forceStageResoldUpskyTicket === true`), **IGNORES `existingSync.status === "published"`**, overwrites `vendor_sync_items.status = "staged"`, and nulls `publishedTicketId = null` (`L4378-4379`)! Live ticket is orphaned and item re-enters Staged Queue! | **FAIL (P0 BUG)** |
| **Toggle Inactive** (`toggleInventoryActiveAction`, `app/actions/vendor-sync.ts:1354-1554`) | Published Package / Ticket | Sets `isActive = false`, closes departures/tickets (`manual_admin`), sets `vendor_sync_items.status = "dismissed"`. | Sync sees `status === "dismissed"` and respects suppression. Toggling back to active flips `vendor_sync_items.status = "published"`. | **PASS** |

#### Can Super Admin Compare Competing Vendor Offers Side-by-Side?
**NO.** In `web/components/admin/studio/vendor-sync-inbox-client.tsx:1428-1620`, the Staged Review Queue renders a flat table of individual `vendor_sync_items` rows with single-row `Publish` / `Dismiss` buttons and bulk checkboxes. There is:
- **Zero** grouping by canonical flight key (`gateway + departureDate + returnDate + flightNo`).
- **Zero** side-by-side comparison against the competing live `upsky_mcp` / `jinnah_mcp` / `saer_mcp` offer for the same flight + hotel pair (net PKR delta, seat count, baggage, or inclusions).
- **Zero** drawer/modal to inspect the `optionCount` hotel combinations inside a staged flight before publishing (`getFlightGroupHotelOptionsAction` in `app/actions/vendor-sync.ts:587` is never imported by any component!).

---

### 2.4 Vendor Sync Control Panel & Observability Audit (`ADM-09`)

Comparing operational needs against actual UI & schema implementation across `/admin/studio?tab=sync`, `/admin/catalog?tab=suppliers`, and `/admin/settings?tab=health`:

| Operational Control Required | Current Implementation Status | Exact Evidence |
| :--- | :--- | :--- |
| **Global Pause / Unpause Drip Runner** | **MISSING** (CLI-only `npm run vendor:sync -- pause/enable` mutating local `~/.alramlah-vendor-sync/config.json`) | No DB table or API write endpoint; `GET /api/admin/vendor-sync/config` (`config/route.ts:32-191`) is read-only. |
| **Toggle Individual Vendor Active (`isActive`)** | **SPLIT / HIDDEN IN STUDIO**: Only editable in `/admin/catalog?tab=suppliers` (`catalog-hub-client.tsx:960-972`). Once toggled off, **disappears completely from Studio**! | `studio/page.tsx:169` queries `.where(eq(schema.suppliers.isActive, true))`. |
| **Toggle `autoUpdatePublishedOnSync`** | **READ-ONLY IN STUDIO** (`vendor-sync-inbox-client.tsx:433-443` badge only); toggle exists only in `/admin/catalog?tab=suppliers` (`catalog-hub-client.tsx:946-958`). **Misleading behavior**: pausing it skips *updates* to existing published rows (`vendor-sync.ts:3513, 4061, 4507`), but **still auto-publishes brand-new packages (`L4110-4165`) and brand-new tickets (`L4564-4646`) live**, contradicting Studio UI copy at `vendor-sync-inbox-client.tsx:1733-1737`! | `vendor-sync.ts:4110-4165, 4564-4646` vs `vendor-sync-inbox-client.tsx:1733-1737`. |
| **Sync Run Logs (`vendor_sync_runs`)** | **TABLE DOES NOT EXIST.** Only generic `audit_logs` rows (`action = "vendor_sync.api_ingested"`) exist, mixed with all other admin actions in `/admin/settings?tab=audit-logs` (`settings/page.tsx:188-235`), with no per-vendor filter, duration, chunk count, or runner error summary. | `web/db/schema/suppliers.ts` has only 4 tables (`suppliers`, `vendor_sync_items`, `hotel_aliases`, `vendor_catalog_rates`). |
| **Breaker-Tripped / Cooldown Alerts** | **ZERO VISIBILITY IN ADMIN UI.** Drop-ratio breaker (`suppressed_drop_ratio`) and 60m cooldowns live exclusively in local `~/.alramlah-vendor-sync/state.json` and per-MCP `cooldown.json` — never posted to PostgreSQL or displayed in `/admin/studio` or `/admin/settings?tab=health`. | `web/components/admin/settings/config-health.ts:308-321, 502-516` checks only `VENDOR_SYNC_TOKEN` env var + `activeVendorAdaptersCount > 0` (also cites wrong path `/api/vendor-sync` at `L514` and stale 3-vendor list at `L505`). |
| **Manual vs Scheduled Sync Visibility** | **ABSENT.** `studio/page.tsx:352-360` displays only `MAX(last_synced_at)` per supplier, without distinguishing manual JSON import (`vendor_sync.manual_import`) vs scheduled drip runner (`vendor_sync.api_ingested` with `actorRole = "vendor_sync_token"`). | `studio/page.tsx:347-382`, `vendor-sync-inbox-client.tsx:447-482`. |

---

## 3. Admin Desk (`/admin/desk`) — Lead-to-Vendor Fulfillment, Seat-Hold & Voucher Audit

### 3.1 Exact Vendor Visibility When an Inquiry Lands (`super_admin` vs `staff`)

Tracing an instant catalog booking from `createInstantCatalogBookingAction` (`web/app/actions/public-booking.ts:396-993`) into `/admin/desk` (`desk/page.tsx`, `application-quick-drawer.tsx`) and the Full Dossier (`/admin/applications/[id]/page.tsx`, `application-dossier.tsx`, `booking-pricing-and-payment-card.tsx`):

| Fulfillment Intelligence Needed by Agent | Quick Drawer (`/admin/desk`) | Full Dossier (`/admin/applications/[id]`) | `staff` Redaction (`T-061`) | Forensic Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **(a) Vendor Name** (`UpSky` / `Jinnah` / `TFC` / `SAER`) | **NOT SHOWN** (`desk/page.tsx:85-123` never loads `supplier`). | **SHOWN (`super_admin` only)**: Header badge `Supplier: {supplier.name}` (`application-dossier.tsx:253-260`) + dropdown in `BookingPricingAndPaymentCard` (`L244-246`). | **PASS**: `supplierId: null, supplier: null` at `applications/[id]/page.tsx:359-360, 472`. | Partial (missing in Desk drawer) |
| **(b) Upstream Vendor IDs** (`UP-*`, `UG-*`, `UPV*`, `fixid`, `vendorExternalRef`, `upstreamSource`) | **NOT SHOWN** | **COMPLETELY MISSING FROM UI (`ADM-04`)!** `applications/[id]/page.tsx:84-96` loads `groupPackage`, `groupDeparture`, `groupTicket` (containing `vendorExternalRef`), yet neither `ApplicationDossier` nor `BookingPricingAndPaymentCard` renders them! Worse: for matrix option `#2..#512` bookings, `public-booking.ts:720` stores only masked SHA-256 `OPT-<8hex>` (`selectedHotelOptionCode` from `buildOptionCode()` at `flight-matrix-engine.ts:463-471`; note `ART-OPT-<8hex>` is only used for curated `multiHotelOptions[].pkgCode` at `vendor-sync.ts:632` and `actions/vendor-sync.ts:1793, 1801`) — the upstream `optionRef` (`UP-116213`, UpSky `(pkgId, hotelId)`, TFC ObjectId) is **never persisted** on `applications`! | `vendorExternalRef` & `upstreamSource` stripped for `staff` at `page.tsx:375, 390, 410, 418-419`. **HOWEVER**, `batchCode` (`L409`) & `ticketCode` (`L416`) are NOT masked for `staff`! | **FAIL (P1 Operational Blocker)** |
| **(c) Net Cost vs Selling Price vs Margin** | Shows retail `agreedTotalPkr`, `amountPaidPkr`, `balanceDuePkr` only. | **SHOWN (`super_admin` only)** in `BookingPricingAndPaymentCard` (`L316-331`): `agreedTotalPkr`, `supplierNetCostPkr`, live `previewMarginPkr`, plus `below-net` warning gated on `allowBelowNetCost` + `super_admin` (`quotes.ts:878-887`). | **PASS**: `supplierNetCostPkr: 0, commissionPkr: 0, internalAdminNotes: null, rateHints: null` (`page.tsx:286, 361-363, 473-476`). | **PASS** |
| **(d) Booking-Time Snapshot vs Current Live Vendor Price (Drift Warning) & Hotel Fidelity** | **NOT SHOWN** | **ZERO PRICE/SEAT DRIFT CHECK (`ADM-04`)** AND **WRONG HOTEL DISPLAY BUG (`ADM-05`)**: `application-dossier.tsx:800-876` displays `groupPackage.makkahHotel` / `madinahHotel` (option `#1`) and lead prices with hardcoded fallbacks (`258299 / 275000 / 295000 / 325000`, `L853-871`), ignoring `selectedHotelOptionCode`! (Compare `voucher-loader.ts:270` which resolves the actual selected option via `resolveGroupBookingItineraryWithSync`.) | N/A | **FAIL (P1 Bug & Blind Spot)** |
| **(e) Backup / Alternate Vendors** (same flight + hotel pair) | **NOT SHOWN** | **ZERO IMPLEMENTATION (`ADM-04`).** Although `flight-matrix-engine.ts:6719-6760` already has `findCanonicalSiblingPackageIds()` to find competing vendor packages on the exact same canonical flight key, `/admin/applications/[id]` never queries or surfaces competing vendors! | Must be `super_admin`-only when built. | **FAIL (P1 Missing Feature)** |

---

### 3.2 Seat-Hold `SELECT ... FOR UPDATE`, Cancellation Release, Inventory Sync Races & Voucher Gating

```mermaid
stateDiagram-v2
  [*] --> pending_quote: Custom Builder / Unpriced Infant
  [*] --> quoted: Instant Catalog Booking (0 seats held yet)
  pending_quote --> quoted: Save positive agreedTotalPkr
  quoted --> revision_requested: Pilgrim requests revision
  revision_requested --> quoted: Re-quote
  quoted --> approved: FOR UPDATE lock books adults+children seats - BLOCKS if closed or expired
  pending_quote --> approved: FOR UPDATE lock books adults+children seats
  approved --> cancelled: FOR UPDATE lock releases seats with preserveClosed=true - super_admin if paid
  approved --> rejected: FOR UPDATE lock releases seats with preserveClosed=true - super_admin if paid
  cancelled --> pending_quote: Reopen (seats remain released)
  rejected --> pending_quote: Reopen (seats remain released)
```

#### Line-by-Line Verification of Transaction & Concurrency Safety (`web/app/actions/quotes.ts`)
1. **Seat Hold on `approved` (`adjustSeatInventoryOnTransitionTx`, `quotes.ts:487-754`)**:
   - Locks `applications` row first (`FOR UPDATE`, `L796` / `L1187`), then locks `group_departures` (`L528`) or `group_tickets` (`L648`) with `FOR UPDATE`.
   - Reserves `seatsCount = adults + children` (`L939-942, L1269-1272`, `infants = 0` seats — matches `CONST-DOM-07` and `public-booking.ts:527` where `children = childrenWithBed + childrenWithoutBed`).
   - Enforces mutual exclusion (`groupDepartureId && groupTicketId` rejected at `L515-522`), parent `groupPackages.isActive === true` (`L560-571`), `departureDate >= todayPkt` (`L573`), `status !== "closed"` (`L581`), and `booked_seats + seatsCount <= total_seats` (`L588`, `L692`).
2. **Cancellation / Rejection Seat Release (`quotes.ts:612-644, 719-751`)**:
   - Releases seats strictly once on `prevStatus === "approved" && (nextStatus === "cancelled" || nextStatus === "rejected")` (`L510-513`).
   - Calls `computeInventorySeatStatus({ ..., preserveClosed: true })` (`L633, L740`), so cancelling an approved booking on a batch that was later closed by sync (`vendor_missing` / `expired`) or admin (`manual_admin`) **never accidentally reopens the closed batch**!
   - Paid cancellations (`ledger.netVerifiedPaidPkr > 0`) are strictly restricted to `super_admin` (`L912-923, L1255-1266`).
3. **What Happens If Synced Departure/Ticket Was Closed or Recreated Between Inquiry (`quoted`) and Approval? (`ADM-06`)**:
   - Suppose a pilgrim submits a booking at 10:00 (`status = "quoted"`, `groupDepartureId = D1`, `0` seats held). At 10:45, `npm run vendor:sync` marks `D1` as `status = "closed", closedReason = "vendor_missing"` (or vendor replaces `vendorExternalRef`, creating a new departure `D2`).
   - At 11:00, the pilgrim pays deposit and admin clicks **Approve**:
     - `adjustSeatInventoryOnTransitionTx` rejects with `BATCH_CLOSED` / `PACKAGE_INACTIVE` / `TICKET_CLOSED` (`quotes.ts:565-587, 670-691`).
     - **DEADLOCK**: There is **NO action or UI** to re-point `groupDepartureId` / `groupPackageId` / `groupTicketId` on a `quoted` or `pending_quote` application!
     - `swapApprovedApplicationInventoryAction` (`quotes.ts:2339-2840`) explicitly requires `appRow.status === "approved"` (`L2396`), has **ZERO UI callers** anywhere in `web/components/`, and when swapping onto a replacement departure/ticket from a different supplier, it **fails to update `applications.supplierId`, `applications.supplierNetCostPkr`, `applications.selectedHotelOptionCode`, or ticket `ksaArrivalDate`/`ksaDepartureDate`** (`L2726-2764`), corrupting `commissionPkr` (`L2738-2739`)!
4. **Payment Ledger Void & Refund Netting (`payment-ledger.ts` + `quotes.ts:1469-2332`)**:
   - **Verified Solid**: `summarizeLedgerEntries()` (`payment-ledger.ts:47-87`) skips voided rows (`voidedAt != null`), nets `Math.max(0, verifiedPaymentsPkr - verifiedRefundsPkr)`, separates `pendingUnverifiedPkr` (staff-recorded payments start unverified: `autoVerify = (role === "super_admin")` at `quotes.ts:1523`).
   - `voidApplicationPaymentAction` (`quotes.ts:1978-2154`, `requireSuperAdmin()`) blocks voiding a payment if existing refunds would cause negative net balance (`REFUNDS_EXCEED_REMAINING_PAYMENTS`, `L2054-2065`), recomputes `paymentStatus`, and **revokes `voucherToken = null`** (`L2085-2101`) if no longer eligible!
   - `recordApplicationRefundAction` (`quotes.ts:2161-2332`, `requireSuperAdmin()`) caps refund at `netVerifiedPaidPkr` (`L2230`), sets `"refund_pending"` / `"refunded"`, and revokes `voucherToken` (`L2264-2281`).
   - `computeDeterministicPaymentStatus` (`payment-ledger.ts:97-130`) closes the `PKR 1` bypass: when `depositRequiredPkr === 0`, partial payment stays `"partially_paid"` (never `"deposit_paid"`), requiring `paid_in_full` to unlock vouchers.
5. **Public `/voucher/[token]` Gating (`web/components/public/voucher-loader.ts:161-395`)**:
   - Validates token regex (`L152, 165`) and constant-time SHA-256 `timingSafeEqual` (`L40-52, 206`) → `404` on mismatch.
   - Enforces `app.status === "approved"` (`L217` → `403`), `grandTotalPkr > 0`, `verifiedLedgerPaid > 0` (re-queried live from `application_payments`, `L227-237`), and `paymentStatus IN ("paid_in_full", "deposit_paid")` (`L245-257` → `403`).
   - **Minor Defense-in-Depth Gaps**: (1) `voucher-loader.ts:245-249` trusts `app.paymentStatus` rather than re-running `computeDeterministicPaymentStatus(grandTotalPkr, app.depositRequiredPkr, verifiedLedgerPaid)` (safe today because all write paths use `quotes.ts`, but less resilient to manual SQL edits); (2) `voucher-loader.ts:351, 357` emit `groupDeparture.batchCode` and `groupTicket.ticketCode` **without `maskPublicVendorCode()`** (`ADM-10`).

---

## 4. Admin Catalog (`/admin/catalog`) — Hotel Canonicalization, Merges & `vendor_catalog_rates`

### 4.1 Trace: Does the Next Vendor Sync Honor Merges & Curated Edits Permanently?

Tracing `mergeHotelsAction` (`web/app/actions/catalog.ts:588-800`), `upsertHotel` (`catalog.ts:328-586`), `findBestCanonicalHotelMatch` (`web/lib/domain/hotel-canonical.ts:547-630`), and `syncCanonicalHotelsAndCatalogRatesTx` (`web/lib/domain/vendor-sync.ts:2225-2595`):

```mermaid
flowchart LR
  MERGE["mergeHotelsAction\n(catalog.ts:588-800)"] --> MIG["Atomic TX:\n1. Repoint group_packages, application_hotel_stays,\nvendor_catalog_rates, hotel_aliases -> target.id\n2. Insert source.normalizedAlias + source.canonicalKey\ninto hotel_aliases (ON CONFLICT DO NOTHING)\n3. Merge galleryUrls, imageUrl, mapsUrl, lat/lng\n4. DELETE source hotel"]
  MIG --> NEXT["Next Vendor Sync:\nsyncCanonicalHotelsAndCatalogRatesTx\n(vendor-sync.ts:2225-2595)"]
  NEXT --> T1["Tier 1: Exact match in hotel_aliases\n(city + normalizedAlias / canonicalKey)\n-> RESOLVES TO target.id PERMANENTLY!"]
  T1 --> VER{"target.isVerified?"}
  VER -->|"true (Verified)"| PROTECT["100% PROTECTED:\nWHERE is_verified = false skips ALL\nupdates (name, distance, stars, maps, photos)"]
  VER -->|"false (Unverified)"| FILL["Gap-Fill ONLY:\nFills NULL fields only (stars, distance,\nlocationNotes, mapsUrl, lat/lng).\nNEVER overwrites non-null values or photos!"]
```

#### Exact Audit Verdict per Scenario
1. **Scenario A — Super Admin merges Hotel A (`source`) into Hotel B (`target`)**:
   - **Alias Permanence**: **PASS.** `mergeHotelsAction` (`catalog.ts:646-682`) repoints all existing aliases of `source` to `target.id` AND inserts both `sourceCanonical.normalizedAlias` and `source.canonicalKey` into `hotel_aliases` (`uq_hotel_aliases_city_normalized` on `(city, normalizedAlias)`). On the next sync, `findBestCanonicalHotelMatch` Tier 1 (`hotel-canonical.ts:557-575`) resolves every future occurrence of Hotel A directly to `target.id` — **duplicate is NOT recreated**.
   - **Two Remaining Gaps (`ADM-12`)**:
     1. `mergeHotelsAction` (`catalog.ts:720-731`) does **NOT** set `isVerified: true` on `target`. If an admin merges two auto-created unverified hotels, `target` remains `isVerified: false` (excluded from public `/hotels/[city]/[slug]` spokes and sitemap until separately edited and saved).
     2. `mergeHotelsAction` migrates `groupPackages.makkahHotelId` / `madinahHotelId` (`L624-633`), but does **NOT** refresh `groupPackages.makkahHotelNameSnapshot` / `madinahHotelNameSnapshot`, leaving the old duplicate spelling on package snapshots until the next sync or manual save.
2. **Scenario B — Super Admin edits a hotel's distance, star rating, photos (`imageUrl` / `galleryUrls`), or Google Maps URL/coords**:
   - **Curated Field Protection**: **PASS.** `upsertHotel` (`catalog.ts:367, 392`) defaults `isVerified` to `true`, and `syncCanonicalHotelsAndCatalogRatesTx` (`vendor-sync.ts:2370, 2588`) strictly gates all metadata enrichment on `AND is_verified = false` — AND even for unverified hotels, it **only fills `NULL` fields** and **never touches `name`, `imageUrl`, or `galleryUrls`**!
   - **Rename Edge Case (`ADM-12`)**: When Super Admin **renames** an existing hotel in `upsertHotel` (`catalog.ts:379-435`), it overwrites `hotels.canonicalKey = resolvedCanonicalKey` (`L384`) and inserts the *new* name into `hotel_aliases` (`L425-435`), **without inserting `before.name` or `before.canonicalKey` into `hotel_aliases`!** For sync-created hotels, the original vendor name usually already exists in `hotel_aliases`; however, for manually seeded hotels (or hotels renamed twice), the next vendor sync sending the previous name can fail Tier 1/Tier 2 and create a duplicate if Jaccard `< 0.85`.
3. **`swapCatalogEntityOrderAction` (`catalog.ts:2652-2765`)**:
   - Strictly `requireSuperAdmin()`, Zod-validated, deterministic tie-breaker (`localeCompare` + `id` when `sortOrder` ties, `L2677-2691`), audit-logged (`L2708-2730`), invalidates `flight-matrix-engine` cache (`L2748-2754`), and revalidates public SEO paths (`L2756-2760`). Clean!

---

### 4.2 Audit of `vendor_catalog_rates` (Dead Data Proof — `ADM-11`)

Full-repository search across `web/app/**`, `web/components/**`, `web/lib/**`, and `web/db/**` proves **`vendor_catalog_rates` is 100% write-only dead data**:

- **Writes (2 sites)**:
  1. `web/lib/domain/vendor-sync.ts:2597-2700`: `syncCanonicalHotelsAndCatalogRatesTx()` upserts `hotel_nightly` (TFC's 24 Haramain hotels + UpSky hotel rates), `umrah_visa` (TFC's 2 Basma Emaar visas), and `transport_route` (TFC's 62 transport/Ziyarat routes) keyed by `(supplierId, rateKind, vendorRef)`.
  2. `web/app/actions/catalog.ts:640-643`: `mergeHotelsAction()` migrates `vendor_catalog_rates.hotelId` on hotel merge.
- **Reads (`SELECT` queries anywhere in `web/`)**: **ZERO (`0`)!**
  - `/admin/catalog` (`catalog/page.tsx:56-118`) never queries `vendorCatalogRates`.
  - `/admin/applications/[id]` (`applications/[id]/page.tsx:108-194`, `lib/domain/quote-hints.ts`) computes custom-builder rate hints solely from manual `hotels.*PriceSar`, `visa_rates`, and `transport_rates`.
  - Public Custom Journey Builder never reads `vendorCatalogRates`.
- **Verdict**: Valuable wholesale intelligence (especially TFC's 24 Haramain hotel nightly rates, 2 visas, and 62 KSA transport/Ziyarat routes) is collected and persisted on every Phase 2 drip cycle, yet completely invisible to both Super Admin quoting worksheets and the Catalog UI.

---

## 5. Comprehensive RBAC, Zod Validation & Wholesale Redaction Matrix (`CONST-SEC-02..04`, `T-061`)

### 5.1 Complete Route Handler & Server Action Audit Table

| Surface / File | Exported Action / Handler | Auth Guard | Zod Validation | Wholesale / Vendor Redaction (`T-061`) | Status / Issue |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `app/api/admin/vendor-sync/route.ts` | `POST` (`L53`) | Bearer `VENDOR_SYNC_TOKEN` (`>=24` chars, `timingSafeEqual`) OR `super_admin` session (`staff` → `403`, unauth rate-limited 15/min) | `alRamlahVendorSyncPayloadV2Schema.safeParse` (`L179`), 3.5MB cap (`L14, L162`), 60 req/min PG limit (`L192`) | Super-admin / token only; `Cache-Control: no-store` | **PASS** |
| `app/api/admin/vendor-sync/config/route.ts` | `GET` (`L32`) | Bearer `VENDOR_SYNC_TOKEN` OR `super_admin` session (`staff` → `403`) | N/A (read-only) | Returns non-manual supplier rules; zero secrets | **PASS** |
| `app/actions/studio-queries.ts` | `loadStudioPackagesPage` (`L1248`), `queryStudioPackagesPageAction` (`L1287`) | `requireAdmin()` | `studioPackagesQuerySchema` | Redacts `net*`, `supplier`, `vendorExternalRef`, `markup*`, masks `batchCode` (`L728`). **Minor**: `multiHotelOptions[].pkgCode` unmasked; SQL regex missing `rhm`/`rahimia` (`L523`). | **PASS (minor P2 regex/pkgCode)** |
| `app/actions/studio-queries.ts` | `loadStudioTicketsPage` (`L1262`), `queryStudioTicketsPageAction` (`L1318`) | `requireAdmin()` | `studioTicketsQuerySchema` | Redacts `net*`, `supplier`, `vendorExternalRef`, `upstreamSource`, masks `ticketCode` (`L1016`). SQL regex missing `rhm`/`rahimia` (`L892`). | **PASS (minor P2 regex)** |
| `app/actions/studio-queries.ts` | `loadStagedVendorSyncItemsPage` (`L1276`), `queryStagedVendorSyncItemsAction` (`L1349`) | `requireSuperAdmin()` | `stagedVendorSyncQuerySchema` | Super-admin only | **PASS** |
| `app/actions/vendor-sync.ts` | `getFlightGroupHotelOptionsAction` (`L587`), `importVendorSyncPayloadAction` (`L698`), `updateSupplierMarkupAndRecalculateAction` (`L832`), `toggleInventoryActiveAction` (`L1354`), `curateAndPublishStagedFlightGroupAction` (`L1561`), `publishStagedGroupTicketsAction` (`L2271`), `dismissVendorSyncItemsAction` (`L2615`) | `requireSuperAdmin()` on all 7 | Zod `safeParse` on all 7 + 3.5MB/rate-limit on import | Super-admin only (`getFlightGroupHotelOptionsAction` is dead code) | **PASS (Auth/Zod)** |
| `app/actions/vendor-sync.ts` | `getAdminFlightOptionsAction` (`L659`) | `requireAdmin()` | `syncItemUuidSchema.safeParse` | `includeWholesale = (role === "super_admin")` nulls all `net*` & `profit*` in `queryAdminFlightHotelOptions` (`flight-matrix-engine.ts:6867-6895`) | **PASS** |
| `app/actions/groups.ts` | `getStudioPackageMultiHotelOptionsAction` (`L278`) | `requireAdmin()` | `uuidIdSchema.safeParse` | Redacts `vendorExternalRef` & `net*` for `staff` (`L312-322`) | **PASS** |
| `app/actions/groups.ts` | `upsertGroupPackage` (`L997`), `upsertGroupPackageWithBatches` (`L1053`), `toggleGroupPackageActive` (`L1189`), `deleteGroupPackage` (`L1292`), `upsertGroupDeparture` (`L1505`), `cloneGroupDepartureBatch` (`L1567`), `deleteGroupDeparture` (`L1759`), `upsertGroupTicket` (`L1846`), `toggleGroupTicketActive` (`L2243`), `deleteGroupTicket` (`L2358`) | `requireSuperAdmin()` on all 10 | Zod `safeParse` on all 10 | Super-admin only + role redaction helpers (`L215-268`) | **PASS** |
| `app/actions/quotes.ts` | `saveDirectBookingPricingAction` (`L763`), `updateApplicationStatus` (`L1160`), `recordApplicationPaymentAction` (`L1469`), `swapApprovedApplicationInventoryAction` (`L2339`), `issueApplicationVoucherTokenAction` (`L2846`), `sendBookingSummaryEmailAction` (`L3012`) | `requireAdmin()` + internal `isSuperAdmin` escalation gates (`allowBelowNetCost`, overpaid repricing, paid cancellations, autoVerify) | Zod `safeParse` on all 6 | `saveDirectBookingPricingAction` omits `supplierId`/`supplierNetCostPkr`/`commissionPkr` from `staff` response (`L1049-1055`) and ignores `staff` wholesale inputs (`L868-876`) | **PASS** |
| `app/actions/quotes.ts` | `verifyApplicationPaymentAction` (`L1735`), `voidApplicationPaymentAction` (`L1978`), `recordApplicationRefundAction` (`L2161`), `exportApplicationsCsvAction` (`L3146`) | `requireSuperAdmin()` on all 4 | Zod `safeParse` on all 4 | Super-admin only; CSV export neutralizes formula injection (`L411-429`) | **PASS** |
| `app/actions/catalog.ts` | `inspectPgErrorCodeForDiagnostics` (`L150`) | **NONE! (`ADM-10`)** | **NONE!** | Exported in a `"use server"` module — callable via HTTP Server Action POST by unauthenticated callers! | **FAIL (Remove export / move to non-action util)** |
| `app/actions/catalog.ts` | All 37 catalog/hotel/rate/supplier/user/settings mutations (`upsertHotel`, `mergeHotelsAction`, `swapCatalogEntityOrderAction`, `upsertSupplier`, `updateAgencySettings`, `createStaffUser`, etc.) | `requireSuperAdmin()` on all 37 | Zod `safeParse` on 33; `saveSettingsManualSocialIntegrationAction` (`L4031`), `selectSettingsSocialAccountCandidateAction` (`L4058`), `refreshSettingsSocialTokenAction` (`L4078`) delegate Zod validation to `social-scheduler.ts` (`L843, L377, L604`) | Super-admin only; zero secrets in `getSystemConfigHealthAction` (`L3217`) | **PASS** |
| `app/actions/command-lookup.ts` | `searchPostPackagesCommandAction` (`L264`), `convertCommandLookupToApplicationAction` (`L576`) | `requireAdmin()` | `searchQuerySchema` / `convertCommandLookupSchema` | Redacts `supplierName`, `supplierPrefix`, `netSharingPkr`, `commissionPkr` (`L424-427, 467-468, 533-536, 559-560`). **LEAK (`ADM-10`)**: Searches & returns raw unmasked `batchCode` (`L289, L421`) and `ticketCode` (`L485, L530`) to `staff`! | **FAIL (P1 Masking Leak)** |
| `app/admin/(dashboard)/desk/page.tsx` & `applications/page.tsx` | SSR Desk & Queue pages | `requireAdminPageSession()` | URL params sanitized | **LEAK (`ADM-10`)**: Passes raw `groupTicket.ticketCode` without `maskPublicVendorCode()` (`desk/page.tsx:265`, `applications/page.tsx:251`). | **FAIL (P1 Masking Leak)** |
| `app/admin/(dashboard)/applications/[id]/page.tsx` | SSR Dossier page | `requireAdminPageSession()` | `uuidParamSchema.safeParse` | Redacts `supplier`, `supplierNetCostPkr`, `commissionPkr`, `internalAdminNotes`, `rateHints`, hotel/transport SAR tariffs, `net*Pkr`, `vendorExternalRef` (`L357-445, 472-476`). **LEAK (`ADM-10`)**: Does NOT mask `groupDeparture.batchCode` (`L409`), `groupTicket.ticketCode` (`L416`), or `multiHotelOptions[].pkgCode` (`L389`) for `staff`! | **FAIL (P1 Masking Leak)** |
| `app/admin/(dashboard)/catalog/page.tsx` | SSR Catalog Hub | `requireAdminPageSession()` | N/A | Zeroes all hotel SAR prices, vehicle SAR rates, sector SAR rates, visa SAR rates, `sarToPkrRate`, omits `transportRates` & `suppliers` for `staff` (`L82, 99-101, 111-165`). | **PASS** |
| `app/admin/(dashboard)/settings/page.tsx` | SSR Settings Hub | `requireSuperAdminPageSession()` (`staff` redirected to `/admin` at `L80`) | N/A | Uses `projectSafeSocialIntegrationDto` (`L134`) — zero decrypted/encrypted OAuth tokens or `pendingCandidates` sent to client. | **PASS** |

---

## 6. Concrete Remediation Roadmap (Prioritized)

### Priority 0 (Fix Before Next Commission Edit or Vendor Sync)
1. **Fix `ADM-01` (Manual Price Override Overwrite)**:
   - In `web/app/actions/groups.ts` (`upsertGroupPackageInTx` L499-574 & `upsertGroupTicket` L1971-2052): whenever `retailPriceChanged === true` and the caller did **not** explicitly change `markupMode`/`markupValue`, set `markupMode: null, markupValue: null, hasCustomMarkup: true` (or add a dedicated `lockRetailPrices: boolean` / decouple `preserveFlatCustomPrices` in `resolveInventoryMarkupRule()` at `web/lib/domain/vendor-sync.ts:737` from `!hasExplicitRule` so `hasCustomMarkup === true` ALWAYS preserves flat retail prices when `markupMode/markupValue` equals the supplier's default).
   - In `web/lib/domain/vendor-sync.ts:3820-3835`: guard hotel FK and snapshot overwrites on curated packages (`if (!targetPkg.isCuratedInStudio)`).
2. **Fix `ADM-02` (`G-01` Dual Blast Sites)**:
   - Add `upstreamSource: varchar("upstream_source", { length: 64 })` to `groupPackages` (`web/db/schema/packages.ts` + Drizzle migration) and populate it during ingest (`vendor-sync.ts`) and curation (`actions/vendor-sync.ts`).
   - Delete duplicate `recalculateSupplierInventoryInCatalogTx` in `web/app/actions/catalog.ts:3300-3703` and route `upsertSupplier()` through one shared `recalculateSupplierInventoryTx()` helper that strictly skips `pkg.upstreamSource?.toLowerCase() === "non_commission"` (matching `flight-matrix-engine.ts:1245`).
3. **Fix `ADM-03` (`E-111` Staged Ticket Re-Staging Loop)**:
   - In `web/lib/domain/vendor-sync.ts:4367`: change `if (!effectiveTicketAutoPublish)` to `if (!effectiveTicketAutoPublish && existingSync?.status !== "published" && !publishedTicket)` (mirroring how curated Umrah packages survive `E-111` once explicitly approved by Super Admin).

### Priority 1 (Fulfillment, Operations & Security Hardening)
4. **Fix `ADM-04` & `ADM-05` (Admin Dossier Fulfillment Workbench)**:
   - Persist `selectedVendorOptionRef` (raw upstream `optionRef`) and `bookedLiveSnapshotJson` (Makkah/Madinah hotel names, room unit retail & net PKR, vendor ref, seats at booking time) on `applications` in `createInstantCatalogBookingAction` (`public-booking.ts:675-733`).
   - Fix `ApplicationDossier` (`application-dossier.tsx:800-876`) to resolve `selectedHotelOptionCode` via `resolveGroupBookingItineraryWithSync()` (eliminating wrong-hotel display and hardcoded fake fallback prices `258299/275000/295000/325000`).
   - Add a `super_admin`-only **Fulfillment & Vendor Intelligence Card** to `/admin/applications/[id]` displaying: (a) Vendor name + `upstreamSource`, (b) Copyable upstream IDs (`vendorExternalRef`, `selectedVendorOptionRef`), (c) Live price & seat drift badge comparing booking-time net/retail vs current live `vendor_sync_items`, and (d) Competing/backup vendors returned by `findCanonicalSiblingPackageIds()` (`flight-matrix-engine.ts:6719`).
5. **Fix `ADM-06` (Pre-Approval Reassignment & Complete Inventory Swap)**:
   - Allow `super_admin` to reassign `groupDepartureId` / `groupPackageId` / `groupTicketId` on `quoted` / `pending_quote` bookings when the originally selected batch closed (`vendor_missing` / `sold_out`), wire `swapApprovedApplicationInventoryAction` into the Dossier UI, and update `supplierId`, `supplierNetCostPkr`, `selectedHotelOptionCode`, and ticket dates atomically inside the swap transaction (`quotes.ts:2726-2764`).
6. **Fix `ADM-07` & `ADM-08` (Recalc Safety & Staged Queue Usability)**:
   - Remove the `UPDATE group_departures` override-clobber SQL from bulk recalc (`actions/vendor-sync.ts:1165-1206`) and preserve manual `childWithoutBedPricePkr` when `netChildWithoutBedPkr === null`.
   - Wire `getFlightGroupHotelOptionsAction` into a Staged Flight Inspection Drawer with competing-vendor comparison and explicit option selection (removing the silent `slice(0, 10)` truncation at `actions/vendor-sync.ts:1625-1627`).
7. **Fix `ADM-09` (Vendor Sync Control Plane & Run Telemetry)**:
   - Add a `vendor_sync_runs` table (`id`, `vendor`, `triggerKind`, `startedAt`, `finishedAt`, `status`, `fetchedPackages`, `pushedChunks`, `breakerTripped`, `cooldownUntil`, `errorSummary`) written by `POST /api/admin/vendor-sync` (or a dedicated run-report endpoint).
   - Expose per-vendor `isActive` + `autoUpdatePublishedOnSync` toggles directly on Studio's Vendor Sync tab (loading all suppliers, not just `isActive = true`), fix `autoUpdatePublishedOnSync === false` to also stage new items (or fix the UI copy), and repair `web/components/admin/settings/config-health.ts:505, 514`.
8. **Fix `ADM-10` (`T-061` Masking & Unauthed Export)**:
   - Remove `"use server"` export `inspectPgErrorCodeForDiagnostics` from `web/app/actions/catalog.ts:150` (move to `web/lib/db-errors.ts`).
   - Apply `maskPublicVendorCode()` for non-`super_admin` in `desk/page.tsx:265`, `applications/page.tsx:251`, `applications/[id]/page.tsx:389,409,416`, `command-lookup.ts:289,421,485,530`, `studio-queries.ts:800`, and publicly in `voucher-loader.ts:351,357`. Add `rhm|rahimia` to `VENDOR_BATCH_PREFIX_RE` and SQL `REGEXP_REPLACE`.

### Priority 2 (Catalog Canonicalization, Dead Data & Consistency)
9. **Fix `ADM-11` & `ADM-12` (Catalog Hotels & `vendor_catalog_rates`)**:
   - In `upsertHotel` (`catalog.ts:425-435`): when renaming an existing hotel (`before && before.canonicalKey !== resolvedCanonicalKey`), also persist `before.name` / `before.canonicalKey` into `hotel_aliases` so future vendor syncs never split the property.
   - In `mergeHotelsAction` (`catalog.ts:720-731`): optionally mark `target` verified (or show a checkbox in the Merge Dialog) and update `group_packages.makkahHotelNameSnapshot` / `madinahHotelNameSnapshot` to `target.name`.
   - Surface `vendor_catalog_rates` in `/admin/catalog` (read-only Wholesale Benchmarks tab for `super_admin`) and optionally feed hotel/visa/transport benchmarks into `calculateApplicationRateHints()` (`web/lib/domain/quote-hints.ts`).
10. **Fix `ADM-14` & `ADM-15` (Config-Driven Commission & Infant Markup)**:
    - Replace hardcoded `upsky_mcp || jinnah_mcp` checks with a `supportsCommissionDeduction` boolean (or `commissionDeductionPkr > 0` check) on `suppliers` / vendor registry.
    - Unify infant retail markup rules across `web/` and all MCP repos, add optional `infantMarkupPkr` (or explicit formula), and align `group_packages.infant_price_pkr` default (`0` = On Request vs `65000`).
