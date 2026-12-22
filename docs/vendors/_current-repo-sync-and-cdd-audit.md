# Current Repo Sync, Admin Hub, MCP Assumptions & CDD/SDD Governance Audit

**Owner**: `repo-auditor` (Phase 1 Code Baseline) + `synthesis-2` (Pass-2 Live Ground-Truth & Quarantine Synthesis)  
**Last Updated**: `2026-12-21 UTC` (`66`-file Vendor Intelligence Atlas reconciled · `npm run cdd:check` `9/9` PASS)  
**Scope**: `c:\dev\al-ramlah-travels` (`web/` + workspace governance) and sibling vendor MCP repos (`C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, plus paused `saer-mcp` and candidate `rahimia-mcp`)  
**Purpose**: Establish an exact, code-verified baseline of how Al Ramlah Travels currently syncs, prices, deduplicates, stages, quarantines, publishes, and governs B2B vendor inventory — cross-referenced against every Pass-1 + Pass-2 live forensic discovery across `upsky.pk`, TFC's 5-portal ecosystem, `jinnahtravel.com` + `fullumrahpackage.com`, and `rahimiagroup.pk` + `rahimiagroup.com`.

---

## Executive Summary & Highest-Severity Findings

Al Ramlah Travels already has a mature, anti-ban-hardened **Two-Phase Drip Vendor Sync** pipeline (`npm run vendor:sync`), a canonical **4-vendor PostgreSQL ingestion engine**, **3-tier canonical Haramain hotel matching**, **server-paginated `/admin/studio` workbench** with `T-061` staff wholesale redaction, and a **9-gate deterministic CDD/SDD governance verifier** (`npm run cdd:check`).

However, forensic code inspection uncovered **14 concrete bugs, fragile assumptions, and architectural blind spots** that directly affect pricing accuracy, inventory completeness, and onboarding a 5th vendor (such as Rahimia):

| Severity | Finding | Where | Impact |
| :--- | :--- | :--- | :--- |
| **P0 Bug** | `group_packages` lacks an `upstream_source` column; editing `commissionDeductionPkr` in Studio blindly subtracts `commissionDelta` from **all** UpSky packages — including UpSky `"non_commission"` packages that already contain true net prices. | `web/db/schema/packages.ts`, `web/app/actions/vendor-sync.ts` (L891–945) | Corrupts DB `group_packages` lead prices for UpSky `non_commission` rows and causes divergence from `flight-matrix-engine.ts` (which correctly skips `non_commission`). |
| **P1 Data Loss** | `compactVendorPackagePayloadForStorage()` drops `orSimilar`, `googleMapsUrl`, `latitude`, and `longitude` from every compacted hotel option tuple `[name, stars, distanceMeters, isShuttle, road]`. | `web/lib/domain/vendor-sync-compact.ts` (L8–14, L154–160) | Secondary hotel options (`#2..#512`) lose vendor-supplied map coordinates and "or similar" flags unless matched to a pre-enriched canonical `hotels` row. |
| **P1 Logic Flaw** | Drop-ratio breaker requires two consecutive runs with the **exact same** `${prevCount}->${currCount}` string. Any 1-item fluctuation resets the confirmation streak to `1/2` forever. | `web/lib/vendor-sync-runner/orchestrator.ts` (`evaluateDropBreaker`) | Legitimate seasonal inventory drops (e.g., `100->30` then `100->29`) can stay permanently stuck without reconciling stale upstream packages. |
| **P1 Pricing Divergence** | Infant retail markup uses **3 incompatible formulas** across `web/` and the MCPs (`max(2500, round(v*0.25))` in `web/`, `max(2500, markupPkr)` in `tfctours-mcp`, flat `2500` in `jinnah-travels-mcp`), while `group_packages.infant_price_pkr` DB default is `65000` vs `0` written for `null` nets (100% of UpSky packages). | `web/lib/domain/vendor-sync.ts`, `web/db/schema/packages.ts`, `tfctours-mcp`, `jinnah-travels-mcp` | Inconsistent infant quotes between MCP previews, Studio recalculations, and storefront checkout. |
| **P1 Cache Split-Brain** | `globalThis.__alRamlahFlightMatrixCache` (`15m` TTL) is only cleared inside the serverless instance that handled `POST /api/admin/vendor-sync`; other warm Vercel instances serve stale matrix options for up to 15 minutes because `revalidateTag()` does not clear `globalThis`. | `web/lib/umrah/flight-matrix-engine.ts`, `web/lib/domain/vendor-sync.ts` | Temporary cross-region/multi-lambda stale prices or seat counts after vendor sync pushes. |
| **P1 Onboarding Blocker** | The 4-vendor union (`upsky`, `saer`, `tfctours`/`tfc`, `jinnah`) is hardcoded across **~12 files** (PG `vendor_adapter` enum, Zod payload schema, runner types, MCP transport, Studio grid, masking regexes, SQL `REGEXP_REPLACE`, and commission guards). | `db/schema/suppliers.ts`, `lib/domain/vendor-sync.ts`, `app/actions/studio-queries.ts`, `lib/vendor-sync-runner/*` | Adding a 5th vendor (e.g., Rahimia) without updating every regex risks leaking vendor names/codes to `staff` and public SEO routes; commission deduction is hard-gated strictly to `upsky_mcp \|\| jinnah_mcp`. |
| **P2 Phantom Fetch** | Runner rotates `"bahrain_one_way"` as one of 6 UpSky regional ticket tabs, but `upsky-mcp` has no Bahrain URL and silently maps it to `"all"` (`groups-by-filter-new.php?groups=all`), double-fetching the full ticket board. | `web/lib/vendor-sync-runner/types.ts`, `C:\dev\upsky-mcp\src\core.ts` (L162) | Unnecessary portal hit during Phase 2 drip cycles. |
| **P2 Silent Truncation** | `fitPackageToChunkBudget()` silently truncates `hotelOptions` via binary search whenever a single flight exceeds the 2.0 MB chunk limit, without emitting a warning or truncation flag. | `web/lib/vendor-sync-runner/delta-ingestor.ts` | High-option flights can silently drop higher-index hotel combinations. |
| **P2 Disconnected Rates** | `vendor_catalog_rates` (`hotel_nightly`, `umrah_visa`, `transport_route`) is synced and upserted in PostgreSQL, but the public Custom Journey Builder still reads manual `hotels` SAR columns, `visa_rates`, and `transport_rates`. | `web/lib/domain/vendor-sync.ts`, `web/db/schema/suppliers.ts` | Synced vendor hotel/visa/transport calculator rates are collected and stored but not wired into live custom quoting. |
| **P2 Governance Drift** | `verify-cdd.mjs` Gate 3 enforces parity for `trigger` and `gsc` MCPs across all 4 harness configs, but **never checks the 4 vendor MCPs**; Gate 7 only enforces `done` scope-vs-spec status parity for `specNum <= 25`; and there is no nested `AGENTS.md` for `web/lib/vendor-sync-runner/` or `web/docs/vendors/`. | `web/scripts/verify-cdd.mjs`, `web/docs/INDEX.md`, `web/AGENTS.md` | Vendor MCP path drift and vendor portal intelligence gaps go undetected by `npm run cdd:check`. |

---

## 1. Admin Hub & Syncing Architecture (`web/`)

### 1.1 End-to-End Data Flow

```mermaid
flowchart TD
  CLI["web/scripts/vendor-sync.ts\n(npm run vendor:sync · Win32 PT42M Task)"] --> ORCH["web/lib/vendor-sync-runner/orchestrator.ts\n(PKT 09:00-23:00 · sync.lock · state.json + .bak)"]
  ORCH --> CFG["GET /api/admin/vendor-sync/config\n(Bearer VENDOR_SYNC_TOKEN >=24 chars)"]
  CFG --> DB_SUP[("PostgreSQL: suppliers\n(isActive, commissionDeductionPkr)")]
  ORCH --> TRANS["mcp-transport.ts\n(HTTP :8788-:8791 -> LocalCore fallback\n+ cooldown.json circuit breaker)"]
  TRANS --> MCPS["External MCPs\nupsky · saer · tfctours · jinnah"]
  ORCH --> DELTA["delta-ingestor.ts\n(SHA-256 canonical hashes\n<=20 pkgs / <=2.0MB / <=250 tickets\n>=2.6s chunk spacing)"]
  DELTA --> API["POST /api/admin/vendor-sync\n(Zod alRamlahVendorSyncPayloadV2Schema\n30 req/min PG rate limit)"]
  API --> TX["ingestVendorSyncPayloadTx()\n(web/lib/domain/vendor-sync.ts)"]
  TX --> DB_CORE[("vendor_sync_items (compact JSONB)\ngroup_packages · group_departures\ngroup_tickets · hotels · hotel_aliases\nvendor_catalog_rates")]
  TX --> REVAL["revalidateInventorySeoPaths()\n+ clear __alRamlahFlightMatrixCache\n(local lambda only)"]
  DB_CORE --> STUDIO["/admin/studio\n(studio-queries.ts · actions/vendor-sync.ts\n50/page · T-061 staff redaction)"]
  DB_CORE --> PUBLIC["Public Storefront & SEO\n(flight-matrix-engine.ts · public-queries.ts\nCross-vendor dedup · ART- masking)"]
```

#### Orchestration, State & Anti-Ban Mechanics (`web/lib/vendor-sync-runner/`)
- **Single Canonical Runner (`CONST-SYNC-01`)**: `web/scripts/vendor-sync.ts` is the sole permitted CLI entrypoint (`status`, `run`, `once`, `enable`, `pause`, `config`, `reset-cooldown`, `install-task`, `uninstall-task`). Enforced by `verify-cdd.mjs` Gate 5.
- **State Directory (`~/.alramlah-vendor-sync/`)**:
  - `config.json`: Paused by default (`enabled: false`), active window `09:00–23:00 Asia/Karachi` (`PKT`).
  - `state.json` + `state.json.bak`: Atomic temp-file rename (`state-store.ts`). Fails fast if corrupted rather than silently wiping SHA-256 hashes or active cooldowns.
  - `saer-deep-cache.json` and `jinnah-packages-cache.json`: Persistent cross-cycle caches so Phase 2 drip runs can accumulate full catalogs without burst scraping.
  - `sync.lock`: Atomic hardlink (`fs.linkSync`) PID mutex with a 2-hour stale TTL.
  - `logs/vendor-sync.jsonl`: Rotating PII/token-redacted structured run log.
- **Scheduler (`scheduler-win32.ts`)**: Installs hidden Windows Scheduled Task `AlRamlah-VendorDripSync` running every 45 minutes with `ExecutionTimeLimit = PT42M`, random `0–8m` startup jitter, and a `38m` soft deadline inside `orchestrator.ts`.
- **Transport (`mcp-transport.ts`)**: Prefers running local MCP HTTP coordinators (`127.0.0.1:8788` UpSky, `:8789` SAER, `:8790` TFC, `:8791` Jinnah with `x-<vendor>-token` header) and falls back to dynamic `import(<mcpDir>/dist/core.js)` `LocalCore`. Reads per-MCP `cooldown.json` and triggers 60-minute cooldowns with **0 automatic retries** on HTTP `429`, `403`, `5xx`, `520–530`, Cloudflare, CAPTCHA, Turnstile, or 2FA challenges.
- **Per-Vendor Two-Phase Drip Cadence (`orchestrator.ts`)**:
  - **UpSky**: Phase 1 makes 2 sequential calls (`packages` with `tab: "both"`, `includeIncompleteStays: false`, `includeCallNow: false`, `includeCalculatorCatalog: true`, `includeHotelRates: false`; then `tickets` with `ticketCategory: "all"`). Phase 2 rotates `upskyTabsPerCycle` (1–2) regional ticket tabs (`umrah`, `ksa_one_way`, `uae_one_way`, `oman_one_way`, `uk_one_way`, `bahrain_one_way`) and fetches `makkah-hotels-rates.php` / `madina-hotels-rates.php` every `upskyHotelRatesTtlHours` (12h).
  - **TFC Tours**: Phase 1 calls `export_alramlah` (`includePackages: true`, `includeTickets: true`, `ticketCategory: "ALL"`, `groupByFlightMatrix: true`). Phase 2 fetches `calculatorCatalog` (hotels, visas, transports) every `tfcCatalogTtlHours` (6h). Phase 1 reconciliation is decoupled from Phase 2 catalog failures (`E-040`).
  - **SAER**: Phase 1 fetches summary (`expandAllRows: false`) and computes `computeSaerPriceFingerprint()` (intentionally excluding `seatsAvailable` so seat-only changes patch `deepCache` in-place with `0` `?flight=` calls). Phase 2 expands up to `saerFlightsPerCycle` (default `12`, hard max `15`) prioritized by `changed_price` > `0_30d` > `31_60d` > `61d_plus` > `stale_refresh` (6h TTL for `<=30d`, 24h for `>30d`). Uses a 2-strike `lowOptionStreak` guard to prevent a `>3`-option deep cache from regressing to a `<=3`-option partial scrape.
  - **Jinnah**: Phase 1 fetches `groups_snapshot` (`GET /groups` + `GET /hotels`). Phase 2 drips `packages_page` (`pageSize: 60`, `jinnahPagesPerCycle` default `5`, hard max `8`) with persistent page cursor. Reconciliation fires only after a full reliable `1..totalPages` sweep without `totalPages` shrinkage, plus a 2-sweep miss grace for package-only groups.
- **Delta Ingestion (`delta-ingestor.ts`)**: Canonical SHA-256 hashes per item (`packages`, `tickets`, `hotels`, `visas`, `transports`) produce `0` HTTP POSTs when unchanged. Changed items are chunked at `<= 20` packages / `<= 2.0 MB` and `<= 250` tickets, spaced by `>= 2,600 ms` (safe under the `30 req/min` PostgreSQL rate limit). Non-final chunks pass `x-skip-revalidate: 1`; the final chunk passes `x-force-revalidate: 1`. Hashes commit incrementally via `onChunkCommitted`.

---

### 1.2 Database Schema Map (`web/db/schema/`)

| Table | File | Primary Sync Keys & Columns | Constraints / Notes |
| :--- | :--- | :--- | :--- |
| **`suppliers`** | `suppliers.ts` | `slug` (unique), `vendorAdapter` (`upsky_mcp \| saer_mcp \| tfc_mcp \| jinnah_mcp \| manual`), `umrahMarkupMode`, `umrahMarkupValue`, `ticketMarkupMode`, `ticketMarkupValue`, `commissionDeductionPkr`, `lastSyncedAt`, `lastSyncSummaryJson`, `isActive` | Seeded idempotently for `upsky`, `saer`, `tfc`, `jinnah`. All `supplier_id` FKs on downstream tables enforce `ON DELETE RESTRICT`. |
| **`vendor_sync_items`** | `suppliers.ts` | Unique `(supplierId, vendorExternalRef)`, `entityType` (`umrah_package \| group_ticket`), `flightGroupKey`, `upstreamSource`, `status` (`staged \| published \| dismissed \| removed_upstream`), `payloadJson` (compacted via `vendor-sync-compact.ts`), `linkedPackageId`, `linkedTicketId`, `lastSeenAt` | Authoritative store for compacted `#1..#512` `hotelOptions` and `portalMeta` (`commissionNormalizedPkr`, `appliedCommissionDeductionPkr`). |
| **`group_packages`** | `packages.ts` | `code` (`ART-UF-...` unique), `slug` (unique), `supplierId`, `vendorExternalRef`, `packageMode` (`with_flight \| land_only`), `isCuratedInStudio`, `hasCustomMarkup`, `isActive`, `sharingPricePkr`, `quintPricePkr`, `quadPricePkr`, `triplePricePkr`, `doublePricePkr`, `childWithoutBedPricePkr`, `infantPricePkr` (DB default `65000`), `netSharingPkr`..`netInfantPkr`, `makkahHotelId`, `madinahHotelId`, `includesVisa`, `includesTransport`, `includesZiyarat` | **Missing `upstream_source` column** (see Bug #1 in §1.6). `hasCustomMarkup` + `isCuratedInStudio` lock retail prices against automatic sync overwrites. |
| **`group_departures`** | `packages.ts` | `packageId`, `batchCode` (`ART-UF-...`), `departureDate`, `returnDate`, `totalSeats`, `bookedSeats`, `vendorReportedSeats`, `isActive`, `closedReason` (`sold_out \| removed_upstream \| manual_closed \| expired`) | Seat deduction happens atomically via `SELECT ... FOR UPDATE` only on `approved`. |
| **`group_tickets`** | `packages.ts` | `code` (`ART-TK-...`), `supplierId`, `vendorExternalRef`, `upstreamSource`, `category` (`umrah \| ksa_one_way \| uae_one_way \| gulf_other \| uk_other`), `originAirportCode`, `destinationAirportCode`, `outboundDate`, `returnDate`, `outboundFlightNumber`, `returnFlightNumber`, `adultPricePkr`, `childPricePkr`, `infantPricePkr`, `netAdultPkr`, `netChildPkr`, `netInfantPkr`, `totalSeats`, `bookedSeats`, `vendorReportedSeats`, `isCuratedInStudio`, `hasCustomMarkup`, `closedReason` | Unlike `group_packages`, `group_tickets` **does** have `upstream_source`. |
| **`hotels`** | `catalog.ts` | `canonicalKey`, `slug`, `city` (`makkah \| madinah`), `name`, `starRating` (nullable), `distanceMeters` (nullable), `isShuttle`, `googleMapsUrl`, `latitude`, `longitude`, `"imageUrl"` (quoted mixed-case), `galleryImages`, `availableRoomTypes` (`double \| triple \| quad`), `isVerified`, `isActive`, wholesale `*PriceSar` columns | Newly auto-created hotels from sync insert with `isVerified: false` (excluded from public `/hotels/[city]/[slug]` spokes and sitemap until verified). |
| **`hotel_aliases`** | `suppliers.ts` | Unique `(city, aliasNormalized)`, `hotelId` FK (`ON DELETE CASCADE`), `rawName`, `supplierId` | Learned alias lookup table updated during canonical hotel resolution and `mergeHotelsAction`. |
| **`vendor_catalog_rates`** | `suppliers.ts` | Unique `(supplierId, rateType, vendorExternalRef)`, `rateType` (`hotel_nightly \| umrah_visa \| transport_route`), `hotelId`, `city`, `currency`, `ratesJson`, `validFrom`, `validUntil`, `isActive` | Populated by `syncCanonicalHotelsAndCatalogRatesTx()`, currently **not** queried by the public Custom Journey Builder. |

---

### 1.3 Pricing, Commission & Markup Math

#### Supplier Defaults (`VENDOR_METADATA_MAP` in `web/lib/domain/vendor-sync.ts`)
| Vendor | Adapter | Default `umrahMarkup` | Default `ticketMarkup` | Default `commissionDeductionPkr` | Expected Upstream `priceBasis` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UpSky** | `upsky_mcp` | `fixed_pkr` `+20,000` | `fixed_pkr` `+4,000` | `22,000` | `"commission_gross"` (Commission tab) or `"net_b2b"` (`non_commission` tab) |
| **SAER** | `saer_mcp` | `fixed_pkr` `+20,000` | `fixed_pkr` `+4,000` | `0` | `"net_b2b"` |
| **TFC Tours** | `tfc_mcp` | `fixed_pkr` `+20,000` | `fixed_pkr` `+4,000` | `0` | `"net_b2b"` (TFC MCP internally deducts `packageTotals.incentive` per room) |
| **Jinnah** | `jinnah_mcp` | `fixed_pkr` **`0`** | `fixed_pkr` `+4,000` | `0` | `"public_retail"` (Jinnah API exposes retail PKR; `0` default markup prevents double-markup) |

#### Step-by-Step Math Formulas
1. **Commission Normalization on Ingest (`ingestVendorSyncPayloadTx`, `web/lib/domain/vendor-sync.ts` L3047–3071)**:
   - Applies **only** when `supplier.vendorAdapter === "upsky_mcp" || supplier.vendorAdapter === "jinnah_mcp"` OR the incoming payload already declares `appliedPortalCommission > 0`.
   - Explicitly **skips** any package where `upstreamSource === "non_commission"`.
   - Computes `delta = configuredCommissionDeductionPkr - appliedPortalCommission`.
   - Subtracts `delta` from adult bed tiers **only** (`sharing`, `quint`, `quad`, `triple`, `double`) — **never** `childWithoutBed` and **never** `infant` — clamped at `>= 0` (and preserving `null` / `0` as unpriced).
   - Stamps `portalMeta.commissionNormalizedPkr = configuredCommissionDeductionPkr` into stored `vendor_sync_items.payload_json`.
2. **Retail Price Calculation (`computeVendorRetailPricePkr`)**:
   - **Zero-Guard (`CONST-DOM-03`)**: If `netPkr == null || netPkr <= 0`, strictly returns `0` (`"On Request"`). Retail markup is **never** added onto a `0` or missing tier.
   - `mode === "percent"`: `Math.round(netPkr * (1 + markupValue / 100))`
   - `mode === "fixed_pkr"`: `Math.round(netPkr + markupValue)`
3. **Infant Retail Price Calculation (`computeVendorInfantRetailPricePkr`)**:
   - If `netInfantPkr == null || netInfantPkr <= 0`, strictly returns `0`.
   - `mode === "percent"`: `netInfantPkr + Math.max(2500, Math.round(netInfantPkr * (markupValue / 100)))`
   - `mode === "fixed_pkr"`: `netInfantPkr + Math.max(2500, Math.round(markupValue * 0.25))`
   - Enforces a minimum `+PKR 2,500` margin floor on non-zero infant nets.
4. **Dynamic Read-Time Commission Propagation (`computeMatrixOptionCommissionDeltaPkr` in `web/lib/umrah/flight-matrix-engine.ts` L1220–1250)**:
   - At read time for compacted `#1..#512` matrix options, computes `liveCommissionPkr - storedCommissionNormalizedPkr` (skipping `non_commission`) so editing a supplier's `commissionDeductionPkr` in `/admin/studio` immediately updates all hotel options without requiring a re-sync.
   - **Important**: For `hasCustomMarkup === true` or `isCuratedInStudio === true`, sync preserves admin-curated retail prices rather than overwriting them.

---

### 1.4 Cross-Vendor Deduplication, Masking & Canonical Hotels

1. **`ART-` Neutral Code & Vendor Scrubbing**:
   - Neutral codes generated deterministically via SHA-256: `ART-UF-<8hex>` (packages & batches), `ART-TK-<8hex>` (tickets), `ART-OPT-<8hex>` (matrix hotel options).
   - `maskPublicVendorCode()` (`web/lib/domain/vendor-sync.ts`) strips `^(?:sar|upk|tfc|jnh|saer|upsky|jinnah)-` prefixes; `CANONICAL_VENDOR_NAME_SCRUB_RE` strips vendor brand names from public labels; `studio-queries.ts` runs PostgreSQL `REGEXP_REPLACE` to mask batch codes for `staff` sessions.
2. **TFC-UpSky Resold Inventory Staging (`E-111`, `vendor-sync.ts` L3090–3118, L3404, L4343)**:
   - When `payload.vendor === "tfctours"` and `upstreamSource === "upsky"` AND an active `upsky_mcp` supplier row exists in PostgreSQL, non-curated packages and tickets are forced into `vendor_sync_items.status = "staged"` (blocked from auto-publish) so direct UpSky inventory is never duplicated by TFC's resold copy.
3. **Public Cross-Vendor Canonical Flight Deduplication (`E-016`, `flight-matrix-engine.ts` `deduplicateCanonicalBoardFlights`)**:
   - Groups `with_flight` packages by canonical key: `gatewayCode:departureDate:returnDate:normOutboundFlight:normReturnFlight:durationDays`.
   - Primary winner selection: non-sold-out > lowest lead retail PKR > curated in Studio > lowest `sortOrder`.
   - Seat aggregation: takes **`Math.max(seats)`** across overlapping vendors (never sums shared airline allotments!).
   - Hotel-option merging: unions compacted options across duplicate flights keyed by `makkahCanonicalKey|madinahCanonicalKey|makkahNights|madinahNights`, keeping the cheapest non-sold-out option per hotel pair and allowing cheapest-active-supplier failover if one vendor closes.
4. **Public Cross-Vendor Ticket Deduplication (`public-queries.ts` `deduplicatePublicGroupTickets`)**:
   - Groups by `origin:dest:outboundDate:returnDate|ow:normOutboundFlight:normReturnFlight|ow`, takes `Math.max` available seats, and prefers open > lowest adult PKR > featured.
5. **3-Tier Canonical Haramain Hotel Resolution (`web/lib/domain/hotel-canonical.ts` + `syncCanonicalHotelsAndCatalogRatesTx`)**:
   - Normalizes names via Arabic/Urdu transliteration map (e.g., `madina -> madinah`, `makka -> makkah`, `movenpick`, `pullman`, `eylaf -> elaf`) and strips generic hospitality stopwords (`hotel`, `tower`, `towers`, `suites`, `al`, `by`, etc.).
   - **Tier 1**: Exact match in `hotel_aliases` on `(city, aliasNormalized)`.
   - **Tier 2**: Exact match in `hotels` on `(city, canonicalKey)`.
   - **Tier 3**: Token Jaccard similarity `>= 0.85` **with strict numeric-token parity** (so `"Emaar Grand 1"` never merges into `"Emaar Grand 2"`).
   - Auto-inserted hotels start with `isVerified: false`; subsequent syncs enrich missing metadata **only** when `isVerified === false`, protecting manually curated canonical hotel profiles.

---

### 1.5 Reconciliation, Drop-Ratio Breaker & Studio Operations

- **Healthy-Scan Reconciliation**: `reconciliation` payload blocks (`seenPackageRefs`, `seenTicketRefs`) are attached **only** when a vendor's scan completes cleanly with `> 0` records (and for Jinnah, only after a complete `1..totalPages` sweep without `totalPages` shrinkage, plus 2-sweep miss grace for package-only groups). Missing upstream items mark `vendor_sync_items.status = "removed_upstream"` and close uncurated departures/tickets with `closedReason = "removed_upstream"`.
- **Drop-Ratio Breaker (`orchestrator.ts`)**: If `prevCount >= 10` and `currCount < prevCount * 0.5`, reconciliation is suppressed (`suppressed_drop_ratio`) until a second consecutive scan confirms the exact `${prevCount}->${currCount}` drop signature (or the operator passes `--force-reconcile`).
- **Admin Studio Workbench (`/admin/studio`)**:
  - Backed by server-paginated queries (`web/app/actions/studio-queries.ts`, 50 rows/page, `slimMultiHotelOptions` stripping bulk uncurated JSONB from initial SSR props).
  - 3 tabs (`Packages`, `Group Tickets`, `Vendor Sync Inbox` + `Staged Review Queue`), 4-vendor Inbox grid (`xl:grid-cols-4`), `UET` corridor support, and `getAdminFlightOptionsAction` for inspecting hidden/inactive flights.
  - **RBAC & `T-061` Redaction**: `super_admin` owns all mutations, markup/commission rules, `loadStagedVendorSyncItemsPage`, and wholesale net display. `staff` gets read-only access with all `net*Pkr`, `commissionPkr`, `markupValue`, `supplierName`, `upstreamSource`, and raw vendor batch prefixes stripped/masked.

---

### 1.6 Catalog of Fragile Assumptions, Bugs & Schema Mismatches (`web/`)

1. **[P0 Bug] `group_packages` lacks `upstream_source` -> Commission Edit Corrupts UpSky `non_commission` Rows**
   - `web/db/schema/packages.ts` defines `upstreamSource` on `group_tickets` (and `vendor_sync_items`), but **not** on `group_packages`.
   - In `web/app/actions/vendor-sync.ts` (L891–945), `updateSupplierMarkupAndRecalculateAction` loops over every `group_packages` row belonging to the supplier and subtracts `commissionDelta` from `netSharingPkr..netDoublePkr` without checking whether the package came from UpSky's `non_commission` tab.
   - Meanwhile `ingestVendorSyncPayloadTx()` (`vendor-sync.ts` L3047) and `flight-matrix-engine.ts` (`computeMatrixOptionCommissionDeltaPkr`) explicitly skip `upstreamSource === "non_commission"`. Result: Studio lead prices and DB nets diverge from matrix-hydrated options after any commission tweak.
2. **[P1 Data Loss] Compact Hotel Tuples Strip `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`**
   - `web/lib/domain/vendor-sync-compact.ts` (L8–14, L154–160) compacts each hotel option's Makkah/Madinah hotel into a 5-tuple `[name, stars, distanceMeters, isShuttle, road]`, discarding `orSimilar`, `googleMapsUrl`, `latitude`, and `longitude` received from MCP payloads.
3. **[P1 Logic Flaw] Exact-Match Drop-Ratio Breaker Signature Causes Permanent Stale Locks**
   - `evaluateDropBreaker` in `orchestrator.ts` keys confirmation on exact string equality `${prevCount}->${currCount}`. During seasonal wind-down (e.g., `100->32` then `100->31` then `100->30`), the streak resets to `1/2` on every cycle and never triggers reconciliation. Should track consecutive cycles below the `50%` threshold (e.g., `currCount < prevCount * 0.5`), not exact count equality.
4. **[P1 Pricing Divergence] Three Incompatible Infant Markup Rules & `65000` DB Default**
   - `group_packages.infant_price_pkr` defaults to `65000` in SQL, `ingestVendorSyncPayloadTx` writes `0` when `netInfant` is `null` (true for 100% of UpSky packages), while `updateSupplierMarkupAndRecalculateAction` preserves prior `infantPricePkr` when `netInfantPkr` is `null`.
   - Infant markup formulas diverge across repos: `web/` uses `max(2500, round(v*0.25))`, `tfctours-mcp` uses `max(2500, markupPkr)`, and `jinnah-travels-mcp` uses flat `+2500`.
5. **[P1 Cache Split-Brain] Process-Local `globalThis.__alRamlahFlightMatrixCache` (`15m` TTL)**
   - Clearing `globalThis.__alRamlahFlightMatrixCache` in `POST /api/admin/vendor-sync` only clears the single Vercel lambda serving that POST; sibling warm lambdas retain stale matrix snapshots up to `900s`.
6. **[P1 Onboarding Blocker] Hardcoded 4-Vendor Union Across ~12 Files**
   - Adding a 5th vendor (`rahimia`) touches: `vendorAdapterEnum` (`db/schema/suppliers.ts` + migration), `alRamlahVendorSyncPayloadV2Schema` (`lib/validations/vendor-sync.ts`), `RUNNER_VENDOR_KEYS` & config types (`lib/vendor-sync-runner/types.ts`), `mcp-transport.ts`, `orchestrator.ts`, `VENDOR_METADATA_MAP`, `CANONICAL_VENDOR_NAME_SCRUB_RE`, `VENDOR_PREFIX_SLUG_OR_CODE_RE`, `maskPublicVendorCode` (`lib/domain/vendor-sync.ts`), SQL `REGEXP_REPLACE` (`app/actions/studio-queries.ts`), Studio Inbox `xl:grid-cols-4` (`vendor-sync-inbox-client.tsx`), and `db/seed.ts`.
7. **[P1 Commission Lock] `commissionDeductionPkr` Hard-Gated to `upsky_mcp` & `jinnah_mcp`**
   - `vendor-sync.ts` (L3047), `actions/vendor-sync.ts` (L868), `flight-matrix-engine.ts` (L1223), and `vendor-sync-inbox-client.tsx` (L392) hardcode `upsky_mcp || jinnah_mcp` for commission deduction support. TFC, SAER, or any new commission-gross vendor (such as Rahimia, if applicable) cannot use Studio commission deduction without code edits.
8. **[P2 Phantom Fetch] UpSky `bahrain_one_way` Category Does Not Exist Upstream**
   - `web/lib/vendor-sync-runner/types.ts` lists `bahrain_one_way` in UpSky's Phase 2 tab rotation, but `upsky-mcp/src/site/selectors.ts` has no Bahrain URL; `upsky-mcp/src/core.ts` L162 falls back to fetching `groups=all` again and regex-filtering `/bahrain|bah/`.
9. **[P2 Silent Truncation] `fitPackageToChunkBudget()` Drops Tail `hotelOptions` Without Warning**
   - `delta-ingestor.ts` silently slices `hotelOptions` via binary search if a flight exceeds 2.0 MB JSON, with no telemetry warning or `truncated` flag in `vendor_sync_items`.
10. **[P2 Disconnected Table] `vendor_catalog_rates` Unused by Custom Journey Builder**
    - Synced `hotel_nightly`, `umrah_visa`, and `transport_route` rows in `vendor_catalog_rates` are never read by the live Custom Builder or quoting hints (`hotels` SAR columns / `visa_rates` / `transport_rates` remain disconnected).
11. **[P2 Schema/Matching Gap] Multi-Hotel Concatenation & Missing `quint`/`sharing` in `hotels.availableRoomTypes`**
    - TFC's `summarizeCityHotelStay` concatenates split city stays as `"Hotel A (5N) + Hotel B (5N)"`, which cannot match a single canonical hotel via `hotel-canonical.ts`.
    - `hotels.availableRoomTypes` only types `("double" | "triple" | "quad")[]`, whereas `group_packages` supports `sharing` and `quint`.

---

## 2. Existing MCP Repos Audit (`upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`)

> Note: `saer-mcp` was outside the explicit Phase 1 MCP list, though its runner integration (`?flight=` deep expansion + `computeSaerPriceFingerprint`) was audited in Section 1. Below is the detailed forensic audit of the three requested MCP repos.

### 2.1 `C:\dev\upsky-mcp` (HTML Portal Scraper — Session Cookie Auth)

- **Endpoints & Selectors (`src/site/selectors.ts`, `packages.ts`, `tickets.ts`, `hotels.ts`)**:
  - **Umrah Packages**: `package2/index.php` — parses `.api-flight-card`, `data-comtype` (`commission` vs `non_commission`), `data-minprice`, `data-seats`, `data-base-price`, `data-transport`, `data-makkah-hotel`, `data-madina-hotel`, inline JS `openPoster(...)` and `selectPackageWithMarkup(...)` calls.
  - **Group Tickets**: `groups-by-filter-new.php?groups=<tab>` (`all`, `umrah`, `ksa`, `uae`, `oman`, `uk` — **no `bahrain` URL!**) — parses `div.groups-container`, `tr.single-group`, `.booknow` vs `.callnow`, `data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`, `data-ava_seats`.
  - **Hotel Rates**: `makkah-hotels-rates.php` and `madina-hotels-rates.php`.
- **Hardcoded Defaults & Pricing (`src/domain/pricing.ts`, `src/formatters/alramlah-studio.ts`)**:
  - Default `commissionPerPersonPkr` inside `upsky-mcp` is `0`; relies entirely on the runner injecting `commissionDeductionPkr` (live DB `22000`).
  - `alramlah-studio.ts` (L1119–1120) **hardcodes** `childWithoutBed: null` and `infant: null` on every exported Umrah package.
  - `commission` tab packages emit `priceBasis: "commission_gross"` (`upstreamSource: "commission"`); `non_commission` tab emits `priceBasis: "net_b2b"` (`upstreamSource: "non_commission"`).
- **Inclusion Flags & Filters**:
  - `includesVisa`: **Hardcoded `true`** on all packages.
  - `includesTransport`: Derived from `Boolean(data-transport?.trim())`.
  - `includesZiyarat`: Regex `/ziy?arat/i` scanned against hotel names + transport string.
  - **Silent drops**: `includeIncompleteStays: false` drops packages missing either Makkah or Madinah hotel; `includeCallNow: false` drops `.callnow` tickets; **non-PKR tickets (`row.currency !== "PKR"`) are unconditionally dropped**.

### 2.2 `C:\dev\tfctours-mcp` (Authenticated JSON API + Calculator Endpoints)

- **Endpoints & Auth (`src/site/selectors.ts`, `api.ts`, `packages.ts`, `tickets.ts`, `calculators.ts`)**:
  - Authenticated REST/JSON endpoints for Umrah packages, own group tickets (`fetchRawOwnGroupTickets` -> `totalSeatsAfterPartial ?? totalSeats`), resold/aggregator group tickets (including UpSky-sourced groups), and calculator catalogs (hotels, umrah visas, transports).
  - `export_alramlah` (`src/core.ts` L470–558) defaults `includeTickets: false` (runner explicitly passes `true`), `groupByFlightMatrix: true`, and filters `isPublicUmrahPackage` + active calculator hotels (`h.isActive`) & transports (`status === "active"`).
- **Hardcoded Defaults & Pricing (`src/domain/pricing.ts`, `src/formatters/alramlah-studio.ts`)**:
  - Deducts `packageTotals.incentive` internally to produce B2B net per room tier, falling back to `rooms.*` prices when `packageTotals` is absent — **ignores** Studio's `commissionDeductionPkr`.
  - Infant markup helper uses `max(2500, markupPkr)` (diverges from `web/`'s `max(2500, round(v*0.25))`).
  - **1200m Shuttle Heuristic (`pricing.ts` L277)**: Hardcodes `isShuttle = true` whenever `distanceMeters >= 1200` (even if the hotel is listed as walking distance!).
- **Inclusion Flags & Filters**:
  - `includesVisa`: Derived/defaulted from package metadata.
  - `includesTransport`: Derived solely from `Boolean(pkg.transportRoute?.trim())`.
  - `includesZiyarat`: Regex `/ziy?arat/i` on `packageName + transportRoute`.
  - `upstreamSource`: Tags UpSky-sourced resold packages/tickets as `"upsky"` so `web/` can auto-stage them (`E-111`).
  - `groupPackagesByFlightMatrix`: Aggregates flight-level inclusion flags using `.every()` (contrast with Jinnah's `.some()`).
  - Multi-hotel stays in one city are concatenated as `"Hotel A (5N) + Hotel B (5N)"` (`summarizeCityHotelStay`), breaking single-hotel canonical matching.

### 2.3 `C:\dev\jinnah-travels-mcp` (Public Unauthenticated `GET`-Only JSON API)

- **Endpoints & Pacing (`src/site/api.ts`, `groups.ts`, `packages.ts`, `hotels.ts`, `schemas.ts`)**:
  - Strict `GET`-only public REST API (`GET /groups` up to `pageSize: 100`, `GET /packages` up to `pageSize: 60`, `GET /hotels`). No login/cookies.
- **Hardcoded Defaults & Pricing (`src/domain/pricing.ts`, `src/formatters/alramlah-studio.ts`, `src/core.ts`)**:
  - Emits `priceBasis: "public_retail"` (assumes Jinnah API returns customer-facing retail PKR, not wholesale B2B net).
  - Infant markup helper uses flat `+2500` PKR.
  - `tickets: []` **hardcoded empty** (assumes Jinnah exposes zero standalone group tickets).
  - `soldOut: false` **hardcoded** on packages; package code extraction assumes regex `UP-\d+`.
  - `calculatorCatalog.hotels`: Filters out hotels with `packageCount <= 0` and **drops `latitude`, `longitude`, and `images`** during export — even though `JinnahHotelSchema` already parses them!
- **Inclusion Flags & Assumptions**:
  - `includesVisa`: **Hardcoded `true`**.
  - `includesTransport`: **Hardcoded `true`**.
  - `isDirect`: **Hardcoded `true`** (never verified against flight legs).
  - `mealIncluded`: Inferred solely from `!isLowCostCarrier(iata)` (never read from API).
  - `groupPackagesByFlightMatrix`: Aggregates flags using `.some()` (opposite of TFC's `.every()`).

---

### 2.4 Live Verification Checklist (Flagged for Phase 2 Against Live Vendor Discoveries)

Every assumption below **must** be cross-checked against the 4 live vendor analyst dossiers in Phase 2 (`_cross-vendor-comparison.md`):

| Vendor | Assumption Currently Hardcoded in Repo / MCP | Live Question to Verify |
| :--- | :--- | :--- |
| **UpSky** | Commission deduction is fixed `PKR 22,000` on `commission` tab (`non_commission` = `0`). | Is UpSky B2B commission actually a flat `PKR 22,000` across all airlines/durations/tiers, or does it vary per package/sector/room tier? |
| **UpSky** | `childWithoutBed: null` & `infant: null` on all Umrah packages. | Does the live UpSky portal (`package2/index.php` or `openPoster()` / booking modal) actually expose CWB and Infant package prices that `upsky-mcp` fails to parse? |
| **UpSky** | `includesVisa: true`, `includesTransport` via `data-transport`, `includesZiyarat` via regex. | Are there visa-excluded, land-only, or transport-excluded UpSky packages or explicit inclusion badges missed by the scraper? |
| **UpSky** | Non-PKR tickets dropped; no `bahrain` tab URL exists. | Are there live USD/SAR tickets or new regional ticket tabs (e.g., Bahrain, Qatar, Kuwait) on `groups-by-filter-new.php`? |
| **UpSky** | Hotel rates live at `makkah-hotels-rates.php` & `madina-hotels-rates.php`. | Are those endpoints still active, and what currency/occupancy/date-range structure do they actually return? |
| **TFC Tours** | `packageTotals.incentive` accurately represents B2B agency commission/net delta. | Does live TFC portal pricing confirm `packageTotals.incentive` is per-person commission across all room types, or are there separate visa/ticket/markup fees? |
| **TFC Tours** | `distanceMeters >= 1200` implies `isShuttle = true`. | Does the live TFC API expose an explicit shuttle boolean/tag that makes the `1200m` heuristic wrong for walking hotels or `<1200m` shuttle hotels? |
| **TFC Tours** | UpSky-sourced inventory is reliably identified as `upstreamSource === "upsky"`. | Does TFC resell additional aggregators (e.g., SAER, Jinnah, Rahimia) or change the UpSky supplier tag in live payloads? |
| **TFC Tours** | `includesTransport` from `transportRoute` non-empty; `includesZiyarat` via regex. | Does the live TFC API return explicit inclusion arrays/booleans (visa, transport, ziyarat, meals, insurance)? |
| **TFC Tours** | `totalSeatsAfterPartial ?? totalSeats` reflects true live seats. | Are there hold/pending seat counts or separate own-group vs third-party seat fields? |
| **Jinnah** | API prices are `public_retail` (not B2B net), and there is no B2B login/commission tier. | Does Jinnah Travels have a B2B agent portal/commission rate, or are `/packages` prices genuinely retail with negotiable/percentage agent commission? |
| **Jinnah** | `tickets: []` (zero standalone group tickets), `soldOut: false`, `isDirect: true`, `includesVisa: true`, `includesTransport: true`. | Does live Jinnah expose standalone group tickets, connecting flights, land-only/visa-excluded packages, or real seat/sold-out status? |
| **Jinnah** | `pageSize` max `60` (`/packages`) and `100` (`/groups`); code regex `UP-\d+`; `latitude`/`longitude`/`images` exist on `/hotels`. | Are pagination caps, package codes, and hotel geo/image URLs accurate and stable on live Jinnah? |
| **Rahimia** *(New 5th)* | Currently completely absent from DB enum, Zod schema, runner, MCP configs, Studio grid, commission logic, and vendor-name masking regexes. | What auth model, endpoints/HTML structure, pricing basis (B2B net vs commission-gross vs retail), entities (packages, tickets, hotels, visas, transport), rate limits, and overlap with UpSky/TFC/Jinnah/SAER does Rahimia have? |

---

## 3. Context System & CDD/SDD Governance Audit

### 3.1 Current Governance Topology & How It Works

Al Ramlah Travels implements a **Context-Driven, Design-Driven & Spec-Driven (CDD + SDD)** architecture with progressive disclosure and deterministic CI verification:

1. **Progressive `AGENTS.md` + Paired `CLAUDE.md` Hierarchy (9 Pairs)**:
   - Workspace root: `AGENTS.md` (loaded globally)
   - App & Content git roots: `web/AGENTS.md`, `content/AGENTS.md`
   - 6 nested domain rulebooks inside `web/`: `app/(public)/AGENTS.md`, `app/admin/AGENTS.md`, `components/AGENTS.md`, `db/AGENTS.md`, `lib/social/AGENTS.md`, `trigger/AGENTS.md`.
   - Every `AGENTS.md` is strictly budgeted at `< 24,000` bytes (`< 120,000` bytes combined) so agent context stays lean and modular.
2. **Constitutional & Design Ground Truth**:
   - `web/docs/CONSTITUTION.md`: `29` non-negotiable invariants (`CONST-DOM-01..09`, `CONST-SEC-01..08`, `CONST-OMNI-01..04`, `CONST-SEO-01..06`, `CONST-UI-01..05`, `CONST-SYNC-01..03`) anchored to `OD-01`–`OD-15` in `web/docs/audit/OWNER_DECISIONS.md`.
   - `DESIGN.md` & `PRODUCT.md` (mirrored at root and `web/`): Locked Haramain luxury light tokens and surface modes (`Persuade`, `Operate`, `Read`).
3. **Traceability & Lifecycle Docs**:
   - `web/docs/INDEX.md`: Evergreen Capability Atlas mapping **9 Core Capabilities** to code paths, nested `AGENTS.md`, specs (`0001`–`0061`), `OD-*`, runbooks (`RB-01`–`RB-13`), and verification suites.
   - `web/docs/scope/scope.md`: Living scope ledger (`86` tracked items: `#1`–`#85` `done`, `#86` `planned`).
   - `web/docs/specs/_TEMPLATE.md`: Standard contract for `0026+` specs requiring EARS `AC-N`, `Owned Paths`, `Value Sourcing`, security/redaction checks, and traceability matrices.
4. **All 9 Deterministic Gates in `web/scripts/verify-cdd.mjs` (`npm run cdd:check`)**:
   - **Gate 1 — Rules Budget & Link Integrity**: Verifies `AGENTS.md` + paired `CLAUDE.md` in root, `web/`, `content/`, and all discovered subdirs; enforces `< 24 KB`/file & `< 120 KB` total; checks every relative markdown link resolves on disk.
   - **Gate 2 — Skills Registry & Frontmatter**: Verifies `.agents/skills.json` mounts `web/.agents/skills` (+ `content/.agents/skills`) and every skill dir contains exact-case `SKILL.md` with YAML `name:` and `description:`.
   - **Gate 3 — Multi-Harness MCP Parity**: Validates `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, and `.agents/plugins/al-ramlah-workspace/{plugin.json,mcp_config.json}` for zero machine-specific user-home paths (`<USER_HOME>\...`, `nvm4w`), identical `trigger` command/args, and strict read-only `gsc` MCP parity (`uv run`, `services/mcp-gsc`, `GSC_ALLOW_WRITE="false"`, `GSC_ALLOW_DESTRUCTIVE="false"`, `~/.config/claude-seo/`).
   - **Gate 4 — Design CDD Integrity**: Enforces exact-case `DESIGN.md` (YAML frontmatter + 8 canonical Stitch headings) and `PRODUCT.md` (`<!-- impeccable:product-schema 1 -->`) at both root and `web/`.
   - **Gate 5 — SDD Artifacts & Single-Sync-Runner Gate**: Verifies `CONSTITUTION.md`, `INDEX.md`, `_TEMPLATE.md`, `test-preferences.json`, all relative markdown links in `web/docs/INDEX.md`, existence of `web/scripts/vendor-sync.ts`, and blocks legacy/ad-hoc vendor sync scripts in `scripts/` and `web/scripts/` (`CONST-SYNC-01`).
   - **Gate 6 — Scope Table vs. Heading Status Parity**: Enforces `1:1` status match between `scope.md` `## At a glance` rows and `### N.` headings.
   - **Gate 7 — Spec Lifecycle & `0026+` Contract Gate**: Validates spec statuses across `0001+`, checks `done` scope features aren't linked to unfinished specs (`<= 0025`), and requires `AC-1`, `Owned Paths`, and `Value Sourcing` in every `0026+` spec.
   - **Gate 8 — Content OS Governance, Calendar & Receipts**: Validates `content/docs/*`, `content/voice/*`, markdown links, `CALENDAR.md` ↔ `posts/NNNN-slug/receipt.json` parity, `BRIEF.md` (`AC-1` + `Value Sourcing`), unique active `ctaKeyword`, and all 5 social platforms.
   - **Gate 9 — Drizzle Migration & Snapshot Parity**: Validates `web/drizzle/meta/_journal.json` v7 sequential `idx`, monotonic `when`, matching `.sql` and `_snapshot.json` files, UUID `prevId` chains, and zero orphan/unindexed migrations.

---

### 3.2 Strengths vs. Governance Drift & Vendor Intelligence Gaps

#### Key Strengths
- **Machine-checked link & schema integrity**: Relative links in every `AGENTS.md` and `web/docs/INDEX.md`, Drizzle snapshot chains, and `CONST-SYNC-01` anti-sprawl rules are deterministically enforced in CI via `npm run cdd:check`.
- **Clear separation of concerns**: `CONSTITUTION.md` holds timeless invariants, `INDEX.md` maps capabilities to code/tests, `scope.md` tracks vertical slices, and nested `AGENTS.md` files keep domain rules close to code.
- **Zero-secret discipline across MCP configs**: Gate 3 reliably prevents personal user-home paths (`<USER_HOME>\...`) and write-enabled GSC configs from entering Git.

#### Observed Drift & Blind Spots
1. **Vendor Intelligence Knowledge Layer (Resolved by `web/docs/vendors/` — `66` Files Wired into CDD)**: Prior to this audit, vendor portal quirks (endpoints, selectors, commission semantics, resale overlaps, rate limits, hotel formats, upstream corruptions) lived only inside external sibling MCP repos or scattered across 5,000 lines of `vendor-sync.ts` and historical specs (`0044`–`0048`). `web/docs/vendors/INDEX.md` (`66` files) is now linked directly from `web/docs/INDEX.md`, root `AGENTS.md`, and `web/AGENTS.md` (`9/9` `npm run cdd:check` gates passing).
2. **Missing Nested Context for Vendor Sync**: Every other core subsystem (`app/(public)`, `app/admin`, `components`, `db`, `lib/social`, `trigger`) has a dedicated nested `AGENTS.md`, but **`web/lib/vendor-sync-runner/` and `web/lib/domain/vendor-sync.ts` do not**.
3. **Gate 3 Blind to Vendor MCPs**: All 4 live MCP configs (`.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config.json`) register `upsky`, `saer`, `tfctours`, and `jinnah`, yet `verify-cdd.mjs` Gate 3 only validates `trigger` and `gsc`. Adding `rahimia` to only 1 config would silently pass `npm run cdd:check`.
4. **Gate 7 Scope-vs-Spec Parity Gap on `0026+` Specs**: In `verify-cdd.mjs` (L996–1003), the `doneSpecsInScope.has(file)` unfinished-status check lives inside `if (specNum <= 25)` instead of applying to all specs. A `done` feature on `0026+` linked to a `Proposed` spec currently passes Gate 7.
5. **Minor Documentation Drift**:
   - `web/docs/INDEX.md` (L135), root `AGENTS.md` (L70), and `web/AGENTS.md` (L64) still list `Specs (0001–0060)` even though `Spec 0061` is `done` in `scope.md` and referenced in the bottom sync footers.
   - `web/docs/CONSTITUTION.md` header (`v1.3.0`) stops citing specs at `0053`, and `CONST-SYNC-01..03` hardcode the 4-vendor list (`upsky`, `saer`, `tfc`, `jinnah`).
   - `web/docs/specs/_TEMPLATE.md` (L70) still references `escapeHtml() for Gotenberg` even though `OD-12` retired Gotenberg.
   - `web/app/(public)/AGENTS.md` stops its spec list at `0052` (missing `0053`–`0061`) and `web/components/AGENTS.md` stops at `0032` (missing `0053`–`0061`).

---

### 3.3 Integration Status & Next-Slice CDD Hardening Blueprint for `web/docs/vendors/`

`web/docs/vendors/` (`66` files) is now wired into Al Ramlah's live CDD/SDD system with minimal byte overhead and **`9/9` passing `npm run cdd:check` gates**:

1. **Completed Wiring (`web/docs/INDEX.md`, `AGENTS.md` & `web/AGENTS.md`)**:
   - **Capability 4 & Complete Governance Directory in `web/docs/INDEX.md`**: Links [`docs/vendors/INDEX.md`](INDEX.md), [`_current-repo-sync-and-cdd-audit.md`](_current-repo-sync-and-cdd-audit.md), and [`_cross-vendor-comparison.md`](_cross-vendor-comparison.md) (bringing the root synthesis files under `verify-cdd.mjs` Gate 5 link validation).
   - **Root `AGENTS.md` & `web/AGENTS.md`**: Concise pointers under *Specs, Design & Governance Artifacts* (`9 AGENTS.md` well inside Gate 1's `< 24 KB` / `< 120 KB` rules budget).
2. **Next Implementation-Slice Context Additions**:
   - Add single-line pointers to `web/docs/vendors/INDEX.md` in `web/app/admin/AGENTS.md` and `web/db/AGENTS.md`, plus create a dedicated nested `web/lib/vendor-sync-runner/AGENTS.md` (+ paired `CLAUDE.md`) encoding runner invariants, per-vendor drip rules, drop-breaker behavior, and Pass-2 quarantine guards (`G-01`–`G-15`).
3. **Recommended Follow-Up Hardening in `web/scripts/verify-cdd.mjs`** *(deferred to an approved future implementation spec)*:
   - **Gate 3**: Extend MCP parity checks to cover all registered vendor MCPs (`upsky`, `saer`, `tfctours`, `jinnah`, plus future `rahimia`) across all 4 live MCP configs.
   - **Gate 5**: Recursively verify relative markdown links inside `web/docs/vendors/INDEX.md` (across all `66` vendor files, mirroring `web/docs/INDEX.md` and `content/docs/INDEX.md`) and enforce a deterministic secret/token/cookie/PNR hygiene scan on `web/docs/vendors/**/*.md`.
   - **Gate 7**: Move the `doneSpecsInScope` status check outside `if (specNum <= 25)` so `0026+` specs cannot remain `Proposed`/`In Progress` once marked `done` in `scope.md`.
   - **Constitutional Amendment**: When Rahimia (`rahimia_mcp`) is ratified, update `CONST-SYNC-01..03` from a closed 4-vendor list to an extensible registry model (`suppliers.vendor_adapter` + `web/docs/vendors/INDEX.md`).

---

## 4. Pass-2 Consolidated Live Ground-Truth Gap & Quarantine Ledger (`G-01`–`G-15`)

Following two-pass exhaustive live forensic audits across all 4 ecosystems ([UpSky `15` files](upsky/08-clone-blueprint-and-sync-mapping.md), [TFC Tours `17` files](tfctours/08-clone-blueprint-and-sync-mapping.md), [Jinnah Travels + `fullumrahpackage.com` `15` files](jinnah/08-clone-blueprint-and-sync-mapping.md), and [Rahimia Group `.pk` + `.com` `16` files](rahimia/08-clone-blueprint-and-sync-mapping.md)), every Phase 1 code assumption AND every Pass-2 edge case, upstream bug, and quarantine rule is consolidated below. Full cross-vendor matrices and the ecosystem supply-chain graph live in [`_cross-vendor-comparison.md`](_cross-vendor-comparison.md).

| # | Severity | System / Repo | Assumption, Code Path or Pass-2 Vector | Live Ground-Truth Verdict (Pass 1 + Pass 2 Verified) | Required Remediation & Quarantine Rule |
| :-: | :---: | :--- | :--- | :--- | :--- |
| **G-01** | **P0** | `web/` (`db/schema/packages.ts`, `actions/vendor-sync.ts`) | `group_packages` lacks `upstream_source`; Studio commission edit subtracts `commissionDeductionPkr` from all UpSky rows. | **BUG PROVEN (CRITICAL)**: Live UpSky has **49 `comtype=0` Air Sial Net** cards (`+7,000–14,102` total UpSky margin across sampled packages) vs **74 `comtype=1` Saudia Gross** cards (`+40,000–67,612.5` total UpSky margin). Subtracting `22,000` from `comtype=0` pushes Air Sial packages **PKR 22,000 below actual wholesale invoice cost**! | Add `upstream_source` column to `group_packages` and gate commission recalculation strictly to `upstream_source = "commission"`. |
| **G-02** | **P0** | `tfctours-mcp` (`packages.ts`, `alramlah-studio.ts`) | `includesVisa = Boolean(raw.visa)` & `includesTransport = Boolean(transportRoute?.trim())`. | **BUG PROVEN (MASSIVE CORRUPTION)**: **305/604 (50.5%)** TFC packages (`ecrm`) send `visa: null` & `transports: []`, and **262/299** `upsky` packages have `transports: []` with `visa.withTransport: true` — wrongly marking **305 packages `includesVisa: false`** and **567/604 (93.9%) `includesTransport: false`**! | Set `includesVisa: true` for TFC `with_flight` Umrah packages and `includesTransport: Boolean(transportRoute \|\| raw.visa?.withTransport \|\| packageSource === "ecrm")`. |
| **G-03** | **P0** | `upsky-mcp` (`alramlah-studio.ts`) | `includesTransport = Boolean(data-transport?.trim())`. | **BUG PROVEN (`90.2%` CATALOG FALSE NEGATIVE)**: Pass-2 proved **`111 of 123` (`90.2%`)** UpSky cards (`41/49` `comtype=0` Air Sial + `70/74` `comtype=1` Saudia) leave `data-transport=""`, **YET `9/9` diverse `confirm-package-old.php` samples (`15d`/`21d`/`28d`, `comtype=0` & `1`) prove `visa_type="transport"`, `visa_route="JED-MAK-MED-MAK-JED"`, `535–550 SAR` — shared KSA bus transport IS bundled inside the Shirkah visa on 100% of packages!** (`12` non-empty cards merely attach descriptive `roe=280` `Coaster`/`GMC Yukon XL` rows.) | Default `includesTransport: true` on `package2` Umrah cards whenever the card caption or Shirkah visa bundles transport (`visa_type === "transport"`). |
| **G-04** | **P1** | `web/` (`vendor-sync.ts` `E-111`) | TFC auto-staging checks ONLY `upstreamSource === "upsky"`. | **SUPPLY-CHAIN DISCOVERY**: Live TFC has **`0` native public Umrah packages** (`604` = `299 upsky` + **`305 ecrm` = 1:1 Rahimia Group `rahimiagroup.pk` XPO GUIDs!**) and **357 non-UpSky tickets** (`287 mct`, `40 al-haider`, `30 amaar-shoaib`). Furthermore, Pass-2 `/admin-portal/` decompilation proved TFC layers server-side `/api/umrahpackages/{supplier-margin,package-margin}` (`+25k` floor on UpSky Air Sial!) and `/api/pricing-rules` onto resold feeds. | Extend `E-111` auto-staging to `upstreamSource === "ecrm"` whenever `rahimia_mcp` is active so direct Rahimia + UpSky feeds always beat TFC's marked-up resale copies while retaining TFC as hot failover. |
| **G-05** | **P1** | `upsky-mcp` & `web/` (`packages.ts`, `alramlah-studio.ts`) | `upsky-mcp` hardcodes `infant: null`, `childWithoutBed: null`; `web/` SQL defaults `infant_price_pkr = 65000`; 3 diverging infant markup rules. | **REFUTED / UNDERQUOTE**: Verified across **`9/9` diverse `confirm-package-old.php` samples**: `infant_price = inf_selling_pkr (37,000) + s_infant_pkr (35,000) = PKR 72,000` (`selling_no_bed = 0`). SQL default `65,000` underquotes UpSky by **PKR 7,000/infant**. | Surface UpSky infant package net (`72,000` or live `infant_visa + ticket_infant`), stop falling back to `65000` on `null` nets, and unify all MCP infant markup helpers onto `web/`'s canonical formula. |
| **G-06** | **P1** | `jinnah-travels-mcp` (`core.ts`, `api.ts`, `schemas.ts`) | Interactive MCP tools query `/api/v1/groups`; `/filters`, `?code=`, `?rows=false`, and `alternatives[]` are omitted. | **100% MATHEMATICAL ROOT CAUSE SOLVED**: Upstream `fullumrahpackage.com` (`0 PKR` delta to Jinnah) has **`205` active `UG-*` groups (`3,443` packages, `7,631` seats)** sharing **exactly `105` distinct `PackageTitle` strings**. Jinnah's `/groups` deduplicates via **`DISTINCT ON (group_title) ORDER BY group_title, seats_available ASC, group_code ASC`** (`59/59 = 100.00%` collision match), hiding **`100` active groups (`48.78%`)**, **`1,645` packages (`47.78%`)**, and **`4,377` live seats (`57.36%`!)** — including `55` cheaper groups (`PKR 225,099` `UG-101982`/`83`/`85`)! *(Note: `web/` Phase 2 runner already sweeps `/api/v1/packages`!)* | Route interactive `jinnah-travels-mcp` searches (`packagesSearch`, `full_filtered`) to `/api/v1/packages` (`pageSize=60`); allowlist `/api/v1/filters`, batch `?code=`, `?rows=false`, and keep `alternatives[]` in `JinnahPackageSchema`. |
| **G-07** | **P1** | `tfctours-mcp` (`packages.ts`, `tickets.ts`, `pricing.ts`, `alramlah-studio.ts`) | `parseMealBoolean` ignores `"Meal Included"`; `ecrm` distance only checked on `location.distance`; `getMargin` checks `"percentage"`; `>= 1200m` shuttle heuristic. | **4 BUGS PROVEN**: (1) `299/299 upsky` legs send `"Meal Included"` -> `null`; (2) `305/305 ecrm` hotels put distance in `h.name` (`location.distance: ""`); (3) live TFC frontend checks `type === "percent"`, NOT `"percentage"`; (4) `Kiswah Tower` is a shuttle hotel at `1000m`, while `Anwar Al Rayan` (`1200m`) is walking. | Fix meal regex, parse distance from `h.name`, match `/^percent/i`, and check `/shuttle/i` name regex before any distance threshold. |
| **G-08** | **P1** | `web/` (`vendor-sync-runner/`, `vendor-sync.ts`, `suppliers.ts`, `studio-queries.ts`) | 4-vendor hardcode across ~12 files; commission deduction hard-gated to `upsky_mcp \|\| jinnah_mcp`; exact-string drop-ratio breaker; process-local 15m matrix cache; compact hotel tuples drop `orSimilar`/`geo`. | **CONFIRMED**: Blocks clean onboarding of **Rahimia Group (`rahimia_mcp`)** — a 4–5 GET JSON feed (`305` pkgs across `108` groups, `0` live tickets, `*999` + `11` `*998` prices, `GetTotalDiscount = 0`, 10-yr sweep `0` txns). Also note `saer_mcp` (`saer.pk`, paused) is completely distinct from `rahimia_mcp` (`rahimiagroup.pk`). | Add `rahimia_mcp` + `RHM`/`rahimia` scrubbing regexes, start Rahimia strictly at `commissionDeductionPkr = 0`, switch drop-breaker to 2 consecutive `<50%` runs, preserve `orSimilar` in compact tuples, and replace `globalThis` matrix cache with tag-invalidated cache. |
| **G-09** | **P2** | `upsky-mcp` & `web/` (`vendor-sync-runner/types.ts`, `upsky-mcp/core.ts`) | Runner rotates `bahrain_one_way`; polls `makkah/madina-hotels-rates.php` every 12h; ignores whole-room multiples, `" n"` suffixes & `package2` `46/46 KG` baggage. | **CONFIRMED IN PASS 2**: `Bahrain One Way` is a commented broken `href="?top_filters="` (`0` rows across all `10` non-Umrah query combos); hotel rate GET & `POST (subtn=Submit)` return `0` seasonal rows; `double=2x`/`triple=3x` whole-room multiples enforced; `comtype=1` hotels carry trailing `" n"`; and **`package2` Saudia baggage is `46/46 KG` on `73/74` cards** (`23/46 KG` on `UPV725` & standalone SV tickets; `20/30 KG` on Airblue tickets). | Remove `bahrain_one_way` rotation, reduce empty hotel-rate polling, strip `\s+n$` during ingestion, and surface `2x`/`3x` room-multiple & per-leg OB/IB baggage allowances accurately. |
| **G-10** | **P2** | `web/` (`vendor_catalog_rates` + `verify-cdd.mjs`) | `vendor_catalog_rates` unused by Custom Builder; `verify-cdd.mjs` Gate 3 skips vendor MCP parity & Gate 7 skips `0026+` done-status parity. | **CONFIRMED**: TFC's 24 Haramain SAR/PKR calculator hotels, 2 Basma Emaar Umrah visas, and 62 transport/Ziyarat routes sync into `vendor_catalog_rates` unused (while Rahimia's `.pk` CRM calculator has `0` tariffs vs indicative SAR cards on `rahimiagroup.com`). | Wire `vendor_catalog_rates` into Admin quote hints / Custom Builder, add `web/lib/vendor-sync-runner/AGENTS.md`, and extend `verify-cdd.mjs` Gates 3, 5, and 7. |
| **G-11** | **P1** *(Pass-2 New)* | `upsky-mcp` & `web/` (`tickets.ts`, `packages.ts`, `vendor-sync.ts`) | Assumes V2 `ajax-groups-new.php` returns only future flights, 2-leg hotel stays, non-empty `data-airline`, and working `db_type` tabs. | **4 LIVE TRAPS UNCOVERED**: (1) V2 `ajax-groups-new.php` lacks `dep_date >= CURDATE()`, leaking **3-day-expired past flight `fixid=3769` (`18 Dec 2026`, `PA 470/471`, `PKR 175,000`)** excluded by V1 (`46` vs `47`); (2) in-page `"Umrah"` tab (`db_type=UMRAH GROUP`) is broken and returns **`0` rows** (must use `db_type=Umrah` or `groups=all`); (3) **`9/9` sampled packages across `15d`/`21d`/`28d` are 3-leg `MAK → MAD → MAK` split stays** (`4+6+5`, `6+8+6`, `8+12+7`), and `confirm-package-old.php` visibly omits the Madinah card; (4) `UPV813` leaves `data-airline=""` on `SV 735/738` (and `data-api="2"` feeds `tn_type`/`fam_type`/`amaar` fail with `{"error":"Invalid token."}`). | **Quarantine `departureDate < todayPKT`** in `upsky-mcp` & `ingestVendorSyncPayloadTx`; never call `db_type=UMRAH GROUP`; sum 3-leg `MAK (leg1 + leg3)` nights while preserving `MAD (leg2)`; and infer carrier IATA from flight number prefix when `data-airline` is empty. |
| **G-12** | **P1** *(Pass-2 New)* | `tfctours-mcp` (`packages.ts`, `tickets.ts`) | Any lookup calling `GET /api/umrahpackages/:id` on `ecrm_*`/`upsky_*` IDs, or using unauthenticated `GET /api/sector/public/groups?stream=true`. | **2 LIVE TRAPS PROVEN**: (1) `GET /api/umrahpackages/:id` throws **HTTP `500 CastError` (`umrahPackagemodel`) on `604/604` live packages (`ecrm_*` & `upsky_*`)** AND permanently records `statusCode: 500, outcome: "failure"` in TFC's MongoDB `/api/activity-logs` (`822` logs observed)! (2) Unauthenticated `public/groups?stream=true` **silently omits all `47` `upsky` tickets (`357` vs `404`)** and skips the `+PKR 1,000` `/sector/getMargin` B2B surcharge! Also `2` `upsky` ticket rows have `arv_date < dept_date`. | **Never call `/api/umrahpackages/:id` unless `/^[0-9a-f]{24}$/i.test(id)`** (resolve `ecrm_*`/`upsky_*` from cached `/api/umrahpackages/`); always sync tickets from authenticated `getUnifiedGroups` + `/sector/getMargin`; and quarantine rows with `returnDate < departureDate`. |
| **G-13** | **P1** *(Pass-2 New)* | `jinnah-travels-mcp` (`groups.ts`, `packages.ts`) & Upstream `FUP` | Pagination loops checking `items.length === 0` on `/api/v1/groups`; expanding hidden `UG-*` groups; `Zad Al Bait` null distance; standalone ticket sourcing. | **4 PASS-2 DISCOVERIES**: (1) **`GET /api/v1/groups` clamps `page > totalPages` to `totalPages`** (`page=3` returns `page: 2` with `7` items — **infinite-loop trap** if not checking `data.page >= data.totalPages`!); (2) **`GET /api/v1/packages?group=UG-101982&pageSize=60` returns all `16` packages of a hidden group in 1 GET** (whereas `/groups?group=UG-101982` returns `0`); (3) FUP's typo `"850 MERTER IBRAHIM KHALIL ROAD"` nulls `makkah-zad-al-bait` `distanceMeters` (and FUP `/api/hotels` holds `23` folders / `311` photos incl. `9` real photos for `Land Premium`); (4) upstream `fullumrahpackage.com` exposes **`205 / 205` live-priced standalone flight-only tickets** (`GET /api/tickets`: `PKR 137k–193k` adult, `132k–177k` child, `28.5k` infant across `7,623` seats) unexposed on `jinnahtravel.com`. | Terminate all Jinnah pagination strictly on `data.page >= data.totalPages`; use `/api/v1/packages?group=UG-*` (or `alternatives[]`) to expand hidden groups; enrich `Zad Al Bait` (`850m`) & `Land Premium` photos via canonical `hotels`; and note FUP `/api/tickets` (`205` rows) as an optional future ticket-only feed. |
| **G-14** | **P1** *(Pass-2 New)* | Future `rahimia-mcp` & `web/` (`vendor-sync.ts`) | Naive ingestion of Rahimia's 305-row feed without date-span quarantine, PKT timezone formatting, or zero-tier handling. | **LIVE CORRUPT ROW & DATA DICTIONARY PROOFS**: (1) **Live row `UP-101570` (`UG-101106`, `PKG#998 02FEB LHE JED (SV)`) declares `Nights: 20` (`12M+8Md`) departing `2027-02-02` with `ArrivalDate: 2027-03-22` (`48 calendar days` — vendor month typo!)**; (2) `1,525/1,525` `/Date(ms)/` timestamps are midnight PKT `UTC+5` (UTC formatting shifts every flight **`-1 day`**); (3) `UP-101365` (`UG-101035`, `VOCO + NUSK`, `14N 8M+6Md`) has `Sharing: 0`, `Quad: 349,999`, `Triple: 379,999`, `Double: 439,999`; (4) `12/12` active `HotelOid`s match master `Vouchers.aspx` & `KSAReports.aspx` GUIDs (`GetHotelPictures` = `[]` on `12/12`, lat/lng = `0`/`null` on `305/305`). | **Quarantine `Math.abs(diffCalendarDays(depIso, retIso) - row.Nights) > 2`** (auto-staging `UP-101570` with `portalMeta.warnings`); format `/Date(ms)/` in `Asia/Karachi`; map `<= 0` prices to `null`; seed all `12/12` `HotelOid` GUIDs in `hotel_aliases`; and authenticate via masked `LoginVerify.aspx` (never relying on unauth `/api/UmrGroupView` or `/api/TikGroupView`). |
| **G-15** | **P2** *(Pass-2 New)* | `web/` (`hotel-canonical.ts`, `vendor-sync.ts`) | Trusts upstream catalog rows, coordinates, and currency units without QA-artifact or mixed-currency scrubbing. | **UPSTREAM QA JUNK PROVEN**: UpSky's 20 master hotels & calculator include `"ABC HOTEL"`, `"Makkah hotel testing"`, `"xyz"`, `"Madinah hotel testing"`, `"13,Testing Visa Type"` (`100k/150k`), and `trate.php` mixes **SAR (`350–600`)** with **PKR (`25,000/40,000`)** in the same currency-less JSON field; TFC's IATI airport cache has LHE `latitude: 5`; Rahimia's `125` master airlines include `81` blank `""` rows & `ddlIATA` `"ABC"`. | Add deterministic hygiene guards in `syncCanonicalHotelsAndCatalogRatesTx` rejecting QA placeholder names (`/^(?:abc\|xyz)\b\|\btesting\b/i`), out-of-bounds KSA/PK lat/lng coordinates, and currency-ambiguous transport rate rows. |

