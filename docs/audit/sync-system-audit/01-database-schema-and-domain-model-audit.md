# 01 — Database Schema & Domain Model Forensic Audit

**Auditor**: `audit-db-live` (Database Schema, Domain Model & Live PostgreSQL Forensic Auditor)  
**Audit Date**: `2026-12-21 UTC`  
**Scope**: All 12 Drizzle ORM schema files (`web/db/schema/*.ts`), dual-driver pool/transaction bootstrap (`web/db/index.ts`), idempotent seeder (`web/db/seed.ts`), ordered SQL migrations (`web/drizzle/0000`–`0013` + `meta/_journal.json`), JSONB compaction/parsers (`web/lib/domain/vendor-sync-compact.ts`, `web/db/schema/jsonb-parsers.ts`), Zod ingestion contracts (`web/lib/validations/vendor-sync.ts`), canonical hotel resolution (`web/lib/domain/hotel-canonical.ts`), and booking/voucher snapshot paths (`web/app/actions/public-booking.ts`, `web/lib/domain/voucher-itinerary.ts`, `web/app/actions/vendor-sync.ts`).  
**Cross-Referenced Against**: Live 4-vendor supply-chain intelligence ([_cross-vendor-comparison.md](../../vendors/_cross-vendor-comparison.md), [_current-repo-sync-and-cdd-audit.md](../../vendors/_current-repo-sync-and-cdd-audit.md)) covering **UpSky Group**, **TFC Tours**, **Jinnah Travels (`+ fullumrahpackage.com`)**, **Rahimia Group**, and paused **SAER**.

---

## 1. Executive Summary & Architectural Scorecard

Verification of `web/db/schema/*.ts` against live `pg_catalog` confirms **100% Drizzle-to-PostgreSQL structural parity**: **`37` tables**, **`43` PostgreSQL `ENUM` types**, **`31` SQL `CHECK` constraints**, **`50` foreign keys**, **`1` append-only immutability trigger (`trg_audit_logs_immutable`)**, and **`14` applied migrations (`0000`–`0013`)**.

Despite strong relational fundamentals (strict `ON DELETE RESTRICT` financial/supplier guards, `bigint` PKR columns, partial unique indexes, and deterministic `ART-` code isolation), line-by-line forensic inspection against all 4 real vendor data models reveals **11 structural P0/P1 schema and domain-model defects** — plus **3 documentation-to-schema drifts**:

| Severity | ID | Structural Defect / Blocker | Affected Schema / Code | Business & Sync Impact |
| :--- | :--- | :--- | :--- | :--- |
| **P0** | `DB-01` | **`group_packages` lacks `upstream_source` column** (present on `group_tickets` and `vendor_sync_items`, absent on `group_packages`). | `web/db/schema/packages.ts`, `web/app/actions/vendor-sync.ts` (L891–945) | Editing `commissionDeductionPkr` in Studio blindly subtracts `commissionDelta` from ALL UpSky `group_packages` rows, pushing UpSky's `49` active `comtype=0` (`non_commission`) net Air Sial packages up to **PKR 22,000 below wholesale invoice cost**. |
| **P0** | `DB-02` | **No immutable booking snapshot (`booking_snapshot_json`) on `applications`, and `childrenWithoutBed` is collapsed into `children`**. | `web/db/schema/applications.ts`, `web/app/actions/public-booking.ts`, `web/lib/domain/voucher-itinerary.ts` | Once a synced package is marked `removed_upstream`, `resolveGroupBookingItineraryWithSync()` (L759 `status = 'published'`) returns `[]`, breaking Tier-2 lookup and falling back to regex on `customer_price_notes` (losing stars/distance/shuttle and breaking on hotel names containing `&`), while flights/baggage read **live** from mutable `group_departures`. |
| **P0** | `DB-03` | **`vendor_sync_runs` and `vendor_sync_settings` tables DO NOT EXIST in PostgreSQL**. | `web/db/schema/suppliers.ts`, `web/lib/vendor-sync-runner/*` | Runner schedules, cursors, cooldowns, drop-ratio breaker streaks, and sync error history exist only in local workstation JSON files (`~/.alramlah-vendor-sync/`). Production PostgreSQL has zero queryable run/failure/breaker history outside unstructured `audit_logs` chunk payloads. |
| **P1** | `DB-04` | **Hardcoded 4-vendor `vendor_adapter` PG `ENUM` (`manual`, `upsky_mcp`, `saer_mcp`, `tfc_mcp`, `jinnah_mcp`)**. | `web/db/schema/suppliers.ts` (L28), `web/lib/validations/vendor-sync.ts` (L247) | Physically blocks onboarding 5th direct vendor **`rahimia_mcp`** at both PostgreSQL enum level and Zod ingestion boundary until DDL migration + ~12 hardcoded union/regex files are updated. |
| **P1** | `DB-05` | **Lossy `CompactHotelTuple` 5-tuple drops `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, and `vendorHotelRef`**. | `web/lib/domain/vendor-sync-compact.ts` (L8–14, L154–160) | Secondary hotel options (`#2..#2000`) inside `vendor_sync_items.payload_json` permanently discard `"or similar"` flags, coordinates, and upstream hotel GUIDs (critical for Rahimia's `12/12` `HotelOid` GUIDs and Jinnah's 100% `orSimilar: true`). |
| **P1** | `DB-06` | **No 3-leg split-stay model (`MAK -> MAD -> MAK`) or asymmetric baggage / whole-room multiple columns on `group_packages` / `group_departures`**. | `web/db/schema/packages.ts` | UpSky's `100%` (`9/9` sampled) 3-leg `MAK -> MAD -> MAK` itineraries collapse into flat `(makkah_nights, madinah_nights)`; `group_departures.baggage_allowance` defaults to `"23-KG Outbound / 46-KG Return"` (wrong for UpSky `46/46` SV and `20/20` PF, and free-text unqueryable); `double=2x`/`triple=3x` multiples exist only in app code, not schema. |
| **P1** | `DB-07` | **No canonical cross-vendor offer / failover table (`canonical_flights` / `vendor_offers`)**. | `web/db/schema/packages.ts`, `web/db/schema/suppliers.ts` | Cross-vendor deduplication runs purely in-memory on every cache miss (`flight-matrix-engine.ts`), leaving losing/backup vendor offers invisible to SQL analytics, Studio price-diff auditing, and automated supplier failover workflows. |
| **P1** | `DB-08` | **No date-span sanity `CHECK` constraint on `group_departures` vs `group_packages.duration_days`**. | `web/db/schema/packages.ts` (L256–259) | `chk_group_departures_seats_and_dates` enforces only `return_date >= departure_date`. Upstream data corruption such as Rahimia's live `UP-101570` (`duration_days = 20` with a **48-day** date span `2027-02-02` to `2027-03-22`) or UpSky's `makkah_nights (14) + madinah_nights (8) = 22 > duration_days (21)` passes PostgreSQL constraints unhindered. |
| **P1** | `DB-09` | **`vendor_catalog_rates` lacks `currency`, `valid_from`, `valid_until`, `is_active` and is disconnected from Custom Builder**. | `web/db/schema/suppliers.ts` (L212–259) | Stores only `primary_net_pkr`/`secondary_net_pkr`/`tertiary_net_pkr` with zero currency column (unsafe for UpSky `trate.php` mixed SAR/PKR routes and Rahimia `.com` SAR hotel tariffs), zero expiry window, and zero `is_active` soft-disable. Also **contradicts prior docs** claiming those columns exist. |
| **P2** | `DB-10` | **`hotels` schema & `hotel_aliases` structural gaps (`available_room_types`, `is_verified` default, global city alias uniqueness, quoted `"imageUrl"`)**. | `web/db/schema/catalog.ts`, `web/db/schema/suppliers.ts` | `hotels.available_room_types` types only `double \| triple \| quad` (missing `sharing`/`quint`); `hotels.is_verified` defaults `true` at SQL DDL level (relying on app code to pass `false`); `hotel_aliases` lacks a unique index on `(supplier_id, vendor_hotel_ref)` needed for Rahimia `HotelOid` GUID lookups; mixed-case `"imageUrl"` creates raw-SQL footguns. |
| **P2** | `DB-11` | **SQL `DEFAULT` values embed stale hardcoded business rates (`sharing_price_pkr = 258299`, `infant_price_pkr = 65000`, `baggage_allowance = '23-KG Outbound / 46-KG Return'`)**. | `web/db/schema/packages.ts` (L108–121, L241) | Creates silent divergence when manual inserts or partial updates rely on DDL defaults (`65,000` infant vs `0` written on `null` net; `258,299` hardcoded legacy promo price). |

### Documentation vs. Actual Schema & Runtime Drift Caught
1. **Runtime PostgreSQL Engine**: `AGENTS.md` and `web/db/AGENTS.md` document "PostgreSQL 16 over Neon Serverless in production", whereas the live managed PostgreSQL instance (`web/.env`) is **PostgreSQL `18.7`** on managed cloud TLS (`aivencloud.com` constrained-pool path in `web/db/index.ts` L27–66, `max: 1` on Vercel).
2. **`inventory_closed_reason` Enum Values**: `_current-repo-sync-and-cdd-audit.md` (L77) lists `sold_out | removed_upstream | manual_closed | expired`, whereas the real PostgreSQL enum in `web/db/schema/packages.ts` (L55–59) and live DB is **`manual_admin | vendor_missing | expired`**.
3. **`vendor_catalog_rates` Columns**: `_current-repo-sync-and-cdd-audit.md` (L81) lists `rateType`, `vendorExternalRef`, `currency`, `ratesJson`, `validFrom`, `validUntil`, `isActive`, whereas the real table in `web/db/schema/suppliers.ts` (L212–259) defines **`rate_kind`, `vendor_ref`, `primary_net_pkr`, `secondary_net_pkr`, `tertiary_net_pkr`, `includes_transport`, `metadata_json`** — with **no** `currency`, `valid_from`, `valid_until`, or `is_active` columns.

---

## 2. Complete Schema Topology (`37` Tables, `43` Enums, `31` Checks, `50` FKs)

```mermaid
erDiagram
  suppliers ||--o{ vendor_sync_items : "supplier_id (RESTRICT)"
  suppliers ||--o{ group_packages : "supplier_id (RESTRICT)"
  suppliers ||--o{ group_tickets : "supplier_id (RESTRICT)"
  suppliers ||--o{ vendor_catalog_rates : "supplier_id (RESTRICT)"
  suppliers ||--o{ hotel_aliases : "supplier_id (SET NULL)"
  suppliers ||--o{ applications : "supplier_id (RESTRICT)"

  vendor_sync_items }o--o| group_packages : "published_package_id (SET NULL)"
  vendor_sync_items }o--o| group_departures : "published_departure_id (SET NULL)"
  vendor_sync_items }o--o| group_tickets : "published_ticket_id (SET NULL)"

  group_packages ||--o{ group_departures : "package_id (RESTRICT)"
  group_packages }o--o| hotels : "makkah_hotel_id (RESTRICT)"
  group_packages }o--o| hotels : "madinah_hotel_id (RESTRICT)"
  group_packages }o--o| airlines : "airline_id (RESTRICT)"

  group_departures }o--|| departure_cities : "departure_city_id (RESTRICT)"
  group_tickets }o--o| departure_cities : "departure_city_id (RESTRICT)"
  group_tickets }o--o| airlines : "airline_id (RESTRICT)"

  hotels ||--o{ hotel_aliases : "hotel_id (CASCADE)"
  hotels ||--o{ vendor_catalog_rates : "hotel_id (SET NULL)"

  applications }o--o| group_packages : "group_package_id (RESTRICT)"
  applications }o--o| group_departures : "group_departure_id (RESTRICT)"
  applications }o--o| group_tickets : "group_ticket_id (RESTRICT)"
  applications }o--o| hajj_packages : "hajj_package_id (RESTRICT)"
  applications ||--o{ application_payments : "application_id (RESTRICT)"
  applications ||--o{ application_hotel_stays : "application_id (CASCADE)"
  applications ||--o{ application_transport_segments : "application_id (CASCADE)"
  applications ||--o{ application_travellers : "application_id (CASCADE)"
  applications ||--o{ application_documents : "application_id (CASCADE)"
```

### 2.1 File-by-File Schema Inventory (`web/db/schema/*.ts`)

| Schema File | Tables (`37`) | Enums (`43`) | Checks (`31`) | Sync Relevance |
| :--- | :---: | :---: | :---: | :--- |
| `suppliers.ts` | 4 (`suppliers`, `vendor_sync_items`, `hotel_aliases`, `vendor_catalog_rates`) | 4 (`vendor_adapter`, `vendor_sync_kind`, `vendor_sync_status`, `vendor_catalog_rate_kind`) | 2 | **Core Sync Hub** |
| `packages.ts` | 4 (`group_packages`, `group_departures`, `group_tickets`, `hajj_packages`) | 5 (`package_tier`, `group_departure_status`, `umrah_package_mode`, `group_ticket_category`, `inventory_closed_reason`) | 6 | **Core Inventory** |
| `catalog.ts` | 8 (`visa_rates`, `airlines`, `departure_cities`, `hotels`, `vehicles`, `transport_sectors`, `transport_rates`, `ziyarat_places`) | 9 (`visa_tier`, `city_name`, `hotel_access_type`, `meal_plan_type`, `room_category`, `room_type`, `vehicle_category`, `vehicle_booking_mode`, `sector_point_type`) | 5 | **Canonical Master & Builder** |
| `applications.ts` | 6 (`applications`, `application_hotel_stays`, `application_transport_segments`, `application_payments`, `application_travellers`, `application_documents`) | 14 (`application_source`, `application_status`, `builder_preset_mode`, `city_sequence`, `flight_route_type`, `cabin_class`, `transport_service_type`, `ziyarat_scope`, `payment_status`, `payment_entry_type`, `payment_method`, `traveller_category`, `pilgrim_document_type`, `pilgrim_document_status`) | 13 | **Booking & Payment Ledger** |
| `audit-logs.ts` | 2 (`audit_logs`, `rate_limit_buckets`) | 0 | 0 | **Append-Only Telemetry & Rate Limit** |
| `settings.ts` | 1 (`agency_settings`) | 0 | 2 | **Forex (`sar_to_pkr_rate`) & Singleton Config** |
| `auth.ts` | 5 (`user`, `session`, `account`, `verification`, `rate_limit`) | 1 (`user_role`) | 0 | Better Auth RBAC |
| `cms.ts` | 4 (`hero_slides`, `testimonials`, `faqs`, `contact_messages`) | 2 (`faq_category`, `message_status`) | 2 | Public CMS & Leads |
| `social-scheduler.ts` | 3 (`social_integrations`, `scheduled_posts`, `scheduled_post_targets`) | 7 (`social_provider`, `social_integration_status`, `social_post_format`, `scheduled_post_type`, `scheduled_post_campaign_stage`, `scheduled_post_status`, `scheduled_post_target_status`) | 1 | Core 5 Social |
| `shared-enums.ts` | 0 | 1 (`markup_mode`) | 0 | Shared enum avoiding ESM circular TDZ |
| `jsonb-parsers.ts` | 0 | 0 | 0 | Runtime Zod guards for JSONB columns |
| `index.ts` | 0 | 0 | 0 | Barrel export |

### 2.2 Migration Lineage Audit (`web/drizzle/0000`–`0013`)
All 14 migrations in `web/drizzle/meta/_journal.json` (`idx: 0..13`) match live `drizzle.__drizzle_migrations` (`id: 1..14`, identical `created_at` timestamps `1792856493665`..`1796800000000`). Key structural inflections:
- **`0002`**: Added `audit_logs`, `trg_audit_logs_immutable` (`BEFORE UPDATE OR DELETE`, SQLSTATE `55000`), `rate_limit_buckets`, `application_payments`, `hajj_packages`, `bigint` PKR upgrades, and 17 `CHECK` constraints.
- **`0007`**: Dropped 17 obsolete tables (`application_quotes`, `whatsapp_*`, `supplier_flyer*`, `marketing_channels`, `post_assets`, `outreach_*`) and 16 enums; introduced `vendor_sync_items`, `group_tickets`, `quint` room tier, and direct financial ledger columns on `applications` (`OD-12`).
- **`0009`**: Hardened `supplier_id` FKs to `ON DELETE RESTRICT` across `applications`, `group_packages`, `group_tickets`, `vendor_sync_items`; added `payment_entry_type` (`payment | refund`), `voided_*`, `chk_applications_single_inventory_target`, and `uq_app_travellers_passport_per_booking`.
- **`0010`**: Added `is_curated_in_studio`, `has_custom_markup`, and `vendor_reported_seats`.
- **`0012`**: Added `'jinnah_mcp'` to `vendor_adapter` (`ALTER TYPE ... ADD VALUE IF NOT EXISTS`).
- **`0013`**: Renamed `upsky_commission_deduction_pkr` → `commission_deduction_pkr`, added `uq_suppliers_vendor_adapter_non_manual`, `hotels.canonical_key` / `is_verified` / `google_maps_url` / `latitude` / `longitude`, created `hotel_aliases` & `vendor_catalog_rates`, added `inventory_closed_reason`, widened `applications.selected_hotel_option_code` to `varchar(160)`, and upgraded all remaining catalog/package/application FKs to `ON DELETE RESTRICT`.

---

## 3. Column-by-Column Forensic Audit of Sync-Relevant Tables

### 3.1 `suppliers` (`web/db/schema/suppliers.ts` L64–111)
| Column | Type / Default | Constraints / Indexes | Audit Assessment |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` PK `defaultRandom()` | PK | Clean. |
| `name`, `slug`, `code_prefix` | `text`, `varchar(64)` UNIQUE, `varchar(12)` | `suppliers_slug_unique` | Clean. `code_prefix` (`UPK`, `SAR`, `TFC`, `JNH`) is internal-only; never serialized publicly. |
| `vendor_adapter` | `vendor_adapter` enum, default `'manual'` | Partial unique `uq_suppliers_vendor_adapter_non_manual` (`WHERE vendor_adapter <> 'manual'`) | **P1 Blocker (`DB-04`)**: Hardcoded 5-value PG enum blocks `rahimia_mcp` (and future suppliers like `fup_tickets_mcp`) without DDL migration. |
| `umrah_markup_mode`, `umrah_markup_value` | `markup_mode`, `integer` default `20000` | `chk_suppliers_markups_non_negative` (`>= 0`) | Clean; however lacks `infant_markup_mode` / `infant_markup_value` and `cwb_markup_value`, causing Jinnah (`umrah_markup_value = 0`) to still add `+2,500` PKR to infants! |
| `ticket_markup_mode`, `ticket_markup_value` | `markup_mode`, `integer` default `4000` | `>= 0` | Clean. |
| `commission_deduction_pkr` | `integer` default `0` | `>= 0` | **Design Flaw**: Scalar single-tier deduction cannot model variable commission slabs or gate itself cleanly without `price_basis` / `supports_commission_deduction` capability flag on `suppliers` (currently hardcoded to `upsky_mcp \|\| jinnah_mcp` in 4 TS files!). |
| `auto_update_published_on_sync` | `boolean` default `true` | — | Clean. |
| `contact_person`, `whatsapp_number`, `phone`, `notes` | nullable text/`varchar(32)` | — | Internal supplier contact metadata. |
| `is_active` | `boolean` default `true` | `idx_supplier_active` | **Operational Trap**: `saer` has `is_active = true` in live PG despite being operationally paused in runner `config.json`. |
| **MISSING** | `last_synced_at`, `last_sync_summary_json`, `price_basis`, `supports_commission_deduction`, `priority_rank` | — | Note: `_current-repo-sync-and-cdd-audit.md` L74 erroneously cited `lastSyncedAt` & `lastSyncSummaryJson` on `suppliers` — **neither column exists in `suppliers.ts`!** |

### 3.2 `vendor_sync_items` (`web/db/schema/suppliers.ts` L117–170) & `vendor-sync-compact.ts`
| Column | Type / Default | Constraints / Indexes | Audit Assessment |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` PK | PK | Clean. |
| `supplier_id` | `uuid` NOT NULL | FK `suppliers(id)` `ON DELETE RESTRICT` | Clean. |
| `item_kind` | `vendor_sync_kind` (`umrah_package \| group_ticket`) | `idx_vendor_sync_status_kind_group` | Clean; does not cover calculator rates (handled in `vendor_catalog_rates`). |
| `vendor_external_ref` | `varchar(160)` NOT NULL | `uq_vendor_sync_supplier_ref (supplier_id, vendor_external_ref)` | **Watchpoint**: UpSky tickets use `upsky-tix:<fixid>`, TFC flights use `tfc:flight:...`, Jinnah uses `UG-*`, Rahimia will use `UG-*` or `GroupOid` GUID (fits cleanly within 160 chars). |
| `flight_group_key` | `varchar(160)` nullable | `idx_vendor_sync_status_kind_group` | Used for Studio grouping; not standardized into a cross-vendor canonical flight key index (no index on `flight_group_key` alone). |
| `upstream_source` | `varchar(64)` nullable | **No index!** | Critical discriminator (`commission` vs `non_commission`, `upsky` vs `ecrm` vs `mct` vs `al-haider` vs `amaar-shoaib`, `jinnah-api-v1`). Lacks index for Studio/reconciliation filtering. |
| `payload_json` | `jsonb` NOT NULL | No GIN index | Stores entire compacted flight payload (`compactHotels`, `compactOptions`, `commissionNormalizedPkr`, `portalMeta`). **Lossy compaction (`DB-05`)**: `CompactHotelTuple` is strictly 5 elements `[name, stars, distanceMeters, isShuttle, road]` — stripping `orSimilar`, `googleMapsUrl`, `latitude`, `longitude`, and `vendorHotelRef`. |
| `status` | `vendor_sync_status` (`staged \| published \| dismissed \| removed_upstream`) | `idx_vendor_sync_status_kind_group` | Clean lifecycle states; however no `quarantined` state for corrupt upstream rows (e.g., Rahimia `UP-101570` 48-day typo or UpSky past-date V2 tickets). |
| `published_package_id`, `published_departure_id`, `published_ticket_id` | nullable `uuid` FKs | `ON DELETE SET NULL`, `idx_vsi_published_pkg`, `idx_vsi_published_tkt` | **Missing index** on `published_departure_id`. `ON DELETE SET NULL` risks silent unlink if a package/ticket is ever hard-deleted. |
| `last_synced_at`, `created_at`, `updated_at` | `timestamptz` | — | **Missing `last_seen_at` vs `payload_hash` column**: Delta-hash lives only in local workstation `state.json`, not in PG, so server-side idempotency cannot skip no-op chunks or force re-ingestion when ingestion logic changes. |

### 3.3 `group_packages` (`web/db/schema/packages.ts` L72–202)
| Column Group | Columns & Types | Constraints / Defaults | Audit Assessment |
| :--- | :--- | :--- | :--- |
| Identity & Routing | `id`, `title`, `slug` (UNIQUE), `tier` (`package_tier`), `package_mode` (`with_flight \| land_only`) | `idx_package_tier`, `idx_package_mode` | Clean. |
| Duration & Nights | `duration_days`, `makkah_nights`, `madinah_nights` (`integer` NOT NULL) | `duration_days >= 1 AND makkah_nights >= 0 AND madinah_nights >= 0` | **P1 Gap (`DB-06`, `DB-08`)**: No `CHECK (makkah_nights + madinah_nights <= duration_days)` (already violated in live DB: `14 + 8 = 22 > 21`!). Cannot represent UpSky's **3-leg `MAK -> MAD -> MAK` split stays** (`stay_legs_json` missing). |
| Foreign Keys | `airline_id`, `makkah_hotel_id`, `madinah_hotel_id`, `supplier_id` (all nullable `uuid`) | All `ON DELETE RESTRICT`; partial unique `uq_group_packages_supplier_ref (supplier_id, vendor_external_ref)` | Strong relational integrity. |
| Lead Hotel Snapshots | `makkah_hotel_name_snapshot`, `makkah_distance_meters`, `makkah_stars`, `makkah_is_shuttle`, `madinah_*` | `stars IS NULL OR BETWEEN 1 AND 5` | **Missing `makkah_or_similar` / `madinah_or_similar` booleans** — 100% of UpSky/Jinnah/Rahimia packages are `"or similar"`, yet `group_packages` cannot store that legally important disclaimer column! |
| Inclusions | `includes_visa` (default `true`), `includes_transport` (default `true`), `includes_ziyarat` (default `true`), `gifted_inclusions` (`jsonb string[]`), `highlights` (`jsonb string[]`) | — | Clean boolean/JSONB structure, **missing `hotel_meal_plan` (`meal_plan_type`) and `in_flight_meal_included` (`boolean`)** (currently lost on packages). |
| Retail Prices (PKR) | `sharing_price_pkr` (**default `258299`**), `quint_price_pkr` (default `0`), `quad_price_pkr`, `triple_price_pkr`, `double_price_pkr`, `child_without_bed_price_pkr` (default `0`), `infant_price_pkr` (**default `65000`**) | `bigint`, all `>= 0` | **P2 Default Footgun (`DB-11`)**: `258299` and `65000` are arbitrary legacy defaults. `infant_price_pkr` writes `0` on `null` net during sync, contradicting the `65000` DDL default. |
| Wholesale Nets (PKR) | `net_sharing_pkr`, `net_quint_pkr`, `net_quad_pkr`, `net_triple_pkr`, `net_double_pkr`, `net_child_without_bed_pkr`, `net_infant_pkr` | Nullable `bigint`, `>= 0` | Clean separation for `T-061` staff redaction. |
| Markup & Sync Provenance | `vendor_external_ref`, `markup_mode`, `markup_value`, `has_custom_markup`, `is_curated_in_studio`, `last_synced_at` | — | **P0 CRITICAL BUG (`DB-01`)**: **Missing `upstream_source` column!** Because `group_packages` has no `upstream_source`, `updateSupplierMarkupAndRecalculateAction` (`web/app/actions/vendor-sync.ts` L891–945) cannot distinguish UpSky `commission` vs `non_commission` rows and subtracts `commissionDelta` from ALL rows. Also missing `room_occupancy_rules_json` (UpSky/TFC enforce `double = 2x`, `triple = 3x` exact multiples). |
| Curated Matrix | `multi_hotel_options` (`jsonb`) | Default `[]` | Only populated for Studio-curated bundles (`0/411` live rows currently). Type in `packages.ts` & `jsonb-parsers.ts` **omits** `childWithoutBedPricePkr`, `infantPricePkr`, `netChildWithoutBedPkr`, `netInfantPkr`, `makkahNights`, `madinahNights`, `orSimilar`, and canonical `makkahHotelId`/`madinahHotelId`. |

### 3.4 `group_departures` (`web/db/schema/packages.ts` L204–261)
| Column | Type / Default | Constraints / Indexes | Audit Assessment |
| :--- | :--- | :--- | :--- |
| `id`, `package_id`, `batch_code` | `uuid`, `uuid` FK (`RESTRICT`), `varchar(32)` UNIQUE | `idx_departure_package`, `group_departures_batch_code_unique` | Clean `ART-UF-XXXXXXXX` neutral masking. |
| `departure_city_id` | `uuid` NOT NULL | FK `departure_cities(id)` `ON DELETE RESTRICT` | Clean. |
| `departure_date`, `return_date` | `date` NOT NULL | `idx_departure_date`, `return_date >= departure_date` | **P1 Gap (`DB-08`)**: No date-span guard against `group_packages.duration_days` (allows Rahimia `UP-101570` 48-day typo). No unique constraint on `(package_id, departure_date, return_date)` or `(package_id, vendor_external_ref)`. |
| `total_seats`, `booked_seats`, `vendor_reported_seats` | `integer` | `total_seats > 0 AND booked_seats >= 0 AND booked_seats <= total_seats AND (vendor_reported_seats IS NULL OR vendor_reported_seats >= 0)` | Clean `SELECT ... FOR UPDATE` seat-hold invariants (`T-022`). Note: when closed (`vendor_missing`), `total_seats` stays `>= 1` (due to `total_seats > 0` check) while `vendor_reported_seats` becomes `0`, creating `85/85` closed rows where `vendor_reported_seats <> total_seats`. |
| `status`, `closed_reason` | `group_departure_status`, `inventory_closed_reason` (`manual_admin \| vendor_missing \| expired`) | `idx_departure_status` | **No composite index** on `(status, departure_date)` for public active-board queries! |
| `*_price_override_pkr` | 5 nullable `bigint` columns (`quad..quint`) | **Missing non-negative `CHECK` constraint!** | None of the 5 override columns are checked `>= 0` in `chk_group_departures_seats_and_dates`! |
| `outbound_flight_number`, `return_flight_number`, `flight_schedule_summary`, `routing_note`, `baggage_allowance` | `text` (`baggage_allowance` default `'23-KG Outbound / 46-KG Return'`) | — | **P1 Gap (`DB-06`)**: No structured `outbound_departure_time`, `outbound_arrival_time`, `outbound_arrives_next_day`, `return_departure_time`, `return_arrival_time`, `outbound_baggage_kg`, `return_baggage_kg`, `arrival_airport_code` (`JED`/`MED`), `is_direct` columns! Everything is flattened into opaque `flight_schedule_summary` & `baggage_allowance` strings. |

### 3.5 `group_tickets` (`web/db/schema/packages.ts` L267–353)
| Column | Type / Default | Constraints / Indexes | Audit Assessment |
| :--- | :--- | :--- | :--- |
| `id`, `slug`, `ticket_code` | `uuid`, `text` UNIQUE, `varchar(48)` UNIQUE | `ART-TK-...` | Clean. |
| `category` | `group_ticket_category` (`umrah \| ksa_one_way \| uae_one_way \| gulf_other \| uk_other`) | `idx_group_tickets_category_active` | **Granularity Gap**: Oman (`MCT`/`SLL`), Bahrain (`BAH`), Qatar (`DOH`), and Kuwait (`KWI`) are lumped into `gulf_other`, preventing corridor-level SEO/filtering parity with TFC's 287 `mct` tickets. |
| `is_round_trip`, `origin_code`, `destination_code`, `sector` | `boolean`, `varchar(8)`, `varchar(64)` | `NOT is_round_trip OR (return_date IS NOT NULL AND return_date >= outbound_date)` | Clean round-trip invariant. |
| `outbound_flight_number`, `outbound_date`, `outbound_time`, `return_*`, `baggage_allowance`, `meal_included` | `varchar`/`date`/`text`/`boolean` | `idx_group_tickets_outbound_date` | Better structured than `group_departures` (has `outbound_time`, `return_time`, `meal_included`), though still lacks `outbound_arrival_time`, `outbound_baggage_kg`, `return_baggage_kg`, and `is_direct`. |
| `total_seats`, `booked_seats`, `vendor_reported_seats`, `status`, `closed_reason`, `is_active` | `integer`, enums, `boolean` | `total_seats > 0`, `booked_seats <= total_seats` | **Live Hygiene Bug**: Reconciliation closes missing tickets by setting `status = 'closed'`, `closed_reason = 'vendor_missing'`, **leaving `is_active = true`** (unlike `group_packages`, which sets `is_active = false`). |
| `adult_price_pkr`, `child_price_pkr`, `infant_price_pkr`, `net_*` | `bigint` | `adult_price_pkr > 0`, others `>= 0` | Clean. |
| `supplier_id`, `vendor_external_ref`, `upstream_source` | FK (`RESTRICT`), `varchar(160)`, `varchar(64)` | `uq_group_tickets_supplier_ref` | **Consistent**: `group_tickets` *does* have `upstream_source` (unlike `group_packages`!). |

### 3.6 `hotels`, `hotel_aliases` & `vendor_catalog_rates` (`catalog.ts` L173–252, `suppliers.ts` L181–259)
- **`hotels`**:
  - `canonical_key` (`varchar(160)` NOT NULL) + `uq_hotels_city_canonical_key (city, canonical_key)`: Good canonical anchor.
  - `"imageUrl"` (quoted mixed-case column name in PostgreSQL, NOT `image_url`): Persistent raw-SQL hazard (also present on `vehicles` and `ziyarat_places`).
  - `available_room_types` (`jsonb`, typed `("double" | "triple" | "quad")[]`): **Missing `"sharing"` and `"quint"`** despite `room_type` enum supporting all 5 tiers.
  - `is_verified` (`boolean` NOT NULL **default `true`**): Dangerous DDL default — any insert omitting `isVerified` automatically exposes an uncurated hotel on public `/hotels/[city]/[slug]` SEO spokes and `sitemap.ts`! Should default `false` in SQL.
  - `sharing_price_sar`, `room_price_sar`, `quad_price_sar`, `triple_price_sar`, `double_price_sar`, `valid_from`, `valid_until`: Manual SAR rates used by Custom Builder — completely disconnected from `vendor_catalog_rates` (`DB-09`).
  - `chk_hotels_coordinates`: Properly enforces all-or-nothing `(lat IS NULL AND lng IS NULL) OR (valid range)`. However, `google_maps_url` has **no `CHECK` or uniqueness constraint** (in live DB, 2 distinct Madinah hotels share the exact same Google Maps CID!).
- **`hotel_aliases`**:
  - `uq_hotel_aliases_city_normalized (city, normalized_alias)` enforces global city-wide uniqueness per normalized alias string, which is good for deterministic Tier-1 lookup.
  - **Missing unique index on `(supplier_id, vendor_hotel_ref)`** (currently only a non-unique B-tree `idx_hotel_aliases_supplier_ref`): Rahimia exposes deterministic `12/12` XPO `HotelOid` GUIDs and TFC exposes Mongo ObjectIds; without a unique partial index `WHERE supplier_id IS NOT NULL AND vendor_hotel_ref IS NOT NULL`, supplier GUID lookup cannot serve as an authoritative Tier-0 resolver!
  - `supplier_id` uses `ON DELETE SET NULL` (inconsistent with `ON DELETE RESTRICT` on all other supplier FKs).
- **`vendor_catalog_rates`**:
  - Actual columns: `id`, `supplier_id` (`RESTRICT`), `rate_kind` (`hotel_nightly | umrah_visa | transport_route`), `vendor_ref`, `hotel_id` (`SET NULL`), `city`, `title`, `route_or_vehicle`, `primary_net_pkr`, `secondary_net_pkr`, `tertiary_net_pkr`, `includes_transport`, `metadata_json`, `last_synced_at`, `created_at`, `updated_at`.
  - **Missing columns (`DB-09`)**: `currency` (`PKR | SAR | USD`), `original_primary_amount`, `exchange_rate_used`, `valid_from`, `valid_until`, `is_active`, `room_type_label`. Without `currency` and `valid_from`/`valid_until`, UpSky's mixed SAR/PKR `trate.php` routes (`350–600 SAR` vs `25,000/40,000 PKR`) and Rahimia `.com`'s seasonal `75–295 SAR` hotel tariffs cannot be stored safely without currency-confusion bugs.

### 3.7 `applications`, `application_payments`, `audit_logs` & `agency_settings`
- **`applications` (`web/db/schema/applications.ts` L162–354)**:
  - Strong invariants: `chk_applications_traveller_invariants` (`total_passport_count = adults + children + infants`, `bed_and_seat_count = adults + children`), `chk_applications_financials_non_negative`, `chk_applications_single_inventory_target` (`group_departure_id IS NULL OR group_ticket_id IS NULL`).
  - **Gaps**:
    1. **No `booking_snapshot_json` (`jsonb`)** to freeze customer-facing & supplier-facing booking details at booking time (`DB-02`).
    2. **No `children_without_bed` (`integer`) column** — `public-booking.ts` L696 stores `children = childrenWithBed + childrenWithoutBed` in one integer, erasing bed count (`adults + childrenWithBed`) vs flight seat count (`adults + childrenWithBed + childrenWithoutBed`) from structured SQL!
    3. **No `vendor_external_ref_snapshot` or `upstream_source_snapshot`** — if a customer books a multi-hotel option (`OPT-XXXXXXXX`), the upstream vendor package code (e.g., `UP-116213`, `UP-101570`, `upsky:pkg:745:hotel:12`) is NEVER stored directly on `applications`!
    4. **No `supplier_pnr` / `vendor_booking_ref` column** (for post-issuance B2B operational reconciliation, strictly super_admin/staff-gated).
- **`application_payments` (`web/db/schema/applications.ts` L448–490)**:
  - Excellent ledger hygiene: `ON DELETE RESTRICT` on `application_id`, `entry_type` (`payment | refund`), `amount_pkr > 0`, `voided_at` requires `length(btrim(void_reason)) >= 5`.
- **`audit_logs` (`web/db/schema/audit-logs.ts` L19–41)**:
  - Protected by `trg_audit_logs_immutable` (`BEFORE UPDATE OR DELETE`, SQLSTATE `55000`).
  - Currently overloaded as the ONLY PostgreSQL record of vendor sync chunks (`220` rows of `vendor_sync.api_ingested`), storing no run ID, no cycle duration, no drop-breaker state, no HTTP status/cooldown events, and no per-phase failures (`DB-03`).
- **`agency_settings` (`web/db/schema/settings.ts` L14–83)**:
  - Enforces singleton via `chk_agency_settings_singleton (id = 'default')` and `sar_to_pkr_rate > 0`. Currently holds `sar_to_pkr_rate = 75.0000`, which is used for Custom Builder SAR conversions (note: TFC uses `77` ROE and UpSky uses `75/76` ROE).

### 3.8 `jsonb-parsers.ts` Audit (`web/db/schema/jsonb-parsers.ts`)
- `privateRoomAllocationSchema` (L11–15): Validates `{ double, triple, quad }` only — **omits `quint`**.
- `multiHotelOptionSchema` (L19–39): Validates `sharing`, `quint`, `quad`, `triple`, `double` retail/net prices, **but omits** `childWithoutBedPricePkr`, `infantPricePkr`, `netChildWithoutBedPkr`, `netInfantPkr`, `makkahNights`, `madinahNights`, `orSimilar`, `makkahHotelId`, `madinahHotelId`, and `upstreamSource`.
- **Missing parser**: There is **no** Zod runtime parser in `jsonb-parsers.ts` for `vendor_sync_items.payload_json` or `vendor_catalog_rates.metadata_json` (compaction/expansion relies on ad-hoc type guards in `vendor-sync-compact.ts`).

---

## 4. Vendor Provenance & Metadata Preservation Matrix (All 4 Vendors + SAER)

Cross-referencing every live vendor field proven in [_cross-vendor-comparison.md](../../vendors/_cross-vendor-comparison.md) against our PostgreSQL schema:

| Upstream Vendor Attribute | Real-World Vendor Reality | Stored Relationally? | Stored in JSONB? | Status / Loss Forensic Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Supplier (`vendor`)** | UpSky / TFC / Jinnah / Rahimia / SAER | `suppliers.vendor_adapter` | — | **Preserved** (blocked for Rahimia until enum migrated). |
| **Upstream External ID** | `UPV<n>`+`(pkg,hotel)`, `ecrm_<Oid>`, `UG-*`/`UP-*`, `fixid` | `vendor_external_ref` (flight level) | `compactOptions[0]` (`optionRef`) | **Partially Preserved**: Flight-level ref stored on `group_packages`; option-level `UP-*` ref only inside `vendor_sync_items.payload_json` — **lost on `applications`**. |
| **`upstreamSource` / Price Basis** | UpSky `comtype=0/1` (`non_commission` vs `commission`), TFC `upsky`/`ecrm`/`mct`/`al-haider`/`amaar-shoaib` | `vendor_sync_items.upstream_source`, `group_tickets.upstream_source` | `payload_json.upstreamSource`, `payload_json.portalMeta.priceBasis` | **P0 BROKEN ON `group_packages` (`DB-01`)**: Absent from `group_packages`; causes Studio commission edit corruption on UpSky `comtype=0`. |
| **Group Code vs Package Code** | FUP/Jinnah `UG-*` + `UP-*`, Rahimia `UG-*` (`GroupOid`) + `UP-*` (`Oid`) | `vendor_external_ref` stores group or flight ref; `batch_code` is masked `ART-UF-*` | `optionRef` in `compactOptions` | **Preserved in `vsi`**, absent from relational columns & `applications`. |
| **3-Leg Split Stays (`MAK -> MAD -> MAK`)** | UpSky: `9/9` (`100%`) sampled packages across `15d`/`21d`/`28d` are 3-leg split stays! | **NO** (only scalar `makkah_nights`, `madinah_nights`) | **NO** (`compactOptions` tuple has only `[makkahNights, madinahNights]`) | **SILENTLY LOST (`DB-06`)**: Middle Madinah leg dates & Makkah Leg-1 vs Leg-3 split nights are completely erased! |
| **`orSimilar` Disclaimer** | UpSky `100%`, Jinnah `16/16` (`100%`), Rahimia `"SIMILER"` | **NO** (absent on `group_packages`) | **STRIPPED** by `CompactHotelTuple` (5-tuple drops `orSimilar`!) | **SILENTLY LOST (`DB-05`)**: Only preserved on top-level `payload_json.makkahHotel` if not compacted; dropped for ALL `compactHotels` entries! |
| **Hotel Coordinates & Maps URL** | Jinnah `/hotels` has lat/lng/images; TFC/Rahimia `HotelOid` | `hotels.latitude`, `longitude`, `google_maps_url` | **STRIPPED** by `CompactHotelTuple`! | **SILENTLY LOST (`DB-05`)** for secondary options (`#2..#2000`) unless matched to pre-enriched `hotels` row. |
| **Vendor Hotel GUID (`HotelOid`)** | Rahimia `12/12` XPO `HotelOid` GUIDs; TFC Mongo `_id` | `hotel_aliases.vendor_hotel_ref` (non-unique) | **NO** | **Under-indexed**: Not uniquely constrained per `(supplier_id, vendor_hotel_ref)` and absent from `compactHotels`. |
| **Asymmetric OB vs IB Baggage** | UpSky pkgs `46/46` SV vs tickets `23/46` SV & `20/30` PA; Jinnah `23/46` SV & `20/30` PA; Rahimia `9P` `20/30` | Free-text `baggage_allowance` (default `"23-KG Outbound / 46-KG Return"`) | `outboundFlight.baggage`, `returnFlight.baggage` | **Unstructured (`DB-06`)**: Cannot filter/compare OB vs IB kg in SQL; default string mislabels `46/46` and `20/20` if null. |
| **In-Flight Meals vs Hotel Meal Plan** | UpSky/TFC `upsky` `"Meal Included"` (RO hotel); Rahimia `0=R/O..Iftar` enum | `group_tickets.meal_included` ONLY (absent on `group_packages` & `group_departures`) | `outboundFlight.mealIncluded` | **Lost on `group_packages`/`group_departures`**: Hotel meal plan (`room_only`..`full_board`) is never persisted on group packages. |
| **Whole-Room Occupancy Multiples** | UpSky: `double=2x`, `triple=3x`; TFC: exact `Double=2..Quint=5` multiples | **NO** | **NO** | **SILENTLY LOST (`DB-06`)**: `public-booking.ts` checks `>= minBeds` (`2` for double, `3` for triple) — **allowing `3` pax in a Double room** (`3 >= 2`), which both UpSky & TFC reject because `3 % 2 !== 0`! |
| **Inclusions (`Visa`, `Transport`, `Ziyarat`, `Gifts`)** | UpSky `visa_type="transport"` (`111/123` trap); TFC `ecrm` `visa:null`/`transports:[]`; Jinnah/FUP 4 free Ziyarats | `includes_visa`, `includes_transport`, `includes_ziyarat`, `gifted_inclusions` | `payload_json.includes*`, `giftedInclusions` | **Schema OK, Upstream Mapping Broken** (see Report 02: `100%` TFC `ecrm` `visa=false/transport=false`, `90.2%` UpSky `transport=false`). |
| **Backup / Losing Vendor Offers** | `23` active cross-vendor overlapping flights (`56` rows) + `33` duplicate ticket groups | Separate `group_packages` / `group_tickets` rows per supplier | `vendor_sync_items` per supplier | **No Canonical Grouping Table (`DB-07`)**: Dedup & cheapest-winner selection happen only in-memory in `flight-matrix-engine.ts`; no SQL view/table records winning vs backup offers or price-history trends. |
| **CWB & Infant Net/Retail** | Jinnah 100% (`180k–210k` CWB, `75k–78k` infant); UpSky `72k` infant (`37k+35k` in checkout); TFC/Rahimia `0` | `group_packages.*_price_pkr` & `net_*_pkr` | `compactOptions[10..11]` | **Schema OK**, but DDL default `65000` diverges from `0`-on-null write, and Jinnah infant gets unintended `+2,500` markup. |

---

## 5. Multi-Vendor Dedup Constraints, Foreign Keys & Cascade Integrity Audit

### 5.1 Unique & Partial Unique Indexes Governing Deduplication
1. `uq_suppliers_vendor_adapter_non_manual` (`suppliers(vendor_adapter) WHERE vendor_adapter <> 'manual'`): Prevents duplicate supplier rows per MCP adapter.
2. `uq_vendor_sync_supplier_ref` (`vendor_sync_items(supplier_id, vendor_external_ref)`): Guarantees idempotent upserts per vendor.
3. `uq_group_packages_supplier_ref` (`group_packages(supplier_id, vendor_external_ref) WHERE supplier_id IS NOT NULL AND vendor_external_ref IS NOT NULL`): Prevents duplicate published packages for the same vendor external ref.
4. `uq_group_tickets_supplier_ref` (`group_tickets(supplier_id, vendor_external_ref) WHERE supplier_id IS NOT NULL AND vendor_external_ref IS NOT NULL`): Prevents duplicate published tickets for the same vendor external ref.
5. `uq_hotels_city_canonical_key` (`hotels(city, canonical_key)`) and `uq_hotel_aliases_city_normalized` (`hotel_aliases(city, normalized_alias)`): Prevents duplicate canonical keys/aliases within a city.
6. `uq_vendor_catalog_rates_supplier_kind_ref` (`vendor_catalog_rates(supplier_id, rate_kind, vendor_ref)`): Guarantees idempotent calculator rate upserts.

**Missing Indexes & Uniqueness Gaps**:
- `group_departures` has **NO** unique constraint on `(package_id, departure_date, return_date)` or `(package_id, vendor_external_ref)` — only `batch_code` is unique.
- `group_departures` has **NO** composite index on `(status, departure_date)` (public flight board filters on both!).
- `group_tickets` has **NO** composite index on `(is_active, status, outbound_date)` (public ticket board filters on all three!).
- `vendor_sync_items` has **NO** index on `(supplier_id, status, item_kind, upstream_source)` or on `published_departure_id`.
- `hotel_aliases` has **NO** unique index on `(supplier_id, vendor_hotel_ref)` (`idx_hotel_aliases_supplier_ref` is non-unique).

### 5.2 Foreign Key Delete Semantics Audit (`50` FKs Verified Live)
- **Financial & Booking Protection (`ON DELETE RESTRICT` — 29 FKs)**:
  - `applications` → `group_packages`, `group_departures`, `group_tickets`, `hajj_packages`, `suppliers`, `departure_cities`, `airlines`, `vehicles` (`RESTRICT`).
  - `application_payments` → `applications` (`RESTRICT`).
  - `group_departures` → `group_packages`, `departure_cities` (`RESTRICT`).
  - `group_packages` → `suppliers`, `airlines`, `hotels` (Makkah & Madinah) (`RESTRICT`).
  - `group_tickets` → `suppliers`, `airlines`, `departure_cities` (`RESTRICT`).
  - `vendor_sync_items` → `suppliers` (`RESTRICT`).
  - `vendor_catalog_rates` → `suppliers` (`RESTRICT`).
  - `application_hotel_stays` → `hotels` (`RESTRICT`).
  - `application_transport_segments` → `transport_sectors`, `vehicles` (`RESTRICT`).
- **Child Lifecycle Cascade (`ON DELETE CASCADE` — 8 FKs)**:
  - `hotel_aliases.hotel_id` → `hotels(id)`, `application_hotel_stays/transport_segments/travellers/documents.application_id` → `applications(id)`, `application_documents.traveller_id` → `application_travellers(id)`, `scheduled_post_targets.scheduled_post_id` → `scheduled_posts(id)`, `session/account.user_id` → `user(id)`.
- **Decoupled Optional References (`ON DELETE SET NULL` — 13 FKs)**:
  - `vendor_sync_items.published_package_id`, `published_departure_id`, `published_ticket_id` (`SET NULL`): **Risk**: If an admin manually deletes an unused `group_packages` row, `vendor_sync_items.published_package_id` becomes `NULL` while `status` remains `'published'` (unless explicitly cleaned in code).
  - `hotel_aliases.supplier_id` (`SET NULL`) and `vendor_catalog_rates.hotel_id` (`SET NULL`).
  - All `user.id` audit/staff columns (`SET NULL`).

---

## 6. Inquiry & Booking Snapshot Immutability Audit (`applications`)

When a pilgrim books a Group Umrah Package (`public-booking.ts` L499–770) or Group Air Ticket (`public-booking.ts` L772–936), what survives unchanged vs. what **silently mutates or breaks** when a subsequent vendor sync updates prices/hotels/flights or marks inventory `removed_upstream`?

| Booking Attribute | Where Stored on `applications` | Behavior When Upstream Package/Flight Updates or Closes (`removed_upstream`) | Verdict |
| :--- | :--- | :--- | :--- |
| **Agreed Retail Total, Deposit, Net Cost, Commission** | `agreed_total_pkr`, `deposit_required_pkr`, `supplier_net_cost_pkr`, `commission_pkr` | **IMMUTABLE** — frozen at insert time. | **SAFE** |
| **Service Inclusion Booleans** | `include_visa`, `include_flights`, `include_hotels`, `include_transport`, `include_ziyarat` | **IMMUTABLE** — frozen at insert time (though currently seeded with `false` on TFC `ecrm` / UpSky transport bugs!). | **SAFE (Schema)** |
| **KSA Dates & Duration** | `ksa_arrival_date`, `ksa_departure_date`, `total_ksa_days` | Stored on `applications`, **HOWEVER `voucher-itinerary.ts` L635–636 ignores them and reads LIVE `groupDeparture.departureDate` / `returnDate`!** | **MUTATES ON VOUCHER** |
| **Flight Numbers, Schedule, Baggage** | **NOT stored structurally** (only concatenated into free-text `customer_price_notes`) | **`voucher-itinerary.ts` L637–645 reads LIVE from `group_departures` / `group_tickets`!** If vendor sync updates flight number, time, or baggage, confirmed booking vouchers silently change! | **P0 MUTATES** |
| **Selected Multi-Hotel Option (Name, Stars, Distance, Shuttle, Split Nights)** | Only `selected_hotel_option_code` (`OPT-XXXXXXXX`) + free-text `[Option OPT-XXXX: Makkah & Madinah]` in `customer_price_notes` | **P0 BREAKS ON REMOVAL (`DB-02`)**: `resolveGroupBookingItineraryWithSync()` (`voucher-itinerary.ts` L759) queries `vendor_sync_items WHERE status = 'published'`! The moment the flight expires or is marked `removed_upstream`, Tier 2 returns `[]` → falls back to Tier 3 regex on `customer_price_notes` (loses stars, distance, shuttle; splits on ` & ` which **corrupts hotel names containing `&`** like `"Mövenpick Hotel & Residences"`) → if admin edits `customer_price_notes`, falls back to Tier 4 (`group_packages` lead hotel = **WRONG HOTEL ON PILGRIM VOUCHER!**). | **P0 CRITICAL** |
| **Upstream Vendor Package / Option Ref (`UP-116213`, `UP-101234`, `upsky:pkg:745`)** | **NOT STORED** (`supplier_id` only) | Once `vendor_sync_items.payload_json` is overwritten or pruned on re-sync, the exact upstream package ref behind `OPT-XXXXXXXX` is **irrecoverably lost** — staff cannot identify which hotel combo to purchase on the B2B portal! | **P0 CRITICAL** |
| **Child-With-Bed vs Child-Without-Bed Split** | Collapsed into single `children` integer (`public-booking.ts` L696) | Structured SQL loses `children_with_bed` vs `children_without_bed`; impossible to audit room-bed allocation or auto-recalculate partial refunds from columns. | **P1 DATA LOSS** |
| **Custom Builder Stays & Transport** | Normalized child tables `application_hotel_stays` & `application_transport_segments` | Hotel/vehicle IDs protected by `ON DELETE RESTRICT`, **but no rate snapshot columns** on stays/segments (`rate_sar_snapshot`, `hotel_name_snapshot` missing — live hotel name/distance renames mutate historical quotes!). | **P2 MUTATES** |

---

## 7. Hardcoded Enums, Constraints & 5th-Vendor (`rahimia_mcp`) Blockers

| Artifact | Current Definition | Why It Blocks 5th Vendor (`rahimia_mcp`) or Real Vendor Semantics |
| :--- | :--- | :--- |
| `vendor_adapter` PG `ENUM` (`suppliers.ts` L28) | `'manual', 'upsky_mcp', 'saer_mcp', 'tfc_mcp', 'jinnah_mcp'` | Rejects `'rahimia_mcp'` (and future `'fup_tickets_mcp'`) until `ALTER TYPE "public"."vendor_adapter" ADD VALUE IF NOT EXISTS 'rahimia_mcp'` is migrated. |
| `alRamlahVendorSyncPayloadV2Schema` (`validations/vendor-sync.ts` L247) | `z.enum(["upsky", "saer", "tfctours", "jinnah"])` | Rejects `vendor: "rahimia"` with HTTP `400` at `POST /api/admin/vendor-sync`. |
| Commission Gate (`vendor-sync.ts` L3047, `actions/vendor-sync.ts` L868, `flight-matrix-engine.ts` L1223) | Hardcoded `vendorAdapter === "upsky_mcp" \|\| vendorAdapter === "jinnah_mcp"` | Prevents any future gross-commission supplier from using Studio commission deduction without editing 4 files; should be driven by a boolean column `suppliers.supports_commission_deduction` + per-package `upstream_source` / `price_basis`. |
| `room_type` PG `ENUM` (`catalog.ts` L42, live PG L478) | Live PG enum sort order: `{sharing, double, triple, quint, quad}` | `0007` ran `ALTER TYPE room_type ADD VALUE 'quint' BEFORE 'quad'`, leaving `double` & `triple` before `quint` & `quad` in PG enum ordering — any `ORDER BY room_type` produces non-monotonic occupancy order! |
| `hotels.available_room_types` (`catalog.ts` L189) | `("double" \| "triple" \| "quad")[]` | Cannot represent `sharing` or `quint` availability on hotel records. |
| `group_ticket_category` PG `ENUM` (`packages.ts` L47) | `umrah \| ksa_one_way \| uae_one_way \| gulf_other \| uk_other` | Conflates Oman, Bahrain, Qatar, and Kuwait into `gulf_other`. |
| `chk_group_departures_seats_and_dates` (`packages.ts` L257) | `return_date >= departure_date` only | Fails to catch Rahimia's `UP-101570` (`20N` with 48-day return span) or expired past departures at DB layer. |
| `chk_group_packages_durations_and_prices` (`packages.ts` L194) | `duration_days >= 1 AND makkah_nights >= 0 AND madinah_nights >= 0` | Fails to enforce `makkah_nights + madinah_nights <= duration_days` (violated in live DB by `14 + 8 = 22 > 21`). |
| `chk_group_tickets_seats_and_prices` (`packages.ts` L345) | `adult_price_pkr > 0` | Blocks any future on-request (`0`) group ticket staging if ever desired (currently safe for priced tickets). |

---

## 8. Prioritized Next-Gen Schema Evolution Roadmap (Zero-Downtime Additive DDL)

Because live `applications` currently has **`0` rows** (see Report 02), **now is the optimal zero-migration-risk window** to apply these additive DDL upgrades in Migration `0014`:

### P0 — Immediate Integrity & Pricing Safety
1. **Add `upstream_source` & `price_basis` to `group_packages`**:
   - `ALTER TABLE group_packages ADD COLUMN upstream_source varchar(64);`
   - `ALTER TABLE group_packages ADD COLUMN price_basis varchar(32);` (`b2b_net | commission_gross | public_retail`)
   - Backfill from `vendor_sync_items.upstream_source` via `published_package_id`; add index `(supplier_id, upstream_source)`.
   - Gate `updateSupplierMarkupAndRecalculateAction` strictly to `upstream_source !== 'non_commission' AND price_basis === 'commission_gross'`.
2. **Add Immutable Booking Snapshot & CWB Column on `applications`**:
   - `ALTER TABLE applications ADD COLUMN booking_snapshot_json jsonb;` (freezing `packageTitle`, `supplierAdapter`, `vendorExternalRef`, `upstreamSource`, `optionRef`, `optionCode`, `makkahHotel` `{id, name, stars, distanceMeters, isShuttle, orSimilar, nights}`, `madinahHotel`, `stayLegs`, `flight` `{airline, outboundNo, returnNo, depDate, retDate, depTime, retTime, baggage, mealIncluded}`, `unitRetailPkr`, `unitNetPkr`, `cwbRetailPkr`, `infantRetailPkr`, `inclusions`, `giftedInclusions`, `capturedAtIso`).
   - `ALTER TABLE applications ADD COLUMN children_without_bed integer NOT NULL DEFAULT 0;` with `CHECK (children_without_bed >= 0 AND children_without_bed <= children)`.
   - Update `voucher-itinerary.ts` to read `booking_snapshot_json` as **Tier 0 (authoritative immutable truth)** before touching live `group_packages`/`vendor_sync_items`/`group_departures`.
3. **Create `vendor_sync_runs` & `vendor_sync_settings` Tables**:
   - `vendor_sync_runs`: `id`, `supplier_id` (FK `RESTRICT`), `run_id`, `phase` (`phase1_fast | phase2_deep | manual | reconcile`), `status` (`running | succeeded | partial | cooldown | drop_breaker_suppressed | failed`), `started_at`, `finished_at`, `http_status`, `cooldown_until`, `items_fetched`, `items_changed`, `items_staged`, `items_published`, `items_quarantined`, `items_closed`, `drop_ratio_prev`, `drop_ratio_curr`, `error_summary`, `metrics_json`.
   - `vendor_sync_settings`: Singleton or per-supplier control plane (`enabled`, `window_start_pkt`, `window_end_pkt`, `cadence_minutes`, `max_flights_per_cycle`, `drop_breaker_threshold`, `active_cooldown_until`, `updated_by_user_id`, `updated_at`), replacing workstation-only `config.json` blind spots.

### P1 — 5th-Vendor (`rahimia_mcp`), 3-Leg Stays, Quarantine & Canonical Multi-Vendor Offers
4. **Onboard `rahimia_mcp` + Quarantine Status**:
   - `ALTER TYPE vendor_adapter ADD VALUE IF NOT EXISTS 'rahimia_mcp';`
   - `ALTER TYPE vendor_sync_status ADD VALUE IF NOT EXISTS 'quarantined';`
   - Add `suppliers.supports_commission_deduction boolean NOT NULL DEFAULT false` and `suppliers.default_price_basis varchar(32) NOT NULL DEFAULT 'b2b_net'` and `suppliers.priority_rank integer NOT NULL DEFAULT 100` (so Direct > Reseller precedence is DB-driven, not hardcoded).
5. **Preserve 3-Leg Stays, Baggage, Meals, `orSimilar`, & Whole-Room Multiples**:
   - `group_packages`: add `stay_legs_json jsonb DEFAULT '[]'::jsonb NOT NULL` (`[{city, hotelName, hotelId, nights, order}]`), `makkah_or_similar boolean NOT NULL DEFAULT false`, `madinah_or_similar boolean NOT NULL DEFAULT false`, `hotel_meal_plan meal_plan_type NOT NULL DEFAULT 'room_only'`, `in_flight_meal_included boolean`, `room_occupancy_rules_json jsonb` (`{doubleMultiple: 2, tripleMultiple: 3}`).
   - `group_departures`: add `outbound_baggage_kg integer`, `return_baggage_kg integer`, `outbound_time varchar(16)`, `return_time varchar(16)`, `arrival_airport_code varchar(8) DEFAULT 'JED'`, non-negative `CHECK` on all 5 `*_price_override_pkr` columns, and composite index `(status, departure_date)`.
   - `vendor-sync-compact.ts` v2 tuple: extend `CompactHotelTuple` to preserve `orSimilar`, `latitude`, `longitude`, `googleMapsUrl`, and `vendorHotelRef` (backward-compatible reader for 5-tuples).
6. **Harden `hotel_aliases`, `hotels` & `vendor_catalog_rates`**:
   - Add partial unique index `uq_hotel_aliases_supplier_vendor_ref ON hotel_aliases (supplier_id, vendor_hotel_ref) WHERE supplier_id IS NOT NULL AND vendor_hotel_ref IS NOT NULL` (enabling Tier-0 exact GUID match for Rahimia `12/12` `HotelOid`s).
   - Change `hotels.is_verified` SQL default from `true` to `false`; widen `hotels.available_room_types` TS type to include `"sharing"` and `"quint"`.
   - Extend `vendor_catalog_rates` with `currency varchar(3) NOT NULL DEFAULT 'PKR'`, `original_primary_amount numeric(12,2)`, `valid_from date`, `valid_until date`, `is_active boolean NOT NULL DEFAULT true`.
   - Remove hardcoded legacy defaults on `group_packages.sharing_price_pkr` (`258299` → `0`) and `group_packages.infant_price_pkr` (`65000` → `0`).
7. **Canonical Multi-Vendor Offer View / Table (Optional Phase 2)**:
   - Add `canonical_flight_key varchar(160)` indexed on `group_departures` and `group_tickets` (deterministic `ORIGIN:DEST:DEP:RET:OB_FLT:RET_FLT:DAYS`) so SQL can instantaneously rank cheapest active vendor, compute `MAX(seats)`, and surface backup vendor failover candidates in `/admin/studio` without full-table JS scans.
