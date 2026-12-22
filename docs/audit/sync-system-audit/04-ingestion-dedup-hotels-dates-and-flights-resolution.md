# 04 — Ingestion, Deduplication, Hotels, Dates, Flights, Metadata & Cache Resolution Audit

**Auditor**: `audit-runner-ingest`  
**Audit Date**: `2026-12-21`  
**Scope**: `web/lib/domain/vendor-sync.ts` (6,177 LOC), `web/lib/domain/vendor-sync-compact.ts`, `web/lib/domain/hotel-canonical.ts`, `web/lib/domain/quote-hints.ts`, `web/lib/validations/vendor-sync.ts`, `web/lib/umrah/flight-matrix-engine.ts` (6,899 LOC), `web/lib/seo/public-queries.ts`, `web/lib/seo/revalidate-public.ts`, `web/app/actions/vendor-sync.ts`, `web/db/schema/{packages.ts,suppliers.ts}`  
**Mode**: Strictly read-only line-by-line forensic code audit (zero runtime modifications, zero secrets).

---

## 1. Executive Summary & Resolution Scorecard

A line-by-line forensic trace of `ingestVendorSyncPayloadTx` and downstream read/dedup engines (`flight-matrix-engine.ts`, `public-queries.ts`) across all **5 resolution domains** uncovered **22 concrete defects** — including a P0 commission corruption bug, P0 all-or-nothing batch validation crashes, cross-vendor deduplication failures against the **Direct-Beats-Reseller + Lowest-Net-Cost** policy, cross-vendor gifted-inclusion leakage, hotel matching failures on live vendor strings, and a 15-minute multi-lambda cache split-brain.

| Domain | Audit Grade | Highest-Severity Verified Defects |
| :--- | :---: | :--- |
| **1. Hotel Resolution** | **C+** | `vendor-sync-compact.ts` strips `orSimilar`/coords/maps on ALL compacted options (`#1..#2000`); UpSky trailing `" n"`, Rahimia `"500-550 METER"`, FUP `"850 MERTER"`, TFC `"A (5N) + B (5N)"`, and QA junk (`"ABC HOTEL"`, `"xyz"`) pollute `hotels`. |
| **2. Dates, TZ & Duration** | **C-** | Zero `departureDate >= todayPKT` quarantine on UpSky/SAER/tickets; 1 corrupt `returnDate < outboundDate` ticket crashes the **entire** 404-ticket/604-pkg TFC batch; zero `abs((ret - dep) - nights) <= 2` check (Rahimia `UP-101570` 48-day typo publishes live!); 3-leg stays unmodeled; `arrivesNextDay` lost on Home cards & tickets. |
| **3. Flight & Multi-Vendor Dedup** | **C** | Canonical flight key includes `durationDays` (`20` vs `21` splits same flight!) and `returnFlightNumber`; `E-111` misses TFC `ecrm` (305 resold Rahimia pkgs) and orphans already-published TFC-UpSky rows; **read-time winner ranks by lowest RETAIL (not lowest NET)** and has **ZERO Direct-Beats-Reseller preference**; Admin Desk never shows backup vendors. |
| **4. Metadata, Inclusions & Math** | **D+** | **P0**: `group_packages` lacks `upstream_source` → Studio commission edits corrupt UpSky `non_commission` rows; 3 divergent infant formulas + `65,000` SQL fallback bug; merged flights leak Jinnah's 4 Free Ziyarats onto Rahimia options; `gifted_inclusions` cannot be cleared to `[]`; whole-room `2x`/`3x` multiples unenforced; `vendor_catalog_rates` disconnected & unpruned. |
| **5. Revalidation & Cache Coherence** | **C-** | `globalThis.__alRamlahFlightMatrixCache` (`15m` TTL) is process-local (multi-lambda split-brain on Vercel `sin1` — `revalidateTag` cannot clear sibling lambdas); Next.js 16 `revalidateTag(tag, "max")` serves stale-while-revalidate; `7.5s` enrich timeout caches partial options. |

---

## 2. Domain 1 — Canonical Hotel Resolution Audit

### 2.1 Exact 3-Tier Algorithm (`hotel-canonical.ts` L443–619 & `vendor-sync.ts` L2136–2595)

```mermaid
flowchart TD
    RAW["Raw Vendor Hotel Name + City"] --> SCRUB["scrubVendorBrandNames()"]
    SCRUB --> PAREN["stripParentheticalMetadata() + cleanHotelPhrase()"]
    PAREN --> SPLIT["splitSlashSegments(): split on / or ' x '"]
    SPLIT --> PLACE["isPlaceholderSegment() check"]
    PLACE -->|"Placeholder"| NULL_ID["Return hotelId = null"]
    PLACE -->|"Valid"| TOK["tokenizeCanonicalName(): transliterate + strip stopwords"]
    TOK --> T1["Tier 1: Exact normalizedAlias / canonicalKey in hotel_aliases (same city)"]
    T1 -->|"Miss"| T2["Tier 2: Exact canonicalKey in hotels (same city)"]
    T2 -->|"Miss"| T3["Tier 3: Token Jaccard >= 0.85 (>=2 tokens, exact numeric-token set parity)"]
    T3 -->|"Hit"| ENRICH["If isVerified === false: backfill NULL stars/dist/road/maps/coords"]
    T3 -->|"Miss"| INSERT["Insert unverified hotels row (isVerified: false, isActive: true) + hotel_aliases"]
```

### 2.2 Forensic Defect Trace Against Real Live Vendor Strings

| # | Severity | Real Live Vendor Input | Exact Code Path & Failure Mechanism | Concrete Impact |
| :-: | :---: | :--- | :--- | :--- |
| **H-01** | **P1** | Jinnah `16/16` hotels (`orSimilar: true` boolean, clean name) & any vendor with `googleMapsUrl` / `lat` / `lng` | `web/lib/domain/vendor-sync-compact.ts` L8–14, L154–160 stores `CompactHotelTuple` as `[name, stars, distanceMeters, isShuttle, road]` — **silently discarding `orSimilar`, `googleMapsUrl`, `latitude`, and `longitude`** on all compacted options. At read time (`flight-matrix-engine.ts` L2578), `orSimilar` is inferred solely from text inside `tuple[0]`. | **100% of Jinnah compacted options (`#1..#512`) lose `orSimilar: true`** on the public storefront, and coordinates/Maps links on secondary options are permanently dropped unless matched to a pre-enriched canonical `hotels` row. |
| **H-02** | **P1** | UpSky `comtype=1` trailing `" n"` (e.g., `"Emaar Grand Hotel n"`, `"Mira Shaeb n"`) | `OR_SIMILAR_RE` (`hotel-canonical.ts` L25–26) only strips `n\b` when preceded by `similar`. A bare trailing `" n"` survives `cleanHotelPhrase` (`L294–313`) and becomes token `"n"`. `["emaar","grand","n"]` vs `["emaar","grand"]` yields Jaccard `2/3 = 0.667 < 0.85` (`L60`). | **Mints duplicate unverified `hotels` rows** (`emaar-grand-n` vs `emaar-grand`) and splits hotel facets on `/umrah-packages`. |
| **H-03** | **P1** | TFC split-stay concatenation `"Hotel A (5N) + Hotel B (5N)"` (`summarizeCityHotelStay`) | `splitSlashSegments` (`hotel-canonical.ts` L396–402) splits ONLY on `/` and `\s+x\s+` — **NOT `+`**. After `(5N)` is stripped, it tokenizes both hotels together (`["hotel","a","hotel","b"]` → `["a","b"]`). | Fails to match either canonical hotel and **creates polluted composite rows in `hotels`**. |
| **H-04** | **P1** | UpSky/Rahimia dual hotels: `"Safeer Sakni 2 x Firdous 4"` vs `"Firdous 4 / Safeer Sakni 2"` | `canonicalizeHotelName` (`L470–479`) picks ONLY the **first** non-placeholder segment as `canonicalKey`/`displayName` while saving the full joined phrase as `normalizedAlias` (`L468`). | Swapped order resolves to two different `hotel_id`s; alias table accumulates noisy compound strings bound strictly to whichever hotel appeared first. |
| **H-05** | **P1** | Rahimia `"AL JUHANI (500-550 METER)"` & FUP/Jinnah `"Zad Al Bait 850 MERTER"` | `INLINE_DISTANCE_RE` (`hotel-canonical.ts` L32–33) matches `\d+(?:\.\d+)?\s*(?:k?m\|meters?\|mtrs?)`. (a) Does NOT match `"MERTER"` typo (`Zad Al Bait` retains `"850"` + `"merter"` in its canonical key!); (b) on unparenthesized `"500-550 METER"`, only strips `"550 METER"`, leaving orphan `"500-"` → numeric token `"500"` breaks `setsEqual(candidateNums, hotelNums)` (`L607`)! | Fails canonical hotel match and creates duplicate hotel rows (`al-juhani-500`, `zad-al-bait-850-merter`). |
| **H-06** | **P1** | UpSky QA junk dropdowns: `"ABC HOTEL"`, `"xyz"`, `"Makkah hotel testing"`, `"Madinah hotel testing"` | `isPlaceholderSegment` (`hotel-canonical.ts` L315–365) has no regex rejecting `/^(?:abc\|xyz)\b\|\btesting\b/i`. | QA test strings pass `isPlaceholder: false` and get **auto-inserted into `hotels` (`isActive: true`)**. |
| **H-07** | **P2** | Shuttle vs Distance conflict (`Kiswah Tower 1000m shuttle` vs `Anwar Al Rayan 1200m walking`) | `flight-matrix-engine.ts` L1056–1058 computes `effectiveShuttle = input.isShuttle \|\| (input.distanceMeters === null && Boolean(matched?.isShuttle))`. When a vendor sends `distanceMeters: 1000, isShuttle: false` for a verified shuttle hotel, `input.distanceMeters !== null` suppresses `matched.isShuttle`! Additionally, `syncCanonicalHotelsAndCatalogRatesTx` (`vendor-sync.ts` L2370–2445) never enriches `accessType` on existing unverified hotels. | Verified canonical `shuttle` status is overridden by noisy vendor payloads that send numeric meters without setting `isShuttle: true`. |
| **H-08** | **P2** | Photo & Google Maps preservation on re-sync (`vendor-sync.ts` L2370–2445, L2583–2590) | Verified hotels (`isVerified === true`) are **strictly protected** (`WHERE id = $1 AND is_verified = false`, `L2588`), preserving `imageUrl`, `galleryUrls`, `googleMapsUrl`, `latitude`, `longitude`, `starRating`, and `distanceMeters`. **Gap**: `vendor-sync.ts` skips `syncCanonicalHotelsAndCatalogRatesTx` completely when `autoPublish === false` (`L3230`), and `flight-matrix-engine.ts` (`resolveCanonicalHotelMatch` L844–887) only checks Tier 1 & Tier 2 (no Tier 3 Jaccard). | Verified hotel photos/maps are safe on re-sync; however, hotels resolved via Tier 3 during ingest rely on `hotel_aliases` being present at read time. |

---

## 3. Domain 2 — Date, Timezone & Duration Resolution Audit

1. **PKT Timezone Handling (`Asia/Karachi`, `UTC+5`)**:
   - `web/lib/domain/vendor-sync.ts` L671–678 (`getTodayPktIsoDate`) and `web/lib/vendor-sync-runner/priority-queue.ts` L27–60 (`getPktClock`) both format via `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" })` — safe on `web/` side.
   - **Upstream Rahimia `/Date(ms)/` Off-By-1 Trap**: Rahimia encodes midnight PKT (`2027-02-25 00:00 PKT = 2027-02-24T19:00Z`). Any adapter calling `.toISOString().slice(0, 10)` shifts all `1,525` date fields `-1 day`. `web/` cannot detect a uniform `-1 day` shift because `returnDate - departureDate` stays unchanged; enforcement must live in `rahimia-mcp` with explicit `Asia/Karachi` formatting.
2. **Missing Past-Date Quarantine (`departureDate < todayPKT`) — UpSky V2 `fixid=3769` Leak**:
   - `alRamlahVendorSyncPackageV2Schema` (`validations/vendor-sync.ts` L87–141) and `alRamlahVendorSyncTicketV2Schema` (`L143–196`) validate Gregorian date syntax (`isValidIsoCalendarDate`) and `returnDate >= departureDate`, **but do NOT reject `departureDate < todayPKT`**.
   - `filterPayloadDepartureDates` (`mcp-transport.ts` L296–308) ONLY filters `payload.packages` (never `payload.tickets`!) and is ONLY invoked for TFC (`L805`) and Jinnah (`L838`, `L859`) — **never UpSky or SAER**!
   - Result: UpSky V2's expired ticket `fixid=3769` (`18 Dec 2026`) is accepted by `POST /api/admin/vendor-sync`, inserted into `vendor_sync_items` and `group_tickets` (immediately marked `status: "closed", closedReason: "expired"` by `vendor-sync.ts` L1226–1234), polluting DB tables and consuming unique slugs/codes.
3. **P0 All-or-Nothing Batch Crash on `returnDate < departureDate` (TFC `upsky` Tickets)**:
   - `alRamlahVendorSyncTicketV2Schema.superRefine` (`validations/vendor-sync.ts` L189–195) throws a Zod issue whenever `returnDate < outboundDate`.
   - Because `unwrapExportPayload` (`mcp-transport.ts` L293) and `POST /api/admin/vendor-sync` (`route.ts` L179) validate the **entire array atomically** (`z.array(...).parse()`), the **2 live TFC `upsky` tickets with `arv_date < dept_date`** reject **100% of TFC's 604 packages & 404 tickets** (`HTTP 400` / runner `status: "error"`) instead of quarantining only the 2 corrupt rows!
4. **Zero Duration vs Date-Span Sanity Check — Rahimia `UP-101570` 48-Day Typo Publishes Live!**:
   - Neither `alRamlahVendorSyncPackageV2Schema` (`L87–141`) nor `ingestVendorSyncPayloadTx` (`vendor-sync.ts` L4190–4196) verifies `Math.abs(diffDays(depDate, retDate) - (makkahNights + madinahNights)) <= 2` or `Math.abs(diffDays(depDate, retDate) - durationDays) <= 2`.
   - Live Rahimia row `UP-101570` (`UG-101106`: `20N`, `12M + 8Md`, `dep: 2027-02-02`, `ret: 2027-03-22` = **48 calendar days**) passes Zod, passes SQL `CHECK (return_date >= departure_date)`, and **auto-publishes directly onto `/umrah-packages`**!
5. **3-Leg Split-Stay (`MAK -> MAD -> MAK`) Night Summation Gap (UpSky `9/9` Packages)**:
   - `AlRamlahVendorSyncPackageV2` (`validations/vendor-sync.ts` L95–96) and `group_packages` (`packages.ts` L83–84) only store scalar `makkahNights` + `madinahNights` with **no `stays[]` array** and **no check** that `makkahNights + madinahNights` reconciles with `durationDays` (e.g., `makkahNights: 5, madinahNights: 8, durationDays: 21` when leg 3's `7N Makkah` is dropped!).
6. **`arrivesNextDay` Midnight Rollover Loss**:
   - `arrivesNextDay` exists in `AlRamlahVendorSyncOutboundFlightV2` / `ReturnFlightV2` (`validations/vendor-sync.ts` L69, L83) and is read from `vendor_sync_items.payload_json` in `flight-matrix-engine.ts` (`L3658–3671`), **but**:
     - `group_departures` (`packages.ts` L204–261) has **no `outbound_arrives_next_day` / `return_arrives_next_day` columns**, so `fetchPublicHomeFeaturedFlightsTop` (`flight-matrix-engine.ts` L4743, L4748) **hardcodes `false`** on Homepage cards!
     - `AlRamlahVendorSyncTicketV2` (`validations/vendor-sync.ts` L143–180) and `group_tickets` (`packages.ts` L267–353) omit `arrivesNextDay` entirely.

---

## 4. Domain 3 — Flight, Multi-Vendor & Cheaper-Group Resolution Audit

### 4.1 Canonical Key Formulas & Split-Identity Defects

| Entity | Exact Formula & Location | Forensic Defect |
| :--- | :--- | :--- |
| **Package Batch Code** | `ART-UF-${sha256(supplierId + ":" + vendorExternalRef).slice(0,8)}` (`vendor-sync.ts` L806–814) | Keyed by `supplierId`, so 2 vendors selling the same flight create 2 `group_packages` + 2 `group_departures` rows (intentional for multi-vendor storage, relies on read-time merge). |
| **Ticket Code** | `ART-TK-${sha256(supplierId + ":" + vendorExternalRef).slice(0,8)}` (`vendor-sync.ts` L816–824) | Same per-supplier keying. |
| **Hotel Option Code** | **Divergent!** `ART-OPT-${sha256(optionRef).slice(0,8)}` (`vendor-sync.ts` L625–633) vs `OPT-${sha256(packageId + ":" + rawRef).slice(0,8)}` (`flight-matrix-engine.ts` L463–471) | Two incompatible code namespaces (`ART-OPT-*` on curated `multiHotelOptions` vs `OPT-*` on matrix hydration); `OPT-*` is bound to `packageId`, so if Vendor A disappears and Vendor B takes over the same hotel option, the `OPT-*` code changes! |
| **Public Canonical Flight Key** | `${cityCode}:${depDate}:${retDate}:${normOutboundFlight}:${normReturnFlight \|\| "ret"}:${durationDays}` (`flight-matrix-engine.ts` L920–940) | **Split Bug #1**: Including `durationDays` splits identical flights where UpSky/Jinnah compute `21d` (`nights + 1`) while Rahimia/TFC `ecrm` emit `20d` (`nights`)!<br>**Split Bug #2**: Including `returnFlightNumber` splits identical flights if one vendor omits return flight number (`"ret"`) while another emits `"SV738"`. |
| **Public Option Pair Key** | `${makkahCanonicalKey}\|${madinahCanonicalKey}\|${makkahNights}\|${madinahNights}` (`flight-matrix-engine.ts` L942–956) | Splits identical hotel pairs when UpSky drops leg-3 Makkah nights (`5\|8` vs `12\|8`) or fails canonicalization (`H-02`..`H-05`). |
| **Public Ticket Flight Key** | `${origin}:${dest}:${outboundDate}:${returnDate \| "ow"}:${flightKey}:${returnFlightKey \| "ow"}` (`public-queries.ts` L1690–1709) | Splits identical round-trip tickets if one vendor omits `returnFlightNumber` (`"ow"` vs `"SV738"`). |

### 4.2 `E-111` Reseller Auto-Staging Audit (`vendor-sync.ts` L3089–3118, L3404–3407, L4343–4347, L5175–5243)

1. **Why TFC `ecrm` (305 Resold Rahimia Packages) Currently Bypasses `E-111`**:
   - `vendor-sync.ts` L3090–3118 hardcodes ONLY `payload.vendor === "tfctours"` + `upstreamSource === "upsky"` + active `upsky_mcp`.
   - `upstreamSource === "ecrm"` is completely unchecked (and `rahimia_mcp` is not yet in `vendorAdapterEnum` or `VENDOR_METADATA_MAP`), so 100% of TFC's `305` resold Rahimia packages auto-publish straight to live `group_packages`.
2. **Orphaned Live Row Bug When `E-111` Activates Later (`vendor-sync.ts` L3905–3914, L4375–4380)**:
   - If TFC `upsky` packages/tickets were already published BEFORE `upsky_mcp` became active, `forceStageResoldUpsky` routes them into the `!effectiveAutoPublish` staging branch, setting `vendor_sync_items.status = "staged"` and **`publishedPackageId = null` / `publishedTicketId = null`**, **WITHOUT deactivating or closing the previously published `group_packages` / `group_departures` / `group_tickets` rows!** Those live TFC-UpSky rows remain orphaned and active on `/umrah-packages` until reconciliation closes them (and because they are still in TFC's `activePackageRefs`, reconciliation NEVER closes them!).

### 4.3 Policy Scoring: **Direct-Beats-Reseller + Lowest-Net-Cost Winner + Admin Backup Visibility**

| Policy Requirement | Current Implementation (`flight-matrix-engine.ts` & `public-queries.ts`) | Compliance | Exact Gap |
| :--- | :--- | :---: | :--- |
| **1. Direct-Beats-Reseller** | Only partial write-time `E-111` staging for `tfc` + `upsky`. At read time (`deduplicateCanonicalBoardFlights` L3532–3548, `isBetterMergedOption` L979–1003, `deduplicatePublicGroupTickets` L1758–1771), **zero awareness of `upstreamSource` or direct vs reseller adapter!** | **FAIL** | Resellers (e.g., TFC `ecrm`, Jinnah vs FUP, or any non-staged reseller) compete on equal footing with direct wholesalers. |
| **2. Lowest-Net-Cost Winner** | Ranks exclusively by **lowest RETAIL price** (`defaultLowestPkr` L3541, `comparePrice` L996, `adultPricePkr` L1763) — **NEVER compares `net*Pkr`!** | **FAIL** | If Direct Vendor A has lower net (`230k` + `25k` markup = `255k` retail) and Reseller Vendor B has higher net (`245k` + `5k` markup = `250k` retail), **Vendor B wins, losing PKR 15,000 margin per pilgrim!** Also if a vendor has `umrahMarkupValue = 0` (Jinnah), it beats a cheaper-net vendor with `+20k` markup! |
| **3. Shared Allotment Seat Math** | Uses `Math.max(seats)` across overlapping vendors (`flight-matrix-engine.ts` L3551–3557, `public-queries.ts` L1774–1780). | **PASS** | Correctly avoids summing shared airline seat pools `2–4×`. |
| **4. Preserve Backup Vendors for Admin Desk** | `flight-matrix-engine.ts` records `contributingPackageIds` (`L3625–3627`) and per-option `sourcePackageId`/`sourceDepartureId`, **but** `queryAdminFlightHotelOptions` (`L6836–6899`) queries **only one `packageId`**, never merging or listing backup vendor offers/nets side-by-side! `deduplicatePublicGroupTickets` (`public-queries.ts` L1806–1825) discards backup tickets completely. | **PARTIAL** | Staff/Super Admin on `/admin/desk` or `/admin/studio` cannot see backup suppliers or their comparative net costs for a canonical flight/ticket. |

---

## 5. Domain 4 — Metadata, Inclusions & Pricing Math Fidelity Audit

### 5.1 Pricing, Commission & Markup Defects

1. **P0 Commission Corruption on UpSky `non_commission` Packages (`web/db/schema/packages.ts` & `web/app/actions/vendor-sync.ts` L891–945)**:
   - `group_packages` has **no `upstream_source` column** (whereas `group_tickets` L312 and `vendor_sync_items` L129 do).
   - When Super Admin edits UpSky's `commissionDeductionPkr` in Studio, `updateSupplierMarkupAndRecalculateAction` (`actions/vendor-sync.ts` L926–945) subtracts `commissionDelta` from **every** UpSky `group_packages` row — including the **49 Air Sial `non_commission` net packages** (pushing them `PKR 22,000` below invoice cost!).
   - Meanwhile, `ingestVendorSyncPayloadTx` (`vendor-sync.ts` L2922) and `computeMatrixOptionCommissionDeltaPkr` (`flight-matrix-engine.ts` L1245) skip `non_commission`, causing Studio DB lead prices to diverge from storefront matrix prices!
2. **Commission Support Hard-Gated to 2 Vendors**:
   - `vendor-sync.ts` L3047–3051, `flight-matrix-engine.ts` L1223–1226, and `actions/vendor-sync.ts` L868–870 hardcode `upsky_mcp || jinnah_mcp`. Any new commission-gross supplier cannot use `commissionDeductionPkr` without code edits across 4+ files.
3. **Infant Pricing Chaos & `65,000` Fallback Contamination**:
   - SQL schema default: `group_packages.infant_price_pkr` defaults to **`65000`** (`packages.ts` L119–121).
   - `ingestVendorSyncPayloadTx` (`vendor-sync.ts` L510–530, L3981) writes `0` when `netInfantPkr` is `null` (100% of UpSky, TFC, Rahimia packages!).
   - `updateSupplierMarkupAndRecalculateAction` (`actions/vendor-sync.ts` L1082–1089) preserves whatever old `pkg.infantPricePkr` was stored (e.g., `65,000` on legacy/manual rows) when `netInfantPkr` is `null`.
   - `flight-matrix-engine.ts` (`L2984`, `L2631–2638`) passes `fallbackInfantPkr = toNonNegInt(pkg.infantPricePkr)` into every compacted option (`#1..#512`) — so any package retaining `65,000` stamps `65,000` onto all options, **underquoting UpSky's empirically verified `PKR 72,000` infant wholesale cost (`37k` visa + `35k` ticket) by `PKR 7,000` per infant**!
   - Meanwhile, 3 divergent infant markup formulas exist across the ecosystem: `web/` uses `max(2500, round(v * 0.25))` (`vendor-sync.ts` L528), `tfctours-mcp` uses `max(2500, markupPkr)`, and `jinnah-travels-mcp` uses flat `+2500`.
4. **`childWithoutBedPricePkr` & `quintPricePkr` Zero-Guard**:
   - `computeVendorRetailPricePkr` (`vendor-sync.ts` L485–503) properly enforces `CONST-DOM-03`: `null`/`<= 0` strictly returns `0` (`"On Request"`), never adding markup onto unpriced tiers.
   - `childWithoutBed` and `infant` are properly excluded from `applyCommissionDeltaToTrueNet` (`vendor-sync.ts` L2905–2906).
5. **Whole-Room Multiples (`double = 2×`, `triple = 3×`, `quad = 4×`, `quint = 5×`) Unenforced**:
   - `MIN_HOTEL_BEDS_BY_ROOM_TYPE` (`vendor-sync.ts` L455–478) exists as a helper, **but is NOT enforced as a divisibility/multiple guard** (`pax % 2 === 0` for Double, `pax % 3 === 0` for Triple) on UpSky/TFC checkout or `quote-hints.ts`, allowing single-pax Double/Triple bookings that UpSky & TFC reject upstream.

### 5.2 Inclusions, Baggage & Silently Dropped/Overwritten Metadata

| Metadata Field | Behavior in `web/` | Verified Defect / Silent Data Loss |
| :--- | :--- | :--- |
| **`includesVisa` / `includesTransport` / `includesZiyarat`** | Copied verbatim from MCP payload (`vendor-sync.ts` L4085–4087, L4131–4133). | Propagates upstream MCP false negatives (`G-02`/`G-03`): **`90.2%` of UpSky (`111/123`)** & **`93.9%` of TFC (`567/604`)** marked `includesTransport: false`; **`50.5%` of TFC (`305/604 ecrm`)** marked `includesVisa: false`. On merged multi-vendor flights (`flight-matrix-engine.ts` L3649), inclusions are taken ONLY from `primary`, ignoring per-option vendor inclusions. |
| **`giftedInclusions` (Cross-Vendor Leakage + Unclearable)** | (a) `applyAutoPublishPackageUpdatesTx` (`vendor-sync.ts` L4102–4104, L1725) only updates when `cleanGiftedInclusions.length > 0` (`COALESCE`).<br>(b) `deduplicateCanonicalBoardFlights` (`flight-matrix-engine.ts` L3629–3632) & `mergeCanonicalInternalFlightEntries` (`L6475–6478`) **union `giftedInclusions` across ALL vendors sharing the flight!** | (a) If a vendor removes complimentary gifts (`[]`), old `gifted_inclusions` **can never be cleared** by sync.<br>(b) When Jinnah (4 Free Ziyarats) shares a flight with Rahimia/UpSky (0 Ziyarats), **non-Jinnah options on that merged card falsely promise 4 Free Ziyarats to pilgrims!** |
| **`baggageAllowance` (OB/IB Asymmetry)** | Packages: `formatFlightBaggageAllowance` (`vendor-sync.ts` L610–623) nicely formats `"Out: 23 KG · Ret: 46 KG"` when legs differ. Tickets: single scalar string, updated via `cleanBaggage ?? publishedTicket.baggageAllowance` (`L4529`). | Packages handle OB/IB asymmetry cleanly; tickets cannot distinguish OB vs IB unless pre-formatted by the MCP, and `?? publishedTicket.baggageAllowance` retains stale baggage if a vendor clears it. |
| **`portalMeta`** | `buildNormalizedPackagePayloadForStorage` (`vendor-sync.ts` L2958–2970) persists `portalMeta` ONLY if `priceBasis`, `commissionAppliedPkr`, or `upskyCommissionAppliedPkr` is set. | **`portalMarkupStrippedPkr` and `portalMarkupDetectedPkr`** (defined in Zod schema L251–252) are silently **dropped** if the other 3 fields are absent! |
| **`hotelOptions` Count Caps** | Multiple silent truncation layers: `fitPackageToChunkBudget` (`delta-ingestor.ts` L42–73, 2.0 MB), `compactVendorPackagePayloadForStorage` (`vendor-sync-compact.ts` L58, `2000`), `fetchBoardVendorSyncPayloadsChunked` (`flight-matrix-engine.ts` L3732–3740, `250` on legacy arrays), `capBoardOptionsPreservingUniqueHotels` (`L379`, `800`). | High-option flights silently lose tail combinations at 4 separate boundaries with zero telemetry or UI indicator. |
| **`vendor_catalog_rates` (`hotel_nightly`, `umrah_visa`, `transport_route`)** | Upserted in `syncCanonicalHotelsAndCatalogRatesTx` (`vendor-sync.ts` L2597–2703). | **100% disconnected** from `web/lib/domain/quote-hints.ts` (which reads manual SAR tables only) and has **zero reconciliation/expiry pruning** — stale rates accumulate forever! |
| **`multiHotelOptions` Wipe** | `applyAutoPublishPackageUpdatesTx` (`vendor-sync.ts` L1625, L1726) hardcodes `multi_hotel_options = '[]'::jsonb` on bulk updates. | Safe while `isCuratedInStudio` routes to the curated branch (`L3505`), but any non-curated package accidentally given manual options has them wiped on next sync. |

---

## 6. Domain 5 — Revalidation & Multi-Lambda Cache Coherence Audit

```mermaid
flowchart LR
    PUSH["POST /api/admin/vendor-sync (Lambda A in sin1)"] -->|"1. Clears local heap"| HEAP_A["Lambda A: globalThis.__alRamlahFlightMatrixCache = undefined"]
    PUSH -->|"2. Calls revalidateInventorySeoPaths()"| TAGS["Next.js Data Cache: revalidateTag(flightMatrix, 'max')"]
    TAGS -.->|"Does NOT clear Node heap!"| HEAP_B["Lambda B (Warm in sin1): globalThis.__alRamlahFlightMatrixCache (STALE up to 900s!)"]
    TAGS -.->|"SWR 'max' profile"| USER["First visitor after sync gets STALE cached data"]
    HEAP_B -->|"Serves /umrah-packages for up to 15 min"| STALE["Old prices / sold-out seats / vanished flights"]
```

1. **P1 Multi-Lambda Split-Brain (`flight-matrix-engine.ts` L374, L423–437, L4801–4867; `revalidate-public.ts` L88–99, L150–219)**:
   - `getFlightMatrixIndex()` caches the entire hydrated flight matrix in Node process memory (`globalThis.__alRamlahFlightMatrixCache`, `CACHE_TTL_MS = 900_000` = **15 minutes**!) and caches single-package hydration in `globalThis.__alRamlahSinglePackageCache`.
   - `POST /api/admin/vendor-sync` (`route.ts` L240–262) calls `clearGlobalFlightMatrixCacheDirect()` (`vendor-sync.ts` L4936) and `revalidateInventorySeoPaths()` (`revalidate-public.ts` L153), which clears `globalThis` **ONLY inside the single serverless instance that processed the POST**.
   - **All other warm Vercel serverless instances in `sin1`** ignore `revalidateTag(PUBLIC_CACHE_TAGS.flightMatrix, "max")` for `getFlightMatrixIndex()` because `getFlightMatrixIndex()` does **not** use `createPublicCachedLoader` / `unstable_cache`! They keep serving stale prices, closed departures, and vanished hotels for up to **15 minutes**.
2. **Next.js 16 `revalidateTag(tag, "max")` Stale-While-Revalidate Delay (`revalidate-public.ts` L128–134)**:
   - Using profile `"max"` serves the stale cache entry to the next visitor while revalidating asynchronously in the background (good for latency, but means immediate post-sync checks or bookings see 1 stale response before refresh).
3. **`7.5s` Enrich Budget Silent Degradation (`flight-matrix-engine.ts` L378, L3750–3760, L3925)**:
   - `fetchBoardVendorSyncPayloadsChunked` stops loading `vendor_sync_items.payload_json` after `7,500 ms` (`SYNC_ENRICH_BUDGET_MS`), setting `isSlimFallback = true` (`30s` TTL) — silently dropping `#1..#512` hotel options for all remaining packages in the batch.
   - If `buildFlightMatrixIndex()` throws while an expired `cached` index exists (`L4828–4833`), it serves the stale cached index with `isDegradedFallback: true` indefinitely until a subsequent rebuild succeeds.
4. **IndexNow Coverage Gap (`revalidate-public.ts` L197–218)**:
   - `route.ts` L249–261 passes `{ packagesMutated, ticketsMutated, hotelsMutated }` without `extraPathsOrSlugs`, so newly auto-published `/umrah-packages/[slug]` URLs are revalidated by pattern (`L165–167`) but NOT submitted to IndexNow (only the 4 main hub URLs are pinged).

---

## 7. Prioritized Remediation Recommendations

1. **Add `upstream_source` to `group_packages` & Fix Commission Recalculation (`P0`)**: Migrate `group_packages.upstream_source` (mirroring `group_tickets`), populate on ingest, and skip `upstream_source === "non_commission"` in `updateSupplierMarkupAndRecalculateAction`. Generalize commission deduction support via supplier config rather than hardcoding `upsky_mcp || jinnah_mcp`.
2. **Switch Ingestion Validation to Per-Item Quarantine (`P0`)**: In `POST /api/admin/vendor-sync` and `mcp-transport.ts`, validate packages/tickets per element so 1 corrupt row (`returnDate < outboundDate`, `departureDate < todayPKT`, `abs((ret - dep) - nights) > 2`, QA hotel names) is quarantined into a structured `quarantinedItems[]` response/warning instead of aborting all 604 packages / 404 tickets.
3. **Implement Policy-Compliant Cross-Vendor Ranking (`P1`)**:
   - Remove `durationDays` (and optional `returnFlightNumber` mismatch) from `computeCanonicalFlightKey`.
   - Extend `E-111` to stage TFC `ecrm` when `rahimia_mcp` is active, and cleanly deactivate/close any already-published uncurated resold rows when direct supply activates.
   - Project `isDirectSupplier` and `net*Pkr` into `BoardFlightEntry` / `InternalMatrixOption` / ticket dedup, ranking strictly by: **(1) open seats > (2) direct supplier > (3) lowest net cost > (4) lowest retail**, and expose all sibling/backup vendors + net spreads to Super Admin in `/admin/studio` and `/admin/desk`.
   - Scope `giftedInclusions` and `includes*` per-option (never unioning Jinnah's 4 Free Ziyarats onto non-Jinnah options!).
4. **Fix Compact Tuple Loss & Hotel Canonicalization (`P1`)**: Extend `CompactHotelTuple` with optional trailing fields `[..., orSimilar?: 0|1, googleMapsUrl?: string|null, lat?: number|null, lng?: number|null]` (backward-compatible!). Update `hotel-canonical.ts` to strip trailing `\s+n$`, split `" + "`, handle `"MERTER"` and `"500-550 METER"` ranges, and reject `/^(?:abc|xyz)\b|\btesting\b/i` as placeholders.
5. **Eliminate Multi-Lambda Matrix Split-Brain (`P1`)**: Replace `globalThis.__alRamlahFlightMatrixCache` with a DB-timestamp/version-checked or Next.js `unstable_cache` / Redis-backed cache keyed on `MAX(GREATEST(group_packages.updated_at, group_departures.updated_at, suppliers.updated_at))` (a 1ms indexed query) so **every Vercel lambda in `sin1` invalidates synchronously** within `<1s` of any sync push!
6. **Unify Infant Pricing & Whole-Room Rules (`P1`)**: Change `group_packages.infant_price_pkr` SQL default from `65000` to `0` (`"On Request"`), align infant markup across `web/` and all MCPs, and enforce `pax % 2 === 0` / `pax % 3 === 0` (or explicit room-count pricing) for Double/Triple tiers.
