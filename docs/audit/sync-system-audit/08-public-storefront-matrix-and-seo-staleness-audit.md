# Audit Report 08: Public Storefront, Flight Matrix Engine, Caching/ISR & SEO Staleness Audit

**Auditor**: `audit-public-inquiry` (Read-Only Codebase & Runtime Contract Audit)  
**Scope**: `web/app/(public)/**`, `web/components/public/**`, `web/components/seo/**`, `web/lib/umrah/**`, `web/lib/seo/**`, `web/app/api/public/**`, `web/app/sitemap.ts`, `web/db/schema/packages.ts`, `web/lib/domain/vendor-sync*.ts`  
**Ground Truth Reference**: `web/docs/vendors/_cross-vendor-comparison.md`, `web/docs/CONSTITUTION.md` (`CONST-SEO-01..06`, `CONST-DOM-01..09`)  

---

## 1. Executive Verdict & Severity Scorecard

The public storefront is powered by a sophisticated single-flight-grouped Umrah matrix engine (`web/lib/umrah/flight-matrix-engine.ts`, 6,899 lines) and a deduplicated group-ticket pipeline (`web/lib/seo/public-queries.ts`). While the core architecture achieves strong URL consolidation (`package-redirects.ts`) and avoids exposing wholesale `net*Pkr` figures on `/umrah-packages` and `/group-tickets`, **this line-by-line audit uncovered 6 `P0` defects and 10 `P1` defects** across multi-lambda staleness, cross-vendor deduplication truthfulness, whole-room booking enforcement, compact-storage metadata loss, and wholesale SAR leakage on `/custom-umrah` / `/`.

| ID | Severity | Subsystem | Headline Finding | Exact Evidence |
| :--- | :---: | :--- | :--- | :--- |
| **PUB-01** | **P0** | Caching & ISR | **Multi-Lambda `globalThis` Split-Brain + ISR Amplification (up to 75 min stale pricing/seats)**: `clearGlobalFlightMatrixCache()` only clears the single Vercel lambda that handled the sync push; other warm lambdas serve stale 15-min `globalThis` caches into 30–60 min ISR re-renders. | `flight-matrix-engine.ts:374, 423-437, 4360-4407, 4801-4867`; `revalidate-public.ts:88-99, 130, 150-219`; `umrah-packages/page.tsx:31`; `umrah-packages/[slug]/page.tsx:59` |
| **PUB-02** | **P0** | Matrix Dedup | **Cross-Vendor `giftedInclusions` & `mealIncluded` Bleed**: Merging sibling vendor packages on the same flight unions `giftedInclusions` and ORs `mealIncluded` across all siblings—advertising Jinnah's 4 Free Ziyarats & Meals onto UpSky/Rahimia combos that include 0 Ziyarats. | `flight-matrix-engine.ts:3629-3632, 3676, 3680, 6475-6478, 6514, 6518`; `umrah-flight-board.tsx:2492-2506`; `umrah-packages/[slug]/page.tsx:345, 486-495` |
| **PUB-03** | **P0** | Matrix & Tickets | **Phantom Seat Count Inflation via `Math.max` Across Merged Vendors**: Both Umrah flight cards and Group Tickets take `Math.max(seatsRemaining)` across merged vendors, displaying e.g. `40 seats left` when the selected cheapest vendor/option only has `2 seats`, causing checkout rejections. | `flight-matrix-engine.ts:3551-3553, 6364-6366`; `public-queries.ts:1774-1776`; `umrah-option-booking-drawer.tsx:560`; `group-ticket-booking-modal.tsx:273` |
| **PUB-04** | **P0** | Matrix Dedup | **Room-Tier Shadowing + Zero Direct-Beats-Reseller Tie-Breaker**: Deduplicating a hotel pair picks ONE winning vendor solely by `Math.min(sharing, quad, triple, double)` (ignoring `quint` and per-tier winners), permanently dropping a sibling vendor with a PKR 40k cheaper Double/Triple room—and ties break by random UUID rather than Direct > Reseller. | `flight-matrix-engine.ts:958-1003, 3532-3548, 6345-6361, 6747-6756`; `public-queries.ts:1758-1771` |
| **PUB-05** | **P0** | Public Security (`CONST-SEO-03`) | **Wholesale Visa SAR Columns Leaked in RSC Props on `/` and `/custom-umrah`**: `sanitizeHomePlannerCatalog()` explicitly forwards `priceSar`, `withoutMasarPriceSar`, and `withMasar{10,15,21,28}DaysSar` directly into Client Component props (`CustomJourneyBuilder`). | `trust-home-overview.tsx:117-131`; `custom-umrah/page.tsx:58-63` |
| **PUB-06** | **P0** | Truthfulness | **Compact Storage Drops `orSimilar` Boolean + Missing Madinah `orSimilar` UI Badge**: `CompactHotelTuple` is a 5-tuple `[name, stars, dist, isShuttle, road]` that strips `orSimilar` (dropping Jinnah's `16/16` explicit `orSimilar: true` flags); mobile & desktop board + booking drawer only pass `orSimilar` to Makkah hotel cells, never Madinah. | `vendor-sync-compact.ts:8-14, 154-160, 215-223`; `flight-matrix-engine.ts:2561-2578`; `umrah-flight-board.tsx:397, 1461-1476, 6414`; `umrah-option-booking-drawer.tsx:1145-1155` |
| **PUB-07** | **P1** | Domain Truthfulness | **UpSky 3-Leg `MAK -> MAD -> MAK` Split Stays Completely Invisible**: All public DTOs, compact tuples, JSON-LD (`numberOfItems: 2`), and UI boards model only 2 legs `(makkahNights, madinahNights)`, hiding mid-trip hotel check-out/re-check-in on UpSky 15d/21d/28d packages. | `flight-matrix-engine.ts:90-131`; `vendor-sync-compact.ts:16-30`; `json-ld.ts:519-544`; `voucher-itinerary.ts:679-685` |
| **PUB-08** | **P1** | Booking Rules | **Whole-Room Multiple Rules (`double=2x`, `triple=3x`, `quad=4x`) Not Enforced**: Public UI and Server Actions only verify `bedCount >= minBeds`, allowing 3 adults in Double or 5 adults in Quad—which UpSky (`2x`/`3x`) and TFC (exact multiples) reject. | `umrah-option-booking-drawer.tsx:345-352`; `umrah-package-detail-showcase.tsx:413-416`; `public-booking.ts:530-539`; `applications.ts:2025-2026`; `vendor-sync.ts:455-478` |
| **PUB-09** | **P1** | Truthfulness | **Asymmetric OB/IB Baggage Default Trap**: `group_departures.baggage_allowance` defaults in schema to `"23-KG Outbound / 46-KG Return"`, which can falsely advertise `23/46 KG` on AirSial (`20/20 KG`), Fly Jinnah (`20/30 KG`), PIA (`30/30 KG`), or UpSky SV (`46/46 KG`) when sync omits or falls back to default. | `db/schema/packages.ts:241-243`; `flight-matrix-engine.ts:2330-2333, 3387-3390`; `application-dossier.tsx:786-789` |
| **PUB-10** | **P1** | Pricing Truth | **Infant Default `65,000` Under-Quotes UpSky (`72,000` net) & Jinnah (`75k–78k`)**: Schema default `infant_price_pkr = 65000` leaks into `fallbackInfantPkr` when `netInfant` is absent/zero. | `db/schema/packages.ts:119-121`; `flight-matrix-engine.ts:2122, 2984` |
| **PUB-11** | **P1** | Matrix Scale | **Silent 7.5s Enrich Budget & Hard Option Truncation (`250` / `800` / `2000`)**: Under load, `SYNC_ENRICH_BUDGET_MS = 7_500` causes remaining packages to silently collapse to 1 lead option for 30s; legacy SQL projection caps at `250`, board caps at `800` per flight. | `flight-matrix-engine.ts:378-379, 2687, 3731-3750, 4801-4867`; `vendor-sync-compact.ts:58` |
| **PUB-12** | **P1** | SEO / Cache | **Revalidation & Sitemap Gaps**: National duration spokes (`/umrah-packages/7-days`..`21-days`) missing from `INVENTORY_REVALIDATED_HUBS` & IndexNow; API routes (`s-maxage=300` / `60`) bypass `revalidatePath`; `sitemap.ts` `umrahUpdatedAt` ignores synced vendor packages. | `revalidate-public.ts:36-53, 165-167, 198-216`; `api/public/umrah-flights/route.ts:224`; `options/route.ts:130`; `sitemap.ts:143-146` |
| **PUB-13** | **P1** | Truthfulness | **Corrupted `includesVisa`/`includesTransport` (`G-02`/`G-03`) & Hardcoded `mealIncluded: true` Fallback**: Public badges mirror raw DB flags without sync sanity overrides; package detail page fallback hardcodes `mealIncluded: true`. | `flight-matrix-engine.ts:2342-2344, 3399-3401, 3649`; `umrah-packages/[slug]/page.tsx:345, 486-495` |
| **PUB-14** | **P2** | Brand Masking | **`maskPublicVendorCode` Incomplete Regex**: Strips `sar-`, `upk-`, `tfc-`, `jnh-`, `saer-`, `upsky-`, `jinnah-` but misses `rhm-`, `rahimia-`, `fup-`, `up-`, `ug-`, `upv-` if upstream codes leak into batch/ticket codes. | `display-formatters.ts:175`; `vendor-sync.ts:390-391` |
| **PUB-15** | **P2** | SEO Redirects | **Stale Matrix Dependency & Curated Deactivation 404**: `resolveEvergreenSpokeWithMatrixCheck` queries the 15-min stale `globalThis` matrix; deactivated non-ephemeral (`supplierId === null`) packages return hard `404` instead of redirecting to gateway hub. | `package-redirects.ts:310-415` |
| **PUB-16** | **P2** | Truthfulness | **Hotel Spoke Matching & Package Count Drift**: `hotel-spokes.ts` matches packages via `getPublicUmrahMatrixSnapshot()` (inherits 15m stale cache + `SYNC_ENRICH_BUDGET_MS` truncation) and caps displayed cards while `sitemap.ts` reads direct DB tables. | `hotel-spokes.ts`; `hotels/[city]/[hotelSlug]/page.tsx` |

---

## 2. End-to-End Public Rendering & Caching Pipeline

Every public inventory surface reads from PostgreSQL through one of two pipelines: the **Umrah Flight Matrix Engine** (`flight-matrix-engine.ts`) or **Public Direct Queries** (`public-queries.ts` / `corridor-queries.ts` / `hotel-spokes.ts`).

```mermaid
flowchart TD
    DB[("PostgreSQL (group_packages, group_departures, vendor_sync_items, group_tickets, hotels)")]
    SYNC["Vendor Sync Push API (Lambda A)"]
    REVAL["revalidateInventorySeoPaths (revalidate-public.ts)"]
    
    SYNC -->|"Upserts live rows"| DB
    SYNC --> REVAL
    REVAL -->|"Clears globalThis ONLY on Lambda A"| CACHE_A["Lambda A globalThis Cache (15m TTL)"]
    REVAL -->|"revalidateTag max + revalidatePath"| EDGE["Vercel Edge ISR (30m-60m TTL)"]

    DB -->|"Build Snapshot (budget 7.5s)"| CACHE_B["Lambda B globalThis Cache (STALE up to 15m)"]
    CACHE_B -->|"Renders stale HTML into Edge on ISR miss!"| EDGE

    EDGE --> R_HUB["/umrah-packages (ISR 1800s)"]
    EDGE --> R_SPOKE["/umrah-packages/[slug] & /[facet] (ISR 3600s)"]
    EDGE --> R_HOTEL["/hotels/[city]/[hotelSlug] (ISR 3600s)"]
    EDGE --> R_TKT["/group-tickets & /[route] (ISR 1800s)"]
    EDGE --> R_MAP["/sitemap.xml (ISR 3600s)"]

    CACHE_B --> API1["/api/public/umrah-flights (CDN s-maxage=300, swr=600)"]
    CACHE_B --> API2["/api/public/umrah-flights/[slug]/options (CDN s-maxage=60, swr=300)"]
    API1 --> CLIENT["Client UmrahFlightBoard & Detail Showcase"]
    API2 --> CLIENT
```

### Route-by-Route Data Source & Revalidation Inventory

| Public Route | File Path | Data Loader | Route `revalidate` | Additional Cache Layer | JSON-LD Builder |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `/umrah-packages` | `web/app/(public)/umrah-packages/page.tsx:31` | `queryPublicUmrahFlightBoard` (`flight-matrix-engine.ts`) | `1800s` (30m) | `globalThis.__alRamlahFlightMatrixCache` (`900s`) | `buildUmrahHubJsonLd` (`json-ld.ts`) |
| `/umrah-packages/[slug]` (City / National Duration / Package Detail) | `web/app/(public)/umrah-packages/[slug]/page.tsx:59` | `getPublicUmrahFlightBySlug` / `queryPublicUmrahFlightBoard` / `getInactiveUmrahPackageRedirectBySlug` | `3600s` (60m) | `globalThis.__alRamlahSinglePackageCache` (`900s`, max 150) + Matrix Cache (`900s`) | `buildUmrahPackageJsonLd` / `buildUmrahHubJsonLd` |
| `/umrah-packages/[slug]/[facet]` | `web/app/(public)/umrah-packages/[slug]/[facet]/page.tsx` | `getUmrahFacetSpokeData` (`umrah-facets.ts`) -> `queryPublicUmrahFlightBoard` | `3600s` (60m) | `globalThis` Matrix Cache (`900s`) | `buildUmrahHubJsonLd` + `FAQPage` |
| `/api/public/umrah-flights` | `web/app/api/public/umrah-flights/route.ts:224` | `queryPublicUmrahFlightBoard` | Dynamic | `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` + `globalThis` (`900s`) | N/A |
| `/api/public/umrah-flights/[slug]/options` | `web/app/api/public/umrah-flights/[slug]/options/route.ts:130` | `getPublicUmrahFlightBySlug` | Dynamic | `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + SinglePkg Cache (`900s`) | N/A |
| `/group-tickets` | `web/app/(public)/group-tickets/page.tsx` | `getPublicGroupTickets` (`public-queries.ts:1834+`) | `1800s` (30m) | `createPublicCachedLoader` (`PUBLIC_CACHE_TAGS.groupTickets`) | `buildGroupTicketsHubJsonLd` (`json-ld.ts:899-1000`) |
| `/group-tickets/[route]` | `web/app/(public)/group-tickets/[route]/page.tsx` | `getTicketCorridorPageData` (`corridor-queries.ts`) -> `getPublicGroupTickets` | `1800s` (30m) | `createPublicCachedLoader` (`groupTickets`) | `CollectionPage` + `Offer` + `FAQPage` |
| `/hotels/[city]` & `/hotels/[city]/[hotelSlug]` | `web/app/(public)/hotels/[city]/[hotelSlug]/page.tsx` | `getHotelDetailSpokeData` (`hotel-spokes.ts`) -> DB + `getPublicUmrahMatrixSnapshot` | `3600s` (60m) | `globalThis` Matrix Cache (`900s`) | `buildHotelJsonLd` (`hotel-detail-spoke-view.tsx:78-153`) |
| `/custom-umrah` | `web/app/(public)/custom-umrah/page.tsx` | Direct Drizzle queries -> `sanitizeHomePlannerCatalog` (`trust-home-overview.tsx:106`) | `3600s` (60m) | `unstable_cache` / ISR | `Service` / `BreadcrumbList` |
| `/sitemap.xml` | `web/app/sitemap.ts` | Direct Drizzle + `getPublicUmrahMatrixSnapshot` + `getPublicGroupTickets` | `3600s` (60m) | `globalThis` Matrix Cache (`900s`) | XML Sitemap |

---

## 3. How Multiple Flights & Cheaper Packages Are Resolved Publicly

### 3.1 Flight Grouping Key (`canonicalFlightKey`)
Inside `web/lib/umrah/flight-matrix-engine.ts:3452-3706` (`deduplicateCanonicalBoardFlights`) and `L6338-6535` (`mergeCanonicalInternalFlightEntries`), physical flights from different vendors (`upsky`, `tfctours`, `jinnah`, `saer`/Rahimia) are merged into a single public `PublicFlightGroupCardDto` whenever they share the same `canonicalFlightKey`:
- **Components**: Gateway IATA (`LHE`/`ISB`/`KHI`), Airline IATA (`SV`/`PK`/`PF`/`9P`), Outbound Flight Number, Outbound Date, Return Flight Number, Return Date, Duration Days, and Package Mode (`complete_package` vs `land_only`).
- **Primary Flight Selection (`L3532-3548`, `L6345-6361`)**: The merged group chooses one `primary` row using `sortedPrimary`:
  1. Non-sold-out (`departureStatus !== "sold_out" && seatsRemaining > 0`) before sold-out (`L3533-3539`).
  2. Lowest `defaultLowestPkr` ascending (`L3541-3543`).
  3. Curated (`isCurated === true`) before non-curated (`L3545`).
  4. Lowest `sortOrder` ascending (`L3546`).
  5. **Tie-breaker**: `a.cardBase.packageId.localeCompare(b.cardBase.packageId)` (arbitrary UUID, `L3547`).
  - **GAP (PUB-04)**: **There is ZERO Direct-Beats-Reseller preference.** When Direct Rahimia (`saer`) and TFC reseller (`tfctours`, `upstreamSource: "ecrm"`) tie at `PKR 239,999`, or Direct UpSky and TFC reseller (`upsky`) tie, the winner is determined by random PostgreSQL UUID sort order!

### 3.2 Option Merging & Cheaper-Vendor Shadowing (`buildCanonicalOptionPairKey` + `getComparisonBedPrice`)
When merging hotel combinations across all sibling vendor packages sharing a `canonicalFlightKey`:
1. Each hotel combo is keyed by `(normalizedMakkahHotelName | normalizedMadinahHotelName | makkahNights | madinahNights)` (`buildCanonicalOptionPairKey`).
2. When two vendors offer the same hotel pair on the same flight, `isBetterMergedOption` (`flight-matrix-engine.ts:979-1003`) calls `getComparisonBedPrice(opt)` (`L958-977`):
   ```ts
   // flight-matrix-engine.ts:958-977
   // Computes Math.min of positive prices among [sharingPricePkr, quadPricePkr, triplePricePkr, doublePricePkr]
   // ONLY considers quintPricePkr if all 4 other tiers are <= 0!
   ```
3. **CRITICAL FLAW #1 — Room-Tier Shadowing (PUB-04)**:
   - Suppose on the same `SV735` flight, **Vendor A (TFC)** offers Hotel Pair X at `Sharing = 240,000 | Quad = 260,000 | Triple = 295,000 | Double = 360,000`.
   - **Vendor B (UpSky Direct)** offers the exact same Hotel Pair X at `Sharing = 245,000 | Quad = 258,000 | Triple = 280,000 | Double = 320,000`.
   - Because `getComparisonBedPrice` compares ONLY the single lowest price (`240,000 < 245,000`), **Vendor A wins the pair key and Vendor B is completely discarded from the matrix**.
   - A couple filtering by `Double Room` sees `PKR 360,000` (Vendor A) and **never sees Vendor B's PKR 320,000 Double room**—masking a PKR 40,000 cheaper offer!
   - Furthermore, `quintPricePkr` is excluded from `getComparisonBedPrice` whenever any of `sharing`/`quad`/`triple`/`double` is `> 0`, so a cheaper Quint offer is never prioritized.
4. **CRITICAL FLAW #2 — Tie-Breaker Ignores Vendor Priority (PUB-04)**:
   - Inside `isBetterMergedOption` (`L979-1003`), after `soldOut` (`L993-995`) and `comparePrice` (`L996-998`), it breaks ties ONLY by: (3) `cand.isCurated` before non-curated (`L999-1001`), and (4) `(cand.distanceMeters ?? 999_999) < (cur.distanceMeters ?? 999_999)` (`L1002`). It **never** checks `supplier.adapter` or `upstreamSource` to prefer Direct Vendor (`upsky`, `jinnah`, `saer`) over Reseller (`tfctours`).
   - Same defect exists in `resolveServerBookingOptionPricing` sibling fallback (`flight-matrix-engine.ts:6747-6756`): it simply iterates `contributingPackageIds` in array order.

### 3.3 Cross-Vendor Bleed of `giftedInclusions`, `mealIncluded`, and `includes*` Flags (PUB-02, PUB-13)
Look at `flight-matrix-engine.ts:3629-3632, 3676, 3680` (board view) and `L6475-6478, 6514, 6518` (detail view):
- `mergedGiftedInclusions`: Computed via `group.flatMap((entry) => entry.cardBase.giftedInclusions)` (deduped union across ALL sibling vendors on that flight).
- `mergedMealIncluded`: Computed via `group.some((entry) => entry.cardBase.mealIncluded)`.
- `includesVisa`, `includesTransport`, `includesZiyarat`: Copied **exclusively from `primary.cardBase`** (`L3649`, `L6482`)—NOT per option!
- **Real-World Operational Impact**:
  - **False Ziyarat Promise**: Jinnah (`jinnah_mcp`) provides 4 Free Ziyarats (`giftedInclusions`) on its packages; UpSky (`upsky_mcp`) and Rahimia (`saer_mcp`) provide **0 Ziyarats** (`_cross-vendor-comparison.md`). Whenever Jinnah and UpSky share a Saudia flight, `umrah-flight-board.tsx:2496-2506` displays Jinnah's 4 Free Ziyarats on the flight header card. When a pilgrim clicks **"Book"** on an UpSky hotel option (`opt.sourcePackageId = UpSky`), the customer believes 4 Ziyarats are included—even though UpSky charges extra!
  - **False Meal Promise**: On `/umrah-packages/[slug]/page.tsx:345`, the fallback object hardcodes `mealIncluded: true`. On merged cards, `group.some(...)` advertises meals for every option on the flight if even one sibling vendor had `mealIncluded: true`.
  - **Corrupted `includesVisa` / `includesTransport` Flags**: If primary is an UpSky package suffering from `G-03` (`includesTransport: false` stored in DB despite transport being included) or `G-02`, the flight card displays wrong inclusion badges for every sibling vendor merged underneath it (`L2342-2344, L3399-3401`). On `/umrah-packages/[slug]/page.tsx:486-495, 608-612`, the detail page reads `includesVisa`, `includesTransport`, `includesZiyarat` strictly from the URL-slug `pkg` row, completely ignoring whichever sibling option (`opt.sourcePackageId`) the user actually selects!

### 3.4 Phantom Seat Count Inflation (`Math.max`) on Umrah Flights AND Group Tickets (PUB-03)
- **Umrah Flights (`flight-matrix-engine.ts:3551-3553, 6364-6366`)**:
  - `mergedSeatsRemaining = Math.max(...group.map((e) => e.cardBase.seatsRemaining))`
  - **Failure Scenario**: Vendor A (expensive) has `40 seats`, Vendor B (cheapest option) has `2 seats`. The flight card (`umrah-flight-board.tsx:2578`), detail showcase (`umrah-package-detail-showcase.tsx:212, 422`), and booking drawer (`umrah-option-booking-drawer.tsx:560`) all show **`40 seats left`** and allow selecting up to 30 passengers! When a family of 5 submits the booking for Vendor B's option, `createInstantCatalogBookingAction` (`public-booking.ts:604`) checks Vendor B's specific `group_departures` row (`seatsRemaining = 2`) and **rejects the booking at the final step** with `"Only 2 seat(s) remain"`.
- **Group Tickets (`public-queries.ts:1717-1829`)**:
  - `deduplicatePublicGroupTickets` groups tickets by `(originCode, destinationCode, outboundDate, returnDate, airlineIata, outboundFlightNumber, returnFlightNumber, category)`.
  - Winner selection (`L1758-1771`): Picks lowest `adultPricePkr` ONLY—ignoring `childPricePkr` and `infantPricePkr` (a vendor with PKR 500 cheaper adult fare but PKR 15,000 costlier infant fare wins and shadows the cheaper family total) AND ignoring direct-vs-reseller priority.
  - Seat count (`L1774-1776`): Sets `seatsRemaining = Math.max(...group)` while keeping `id = winner.id`! When a family of 6 opens `GroupTicketBookingModal` (`group-ticket-booking-modal.tsx:196, 273`), the modal displays `40 seats left` (from sibling Vendor A), allows selecting 6 passengers, and then submits `groupTicketId = winner.id` (Vendor B, which only has 2 seats) -> **instant checkout error**!

---

## 4. Caching, ISR & Multi-Lambda Staleness Audit

### 4.1 Multi-Lambda `globalThis` Split-Brain + ISR Amplification (PUB-01 — Up to 75 Minutes Stale!)
This is the single most dangerous operational staleness bug in the storefront:
1. **Process-Local `globalThis` Caches**:
   - `flight-matrix-engine.ts:374, 423-437`: `globalForMatrix.__alRamlahFlightMatrixCache` (`CACHE_TTL_MS = 900_000` = **15 minutes**).
   - `flight-matrix-engine.ts:4360-4407`: `globalForMatrix.__alRamlahSinglePackageCache` (**15 minutes**, LRU max 150 entries).
2. **Broken Single-Lambda Invalidation**:
   - When `npm run vendor:sync` pushes a delta to `/api/admin/vendor-sync/push`, the handler calls `revalidateInventorySeoPaths()` (`web/lib/seo/revalidate-public.ts:88-99, 150-219`).
   - `revalidateInventorySeoPaths()` calls `clearGlobalFlightMatrixCache()` (`L92`), which clears `globalThis` **ONLY inside Lambda A** (the serverless container handling the POST push).
   - In production on Vercel (`sin1`), **Lambdas B, C, D** serving public traffic retain their own warm `globalThis` caches for up to **15 full minutes**.
3. **ISR Re-Freeze Amplification**:
   - Immediately after clearing Lambda A's memory, `revalidate-public.ts:130, 150-196` invokes `revalidateTag(tag, "max")` (Next.js 16 stale-while-revalidate—serves stale first, refreshes asynchronously) and `revalidatePath(...)`.
   - When Vercel Edge triggers the background ISR regeneration for `/umrah-packages` (`revalidate = 1800s`) or `/umrah-packages/[slug]` (`revalidate = 3600s`), the regeneration request frequently lands on **warm Lambda B**.
   - Lambda B returns its **stale `globalThis` snapshot** (pre-sync prices & closed/sold-out seats!), and Vercel Edge **freezes that stale HTML into ISR cache for another 30 to 60 minutes**!
   - **Total Worst-Case Staleness Window**: `15 min (Lambda B globalThis) + 60 min (Edge ISR re-freeze) = 75 minutes` of stale prices/seats AFTER a vendor sync closed a flight or raised prices by PKR 25,000!

### 4.2 Revalidation, CDN Header & Sitemap Coverage Gaps (PUB-12)
1. **Unpurged Public JSON API CDN Caches**:
   - `web/app/api/public/umrah-flights/route.ts:224`: Sends `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` (up to **15 min** CDN staleness + **15 min** `globalThis` = **30 min**). `revalidatePath` does NOT purge Edge `s-maxage` responses on Route Handlers.
   - `web/app/api/public/umrah-flights/[slug]/options/route.ts:130`: Sends `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` (up to **6 min** CDN + **15 min** `globalThis`).
2. **National Duration Spokes Missing from Explicit Hub List & IndexNow**:
   - `revalidate-public.ts:36-53` (`INVENTORY_REVALIDATED_HUBS`) lists `/umrah-packages`, `/umrah-packages/from-lahore`, `/from-karachi`, `/from-islamabad`, etc., but **omits** `/umrah-packages/7-days`, `/umrah-packages/10-days`, `/umrah-packages/15-days`, `/umrah-packages/21-days`.
   - While `revalidatePath("/umrah-packages/[slug]", "page")` (`L165-167`) attempts pattern revalidation, `indexNowPaths` (`L198-216`) **never pings IndexNow** for national duration spokes.
   - Note also: `revalidateInventorySeoPaths` caps individual package/hotel path revalidations; if a vendor sync updates 400 packages and 80 hotels, only the capped slice gets explicit path revalidation + IndexNow.
3. **`sitemap.ts` `lastModified` Blind to Synced Vendor Inventory**:
   - `web/app/sitemap.ts:143-146`: Computes `umrahUpdatedAt` exclusively from `selectCanonicalIndexablePackages()` (`supplierId IS NULL OR isCuratedInStudio = true`). Because 95%+ of live inventory is auto-synced vendor packages (`supplierId IS NOT NULL` and `isCuratedInStudio = false`), `sitemap.xml` reports a frozen `lastmod` on `/umrah-packages` and city/duration spokes even when hundreds of vendor departures change daily!

### 4.3 Silent Matrix Truncation & 7.5-Second Enrich Budget (PUB-11)
- `flight-matrix-engine.ts:378, 3750`: `SYNC_ENRICH_BUDGET_MS = 7_500`. If hydrating `vendor_sync_items` takes >7.5 seconds during a cold start, the loop aborts enrichment for all remaining packages, silently collapsing them from 18–512 hotel combinations down to **1 lead option** (cached for `SLIM_FALLBACK_CACHE_TTL_MS = 30_000`, which can still get frozen into 30–60m Edge ISR!).
- `flight-matrix-engine.ts:3731-3744`: Legacy SQL `slimPayloadProjection` slices `hotelOptions` at **250** options per sync item.
- `flight-matrix-engine.ts:379, 2687`: `MAX_BOARD_OPTIONS_PER_FLIGHT = 800`. When 3 vendors merge onto a popular Saudia flight (e.g., 512 UpSky + 200 Jinnah + 150 TFC), options beyond 800 are silently dropped.
- `vendor-sync-compact.ts:58`: Storage compaction hard-caps at `2000` options per sync payload.

---

## 5. Public Truthfulness vs Real Vendor Ground Truth Matrix

Audited point-by-point against `web/docs/vendors/_cross-vendor-comparison.md`:

| # | Real Vendor Ground Truth | Public Storefront Behavior | Status | Exact Code Evidence |
| :---: | :--- | :--- | :---: | :--- |
| **(a)** | **UpSky 3-Leg `MAK -> MAD -> MAK` Split Stays** (15d = 5+5+4, 21d = 6+10+4, 28d = 7+10+10 requiring mid-trip Makkah re-check-in) | **NOT REPRESENTED ANYWHERE**. `PublicFlightHotelOptionDto`, `CompactHotelTuple`, board UI, detail showcase, `json-ld.ts` (`numberOfItems: 2`), and `voucher-itinerary.ts` only model 2 city blocks `(makkahNights, madinahNights)`. Customers see e.g. `9N Makkah + 5N Madinah` with zero split-stay warning. | **FAIL (P1)** | `flight-matrix-engine.ts:90-131`; `vendor-sync-compact.ts:16-30`; `json-ld.ts:519-544`; `voucher-itinerary.ts:679-685` |
| **(b)** | **Whole-Room Multiple Rules**: UpSky requires `double=2x`, `triple=3x`; TFC requires exact multiples (`double=2x`, `triple=3x`, `quad=4x`, `quint=5x`) | **ONLY MINIMUM ENFORCED, NOT MULTIPLES**. `MIN_HOTEL_BEDS_BY_ROOM_TYPE` enforces `bedCount >= 2/3/4/5` (`public-booking.ts:530-539`, `umrah-option-booking-drawer.tsx:345-352`, `umrah-package-detail-showcase.tsx:413-416`). A 3-adult family can book `Double` (`3 >= 2`), or 5 adults can book `Quad` (`5 >= 4`), creating unbookable vendor orders! Moreover, legacy `submitGroupBookingApplication` (`applications.ts:2025-2027`) doesn't even block under-minimum—it converts them to `pending_quote` (`PKR 0`). | **FAIL (P1)** | `vendor-sync.ts:455-478`; `umrah-option-booking-drawer.tsx:345-352`; `umrah-package-detail-showcase.tsx:413-416`; `public-booking.ts:530-539`; `applications.ts:2025-2026` |
| **(c)** | **Asymmetric OB vs IB Baggage**: Saudia UpSky `46/46 KG`, TFC SV `23/46 KG`, AirSial `20/20 KG`, Fly Jinnah `20/30 KG`, PIA `30/30 KG` | **SCHEMA DEFAULT TRAP**: `formatFlightBaggageAllowance` (`vendor-sync.ts:610-623`) properly formats asymmetric OB/IB as `"Out: X · Ret: Y"`. HOWEVER, `db/schema/packages.ts:241-243` sets DB column default `"23-KG Outbound / 46-KG Return"`, and `flight-matrix-engine.ts:2330-2333, 3387-3390` prefers `dep?.baggageAllowance` over `syncOutbound/syncReturn`—so any departure created without explicit baggage falsely advertises **`23-KG Outbound / 46-KG Return`** on AirSial (`20/20`), Fly Jinnah (`20/30`), or UpSky SV (`46/46`)! `application-dossier.tsx:788` also hardcodes `|| "23-KG Out / 46-KG In"`. | **PARTIAL / TRAP (P1)** | `db/schema/packages.ts:241-243`; `vendor-sync.ts:610-623`; `flight-matrix-engine.ts:2330-2333, 3387-3390`; `umrah-flight-board.tsx:2622-2626`; `application-dossier.tsx:788` |
| **(d)** | **`"or similar"` & Dual-Hotel `"A / B"` Disclosures**: UpSky `100%` `"or similar"`, Jinnah `16/16` explicit `orSimilar: true` boolean, TFC dual `"A / B"` names | **BROKEN IN COMPACT STORAGE & MADINAH UI**: `CompactHotelTuple` (`vendor-sync-compact.ts:8-14, 154-160, 215-223`) is `[name, stars, dist, isShuttle, road]`—it **strips the `orSimilar` boolean**! `buildBoardOptionsFromCompactSync` (`flight-matrix-engine.ts:2561-2578`) only recovers `orSimilar` via regex on hotel name strings, silently dropping Jinnah's `orSimilar: true`! Worse, `umrah-flight-board.tsx:397, 1461-1476, 6414` and `umrah-option-booking-drawer.tsx:1145-1155` ONLY render the `"or similar"` badge on the **Makkah** hotel cell, NEVER on the **Madinah** hotel cell (only `umrah-package-detail-showcase.tsx:1146, 1230` shows it on both). Dual `"A / B"` names render raw text without explanation. | **FAIL (P0)** | `vendor-sync-compact.ts:8-14, 154-160, 215-223`; `flight-matrix-engine.ts:2561-2578`; `umrah-flight-board.tsx:397, 1461-1476, 6414`; `umrah-option-booking-drawer.tsx:1145-1155` |
| **(e)** | **Ziyarat & Meals**: Jinnah includes **4 Free Ziyarats**; UpSky & Rahimia include **0 Ziyarat**; Meals vary by airline/vendor | **CROSS-VENDOR BLEED & HARDCODED FALLBACK**: Merging vendors on the same flight unions `giftedInclusions` (`group.flatMap`) and ORs `mealIncluded` (`group.some`), falsely displaying Jinnah's 4 Free Ziyarats onto UpSky/Rahimia combos (`flight-matrix-engine.ts:3629-3632, 3676, 3680`). `umrah-packages/[slug]/page.tsx:345` hardcodes `mealIncluded: true` in fallback. | **FAIL (P0)** | `flight-matrix-engine.ts:3629-3632, 3676, 3680, 6475-6478`; `umrah-flight-board.tsx:2492-2506`; `umrah-packages/[slug]/page.tsx:345` |
| **(f)** | **`includesVisa` / `includesTransport` Badges** (`G-02`/`G-03` upstream flag corruption) | **BLIND PASSTHROUGH FROM PRIMARY ROW**: `flight-matrix-engine.ts:2342-2344, 3399-3401, 3649` copies `includesVisa`, `includesTransport`, `includesZiyarat` strictly from `primary` `group_packages` row (which inherits corrupted `G-02`/`G-03` DB flags) and broadcasts them to all merged options. Detail page (`umrah-packages/[slug]/page.tsx:486-495`) reads them only from the URL slug's `pkg` row. | **FAIL (P1)** | `flight-matrix-engine.ts:2342-2344, 3399-3401, 3649, 6482`; `umrah-packages/[slug]/page.tsx:486-495, 608-612` |
| **(g)** | **Wholesale SAR / Net Cost Leakage (`CONST-SEO-03`) & Infant Pricing (`72k` UpSky vs `65k` default)** | **1. `CONST-SEO-03` VIOLATION ON `/` & `/custom-umrah`**: `sanitizeHomePlannerCatalog()` (`trust-home-overview.tsx:117-131`) leaks 6 wholesale SAR visa columns (`priceSar`, `withoutMasarPriceSar`, `withMasar{10,15,21,28}DaysSar`) straight into RSC props! (Umrah matrix DTOs, group tickets DTOs, and JSON-LD are clean of `net*Pkr` and `*Sar`).<br>**2. Infant Default Under-Quote**: `db/schema/packages.ts:119-121` defaults `infantPricePkr = 65000`, used as `fallbackInfantPkr` (`flight-matrix-engine.ts:2122, 2984`) when `netInfant` is missing—PKR 7,000 below UpSky's actual `72,000` net!<br>**3. Vendor Code Masking**: `maskPublicVendorCode` (`display-formatters.ts:175`) misses `rhm-`, `rahimia-`, `fup-`, `up-`, `ug-`, `upv-`. | **FAIL (P0)** | `trust-home-overview.tsx:117-131`; `custom-umrah/page.tsx:58-63`; `db/schema/packages.ts:119-121`; `flight-matrix-engine.ts:2122, 2984`; `display-formatters.ts:175` |
| **(h)** | **SEO 404 / 308 Redirect Handling When Vendor Removes Package/Slug** | **MOSTLY SOLID WITH 2 GAPS**: `package-redirects.ts` cleanly 308-redirects inactive/expired synced vendor slugs (`supplierId !== null`) to `/umrah-packages/from-{city}/{duration}-days` (if active in matrix) or `/umrah-packages/from-{city}` / `/umrah-packages`. **Gaps**: (1) `resolveEvergreenSpokeWithMatrixCheck` queries the 15-min stale `globalThis` matrix, so a newly emptied duration spoke can receive 308 redirects for up to 15m; (2) Deactivated manual/curated packages (`supplierId === null`) return `null` -> hard `404` (`L379-384`). | **PASS w/ GAPS (P2)** | `package-redirects.ts:310-415`; `umrah-packages/[slug]/page.tsx` |

---

## 6. Prioritized Remediation Blueprint (Design Only — Zero Code Modified)

1. **Eliminate Multi-Lambda `globalThis` Split-Brain (`PUB-01`, `PUB-12`)**:
   - Remove process-local `globalThis.__alRamlahFlightMatrixCache` and `__alRamlahSinglePackageCache` (or drop TTL to `<= 15s` request-coalescing only) and back `getPublicUmrahMatrixSnapshot()` with Next.js Data Cache (`unstable_cache` tagged with `PUBLIC_CACHE_TAGS.umrahMatrix`) OR a shared versioned cache key (`agency_settings.inventory_revision` integer bumped atomically on every sync push).
   - Add `/umrah-packages/{7,10,15,21}-days` to `INVENTORY_REVALIDATED_HUBS` and `indexNowPaths`.
   - Update `sitemap.ts:143-146` `umrahUpdatedAt` to include `MAX(group_packages.updated_at)` across all active synced packages, not only curated rows.
   - Lower `/api/public/umrah-flights` `s-maxage` from `300` to `30` (or include `?v=<revision>`).
2. **Make Matrix Deduplication Per-Option Truthful & Direct-Vendor-First (`PUB-02`, `PUB-03`, `PUB-04`)**:
   - Move `seatsRemaining`, `includesVisa`, `includesTransport`, `includesZiyarat`, `mealIncluded`, `giftedInclusions`, and `baggageAllowance` onto **each `PublicFlightHotelOptionDto`** (sourced strictly from `opt.sourcePackageId`'s departure & sync item) rather than unioning/ORing/maxing at the flight header level. Display the flight header seat badge as the seat count of the **selected/active option** (or range `"2–40 seats across options"`).
   - Add an explicit **Direct-Beats-Reseller comparator** (`VENDOR_PRIORITY`: `upsky/jinnah/saer direct > tfctours reseller`) before UUID tie-breaking in `isBetterMergedOption`, `sortedPrimary`, `resolveServerBookingOptionPricing`, and `deduplicatePublicGroupTickets`.
   - Fix **Room-Tier Shadowing**: When two vendors offer the same hotel pair and neither dominates across all 5 tiers (`sharing`, `quad`, `triple`, `double`, `quint`), either preserve the cheaper-per-tier option as a distinct tier-source mapping or keep both vendor options keyed with winning tier attribution so a PKR 40k cheaper Double room is never hidden.
   - Fix `deduplicatePublicGroupTickets` to never assign `Math.max(seats)` from Vendor A onto Vendor B's `id`.
3. **Strip Wholesale Visa SAR Columns Immediately (`PUB-05`, `CONST-SEO-03`)**:
   - Delete `priceSar`, `withoutMasarPriceSar`, and `withMasar{10,15,21,28}DaysSar` from `sanitizeHomePlannerCatalog()` (`web/components/seo/trust-home-overview.tsx:123-128`) and from the public query in `custom-umrah/page.tsx:58-63`.
4. **Restore Vendor Truthfulness in Compact Storage & UI (`PUB-06`..`PUB-10`)**:
   - Extend `CompactHotelTuple` (`vendor-sync-compact.ts`) to preserve `orSimilar` boolean (and optional `legsJson` for UpSky 3-leg `MAK -> MAD -> MAK` split stays). Pass `orSimilar` to BOTH Makkah and Madinah `HotelCellSummary` cells in `umrah-flight-board.tsx` and `umrah-option-booking-drawer.tsx`.
   - Enforce **exact room multiples** (`bedCount % roomCapacity === 0`) for private whole-room tiers (`double`, `triple`, `quad`, `quint`) when required by vendor rule (`roomRule: "exact_multiple"` vs `"min_beds"`), consistently across `umrah-option-booking-drawer.tsx`, `umrah-package-detail-showcase.tsx`, `public-booking.ts`, and `applications.ts`.
   - Remove the hardcoded `"23-KG Outbound / 46-KG Return"` schema default on `group_departures.baggage_allowance` (make nullable) and remove the `65000` default on `group_packages.infant_price_pkr` (derive strictly from vendor net + infant markup, or `0` = On Request).
   - Expand `maskPublicVendorCode` (`display-formatters.ts:175`) to strip `rhm-`, `rahimia-`, `fup-`, `up-`, `ug-`, `upv-`.
