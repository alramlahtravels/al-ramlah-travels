# 12 — Target-State Sync Architecture & Phased SDD Migration Blueprint

**Architect**: `audit-edge-architect` (Master Edge-Case Taxonomist & Target-State Sync Architect)  
**Design Date**: `2026-12-21 UTC` · Grounded in Reports [`01`](01-database-schema-and-domain-model-audit.md)–[`11`](11-exhaustive-edge-case-catalog-and-failure-modes.md), [`CONSTITUTION.md`](../../CONSTITUTION.md), and [`_cross-vendor-comparison.md`](../../vendors/_cross-vendor-comparison.md)  
**Pre-Launch Advantage**: Live PostgreSQL `18.7` currently holds **`0` rows in `applications`** (`Report 02 §7`) — providing a **zero-backfill, zero-downtime DDL window** to land the target schema before real pilgrim bookings arrive!

---

## 1. Ratified Business Policy & Architectural Tenets

Every design decision in this blueprint enforces the Owner's 6 non-negotiable business rules:

1. **Strict Immutable Inquiry-Time Snapshot**: Every booking/inquiry freezes its full vendor, upstream external ref, raw option ref, hotel legs (`MAK->MAD->MAK`), flight schedule/baggage, unit retail/net prices, inclusions, and competing backup vendors into a write-once `applications.inquiry_snapshot_json` (`Tier 0` source of truth for `/track`, `/admin/applications/[id]`, and `/voucher/[token]`). Subsequent vendor syncs, hotel renames, option removals, or staff note edits can **never** mutate a historical booking or substitute a hotel on a voucher.
2. **Direct-Beats-Reseller Precedence**: Direct originators (`upsky_mcp`, `rahimia_mcp`, `jinnah_mcp`, `saer_mcp`) always outrank intermediaries (`tfc_mcp` reselling `upsky`/`ecrm`) for the same canonical flight + hotel option — backed by live standby backup rows rather than blind dark-out staging.
3. **Lowest-Net-Cost Winner (Per Room Tier)**: Among competing direct suppliers with open seats, the winner is selected by **lowest verified wholesale net cost (`net*Pkr`)** — never lowest retail (preventing high-net/low-markup resellers from destroying margin) and never dropping cheaper Double/Triple/Quint offers via single-tier shadowing.
4. **Backup Vendor Visibility in Admin Desk & Studio (`T-061` Gated)**: Competing/backup vendors for every canonical flight, hotel option, and ticket remain indexed in PostgreSQL and visible side-by-side (with net PKR spreads, seat counts, and one-click failover reassignment) strictly to `super_admin` in `/admin/applications/[id]` and `/admin/studio`.
5. **Rahimia 5-Vendor Direct Sync (`rahimia_mcp`, `RHM`) & TFC `ecrm`/`upsky` Dedup**: Single-source `VENDOR_REGISTRY` drives all 5 suppliers (`upsky`, `rahimia`, `tfc`, `jinnah`, `saer`), replacing TFC's `305` resold `ecrm` packages with a lean 4–5 `GET` direct Rahimia feed while preserving automatic hot failover to TFC.
6. **Sub-Second Cross-Lambda Storefront Coherence & Anti-Ban Discipline**: Eliminates 75-minute `globalThis` + ISR split-brain via an atomic DB `inventory_revision` counter while preserving `CONST-SYNC-01..03` (`concurrency = 1`, `0` retries on `429/403/5xx/CF`, human jitter, `09:00–23:00 PKT`).

---

## 2. Target End-to-End Architecture

```mermaid
flowchart TD
  subgraph Portals["5 External B2B Portals (Sequential concurrency=1)"]
    UPK["upsky-mcp :8788 (Direct · comtype 0/1)"]
    RHM["rahimia-mcp :8792 (NEW Direct · 4-5 GETs · PKT UTC+5)"]
    TFC["tfctours-mcp :8790 (357 Direct Tkts + Calc + Reseller Backup)"]
    JNH["jinnah-travels-mcp :8791 (Direct /packages · 4 Free Ziyarats)"]
    SAR["saer-mcp :8789 (Direct · Paused)"]
  end

  subgraph Runner["Single Canonical Drip Runner (npm run vendor:sync)"]
    LOCK["Atomic Rename-Verified sync.lock + SIGINT/SIGTERM Cleanup"]
    CFG["Fail-Closed GET /api/admin/vendor-sync/config (Server PKT Clock + Rev)"]
    DELTA["Post-Fit SHA-256 Delta + Band Drop-Breaker + 3.5MB Budget Guard"]
    LOCK --> CFG --> DELTA
  end

  subgraph Ingest["Ingestion & Control Plane (Vercel sin1 · maxDuration=60)"]
    API["POST /api/admin/vendor-sync (Per-Row Zod Quarantine)"]
    RUNS["POST /api/admin/vendor-sync/runs -> vendor_sync_runs"]
    REG["VENDOR_REGISTRY (Single Source of Unions, Masking & E-111)"]
    API --> REG
  end

  subgraph PG["PostgreSQL 18.7 (Migrations 0014 + 0015)"]
    DB_SUP["suppliers (tier, priority_rank, supports_commission, infant_markup)"]
    DB_VSI["vendor_sync_items (status += quarantined, payload_hash, CompactTuple v2)"]
    DB_INV["group_packages (upstream_source, price_basis, lock_retail_prices, stay_legs_json) + group_departures (canonical_flight_key) + group_tickets (canonical_ticket_key)"]
    DB_APP["applications (WRITE-ONCE inquiry_snapshot_json + children_without_bed + vendor_external_ref_snapshot)"]
    DB_REV["agency_settings.inventory_revision (Atomic Bump on Every Write)"]
  end

  subgraph Consumers["Zero-Split-Brain Storefront & Admin Ops"]
    MAT["Revision-Keyed Matrix Engine (Direct > Lowest Net > Per-Tier Winners > Option-Scoped Seats & Inclusions)"]
    PUB["Public Storefront + /track + /voucher (Tier-0 Immutable Snapshot)"]
    ADM["Admin Studio Control Plane + Desk Drift Gate + Backup Vendor Drawer"]
  end

  UPK & RHM & TFC & JNH & SAR --> Runner
  DELTA -->|"Paced >=2.6s chunks"| API
  Runner -->|"Start/End/Cooldown/Breaker"| RUNS
  API --> DB_SUP & DB_VSI & DB_INV & DB_REV
  DB_INV & DB_VSI & DB_REV --> MAT
  MAT --> PUB & ADM
  DB_APP -->|"Tier-0 Snapshot"| PUB & ADM
```

---

## 3. Target Database Schema & Additive DDL Migrations (`0014` & `0015`)

Because live `applications` has **`0` rows**, all changes are clean, additive, zero-backfill Drizzle migrations preserving 100% of existing `ON DELETE RESTRICT` financial invariants and `verify-cdd.mjs` Gate 9 parity.

### 3.1 Migration `0014` — P0 Pricing Safety, Immutable Snapshots, Sync Control Plane & `rahimia_mcp`

```sql
-- 1. Extend Enums for 5th Direct Vendor & Per-Row Quarantine
ALTER TYPE "public"."vendor_adapter" ADD VALUE IF NOT EXISTS 'rahimia_mcp';
ALTER TYPE "public"."vendor_sync_status" ADD VALUE IF NOT EXISTS 'quarantined';
CREATE TYPE "public"."supplier_tier" AS ENUM ('direct', 'consolidator', 'reseller');
CREATE TYPE "public"."vendor_price_basis" AS ENUM ('b2b_net', 'commission_gross', 'public_retail');
CREATE TYPE "public"."inventory_visibility_mode" AS ENUM ('live', 'backup_standby');

-- 2. Suppliers: DB-Driven Priority, Price Basis, Commission & Infant Rules
ALTER TABLE "suppliers"
  ADD COLUMN "supplier_tier" "supplier_tier" NOT NULL DEFAULT 'direct',
  ADD COLUMN "priority_rank" integer NOT NULL DEFAULT 100 CHECK ("priority_rank" >= 1),
  ADD COLUMN "default_price_basis" "vendor_price_basis" NOT NULL DEFAULT 'b2b_net',
  ADD COLUMN "supports_commission_deduction" boolean NOT NULL DEFAULT false,
  ADD COLUMN "auto_publish_new_items" boolean NOT NULL DEFAULT true,
  ADD COLUMN "infant_markup_mode" "markup_mode" NOT NULL DEFAULT 'fixed_pkr',
  ADD COLUMN "infant_markup_value" integer NOT NULL DEFAULT 0 CHECK ("infant_markup_value" >= 0),
  ADD COLUMN "cwb_markup_value" integer CHECK ("cwb_markup_value" IS NULL OR "cwb_markup_value" >= 0);

-- 3. Group Packages: Fix G-01, ADM-01, 3-Leg Stays, orSimilar, Meals & Bad Defaults
ALTER TABLE "group_packages"
  ADD COLUMN "upstream_source" varchar(64),
  ADD COLUMN "price_basis" "vendor_price_basis" NOT NULL DEFAULT 'b2b_net',
  ADD COLUMN "visibility_mode" "inventory_visibility_mode" NOT NULL DEFAULT 'live',
  ADD COLUMN "lock_retail_prices" boolean NOT NULL DEFAULT false,
  ADD COLUMN "lock_curated_hotels" boolean NOT NULL DEFAULT false,
  ADD COLUMN "makkah_or_similar" boolean NOT NULL DEFAULT false,
  ADD COLUMN "madinah_or_similar" boolean NOT NULL DEFAULT false,
  ADD COLUMN "stay_legs_json" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "hotel_meal_plan" "meal_plan_type" NOT NULL DEFAULT 'room_only',
  ADD COLUMN "in_flight_meal_included" boolean,
  ADD COLUMN "room_occupancy_rules_json" jsonb NOT NULL DEFAULT '{"doubleMultiple":1,"tripleMultiple":1,"quadMultiple":1,"quintMultiple":1}'::jsonb;

ALTER TABLE "group_packages"
  ALTER COLUMN "sharing_price_pkr" SET DEFAULT 0,
  ALTER COLUMN "infant_price_pkr" SET DEFAULT 0;

CREATE INDEX "idx_group_packages_supplier_upstream" ON "group_packages" ("supplier_id", "upstream_source");
CREATE INDEX "idx_group_packages_visibility_active" ON "group_packages" ("visibility_mode", "is_active");

-- 4. Group Departures & Tickets: Canonical Keys, Structured Flight/Baggage & Checks
ALTER TABLE "group_departures"
  ADD COLUMN "canonical_flight_key" varchar(160),
  ADD COLUMN "arrival_airport_code" varchar(8) NOT NULL DEFAULT 'JED',
  ADD COLUMN "outbound_time" varchar(16),
  ADD COLUMN "outbound_arrival_time" varchar(16),
  ADD COLUMN "outbound_arrives_next_day" boolean NOT NULL DEFAULT false,
  ADD COLUMN "return_time" varchar(16),
  ADD COLUMN "return_arrival_time" varchar(16),
  ADD COLUMN "return_arrives_next_day" boolean NOT NULL DEFAULT false,
  ADD COLUMN "outbound_baggage_kg" integer CHECK ("outbound_baggage_kg" IS NULL OR "outbound_baggage_kg" >= 0),
  ADD COLUMN "return_baggage_kg" integer CHECK ("return_baggage_kg" IS NULL OR "return_baggage_kg" >= 0);

ALTER TABLE "group_departures"
  ALTER COLUMN "baggage_allowance" DROP DEFAULT,
  ADD CONSTRAINT "chk_group_departures_overrides_non_negative" CHECK (
    ("sharing_price_override_pkr" IS NULL OR "sharing_price_override_pkr" >= 0) AND
    ("quint_price_override_pkr" IS NULL OR "quint_price_override_pkr" >= 0) AND
    ("quad_price_override_pkr" IS NULL OR "quad_price_override_pkr" >= 0) AND
    ("triple_price_override_pkr" IS NULL OR "triple_price_override_pkr" >= 0) AND
    ("double_price_override_pkr" IS NULL OR "double_price_override_pkr" >= 0)
  );

CREATE INDEX "idx_group_departures_canonical_status_date" ON "group_departures" ("canonical_flight_key", "status", "departure_date");
CREATE INDEX "idx_group_departures_status_date" ON "group_departures" ("status", "departure_date");

ALTER TABLE "group_tickets"
  ADD COLUMN "canonical_ticket_key" varchar(160),
  ADD COLUMN "visibility_mode" "inventory_visibility_mode" NOT NULL DEFAULT 'live',
  ADD COLUMN "lock_retail_prices" boolean NOT NULL DEFAULT false,
  ADD COLUMN "outbound_arrives_next_day" boolean NOT NULL DEFAULT false,
  ADD COLUMN "return_arrives_next_day" boolean NOT NULL DEFAULT false,
  ADD COLUMN "outbound_baggage_kg" integer CHECK ("outbound_baggage_kg" IS NULL OR "outbound_baggage_kg" >= 0),
  ADD COLUMN "return_baggage_kg" integer CHECK ("return_baggage_kg" IS NULL OR "return_baggage_kg" >= 0);

CREATE INDEX "idx_group_tickets_active_status_date" ON "group_tickets" ("is_active", "status", "outbound_date");
CREATE INDEX "idx_group_tickets_canonical_active" ON "group_tickets" ("canonical_ticket_key", "is_active", "status");

-- 5. Applications: Strict Immutable Inquiry Snapshot & CWB Split (Zero Backfill Needed!)
ALTER TABLE "applications"
  ADD COLUMN "inquiry_snapshot_json" jsonb,
  ADD COLUMN "children_without_bed" integer NOT NULL DEFAULT 0,
  ADD COLUMN "vendor_external_ref_snapshot" varchar(160),
  ADD COLUMN "raw_option_ref_snapshot" varchar(200),
  ADD COLUMN "upstream_source_snapshot" varchar(64),
  ADD COLUMN "supplier_pnr" varchar(64),
  ADD CONSTRAINT "chk_applications_cwb_bounds" CHECK ("children_without_bed" >= 0 AND "children_without_bed" <= "children");

-- 6. Server-Side Sync Observability & Control Plane Tables
CREATE TABLE "vendor_sync_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "run_id" varchar(64) NOT NULL,
  "supplier_id" uuid NOT NULL REFERENCES "suppliers"("id") ON DELETE RESTRICT,
  "trigger_kind" varchar(24) NOT NULL, -- scheduled | manual | bootstrap | publish_staged
  "phase" varchar(24) NOT NULL,        -- phase1_fast | phase2_deep | reconcile
  "status" varchar(32) NOT NULL,       -- running | succeeded | partial | cooldown | drop_breaker | failed
  "started_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz,
  "http_status" integer,
  "cooldown_until" timestamptz,
  "items_fetched" integer NOT NULL DEFAULT 0,
  "items_changed" integer NOT NULL DEFAULT 0,
  "items_published" integer NOT NULL DEFAULT 0,
  "items_staged" integer NOT NULL DEFAULT 0,
  "items_quarantined" integer NOT NULL DEFAULT 0,
  "items_closed" integer NOT NULL DEFAULT 0,
  "drop_ratio_prev" integer,
  "drop_ratio_curr" integer,
  "error_summary" text,
  "metrics_json" jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX "idx_vendor_sync_runs_supplier_started" ON "vendor_sync_runs" ("supplier_id", "started_at" DESC);

CREATE TABLE "vendor_sync_settings" (
  "id" varchar(32) PRIMARY KEY DEFAULT 'default' CHECK ("id" = 'default'),
  "global_enabled" boolean NOT NULL DEFAULT false,
  "window_start_pkt" varchar(5) NOT NULL DEFAULT '09:00',
  "window_end_pkt" varchar(5) NOT NULL DEFAULT '23:00',
  "cadence_minutes" integer NOT NULL DEFAULT 45 CHECK ("cadence_minutes" BETWEEN 15 AND 720),
  "drop_breaker_ratio" numeric(4,2) NOT NULL DEFAULT 0.50,
  "drop_breaker_confirmations" integer NOT NULL DEFAULT 2 CHECK ("drop_breaker_confirmations" BETWEEN 1 AND 5),
  "updated_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

-- 7. Cross-Lambda Cache Revision Counter on agency_settings
ALTER TABLE "agency_settings"
  ADD COLUMN "inventory_revision" bigint NOT NULL DEFAULT 1;
```

### 3.2 Migration `0015` — Canonical Hotel GUIDs, Catalog Rates Currency & `vendor_sync_items` Indexing

```sql
-- 1. Tier-0 Authoritative Supplier Hotel GUID Index (Rahimia 12/12 HotelOid & TFC ObjectIds)
CREATE UNIQUE INDEX "uq_hotel_aliases_supplier_vendor_ref"
  ON "hotel_aliases" ("supplier_id", "vendor_hotel_ref")
  WHERE "supplier_id" IS NOT NULL AND "vendor_hotel_ref" IS NOT NULL;

-- 2. Prevent Unverified Auto-Inserted Hotels From Leaking Into Public Spokes
ALTER TABLE "hotels" ALTER COLUMN "is_verified" SET DEFAULT false;

-- 3. Multi-Currency & Expiry-Safe vendor_catalog_rates
ALTER TABLE "vendor_catalog_rates"
  ADD COLUMN "currency" varchar(3) NOT NULL DEFAULT 'PKR',
  ADD COLUMN "original_primary_amount" numeric(12,2),
  ADD COLUMN "exchange_rate_used" numeric(10,4),
  ADD COLUMN "rate_unit" varchar(24) NOT NULL DEFAULT 'per_room_night', -- per_bed_night | per_room_night | per_visa | per_vehicle
  ADD COLUMN "valid_from" date,
  ADD COLUMN "valid_until" date,
  ADD COLUMN "is_active" boolean NOT NULL DEFAULT true;

-- 4. vendor_sync_items Indexing & Server-Side Hash Tracking
ALTER TABLE "vendor_sync_items"
  ADD COLUMN "payload_hash" varchar(64),
  ADD COLUMN "quarantine_reason" text;

CREATE INDEX "idx_vsi_supplier_status_kind_upstream"
  ON "vendor_sync_items" ("supplier_id", "status", "item_kind", "upstream_source");
CREATE INDEX "idx_vsi_published_departure"
  ON "vendor_sync_items" ("published_departure_id")
  WHERE "published_departure_id" IS NOT NULL;

-- 5. Custom Builder Historical Stay Snapshots
ALTER TABLE "application_hotel_stays"
  ADD COLUMN "hotel_name_snapshot" text,
  ADD COLUMN "star_rating_snapshot" integer,
  ADD COLUMN "distance_meters_snapshot" integer,
  ADD COLUMN "rate_sar_snapshot" numeric(12,2);

-- 6. One-Time Live Data Hygiene Backfill (Executed Safely During Rollout)
-- (a) Backfill group_packages.upstream_source & price_basis from vendor_sync_items
-- (b) Fix 326 closed group_tickets left is_active = true
-- (c) Close expired active departure 20-day-umrah-karachi-pa-170-2026-12-20-54deb4
-- (d) Mark photo-less / inactive hotels is_verified = false until curated
```

---

## 4. Canonical Multi-Vendor Winner Resolution & Automatic Backup Failover Algorithm

### 4.1 Normalized Canonical Flight & Option Keys (Fixes `EC-072`)

- **`canonicalFlightKey`** (stored indexed on `group_departures` AND computed in `flight-matrix-engine.ts`):
  ```ts
  // Drop durationDays (20 vs 21 split bug) and handle optional return flight consistently
  const key = `${originIata}:${arrivalIata}:${departureDate}:${returnDate}:${airlineIata}:${normOutboundFlight}:${normReturnFlight || "ANY"}:${packageMode}`
  ```
  *(When merging a group where one vendor omits `returnFlightNumber` (`"ANY"`) and another specifies `"SV738"`, merge `"ANY"` into the single matching `(origin, arrival, dep, ret, airline, outboundFlight)` cluster if unique.)*
- **`canonicalOptionPairKey`**:
  ```ts
  const pairKey = `${makkahCanonicalKey}|${madinahCanonicalKey}|${totalMakkahNights}|${totalMadinahNights}|${stayLegCount}`
  ```

### 4.2 Deterministic Winner Selection Comparator (Fixes `EC-065`..`EC-069`)

Every candidate offer for a canonical flight + hotel option carries `{ supplierTier, priorityRank, visibilityMode, seatsRemaining, netByTier, retailByTier, isCurated, distanceMeters, sourcePackageId, sourceDepartureId, rawOptionRef, inclusions, giftedInclusions, mealIncluded, baggageAllowance }`:

```ts
// Strict Policy Comparator:
// 1. Open seats (> 0) BEFORE sold_out (0)
// 2. Live Direct Supplier BEFORE Consolidator BEFORE Reseller / Backup Standby
//    (rank: direct = 1, consolidator = 2, reseller = 3; then suppliers.priority_rank ASC)
// 3. Lowest Verified Net Cost for the SPECIFIC room tier T (netT > 0) ASC
//    (Fallback to retailT ONLY when both nets are null, e.g. manual uncosted packages)
// 4. Lowest Retail Price for tier T ASC (margin-efficient tie-break)
// 5. Higher available seats DESC (safer fulfillment buffer)
// 6. Curated in Studio (true > false) -> Shorter Haram distance ASC -> Stable supplier slug
function compareVendorCandidatesForTier(a: CandidateOffer, b: CandidateOffer, tier: RoomTier): number {
  const aOpen = a.seatsRemaining > 0 && a.departureStatus !== "sold_out" ? 0 : 1
  const bOpen = b.seatsRemaining > 0 && b.departureStatus !== "sold_out" ? 0 : 1
  if (aOpen !== bOpen) return aOpen - bOpen

  const aTierRank = a.supplierTier === "direct" ? 1 : a.supplierTier === "consolidator" ? 2 : 3
  const bTierRank = b.supplierTier === "direct" ? 1 : b.supplierTier === "consolidator" ? 2 : 3
  if (aTierRank !== bTierRank) return aTierRank - bTierRank
  if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank

  const aNet = a.netByTier[tier]
  const bNet = b.netByTier[tier]
  if (aNet && bNet && aNet !== bNet) return aNet - bNet

  const aRetail = a.retailByTier[tier] ?? Number.MAX_SAFE_INTEGER
  const bRetail = b.retailByTier[tier] ?? Number.MAX_SAFE_INTEGER
  if (aRetail !== bRetail) return aRetail - bRetail

  if (a.seatsRemaining !== b.seatsRemaining) return b.seatsRemaining - a.seatsRemaining
  if (a.isCurated !== b.isCurated) return a.isCurated ? -1 : 1
  return (a.distanceMeters ?? 999_999) - (b.distanceMeters ?? 999_999)
}
```

### 4.3 Solving Room-Tier Shadowing, Phantom Seats, Inclusion Bleed & Reseller Failover

1. **Per-Tier Winner Attribution (`PUB-04` Solved)**:
   - For each `(canonicalFlightKey, canonicalOptionPairKey)`, evaluate `compareVendorCandidatesForTier` independently across `["sharing", "quint", "quad", "triple", "double"]`.
   - If one vendor dominates all 5 tiers (95% of cases), emit 1 clean `PublicFlightHotelOptionDto`.
   - If Vendor B beats Vendor A on `double`/`triple` while Vendor A wins `sharing`/`quad`, attach `tierWinners: Record<RoomTier, { sourcePackageId, sourceDepartureId, rawOptionRef, seatsRemaining, retailPkr, includesVisa, includesTransport, includesZiyarat, giftedInclusions, mealIncluded, baggageAllowance }>` (zero net costs serialized publicly!) so selecting `Double` in the booking drawer automatically routes the inquiry to Vendor B's lower-net offer with Vendor B's **exact** seat count and inclusions!
2. **Option-Scoped Seats & Inclusions (`PUB-02`, `PUB-03` Solved)**:
   - Delete `Math.max(seats)` across merged vendors on both Umrah flights and Group Tickets!
   - Delete `group.flatMap(giftedInclusions)` and `group.some(mealIncluded)`!
   - Flight card header displays the active/lead option's exact inclusions & seats (with a clean pill `"4 Free Ziyarats on select hotels"` only when some—not all—options include them), while every option row renders its own exact `seatsRemaining`, `includesVisa`, `includesTransport`, `includesZiyarat`, `giftedInclusions`, `mealIncluded`, and `baggageAllowance`.
   - On `/group-tickets`, if a family of 6 requests a ticket whose cheapest winner only has 2 seats, the server automatically evaluates the next open backup vendor for the same `canonical_ticket_key` with `seatsRemaining >= 6` (or surfaces exact seats per offer) rather than falsely advertising `40 seats` and crashing at submit!
3. **Hot Backup Standby Replacing Dark-Out `E-111` (`L5-03` Solved)**:
   - When `tfc_mcp` ingests `upstreamSource = "upsky"` (with `upsky_mcp` active) or `upstreamSource = "ecrm"` (with `rahimia_mcp` active), instead of leaving them unpublishable in `staged` where failover goes dark:
     - Store/maintain them in `group_packages` / `group_tickets` with **`visibility_mode = 'backup_standby'`** and `supplier_tier = 'reseller'`.
     - **Public storefront rule**: Because `direct` (`rank 1`) strictly outranks `reseller` (`rank 3`) when `seatsRemaining > 0`, `backup_standby` rows are **100% hidden on `/umrah-packages`** whenever the direct supplier has an open departure!
     - **Automatic Hot Failover**: The instant `upsky_mcp` or `rahimia_mcp` sells out (`seatsRemaining = 0`), closes (`vendor_missing`), or enters an outage/pause, `compareVendorCandidatesForTier` (`aOpen < bOpen`) **automatically promotes TFC's live `backup_standby` row** with zero manual intervention and zero 404s (via canonical-flight-key `307` redirect)!
     - **Admin Desk Visibility**: Super Admin ALWAYS sees both the winning direct supplier AND all `backup_standby` / competing direct vendors side-by-side!

---

## 5. Immutable Inquiry Snapshot, Drift Detection & Admin Desk Blueprint

### 5.1 Write-Once `applications.inquiry_snapshot_json` (`schemaVersion: 1`)

Written atomically inside `createInstantCatalogBookingAction`, `submitGroupBookingApplication`, `submitGroupTicketApplication`, and `submitCustomApplication` (and validated via Zod in `web/db/schema/jsonb-parsers.ts`):

- **`vendor`** *(stripped for `staff` & public DTOs via `T-061`)*: `supplierId`, `vendorKey`, `adapter`, `supplierTier`, `vendorExternalRef`, `rawOptionRef`, `optionCode`, `upstreamSource`, `priceBasis`, `commissionDeductionPkr`, `markupMode`, `markupValue`, `portalMeta`.
- **`flight`**: `canonicalFlightKey`, `batchCode` (masked `ART-UF-*` / `ART-TK-*`), `gatewayCode`, `arrivalAirportCode`, `airlineIata`, `outboundFlightNumber`, `outboundDate`, `outboundTime`, `outboundArrivesNextDay`, `returnFlightNumber`, `returnDate`, `returnTime`, `returnArrivesNextDay`, `baggageAllowance`, `outboundBaggageKg`, `returnBaggageKg`, `mealIncluded`, `seatsRemainingAtInquiry`.
- **`hotels`**: `stays[]` (`[{ leg, city, hotelId, name, stars, distanceMeters, isShuttle, orSimilar, nights }]` — natively supporting UpSky's 3-leg `MAK -> MAD -> MAK` split stays!), `inclusions: { visa, transport, ziyarat, giftedInclusions, hotelMealPlan }`, `roomOccupancyRule`.
- **`pricing`**: `selectedRoomType`, `pax: { adults, childrenWithBed, childrenWithoutBed, infants }`, `unitRetailPkr`, `unitNetPkr`, `cwbRetailPkr`, `cwbNetPkr`, `infantRetailPkr`, `infantNetPkr`, `totalRetailPkr`, `totalNetPkr`.
- **`backupVendors[]`** *(strictly `super_admin`-only)*: Top 5 competing/backup offers on the same `canonicalFlightKey` + `canonicalOptionPairKey` (or `canonicalTicketKey`) captured at inquiry time (`supplierId`, `vendorKey`, `supplierTier`, `vendorExternalRef`, `rawOptionRef`, `unitNetPkr`, `unitRetailPkr`, `seatsRemaining`).
- **`swapHistory[]`**: Append-only audit array whenever Super Admin reassigns or swaps inventory, preserving the original inquiry snapshot untouched.

### 5.2 Voucher & Dossier Resolution Order (Eliminating Tier-4 Silent Hotel Substitution)

1. **`Tier 0 (Authoritative — NEW)`**: `applications.inquiry_snapshot_json` → renders frozen hotels, 3-leg stays, flight schedule, dates, baggage, `orSimilar` badges, and inclusions on `/track`, `/admin/applications/[id]`, and `/voucher/[token]` — **100% immune** to upstream sync edits, option removals, hotel renames, or `customerPriceNotes` edits!
2. **`Tier 1–3 (Legacy Fallback Only)`**: Retained strictly for backward compatibility with pre-`0014` fixtures; **Tier 4 (lead master hotel substitution) is HARD-DELETED** and replaced with an explicit `"Itinerary Snapshot Unavailable — Contact Operations"` fail-closed state.

### 5.3 Post-Inquiry Price-Drift, Removal & Swap State Machine

```mermaid
stateDiagram-v2
  [*] --> InquiryFrozen: Pilgrim submits booking (Write-once inquiry_snapshot_json)
  InquiryFrozen --> LiveCheck: Admin opens Dossier OR clicks Approve
  LiveCheck --> CleanMatch: Live option exists AND liveNet <= snapshotNet AND seats >= pax
  LiveCheck --> NetDriftDetected: Live vendor net increased (+PKR delta) OR option removed OR batch closed
  CleanMatch --> ApprovedLocked: FOR UPDATE holds seats on winning departure/ticket
  NetDriftDetected --> BackupReview: Admin Desk opens Competing & Backup Vendors Drawer
  BackupReview --> ReassignBackup: Super Admin reassigns quoted/pending OR swaps approved booking (updates supplierId, net, optionRef, swapHistory)
  BackupReview --> OverrideApprove: Super Admin confirms confirmVendorDrift=true (explicit margin/re-quote audit)
  ReassignBackup --> ApprovedLocked
  OverrideApprove --> ApprovedLocked
  ApprovedLocked --> VoucherIssued: Verified payment >= deposit -> /voucher/token reads Tier-0 Snapshot
```

**Mandatory Fixes Inside `quotes.ts` & `ApplicationDossier`**:
- Allow `reassignUnapprovedApplicationInventoryAction` for `quoted` / `pending_quote` applications when a synced batch closes (`ADM-06` deadlock eliminated).
- Fix `swapApprovedApplicationInventoryAction` (`quotes.ts:2726-2765`) to atomically update `supplierId`, `supplierNetCostPkr`, `commissionPkr`, `selectedHotelOptionCode`, `vendorExternalRefSnapshot`, `rawOptionRefSnapshot`, `departureCityId`, ticket dates, and append to `inquiry_snapshot_json.swapHistory` — and wire it into the Dossier UI!
- Add `T-061` defense-in-depth: apply `maskPublicVendorCode()` across `desk/page.tsx`, `applications/page.tsx`, `applications/[id]/page.tsx`, `command-lookup.ts`, `studio-queries.ts`, and `voucher-loader.ts`, and remove `"use server"` from `inspectPgErrorCodeForDiagnostics`.

---

## 6. Single-Source `VENDOR_REGISTRY` & Unified MCP v2 Contract (All 5 Vendors)

### 6.1 `web/lib/domain/vendor-registry.ts` (Eliminates 29-File Hardcoding)

Single canonical source of truth defining all 5 suppliers:

| Key | Adapter | Prefix | Port | Tier | Priority | Default Price Basis | Commission Gate | Resold Alias (`E-111`) |
| :--- | :--- | :---: | :---: | :--- | :---: | :--- | :---: | :--- |
| `upsky` | `upsky_mcp` | `UPK` | `:8788` | `direct` | `10` | `commission_gross` (`comtype=1`) / `b2b_net` (`comtype=0`) | `true` (`22,000` on `commission` only) | `tfc:upsky` |
| `rahimia` | `rahimia_mcp` | `RHM` | `:8792` | `direct` | `15` | `b2b_net` | `false` (`0`, canary monitored) | `tfc:ecrm` |
| `jinnah` | `jinnah_mcp` | `JNH` | `:8791` | `direct` | `20` | `public_retail` | `false` (`0`, `0` infant markup) | — |
| `saer` | `saer_mcp` | `SAR` | `:8789` | `direct` | `25` | `b2b_net` | `false` (`0`, paused) | — |
| `tfctours` | `tfc_mcp` | `TFC` | `:8790` | `reseller` (pkgs) / `consolidator` (357 tkts) | `50` | `b2b_net` | `false` (`0`) | — |

- Generates `VENDOR_PREFIX_SLUG_OR_CODE_RE`, `VENDOR_BATCH_PREFIX_RE`, `CANONICAL_VENDOR_NAME_SCRUB_RE`, and SQL `REGEXP_REPLACE` patterns dynamically (including `rhm|rahimia|fup|up|ug|upv`).
- Eliminates the dangerous catch-all `tfc` fallthrough in `orchestrator.ts:2059` via an exhaustive `switch (vendor)` with TypeScript `never` assertion.

### 6.2 Unified MCP v2 Contract Requirements (Across `upsky`, `tfctours`, `jinnah`, `saer`, and NEW `rahimia-mcp`)

1. **Standardized RPC & Coordinator Hygiene**: Uniform `exportAlramlah` RPC method, strict throw on `coord.role === "none"` (fixing `jinnah-travels-mcp`), `SIGINT`/`SIGTERM` token cleanup across all 5 MCPs, `Promise.race` timeout on `LocalCore`, and HTML/Cloudflare-challenge detection before parsing.
2. **Per-Row Quarantine Envelope**: Every MCP and `POST /api/admin/vendor-sync` validates items individually, quarantining `departureDate < todayPKT`, `returnDate < departureDate`, `abs((ret - dep) - nights) > 2` (catching Rahimia `UP-101570`), QA junk hotels (`ABC HOTEL`, `xyz`), and invalid coordinates without aborting sibling rows.
3. **Contract Parity**: `hotel.name.max(160)` (fixing `saer-mcp`), `airlineIataCode.max(3)` (fixing `jinnah-travels-mcp`), `googleMapsUrl`/`latitude`/`longitude`/`orSimilar`/`vendorHotelRef`/`arrivesNextDay`/`stays[]`/`giftedInclusions`/`roomOccupancyRules` preserved end-to-end through `CompactHotelTuple` v2.
4. **Vendor-Specific P0 Fixes**:
   - `upsky-mcp`: Fix `90.2%` `includesTransport: true` on `package2`, surface live `72,000` infant net, parse 3-leg `MAK->MAD->MAK` stays, filter V2 expired tickets (`fixid=3769`), infer airline on `UPV813`, drop dead `bahrain_one_way`.
   - `tfctours-mcp`: Fix `includesVisa`/`includesTransport` on `ecrm` (`305`) & `upsky` (`262`), fix `parseMealBoolean` (`"Meal Included"`), parse `h.name` distances on `ecrm`, match `/^percent/i`, remove `>= 1200m` auto-shuttle heuristic, filter `arv_date < dept_date` in `searchGroupTickets`, keep `/api/umrahpackages/:id` strictly blocked on non-ObjectIds.
   - `jinnah-travels-mcp`: Route default `packagesSearch` & `full_filtered` via `/api/v1/packages` (restoring `57.36%` hidden seats), fix `page > totalPages` clamping flag, parse `"850 MERTER"`, preserve hotel lat/lng/images, emit `mealIncluded: null` when unknown.
   - `rahimia-mcp` (`C:\dev\rahimia-mcp`, `:8792`): 4–5 `GET` pure HTTP client, strictly masked `LoginVerify.aspx` helper, authenticated `/UMR/GetUmrGroupViewData`, PKT `UTC+5` `/Date(ms)/`, `DepartureFligntNo` typo guard, `UP-101570` 48d quarantine, `UP-101365` `Sharing: 0` -> `null`, `GetTotalDiscount/` canary, `12/12` `HotelOid` alias seeding, and 4-step zero-downtime `E-111` cutover (`Report 07 §5.3`).

---

## 7. Eliminating Multi-Lambda Split-Brain & SEO Staleness (`PUB-01`, `PUB-12`)

1. **Atomic `inventory_revision` Cache Key**:
   - Every successful `POST /api/admin/vendor-sync`, Studio mutation, Catalog hotel/supplier edit, or nightly expiry sweep increments `agency_settings.inventory_revision = inventory_revision + 1` inside the same PostgreSQL transaction.
   - `getFlightMatrixIndex()` runs a `<1ms` primary-key query `SELECT inventory_revision FROM agency_settings WHERE id = 'default'` (coalesced per 5s window max) and keys its warm cache by `inventory_revision`.
   - Result: **Every warm Vercel lambda in `sin1` observes fresh post-sync prices, seats, and closures within `<= 5 seconds`**, eliminating the `75-minute` `globalThis` + ISR re-freeze window!
   - Never cache `isSlimFallback` degraded responses into Edge ISR.
2. **Revalidation, API Headers & Sitemap Fixes**:
   - Lower `/api/public/umrah-flights` `s-maxage` from `300` -> `30` (and append revision query param from client).
   - Add `/umrah-packages/{7,10,15,21}-days` to `INVENTORY_REVALIDATED_HUBS` and `indexNowPaths`.
   - Compute `sitemap.ts` `umrahUpdatedAt` from `MAX(updated_at)` across **all** active `group_packages` (synced + curated).
   - Strip all 6 wholesale visa `*Sar` columns from `sanitizeHomePlannerCatalog()` (`trust-home-overview.tsx:117-131`) and `custom-umrah/page.tsx:58-63` (`CONST-SEO-03`).

---

## 8. Phased SDD Rollout Roadmap (`Spec 0062`–`Spec 0067`)

All specs follow `web/docs/specs/_TEMPLATE.md`, execute `/architect` -> `/develop` -> `/check verify` -> `/test` (strictly against `.env.audit` `54329`) -> `/sync` -> `npm run cdd:check` (`9/9` PASS):

| Spec | Priority | Slice Focus & Core Deliverables | Defects / ECs Closed | Primary Owned Paths |
| :--- | :---: | :--- | :--- | :--- |
| **`Spec 0062`** | **P0 (Immediate — Before Any Live Bookings or Commission Edits)** | **Migration `0014` Core Safety, Pricing Cascade Unification, Immutable Inquiry Snapshot & `CONST-SEO-03` Fix**: Add `group_packages.upstream_source`, `price_basis`, `lock_retail_prices`, `lock_curated_hotels`, `applications.inquiry_snapshot_json`, `children_without_bed`, `vendor_sync_runs`, `vendor_sync_settings`, `inventory_revision`; delete duplicate Catalog recalc; fix `ADM-01`/`ADM-02`/`ADM-03`; switch `voucher-itinerary.ts` to Tier-0 snapshot; strip 6 `*Sar` columns from public RSC; fix `T-061` leaks & remove unauthed `inspectPgErrorCodeForDiagnostics`. | `DB-01`..`03`, `ADM-01`..`03`, `ADM-07`, `ADM-10`, `PUB-05`, `L5-01`, `EC-076`..`078`, `EC-082`, `EC-094`..`096`, `EC-107`..`108` | `web/db/schema/*`, `web/drizzle/0014_*`, `web/lib/domain/{vendor-sync,voucher-itinerary}.ts`, `web/app/actions/{vendor-sync,catalog,groups,public-booking}.ts`, `web/components/seo/trust-home-overview.tsx` |
| **`Spec 0063`** | **P0 (Before Resuming Drip Sync)** | **Runner Hardening, Per-Row Quarantine, Multi-Lambda Cache Coherence & Trigger Expiry Sweep**: Fix stale-lock TOCTOU, UpSky empty hotel polling, band drop-breaker, `--stage-only` hash poisoning, fail-closed `/config`, `LocalCore` timeout, `maxDuration=60`, `3.5MB` chunk budgets, per-row Zod quarantine, `publish-staged` advisory lock, `inventory_revision` cross-lambda cache, Trigger.dev `dismissed` preservation + nightly expiry sweep, and `group_tickets.is_active=false` backfill. | `R3-01`..`18`, `L5-02`, `L5-04`, `L5-06`..`08`, `PUB-01`, `PUB-11`..`12`, `EC-001`..`021`, `EC-036`, `EC-057`, `EC-060`..`061`, `EC-086`..`092`, `EC-102`..`104` | `web/lib/vendor-sync-runner/*`, `web/scripts/vendor-sync.ts`, `web/app/api/admin/vendor-sync/*`, `web/lib/umrah/flight-matrix-engine.ts`, `web/lib/seo/revalidate-public.ts`, `web/trigger/schedules.task.ts`, `web/app/sitemap.ts` |
| **`Spec 0064`** | **P0 (MCP Fleet v2 Upgrade)** | **4-MCP Data-Integrity & Contract Unification (`upsky`, `tfctours`, `jinnah`, `saer`)**: Fix UpSky `90.2%` transport, `72k` infant, 3-leg stays, V2 past-date `fixid=3769`, `UPV813`, `bahrain_one_way`; fix TFC `includesVisa`/`includesTransport` (`ecrm`+`upsky`), `"Meal Included"`, `ecrm` distances, `percent` margin, `>=1200m` shuttle, `arv_date < dept_date`; fix Jinnah `/packages` default (`+57.36%` seats), `page > totalPages` clamping, `role === "none"` lock bypass, `"850 MERTER"`, geo/images; fix SAER `max(160)` & CWB; unify infant formula + `CompactHotelTuple` v2. | `MCP-01`..`15`, `DB-05`, `PUB-06`..`10`, `EC-022`..`031`, `EC-034`, `EC-037`, `EC-039`..`040`, `EC-046`, `EC-059`, `EC-079` | `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, `C:\dev\saer-mcp`, `web/lib/domain/vendor-sync-compact.ts`, `web/lib/validations/vendor-sync.ts` |
| **`Spec 0065`** | **P1 (5-Vendor Architecture & Rahimia Go-Live)** | **`VENDOR_REGISTRY`, `rahimia-mcp` (`:8792`) & `E-111` Hot Backup Failover**: Create `vendor-registry.ts` (de-hardcoding 29 distinct files across 23 audit rows + `orchestrator.ts:2059` fallthrough); build `C:\dev\rahimia-mcp` (`R-01`..`R-10`); seed `12/12` Rahimia `HotelOid` aliases + Migration `0015` (`uq_hotel_aliases_supplier_vendor_ref`, `hotels.is_verified DEFAULT false`, `hotel-canonical.ts` trailing `" n"` / `" + "` / `"MERTER"` / QA filters); execute 4-step zero-downtime TFC `ecrm` -> Rahimia cutover; extend `verify-cdd.mjs` Gate 3 for all 5 MCPs. | `DB-04`, `DB-10`, `H-02`..`07`, `L5-03`, `MCP-16`, `EC-032`..`033`, `EC-038`, `EC-047`..`056`, `EC-069`..`071`, `EC-109`..`110` | `C:\dev\rahimia-mcp`, `web/lib/domain/{vendor-registry,hotel-canonical}.ts`, `web/drizzle/0015_*`, `web/db/seed.ts`, `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `web/scripts/verify-cdd.mjs` |
| **`Spec 0066`** | **P1 (Policy-Compliant Dedup & Public Truthfulness)** | **Direct-Beats-Reseller + Lowest-Net Per-Tier Winner Engine & Public Truthfulness**: Implement `compareVendorCandidatesForTier`, per-tier winner attribution, option-scoped `seatsRemaining`/`giftedInclusions`/`mealIncluded`/`includes*`, `canonical_flight_key` normalization + `307` sibling failover redirects, whole-room multiple enforcement (`2x`/`3x`/`4x`), Madinah `orSimilar` badges, 3-leg split-stay UI/JSON-LD, and compact identifiers in direct `wa.me` CTAs + structured `QuickHotelQuoteDrawer`. | `PUB-02`..`04`, `PUB-06`..`10`, `PUB-13`..`16`, `L5-09`, `EC-062`..`068`, `EC-072`..`075`, `EC-080`..`081`, `EC-099`..`100` | `web/lib/umrah/*`, `web/lib/seo/{public-queries,package-redirects,json-ld}.ts`, `web/components/public/*`, `web/app/(public)/*` |
| **`Spec 0067`** | **P1/P2 (Admin Fulfillment Workbench & Sync Control Plane)** | **Admin Desk Drift Gate, Backup Vendor Drawer, Inventory Reassignment/Swap & Studio Sync Control Plane**: Upgrade `ApplicationDossier` & `ApplicationQuickDrawer` to render Tier-0 snapshot, upstream IDs (`vendorExternalRef`/`rawOptionRef`), live price/seat drift warnings + `confirmVendorDrift` gate, and `super_admin` Backup Vendors Drawer; ship pre-approval reassignment + fixed `swapApprovedApplicationInventoryAction` UI; ship `/admin/studio` Sync Control Plane (`vendor_sync_runs`, breaker/cooldown banners, all-vendor toggles, Staged Inspection Drawer) and `/admin/catalog` `vendor_catalog_rates` Wholesale Benchmarks tab. | `ADM-04`..`09`, `ADM-11`..`12`, `DB-09`, `EC-013`, `EC-041`, `EC-074`, `EC-084`, `EC-089`, `EC-097`..`098`, `EC-101` | `web/app/admin/**`, `web/components/admin/**`, `web/app/actions/{quotes,studio-queries,catalog}.ts`, `web/lib/domain/quote-hints.ts` |
