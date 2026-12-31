# Phase 3.1 — Clean-Sheet V2 Target Database Schema & Unified Rate Engine Blueprint

> **Status**: `Phase 3.1 — Draft for Owner Review` · **Zero code written yet (`D-01`)**  
> **Interactive Visual ERD**: [`diagrams/04-v2-target-erd.html`](diagrams/04-v2-target-erd.html)  
> **Grounded Against**: All **19 Locked Owner Decisions (`D-01`–`D-19`)**, all **39 Platform Invariants (`P-01`–`P-39`)**, all **39 current Drizzle tables** in [`web/db/schema/`](../../db/schema/index.ts), and `CONST-DOM-01..09` / `CONST-SEC-01..08` in [`CONSTITUTION.md`](../CONSTITUTION.md).

---

## 1. Architectural Goal: Fix All 7 V1 Cracks Without Over-Engineering

In Phase 1.1 ([`01-business-and-database-model.md`](01-business-and-database-model.md)), we diagnosed **7 structural cracks** in the current 39-table database. V2 resolves **every single crack** (plus **19 red-team breakers `RT-01..RT-19`** and **7 SAER production lessons `SAER-WIN-01..07`**!) in **48 cleanly scoped tables across 7 Drizzle modules** (dropping/replacing 6 dead or split tables and introducing 15 clean normalized V2 tables):

| V1 Crack (Phase 1.1) | V2 Structural Fix (By Construction) |
| :--- | :--- |
| **Crack #1 — Split-Brain Component Rates** (`hotels` flat SAR + `visa_rates` + `transport_rates` vs unread `vendor_catalog_rates`) | **Drop** `vendor_catalog_rates`, `visa_rates`, `transport_rates`, and flat tariff columns on `hotels`. Replace with **3 unified `D-10` supplier-keyed tables** (`hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards` + `vehicle_aliases`) where both synced vendors AND manual `"Direct / Ad-Hoc"` (`slug = 'direct_adhoc'`) live in **one single source of truth**. |
| **Crack #2 — Three-Way Package & Hotel-Matrix JSONB Tangle** (`group_packages` + `group_departures` + `vendor_sync_items.payload_json`) | Replace with clean 3-table relational hierarchy: **`umrah_flight_groups`** (shared atomic seat pool + flight schedule, or `land_only`) → **`umrah_package_options`** (1 row per selectable hotel-combo option with 7 net & 7 retail PKR tiers) → **`umrah_package_stay_legs`** (ordered `MAK/MED` legs). `vendor_sync_items` shrinks to a pure delta-hash/staging audit mirror! |
| **Crack #3 — Single-Supplier Bottleneck & No Supplier Payables** (`applications.supplierId` / `supplierPnr`) | Introduce **`booking_fulfillment_lines`** (1 booking → N fulfillment legs across different suppliers, each with its own PNR, hold timer, `seatFulfillmentMode`, and live quote-drift delta) + **`supplier_payments`** (append-only agency-to-supplier payable ledger mirroring `application_payments` per `D-05`). |
| **Crack #4 — Zero Live GDS/NDC Schema & Missing Cabins** | Introduce **`live_gds_quotes`** (`D-03`, Admin-only on-demand search & saved offer snapshots supporting `economy | premium_economy | business | first`, fare rules, `-3%` SV/PK commissions, and `10m` `SITO` / Sabre hold timers). |
| **Crack #5 — 90-Column `applications` Mega-Table + No Customer CRM + Minor Traps** | Extract **`customers`** CRM profile (unique canonical `phone_e164`!), **`customer_quotes`** + **`customer_quote_options`** (shared with Public Family Compare `D-16`!), and **`generated_documents`** (3-template Poster/PDF Studio `D-06/D-09`), slimming `applications` to ~48 focused columns. Fix `quint` support, `"imageUrl"` → `image_url`, and `distance_meters > 0` checks. |
| **Crack #6 — Legacy 2-Hotel Columns vs 3-Leg Stays** | **`umrah_package_stay_legs`** natively models 2-leg `MAK → MED`, 2-leg `MED → MAK` (direct Madinah flights), and 3-leg `MAK → MED → MAK` stays with zero JSONB hacks. |
| **Crack #7 — Social Scheduler Clutter (`D-07`)** | **Completely drop** `social_integrations`, `scheduled_posts`, `scheduled_post_targets`, and their 7 enums. |

---

## 2. Complete 39-Table V1 → 43-Table V2 Disposition Ledger (Zero Forgotten Tables)

| Drizzle Module (`web/db/schema/`) | V1 Tables (`39`) | Disposition | V2 Tables (`43`) |
| :--- | :--- | :--- | :--- |
| **`1. suppliers.ts` (`6` tables)** | `suppliers`, `vendor_sync_items`, `hotel_aliases`, `vendor_sync_runs`, `vendor_sync_settings`, ~~`vendor_catalog_rates`~~ | Upgrade `suppliers` (`P-35` per-vertical roles + `D-17` rate policy + 13 adapters), slim `vendor_sync_items`, **DROP** `vendor_catalog_rates`, **ADD** `vendor_rate_limit_state` (`D-17` shared sync/GDS/MCP ledger) | `suppliers`, `vendor_sync_items`, `vendor_sync_runs`, `vendor_sync_settings`, **`vendor_rate_limit_state`**, `hotel_aliases` |
| **`2. packages.ts` (`5` tables)** | ~~`group_packages`~~, ~~`group_departures`~~, `group_tickets`, `hajj_packages` | **REPLACE** `group_packages` + `group_departures` with normalized **`umrah_flight_groups`**, **`umrah_package_options`**, **`umrah_package_stay_legs`**; upgrade `group_tickets`; keep `hajj_packages` | **`umrah_flight_groups`**, **`umrah_package_options`**, **`umrah_package_stay_legs`**, `group_tickets`, `hajj_packages` |
| **`3. rates.ts` + `catalog.ts` (`10` tables)** | `hotels` *(strip flat tariffs)*, ~~`visa_rates`~~, ~~`transport_rates`~~, `airlines`, `departure_cities`, `vehicles`, `transport_sectors`, `ziyarat_places` | **REPLACE** `visa_rates` & `transport_rates` with **`hotel_rate_cards`**, **`visa_rate_cards`**, **`transport_rate_cards`**, **`vehicle_aliases`** (`D-10`); keep `hotels` (pure identity), `airlines`, `departure_cities`, `vehicles`, `transport_sectors`, `ziyarat_places` | `hotels`, **`hotel_rate_cards`**, **`visa_rate_cards`**, **`transport_rate_cards`**, **`vehicle_aliases`**, `airlines`, `departure_cities`, `vehicles`, `transport_sectors`, `ziyarat_places` |
| **`4. crm-quotes.ts` (`5` tables)** | *(None in V1!)* | **ADD ALL 5** powering `D-03`, `D-06`, `D-09`, `D-16` | **`customers`**, **`customer_quotes`**, **`customer_quote_options`**, **`live_gds_quotes`**, **`generated_documents`** |
| **`5. applications.ts` (`10` tables)** | `applications`, `application_hotel_stays`, `application_transport_segments`, `application_payments`, `application_travellers`, `application_documents` | Slim `applications` (+ `customer_id`, `accepted_quote_option_id`, `seats_currently_held`, `cancellation_fee_retained_pkr`, `own_flight_json`), add `quint` to `application_hotel_stays`, add per-traveller `visa_status`/`e_visa_number`/`e_ticket_number`/`room_group_label` (`RT-12`), keep `application_payments` (+ unique non-voided `bank_reference` TRN guard!), **ADD** **`booking_fulfillment_lines`**, **`supplier_payments`**, **`supplier_payment_allocations`** (`D-05`), and **`flight_schedule_alerts`** (`SAER-WIN-01`!) | `applications`, `application_hotel_stays`, `application_transport_segments`, `application_payments`, **`booking_fulfillment_lines`**, **`supplier_payments`**, **`supplier_payment_allocations`**, **`flight_schedule_alerts`**, `application_travellers`, `application_documents` |
| **`6. cms-settings.ts` (`5` tables)** | `agency_settings`, `hero_slides`, `testimonials`, `faqs`, `contact_messages`, ~~`social_integrations`~~, ~~`scheduled_posts`~~, ~~`scheduled_post_targets`~~ | **DROP all 3 Social Scheduler tables (`D-07`)**; add `customer_id` FK to `contact_messages`; keep `agency_settings` + 3 CMS tables | `agency_settings`, `hero_slides`, `testimonials`, `faqs`, `contact_messages` |
| **`7. auth-audit.ts` (`7` tables)** | `user`, `session`, `account`, `verification`, `rate_limit`, `audit_logs`, `rate_limit_buckets` | **KEEP 100% AS-IS** (already production-hardened Better Auth + immutable `audit_logs` trigger + PG rate buckets) | `user`, `session`, `account`, `verification`, `rate_limit`, `audit_logs`, `rate_limit_buckets` |

> **Total**: `6 + 5 + 10 + 5 + 10 + 5 + 7` = **`48`** tables (`39` V1 `- 6` dropped/replaced `+ 15` clean normalized V2 tables). Every single domain table, SAER production lesson, and accounting edge case is accounted for with zero orphaned tables!

---

## 3. Deep Table Contracts for Every New / Upgraded V2 Core Domain

### 3.1 Domain 1 — Suppliers & `D-17` Shared Anti-Ban Control Plane (`suppliers.ts`)

1. **`suppliers`** (Upgraded):
   - `id`, `slug` (unique: `'direct_adhoc'`, `'travelnetwork'`, `'travelsnetwork'`, `'jinnah'`, `'kpttravels'`, `'upsky'`, `'rahimia'`, `'skypass'`, `'saer'`, `'tfctours'`, `'alsaboor'`, `'amaarshoaib'`, `'mct'`, `'alhaider'`), `display_name`, `code_prefix` (`ART-` masked publicly), `vendor_adapter` (`enum` of 14 values), `priority_rank` (integer; lower = higher Direct preference).
   - **`supply_role_by_vertical_json`** (`P-35`!): `{ packages_with_flight: 'direct'|'consolidator'|'reseller'|'none', packages_land_only: ..., group_tickets: ..., hotel_rates: ..., visa_rates: ..., transport_rates: ..., live_gds: ... }`.
   - **`d17_rate_policy_json`** (`D-17`!): `{ enabledVerticals: string[], minDelayMs: 8000, maxDelayMs: 15000, maxCallsPerHour: 15, cadenceMinutes: 45, dailyOnly: boolean, skipMinutesOfHour?: number[] }` *(e.g., SAER sets `skipMinutesOfHour: [59,0,1,2,3]` per `P-32`, TFC sets `dailyOnly: true`!)*.
   - **Commercial & Fulfillment Policy**: `default_price_basis` (`b2b_net | commission_gross`), `seat_fulfillment_mode` (`held_allotment | prepaid_unheld | on_request` — triggers **`P-33`** warning badge on SAER!), `requires_portal_2fa`, `commission_umrah_pkr`, `commission_ticket_umrah_pkr`, `commission_ticket_other_pkr`, `default_umrah_markup_mode/value`, `default_ticket_markup_mode/value`, `default_infant_markup_mode/value`, `default_cwb_markup_pkr`, `bank_settlement_ready`, `hold_policy_summary`, `is_active`.
2. **`vendor_rate_limit_state`** (NEW — **`D-17` Shared Ledger**):
   - `supplier_id` (PK, FK `suppliers`), `rolling_hour_timestamps_json` (JSONB array of epoch ms in last 60m), `daily_call_count` + `daily_bucket_pkt_date`, `last_call_at`, `cooldown_until`, `cooldown_status` (`null | '403' | '429' | '5xx' | 'challenge' | 'quota' | 'totp'`), `cooldown_reason`, `active_gds_lock_until` (when Admin Live GDS or Local MCP is actively querying, background sync yields immediately!).

---

### 3.2 Domain 2 — Normalized Sellable Inventory (`packages.ts`)

1. **`umrah_flight_groups`** (Atomic Seat Pool & Flight Schedule — OR Land-Only Group):
   - `id`, `batch_code` (unique `ART-UF-YYYYMM-XXXX`), `supplier_id` (FK), `vendor_external_ref`, `upstream_source` (`'direct' | 'upsky' | 'ecrm' | 'tenant_c' | 'portal_6a47f417' | ...`), `canonical_flight_key` (cross-vendor dedup key: `airline:origin:depDate:retDate:obFno:ibFno`), `package_mode` (`with_flight | land_only`).
   - **Flight Columns** (nullable ONLY when `package_mode = 'land_only'` — enforced by SQL `CHECK`!): `departure_city_id` (FK), `arrival_airport_code` (`JED | MED`), `airline_id` (FK), `airline_name_snapshot`, `departure_date`, `return_date` (`CHECK return_date > departure_date` — catches SAER `-11d` `3797`!), `duration_days`, `outbound_flight_no`, `outbound_dep_time`, `outbound_arr_time`, `outbound_arrives_next_day`, `return_flight_no`, `return_dep_time`, `return_arr_time`, `return_arrives_next_day`, `is_direct`, `stops_count` (`0..3`), `via_airport_code`, `segments_json`, `outbound_baggage_kg`, `return_baggage_kg`, `hand_carry_kg`, `baggage_label`, `in_flight_meal_included`.
   - **Atomic Seat Pool (`P-01` & `CONST-DOM-07`)**: `total_seats`, `booked_seats` (`CHECK booked_seats >= 0 AND booked_seats <= total_seats`, mutated strictly under `SELECT ... FOR UPDATE` on `approved`!), `vendor_reported_seats`, `seats_plus`, `status` (`open | filling_fast | sold_out | closed`), `closed_reason` (`manual_admin | vendor_missing | expired | quarantined`), `visibility_mode` (`live | backup_standby`), `dedup_winner_group_id` (nullable self-FK pointing to direct winner!).
   - Unique index: `(supplier_id, vendor_external_ref)`.

2. **`umrah_package_options`** (1 Clean Row Per Hotel Combination Under a Flight Group!):
   - `id`, `flight_group_id` (FK `umrah_flight_groups` `ON DELETE CASCADE`), `slug` (unique public SEO slug), `option_code` (`ART-OPT-...`), `title`, `tier` (`economy | 3_star | 4_star | 5_star | vip_5star`), `supplier_id` (FK), `vendor_external_ref`, `raw_option_ref`, `upstream_source`, `price_basis`, `com_type_flag` (handles UpSky `comtype=1` vs `0` — `P-07`!), `commission_deduction_pkr`.
   - **Stay & Inclusion Summary**: `total_makkah_nights`, `total_madinah_nights`, `hotel_meal_plan` (`room_only | breakfast | half_board | full_board`), `includes_visa`, `includes_transport`, `includes_ziyarat`, `gifted_inclusions` (text[] — e.g., Jinnah's 4 Free Ziyarats!), `room_occupancy_rules_json` (`2x/3x` whole-room multiples), `is_lead_option`, `is_featured`, `is_published`, `visibility_mode` (`live | backup_standby`), `quarantine_reason`.
   - **Strict 7-Tier Net + 7-Tier Retail Pricing** (`NULL` = **Not Offered**, `0` = **On Request**, `> 0` = **Exact PKR** — fixes `P-20` zero-sharing 5-star & `P-10` `1 PKR` sentinel!):
     - Net (`super_admin` ONLY): `net_sharing_pkr`, `net_quint_pkr`, `net_quad_pkr`, `net_triple_pkr`, `net_double_pkr`, `net_cwb_pkr`, `net_infant_pkr`.
     - Retail (Storefront & `staff`): `sharing_pkr`, `quint_pkr`, `quad_pkr`, `triple_pkr`, `double_pkr`, `cwb_pkr`, `infant_pkr`, `lead_price_pkr` (generated/indexed cheapest adult tier for instant `ORDER BY`!).
     - Overrides: `lock_retail_prices`, `lock_curated_hotels`, `custom_markup_mode`, `custom_markup_value`.
   - SQL `CHECK` constraints: every non-null positive price `>= 5000` (catches `1 PKR` sentinels `P-10`!), `net_cwb_pkr IS NULL OR net_cwb_pkr = 0 OR net_cwb_pkr <= COALESCE(net_sharing_pkr, net_quad_pkr, 9999999)`.

3. **`umrah_package_stay_legs`** (Solves 2-Leg `MAK→MED`, 2-Leg `MED→MAK`, and 3-Leg `MAK→MED→MAK` Cleanly!):
   - `id`, `package_option_id` (FK `umrah_package_options` `ON DELETE CASCADE`), `leg_order` (`1, 2, 3...`), `city` (`makkah | madinah`), `hotel_id` (nullable FK `hotels`), `hotel_name_snapshot`, `stars_snapshot` (`1..5` nullable), `distance_meters_snapshot` (`CHECK distance_meters_snapshot IS NULL OR distance_meters_snapshot > 0` — structurally bans SAER `"0m from Haram"`!), `is_shuttle`, `property_guarantee` (`exact | or_similar_pool`), `nights` (`CHECK > 0`), `check_in_date`, `check_out_date`.
   - Unique index: `(package_option_id, leg_order)`.

4. **`group_tickets`** (Upgraded Standalone Economy Seat Blocks):
   - Keeps all strong V1 fields (`ticket_code`, `slug`, `category`, `is_round_trip`, `origin_code`, `destination_code`, `sector`, `airline_id`, `total_seats`, `booked_seats` `FOR UPDATE`, `segments_json` supporting 3-leg `RUH` returns, `visibility_mode`, `dedup_winner_ticket_id`), PLUS:
   - Explicit asymmetric `outbound_baggage_kg`, `return_baggage_kg`, `hand_carry_kg`, `baggage_label`.
   - Explicit `infant_policy` (`priced | on_call | not_allowed`), `price_basis`, `commission_deduction_pkr`, `airline_validation_flags_json` (`P-31`: Al-Haider 5-flag per-airline passport/nationality/child/infant rules!), `quarantine_reason`.
   - SQL `CHECK`: `child_price_pkr IS NULL OR child_price_pkr = 0 OR child_price_pkr <= adult_price_pkr` (clamps Amaar `AG-1230` child>adult inversions `P-16`!).

---

### 3.3 Domain 3 — `D-10` Unified 9-Law Multi-Vendor Rate-Card Engine (`rates.ts`)

Every single one of the **9 Hardened `D-10` Laws** is enforced structurally at the database level:

1. **`hotel_rate_cards`** (Fed by **SAER `40`** + **KPT `37`** + **TFC `24`** + **`direct_adhoc`** Manual):
   - `id`, `supplier_id` (FK `suppliers`), `hotel_id` (FK `hotels`), `vendor_rate_ref`, `vendor_room_label`
   - **Law #2 (Occupancy & Pricing Basis)**: `room_kind` (`sharing_bed | private_room`), `min_occupancy` (`1..8`), `max_occupancy` (`1..8`, `CHECK max >= min`), `pricing_basis` (`per_room_night | per_bed_night`), `meal_plan` (`room_only | breakfast | half_board | full_board`)
   - **Law #3 (Exact vs Pool)**: `property_guarantee` (`exact | or_similar_pool`)
   - **Law #4 (True Payable Only)**: `currency` (`SAR | PKR`), `vendor_payable_amount` (`numeric(12,2)`, `CHECK > 0` — strictly `selling* - verified_comm`, NEVER leaked `buying*`!), `vendor_roe_pkr_per_sar` (`numeric(8,3)` nullable)
   - **Law #5 & #6 (Date Scope, Weekend & Peak Override)**: `date_scope` (`dated_slab | unbounded_base`), `valid_from` (date, nullable ONLY when `unbounded_base`), `valid_until` (date, `CHECK valid_until >= valid_from`), `weekday_mask` (`smallint` default `127` bitmask Mon..Sun — supports Thu/Fri Makkah weekend rates!), `is_peak_override` (`boolean` default `false` — Ramadan / Last 10 Nights!)
   - **Hygiene Gate**: `hygiene_status` (`active | quarantined | ignored`), `quarantine_reason`, `last_synced_at`.
   - Unique index: `(supplier_id, hotel_id, vendor_rate_ref, room_kind, min_occupancy, max_occupancy, meal_plan, date_scope, COALESCE(valid_from, '1970-01-01'), COALESCE(valid_until, '2099-12-31'), weekday_mask)`.

2. **`visa_rate_cards`** (Fed by **KPT `3`** + **TFC `2`** + **Amaar Shoaib `500 SAR`** + **SAER `69,025` land** + **`direct_adhoc`** Manual):
   - `id`, `supplier_id`, `vendor_rate_ref`, `visa_bundle_type` (`visa_only | visa_with_transport | visa_with_accommodation`), `duration_band` (`short_term_30d | long_term_90d | masar_10d | masar_15d | masar_21d | masar_28d`), `currency` (`SAR | PKR`), `adult_payable`, `child_payable`, `infant_payable` (`CHECK <= 200000` for PKR or `<= 2500` for SAR — catches TFC `450,000` 10× typo automatically!), `vendor_roe_pkr_per_sar`, `retail_standalone_pkr` (nullable — drives public `"Visa Only"` fixed price on `direct_adhoc` row per `CONST-DOM-03`!), `date_scope`, `valid_from`, `valid_until`, `is_peak_override`, `hygiene_status`, `quarantine_reason`, `last_synced_at`.

3. **`transport_rate_cards`** + **`vehicle_aliases`** (Fed by **TFC `62` Basma Emaar** + **KPT `6`** + **Amaar Shoaib `85 SAR` bus** + **`direct_adhoc`** Manual):
   - `vehicle_aliases`: `(id, vehicle_id, supplier_id nullable, raw_label, normalized_label)` — maps every vendor's vehicle text (`"Staria 6 Person"`, `"GMC Yukon"`, `"Coaster 22"`) to canonical `vehicles.id`!
   - `transport_rate_cards`: `id`, `supplier_id`, `vendor_rate_ref`, `sector_id` (nullable FK `transport_sectors`), `service_kind` (`point_to_point | roundtrip_circuit | ziyarat_tour | via_detour`), `route_code`, `route_label`, `origin_city`, `destination_city`, `is_directed` (`boolean` default `true` — preserves KPT 2.42× `JED→MAK` vs `MAK→JED` asymmetry!), `vehicle_id` (FK `vehicles`), `booking_mode` (`private_vehicle | shared_per_pax`), `currency` (`SAR | PKR`), `vendor_payable_amount`, `vendor_roe_pkr_per_sar`, `date_scope`, `valid_from`, `valid_until`, `is_peak_override`, `hygiene_status`, `quarantine_reason`, `last_synced_at`.

#### Exact Two-Stage Best-Price Resolver Algorithm (`web/lib/rates/resolver.ts` — Pure TypeScript over Indexed SQL)
```text
Input: { hotelId, checkIn, checkOut, roomKind, paxCount, mealPlan, includePools = false }

STAGE 1 — Intra-Supplier Night-by-Night Pricing (NEVER MIN inside one supplier!):
  For each supplier S that has active rows for (hotelId, roomKind, mealPlan, min_occ <= pax <= max_occ):
    For each night d in [checkIn, checkOut):
      matching = rows where (date_scope='unbounded_base' OR (valid_from <= d <= valid_until))
                        AND (weekday_mask & bit(dayOfWeek(d))) != 0
      if matching is empty -> supplier S FAILS 100% night-coverage check (mark incomplete, exclude from auto-win!)
      nightWinner = sort matching by:
        1. is_peak_override DESC          (Ramadan / Last 10 Nights ALWAYS wins!)
        2. date_scope = 'dated_slab' DESC (Dated slab ALWAYS overrides unbounded_base!)
        3. (valid_until - valid_from) ASC (Narrowest seasonal window ALWAYS wins!)
        4. last_synced_at DESC
      add nightWinner.payableInPkr(roe) to S.stayTotalPkr (per_bed * paxCount OR per_room * roomsNeeded)

STAGE 2 — Cross-Supplier Best-Price Selection:
  Partition complete suppliers into:
    - exactCandidates = suppliers where property_guarantee === 'exact'
    - poolCandidates  = suppliers where property_guarantee === 'or_similar_pool'
  Winner = sort exactCandidates by (stayTotalPkr ASC, supplier.priorityRank ASC)[0]
  Return { winner, allExactOffersSorted, separatePoolAlternatives: poolCandidates }
```
> **Why This Cannot Break**: Handles overlapping Ramadan peak slabs, mid-stay slab transitions (`Jan 20` base + `Jan 21` new slab), Thu/Fri Makkah weekend premiums, KPT split-tier rows (`NAJMA KHALEEJ`), TFC unbounded base rates, SAER `or_similar_pool` separation, and manual `"Direct / Ad-Hoc"` quotes cleanly in **one single deterministic function**!

---

### 3.4 Domain 4 — Customer CRM, Multi-Option Quotes, Live GDS & Poster Studio (`crm-quotes.ts`)

1. **`customers`** (`D-06`):
   - Unique canonical `phone_e164` (`+923...`) — every inquiry, quote, booking, and WhatsApp lead resolves to **one unified customer timeline** (zero scattered duplicate customer strings!).
   - Columns: `id`, `customer_code` (`ART-CUST-...`), `full_name`, `phone_e164` (unique), `whatsapp_e164`, `email`, `city`, `country`, `customer_type`, `preferred_gateway_id`, `assigned_staff_id`, `notes`, 7 first-touch `utm_*` columns, `created_at`, `updated_at`.
2. **`customer_quotes`** + **`customer_quote_options`** (`D-06`, `D-09`, `D-16`):
   - **Shared Engine with Public Umrah-Native Family Compare (`D-16`)**: A customer quote holds `1` to `5` selectable options (`Option A — Economy`, `Option B — 4-Star Walking`, `Option C — 5-Star Haram View`) for a specific family headcount (`adults`, `children`, `children_without_bed`, `infants`).
   - Each `customer_quote_options` row persists **`immutable_snapshot_json`** (**Law #9**) freezing exact hotels, flights, baggage, Ziyarats, transport, visa, ROE, and vendor payables at the moment the quote was created + `valid_until` expiry.
   - **RBAC (`D-09` & `T-061`)**: `staff` creates & sends quotes at retail prices without seeing `total_net_cost_pkr`, `margin_pkr`, or `supplier_id`; if `retail < minAllowedRetail`, `below_min_margin = true` gates export/send until a `super_admin` clicks Approve (`approved_discount_by_super_admin_id`).
   - **1-Tap Shareable Family Link**: `public_share_token` renders a wholesale-stripped, mobile-first comparison view (Family Total + `+PKR` Delta + 1-tap WhatsApp accept) so the family can decide together in their WhatsApp group!
3. **`live_gds_quotes`** (`D-03` — Admin Desk Only):
   - Stores live on-demand searches/selected offers from **TravelsNetwork.pk**, **Al-Saboor (Sabre GDS+NDC)**, **TFC Tours (IATI 8-PCC)**, and **KPT (Travelport backup)** with full `cabin_class` (`economy | premium_economy | business | first`), structured `segments_json`, `baggage_json`, `fare_rules_json`, commission-netted `net_payable_pkr`, `hold_ttl_minutes`, `hold_pnr`, and `hold_expires_at`.
4. **`generated_documents`** (`D-06` / `D-09` — Branded 3-Template Studio):
   - Audits & caches every generated **Single Spotlight Poster (`1080×1520` 4K)**, **Multi-Package Sheet (`1–10` cards)**, and **Multi-Option Luxury A4 Quotation PDF** with traceable `doc_code` (`POST REF` + QR `?ref=`), `aspect_ratio`, `selected_option_ids_json`, `selected_room_columns_json`, `valid_until`, and `r2_storage_key`.

---

### 3.5 Domain 5 — Multi-Vendor Booking Fulfillment & Split Financial Ledgers (`applications.ts` — `D-05`)

- **Money IN (Customer Receivables)**: `applications.agreed_total_pkr` + append-only **`application_payments`** (already production-grade — untouched!).
- **Money OUT (Multi-Vendor Fulfillment & Supplier Payables — NEW `D-05`!)**:
  - **`booking_fulfillment_lines`**: One `applications.id` spawns **1 to N** fulfillment lines (`umrah_package | flight_group | flight_gds | hotel_makkah | hotel_madinah | visa | transport | ziyarat`), each independently tracking:
    - `supplier_id`, `supplier_booking_ref` (PNR / vendor order ID / voucher #)
    - `seat_fulfillment_mode` (`held_allotment | prepaid_unheld | on_request` — surfaces **`P-33` SAER WhatsApp warning!**)
    - `hold_expires_at` (live countdown timer for `SITO` `10m`, Upheld `45–360m`, TFC hold slabs!)
    - `currency` (`PKR | SAR`), `net_payable_amount`, `roe_at_booking`, `net_payable_pkr`, `paid_to_supplier_pkr`, `payable_status` (`unpaid | partial_paid | settled | refunded`)
    - **`quote_drift_pkr`** (**Law #9 Live Drift Check**: diff between frozen quote net cost and live supplier net cost at booking confirmation!).
  - **`supplier_payments`**: Append-only ledger of every payment/refund Al Ramlah transfers TO a supplier (linked to `fulfillment_line_id` + `supplier_id` with R2 bank-slip proof, `verified_by_id`, and `void_reason`).
- **True Net Profit Formula (`super_admin` ONLY)**:
  $$\text{Realized Net Profit (PKR)} = \text{applications.agreed\_total\_pkr} - \sum_{i} \text{booking\_fulfillment\_lines}[i].\text{net\_payable\_pkr}$$

---

## 4. Database Safety, Indexing & Migration Strategy (Zero Data Loss!)

1. **Zero-Destructive Migration Path**: In Phase 4, Drizzle migrations will be phased cleanly:
   - **Migration A (Additive)**: Create `customers`, `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`, `vehicle_aliases`, `customer_quotes`, `customer_quote_options`, `live_gds_quotes`, `generated_documents`, `booking_fulfillment_lines`, `supplier_payments`, `vendor_rate_limit_state`.
   - **Migration B (Backfill)**: Backfill `customers` from existing `applications`/`contact_messages`, backfill `direct_adhoc` supplier + existing `visa_rates`/`transport_rates`/`hotels` manual tariffs into `*_rate_cards`, backfill existing `applications` single-supplier refs into `booking_fulfillment_lines`.
   - **Migration C (Cutover & Cleanup)**: Switch reads/writes to V2 tables, verify 100% parity in `.env.audit` (`CONST-SEC-08`), then cleanly drop deprecated `social_*`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`, and legacy flat tariff columns on `hotels`.
2. **Preserve Every `CONST-*` Guard**:
   - Immutable `audit_logs` trigger (`BEFORE UPDATE OR DELETE` → SQLSTATE `55000`).
   - Atomic `SELECT ... FOR UPDATE` on `umrah_flight_groups.booked_seats` and `group_tickets.booked_seats` strictly on `approved` (`CONST-DOM-07`).
   - Voucher unlock strictly gated on `status = 'approved'` + verified positive `application_payments` (`CONST-DOM-08`).
   - 60-day post-return traveller PII purge (`application_travellers` + `application_documents`).
   - All tests & migrations validated exclusively against `.env.audit` (`127.0.0.1:54329/alramlah_audit`, never live `neon.tech`!).

---

## 5. Hostile Red-Team Audit: 11 Real-World Production Breakers Caught & Hardened (`RT-01` – `RT-11`)

Stress-testing our own Phase 3.1 draft against live Pakistani travel-agency operations, multi-vendor concurrency, accounting, and SEO surfaced **11 concrete breakers** — all now baked directly into the V2 schema contract:

| ID | Production Breaker Caught | Mandatory V2 Structural Fix (Baked Into Schema) |
| :-: | :--- | :--- |
| **`RT-01`** | **Zone-Pool Hotels (`"ANY HOTEL IN MARKAZIA"`) vs `hotel_id NOT NULL`** | Make `hotel_rate_cards.hotel_id` **NULLABLE** + add `city NOT NULL`, `pool_label`, and `zone_distance_max_meters` with SQL `CHECK ((property_guarantee = 'exact' AND hotel_id IS NOT NULL) OR (property_guarantee = 'or_similar_pool' AND pool_label IS NOT NULL))`. Never pollute canonical `hotels` with fake zone rows! |
| **`RT-02`** | **Multi-Room Family Splits (`1 Quad + 1 Double` for 6 Adults)** | Upgrade the 2-Stage `D-10` Hotel Resolver input from single `paxCount` to **`roomAllocation: Array<{ roomKind, occupancy, roomCount }>`** so any family room combination (`1 Quad + 1 Triple`, `2 Doubles`, `5 Sharing Beds`, `1 Hexa`) prices night-by-night accurately across all suppliers! |
| **`RT-03`** | **Lump-Sum Supplier Wallet Top-Ups & Multi-Booking Bank Transfers** | In Pakistan, agencies transfer `PKR 2,000,000` lump-sum to Jinnah/SAER/TN wallets covering multiple bookings! Decouple `supplier_payments` (actual bank transfer / wallet top-up with `unallocated_pkr`) from `booking_fulfillment_lines` via **`supplier_payment_allocations`** (`supplier_payment_id`, `fulfillment_line_id`, `allocated_pkr`) — keeping 1-to-1 single-booking payments 1-click while supporting real agency credit/wallet ledgers! |
| **`RT-04`** | **Partial Cancellations, Airline Penalties & FX Settlement Variance** | Add `cancellation_fee_retained_pkr` on `applications`, `supplier_cancellation_fee_pkr` + `supplier_refund_received_pkr` + `fx_variance_pkr` on `booking_fulfillment_lines`, so partial refunds and `SAR→PKR` settlement-day ROE drift reconcile to **`0.00 PKR`**! |
| **`RT-05`** | **Vendor Seat Double-Counting & `CHECK` Crash When Portal Sells Out** | External portals report *remaining unsold* seats (`vendor_available_seats`). If Al Ramlah already ticketed 4 seats on the vendor portal, subtracting `booked_seats = 4` again double-counts them (or crashes `booked_seats <= total_seats` when vendor drops to `2`)! Fix: track **`local_unconfirmed_holds`** (approved bookings NOT YET confirmed/ticketed on the vendor portal) separately from vendor-synced `vendor_available_seats`: **`effective_sellable_seats = GREATEST(0, vendor_available_seats - local_unconfirmed_holds)`** (while `direct_adhoc` blocks use classic `total_seats - booked_seats`)! |
| **`RT-06`** | **Mid-Booking Family Headcount Changes AFTER `approved`** | Families regularly add or drop 1–2 relatives after approval! Track **`seats_currently_held`** on `applications`; any edit to an `approved` booking computes atomic `delta = newBedAndSeatCount - seats_currently_held` under `SELECT ... FOR UPDATE` and logs an immutable `audit_logs` diff! |
| **`RT-07`** | **Hard-Delete FK Crashes & Historical Quote Integrity** | **NEVER hard-delete** `umrah_flight_groups`, `umrah_package_options`, or `group_tickets`! Use soft-archiving (`status = 'closed'`, `archived_at`), and set `customer_quote_options.source_*_id` to **`ON DELETE SET NULL`** (`immutable_snapshot_json` preserves 100% of historical quote truth forever!). |
| **`RT-08`** | **`7,900+` Ephemeral Package Slugs Causing Google Soft-404 Crawl Bloat** | Add **`seo_indexable`** (`boolean`, default `false` — evergreen hubs, hotel spokes, and verified lead groups only) + **`expired_redirect_slug`** on `umrah_package_options` so departed dates gracefully render `"Sold Out — Next Available Dates"` (`noindex, follow`) instead of `7,900` broken `404`s! |
| **`RT-09`** | **Multi-SIM / Family Member Duplicate Customers** | Add **`secondary_phones_json`** (E.164 array) + **`merged_into_customer_id`** (nullable self-FK) on `customers`, enabling clean `super_admin` customer merges (same pattern as `mergeHotelsAction`) without losing quote/booking history! |
| **`RT-10`** | **Concurrent `D-17` Rate-Limit Race (Background Sync vs Admin Live GDS)** | Enforce atomic row-level locking (`SELECT ... FROM vendor_rate_limit_state WHERE supplier_id = $1 FOR UPDATE`) + **`in_flight_owner` (`sync | admin_gds | local_mcp`) + `in_flight_lease_until`** (`90s` auto-expiry crash guard!) so `concurrency = 1` can NEVER be violated even if Admin Live GDS fires at the exact millisecond background sync wakes up! |
| **`RT-11`** | **Sub-5ms Query Performance on `7,900+` Options & `20,000+` Stay Legs** | Mandate 5 composite partial B-tree indexes in Migration A: `idx_fg_live_search`, `idx_opt_live_sort`, `idx_legs_hotel_city`, `idx_hrc_lookup`, and `idx_bfl_hold_expiry` (live hold-countdown alerts on Command Hub) + strict `group_tickets` SQL `CHECK` (`is_round_trip = false -> return_date IS NULL`). |

---

## 6. Second Hostile Red-Team Pass: 8 Deeper Real-World Agency Landmines Closed (`RT-12` – `RT-19`)

Pushing back a second time against day-to-day Lahore Umrah desk realities caught **8 deeper operational, accounting, and concurrency edge cases** — all locked into the Phase 3.1 schema contract before advancing to Phase 3.2:

| ID | Deeper Production Landmine Caught | Mandatory V2 Structural Fix (Locked Into Schema) |
| :-: | :--- | :--- |
| **`RT-12`** | **Single-Pilgrim Visa Rejection, Individual e-Tickets & Hotel Rooming Lists** | Inside a 6-person family booking, 1 pilgrim's Saudi visa can be rejected or delayed while 5 fly! Add 6 operational columns directly onto **`application_travellers`**: `traveller_status` (`active \| cancelled \| replaced \| no_show`), `visa_status` (`not_required \| pending_docs \| submitted_mofa \| approved \| rejected`), `e_visa_number`, `e_visa_r2_key` (private R2 PDF), `e_ticket_number`, and `room_group_label` (`"Room 1 (Quad)"`, `"Room 2 (Double)"`). |
| **`RT-13`** | **Multi-Room Fixed Package Splits (`5 Adults` = `1 Triple + 1 Double`, NOT `5 × Quad`!)** | A single `selected_room_type` enum CANNOT represent real Pakistani family splits on fixed Umrah packages (e.g., `5` adults buying `1 Triple + 1 Double`, or `1` solo adult buying an entire Double room!). Replace single `selected_room_type` with **`room_mix_json`** (`Array<{ roomTier, paxCount, unitRetailPkr, unitNetPkr? }>`) + indexed `primary_room_tier` on BOTH `customer_quote_options` and `applications`, enforcing `room_occupancy_rules_json` AND wiring the exact same smart room-mix calculator into Public Family Compare (`D-16`)! |
| **`RT-14`** | **Installment Milestones & Pre-Departure Unpaid Balance Alerts** | Pakistani families pay in 2–3 milestones (Deposit → Ticketing → Final Balance before departure). Add **`payment_schedule_json`** (`Array<{ label, amountPkr, dueDate }>`) + indexed **`next_payment_due_date`** on `applications` so Command Hub automatically alerts staff on overdue deposits & unpaid pre-departure balances! |
| **`RT-15`** | **Supplier Credit Notes (Non-Cash Carry-Forward Refunds)** | When an airline/GDS cancels a ticket, B2B suppliers often issue a **Credit Note** on Al Ramlah's supplier account rather than refunding cash to Meezan Bank. Add **`entry_type = 'credit_note'`** + nullable `source_fulfillment_line_id` on `supplier_payments` so carry-forward credit allocates cleanly onto future bookings via `supplier_payment_allocations`! |
| **`RT-16`** | **Early-Morning `03:00 AM` Saudi Arrival vs `16:00` Hotel Check-In Trap** | Night flights from Lahore land in Jeddah at `02:00–05:00 AM`, leaving families stranded in hotel lobbies for 10+ hours unless early check-in or an extra prior night is booked. Add `early_check_in_included`, `late_check_out_included`, and `check_in_notes` on `application_hotel_stays` + `immutable_snapshot_json`, plus an automatic Admin Quote Warning whenever inbound arrival is `00:00–11:00 AM` KSA time! |
| **`RT-17`** | **Concurrent Staff Edit Overwrites & Expired Poster/Quote Links** | (a) Add Optimistic Concurrency **`version`** (`int`, default `1`) on `applications`, `customer_quotes`, and `booking_fulfillment_lines` (`UPDATE ... WHERE id = $1 AND version = $expected`) so two Lahore agents never silently overwrite each other's price or status. (b) Shared `/quote/[token]` & poster QR `/?ref=ART-POST-...` routes enforce `valid_until`, showing an explicit `"Quote/Poster Expired — View Today's Live Price"` banner instead of honoring 3-week-old rates! |
| **`RT-18`** | **Saudi `15%` VAT + `5%` Municipality Tax Trap on Direct Hotel Contracts** | Synced B2B portals (`SAER`/`KPT`/`TFC`) quote tax-inclusive SAR, whereas direct Makkah hotel emails often quote `+15% VAT + 5% Muni` (`× 1.2075`) — an accidental omission costs **20.75%** straight from margin! Add **`tax_mode` (`inclusive \| exclusive_ksa_vat_muni`)** + **`tax_multiplier` (`numeric(6,4)`, default `1.0000`)** on `hotel_rate_cards` so `direct_adhoc` rates never under-quote! |
| **`RT-19`** | **2-Tier Private R2 Retention (60d Pilgrim PII Purge vs 5–7yr Tax Slips)** | Track `r2_purged_at` across all R2-backed tables with strictly separated retention policies: **Pilgrim Passport/CNIC/Photo/e-Visa PII** auto-purged **`60 days` post-return** (`CONST-SEC-06`), **Financial Bank Slips** (`application_payments` / `supplier_payments`) retained **`5–7 years`** for FBR/dispute audits, and **Generated Posters/PDFs** (`generated_documents`) cached **`90 days`** (always re-renderable from `render_snapshot_json`). |

---

## 7. Production Benchmark Audit vs SAER.PK (`SAER-WIN-01` – `SAER-WIN-07`)

Studying SAER.PK's live revenue-generating production architecture ([`web/docs/vendors/saer/02`](../vendors/saer/02-sitemap-and-ui-flows.md), [`05`](../vendors/saer/05-inferred-database-and-domain-model.md), [`07`](../vendors/saer/07-frontend-and-devtools-forensics.md)) surfaced **7 battle-tested production safeguards** now locked into V2 (while avoiding every SAER weakness — `2.64 MB` JSON dumps, `0/40` hotel photos/GPS, manual unheld WhatsApp waits, and Grade-F B2B security!):

| ID | Live Production Problem SAER Solved | V2 Upgrade (Better Than SAER!) |
| :-: | :--- | :--- |
| **`SAER-WIN-01`** | **Airline Schedule Changes After Booking (`schedule-alerts`)** | Added **`flight_schedule_alerts`** (`48th` table: `flight_group_id` / `group_ticket_id`, `old_schedule_json`, `new_schedule_json`, `affected_application_ids_json`, `acknowledged_by_user_id`, `customers_notified_at`). Whenever `delta-ingestor.ts` detects a time/date/flight-# shift on any flight with active `approved` bookings, Command Hub fires an amber alert with 1-click pre-filled `wa.me` links for every affected family! |
| **`SAER-WIN-02`** | **Stale Board Seats & Price Drift Right Before Deposit** | Added 1-Click **`"Verify Live Seats & Price"`** action (`admin_verify` priority on `D-17`) that queries ONLY the 1 winning vendor MCP before quote lock / booking approval and renders an explicit `"Was PKR X → Now PKR Y"` drift modal if anything shifted by even `PKR 1`! |
| **`SAER-WIN-03`** | **Smart Auto-Room-Splitter (`min 1 Adult/Room` Safety Rule)** | Adopted SAER's balanced room distribution algorithm (`minRooms = ceil(bedPax/5)`, `maxRooms` enforcing `>= 1` adult per room when children travel) inside BOTH Public Family Compare (`D-16`) AND Admin Quote Builder (`RT-13` `room_mix_json`)! |
| **`SAER-WIN-04`** | **Land-Only `"Own Flight"` & Hotels-Only Mode** | Added **`own_flight_json`** (`airline`, `pnr`, `arrival_airport`, `arrival_datetime`, `departure_datetime`, editable post-booking) on `applications` for Land-Only airport pickup coordination, PLUS a **Hotels-Only quick mode** in Admin Quote Builder comparing SAER (`40`) + KPT (`37`) + TFC (`24`) via `D-10`! |
| **`SAER-WIN-05`** | **Land-Only + Live GDS Flight Composite Posters/PDFs** | Inside our 3-Template Poster/PDF Studio (`D-06`), consultants can blend ANY Land-Only package or `D-10` hotels + ANY Live GDS Flight or Group Ticket into ONE seamless Al Ramlah branded 4K Poster or A4 Quotation PDF! |
| **`SAER-WIN-06`** | **Time-Limited Distress Flash Deals (`fare_offer.ends_at`)** | Added optional **`promo_discount_pkr`** + **`promo_ends_at`** on `umrah_package_options` and `group_tickets` (`super_admin` controlled) that auto-expire cleanly back to normal retail! |
| **`SAER-WIN-07`** | **Duplicate Bank Slip TRN Protection & 180-Day Passport Guard** | Added partial unique index on non-voided `bank_reference` (`application_payments` & `supplier_payments`, with explicit `super_admin` split-receipt override flag) + automatic `passport_expiry < departure_date + 180 days` warning + optional client-side **Tesseract.js Passport MRZ OCR** in Admin Desk! |

---

## 8. Phase 3.1 Final Sign-Off Status

All **7 V1 Cracks** + **19 Red-Team Edge Cases (`RT-01`–`RT-19`)** + **7 SAER Production Lessons (`SAER-WIN-01`–`07`)** are now structurally closed inside the **48-table V2 Target Schema**. Advancing cleanly through Phase 3.2 ([`16-v2-sync-and-gds-architecture.md`](16-v2-sync-and-gds-architecture.md)) and Phase 3.3 ([`17-v2-admin-os-and-storefront-blueprint.md`](17-v2-admin-os-and-storefront-blueprint.md))!
