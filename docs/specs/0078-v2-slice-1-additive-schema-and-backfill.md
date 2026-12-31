# 0078. V2 Slice 1 — Additive Drizzle Schema Foundation, Migration `0019` & Zero-Data-Loss Backfill

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #103
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-06`, `CONST-DOM-07`, `CONST-DOM-08`, `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SEC-06`, `CONST-SEC-08`, `CONST-SYNC-01`, `CONST-SYNC-02`
**Owned Paths (Touch Boundary)**:
- `web/db/schema/**`
- `web/db/backfill-v2.ts`
- `web/drizzle/0019_*` · `web/drizzle/meta/0019_snapshot.json` · `web/drizzle/meta/_journal.json`
- `web/tests/unit/v2-schema-and-backfill.test.ts` · `web/tests/integration/db-migrations-and-seed.test.ts`
- *(Minimal TypeScript union exhaustiveness adjustments in `web/lib/**` or `web/components/**` ONLY if expanding `vendor_adapter` / `cabin_class` / `inventory_closed_reason` / `privateRoomAllocation` triggers a strict typecheck error)*
**UI Surface Mode**: None

---

## Summary

This slice lays down the complete additive V2 PostgreSQL 16 and Drizzle ORM data foundation for Al Ramlah Travels without dropping or breaking any live V1 table. It creates 17 normalized V2 tables across rate cards, flight groups, package options, stay legs, customer CRM, multi-option quotes, live GDS quotes, branded poster/PDF documents, multi-vendor fulfillment lines, supplier payables, schedule alerts, and D-17 rate limiting, adds all 19 red-team and 7 SAER production columns and SQL checks via chained migration `0019`, and ships an idempotent `.env.audit`-guarded zero-data-loss backfill script. Done means migration `0019` chains cleanly from `0018`, all V1 and V2 schema modules compile with zero `any`, the backfill logic and schema invariants pass automated Vitest verification, and all 9 CDD checks pass.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want one unified supplier-keyed database model for Umrah flight groups, hotel/visa/transport rate cards, Customer CRM, multi-option quotes, Live GDS flights, and multi-vendor supplier payables so all 13 B2B vendors and manual direct contracts share a single source of truth.
- As an Agency Engineer, I want Migration `0019` to be 100% additive with strict PostgreSQL `CHECK` constraints, partial unique indexes, and an idempotent zero-data-loss backfill script (`db/backfill-v2.ts`) so existing live V1 features stay green during Slices `1` through `8` before Migration C cleanup in Slice `9`.

**Acceptance criteria**:
- **AC-1**: When Drizzle schema modules (`suppliers.ts`, `rates.ts`, `packages.ts`, `packages-v2.ts`, `crm-quotes.ts`, `applications.ts`, `fulfillment.ts`, `cms.ts`, `shared-enums.ts`, `jsonb-parsers.ts`, `index.ts`) are exported and migration `0019` is generated, the repository shall define all `17` additive V2 tables (bringing interim total to `53` tables alongside the `5` legacy V1 tables scheduled for Slice 9 removal) plus all `RT-01`–`RT-19`, `SAER-WIN-01`–`07`, and `D-10`/`D-17`/`D-20` columns, SQL `CHECK` constraints, partial unique indexes, and `5` high-throughput partial B-tree indexes with zero circular ESM imports.
- **AC-2**: When `umrah_package_options` rows are inserted without an explicit `includes_ziyarat` flag, PostgreSQL shall enforce `D-20` fail-closed default `false`; when invalid rows violate `RT-01` (exact hotel without `hotel_id` or pool without `pool_label`), `P-10` (positive package price `< 5000`), `P-16` (`group_tickets` `child > adult`), TFC `450k` visa typo (`PKR > 200000` or `SAR > 2500`), SAER `0m` distance (`distance_meters_snapshot <= 0`), or `SAER-WIN-07` duplicate non-voided `bank_reference`, PostgreSQL `CHECK` / partial unique constraints shall reject them structurally.
- **AC-3**: When `web/db/backfill-v2.ts` runs against a local `.env.audit` database (refusing live Neon/Aiven hosts via `resolveGuardedScriptDatabaseUrl()` per `CONST-SEC-08`), it shall idempotently seed `direct_adhoc` plus the 5 new V2 supplier adapters (`travelsnetwork_gds`, `alhaider_mcp`, `alsaboor_mcp`, `mct_mcp`, `amaarshoaib_mcp` as `isActive = false`), backfill `customers` keyed by canonical `phone_e164` from `applications` and `contact_messages`, backfill existing manual `visa_rates` / `transport_rates` / `hotels` tariffs into `*_rate_cards` under `direct_adhoc`, and backfill existing single-supplier `applications` into `booking_fulfillment_lines` with zero duplicate rows on `2×` re-runs.
- **AC-4**: When running `npx next typegen`, `npm run typecheck`, `npx tsc --noEmit -p tests/e2e/tsconfig.json`, `npm run lint`, unit tests (`v2-schema-and-backfill.test.ts`), and `npm run cdd:check`, all gates shall exit `0` with `0` `any`, `0` `@ts-ignore`/`@ts-expect-error`, `0` `eslint-disable`, and chained `0000`–`0019` Drizzle snapshot parity (`Check 9`).

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — 100% Additive Expand-Then-Contract V2 Schema (`Migration 0019` + Idempotent Backfill Script)

Adds all 17 normalized V2 tables, 14-value `vendor_adapter`, 4-value `cabin_class`, `quarantined` close reason, and all `RT-01`–`RT-19` / `SAER-WIN-01`–`07` columns/indexes in one clean additive migration while keeping legacy V1 tables (`group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`) intact until Slice 9 Migration C cutover so zero live routes break mid-redesign.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `sync` (`web/.agents/skills/sync/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch

#### A. Shared & Expanded Enums (`web/db/schema/shared-enums.ts` + leaf modules)
To prevent ESM circular TDZ crashes in Trigger.dev esbuild and Vitest, cross-module enums live in `shared-enums.ts` (and are re-exported from original files so zero imports break):
- **Move & expand `cabin_class`** (re-exported from `applications.ts`): `["economy", "premium_economy", "business", "first"]` (`Crack #4`).
- **Expand `vendor_adapter`** (`suppliers.ts`, keeping default `'manual'`): add `"travelsnetwork_gds"`, `"alhaider_mcp"`, `"alsaboor_mcp"`, `"mct_mcp"`, `"amaarshoaib_mcp"` (`14` total values).
- **Expand `inventory_closed_reason`** (`packages.ts`): add `"quarantined"`.
- **New V2 Enums**:
  - `property_guarantee`: `["exact", "or_similar_pool"]` (`D-10` Law #3, `RT-01`)
  - `date_scope`: `["dated_slab", "unbounded_base"]` (`D-10` Law #5)
  - `hygiene_status`: `["active", "quarantined", "ignored"]` (`D-10`)
  - `rate_currency`: `["PKR", "SAR"]`
  - `hotel_tax_mode`: `["inclusive", "exclusive_ksa_vat_muni"]` (`RT-18`)
  - `hotel_room_kind`: `["sharing_bed", "private_room"]` (`D-10` Law #2)
  - `hotel_pricing_basis`: `["per_room_night", "per_bed_night"]` (`D-10` Law #2)
  - `visa_bundle_type`: `["visa_only", "visa_with_transport", "visa_with_accommodation"]`
  - `visa_duration_band`: `["short_term_30d", "long_term_90d", "masar_10d", "masar_15d", "masar_21d", "masar_28d"]`
  - `transport_service_kind`: `["point_to_point", "roundtrip_circuit", "ziyarat_tour", "via_detour"]`
  - `transport_rate_booking_mode`: `["private_vehicle", "shared_per_pax"]`
  - `umrah_option_tier`: `["economy", "3_star", "4_star", "5_star", "vip_5star"]`
  - `infant_policy`: `["priced", "on_call", "not_allowed"]`
  - `rate_limit_owner`: `["sync", "admin_gds", "admin_verify", "local_mcp"]` (`RT-10`)
  - `rate_limit_cooldown_status`: `["403", "429", "5xx", "challenge", "quota", "totp"]` (`D-17`)
  - `customer_type`: `["individual", "family", "corporate", "sub_agent"]`
  - `customer_quote_status`: `["draft", "pending_discount_approval", "sent", "viewed", "accepted", "expired", "archived"]`
  - `generated_doc_template_kind`: `["single_spotlight_4k", "multi_package_sheet", "luxury_quote_pdf"]` (`D-06`)
  - `fulfillment_line_kind`: `["umrah_package", "flight_group", "flight_gds", "hotel_makkah", "hotel_madinah", "visa", "transport", "ziyarat"]` (`D-05`)
  - `supplier_payable_status`: `["unpaid", "partial_paid", "settled", "refunded", "cancelled"]` (`D-05`)
  - `supplier_payment_entry_type`: `["payment", "refund", "credit_note"]` (`RT-15`)
  - `traveller_operational_status`: `["active", "cancelled", "replaced", "no_show"]` (`RT-12`)
  - `traveller_visa_status`: `["not_required", "pending_docs", "submitted_mofa", "approved", "rejected"]` (`RT-12`)

#### B. All `17` Additive V2 Tables (Zero Drops in Migration `0019`)
1. **`vendor_rate_limit_state`** (`suppliers.ts` — `D-17`, `RT-10`): PK `supplier_id` FK `suppliers.id` (`ON DELETE CASCADE`), `rolling_hour_timestamps_json` (`number[]`), `daily_call_count`, `daily_bucket_pkt_date`, `last_call_at`, `cooldown_until`, `cooldown_status`, `cooldown_reason`, `in_flight_owner`, `in_flight_lease_until`, `active_gds_lock_until`, `updated_at`.
2. **`hotel_rate_cards`** (`rates.ts` — `D-10`, `RT-01`, `RT-18`): `id`, `supplier_id`, nullable `hotel_id` FK `hotels.id`, `city NOT NULL`, `pool_label`, `zone_distance_max_meters`, `vendor_rate_ref`, `vendor_room_label`, `room_kind`, `min_occupancy` (`1..8`), `max_occupancy` (`>= min_occupancy`), `pricing_basis`, `meal_plan`, `property_guarantee`, `currency`, `vendor_payable_amount` (`numeric(12,2) > 0`), `tax_mode` (default `'inclusive'`), `tax_multiplier` (`numeric(6,4)` default `1.0000`, `> 0`), `vendor_roe_pkr_per_sar`, `date_scope`, `valid_from`, `valid_until`, `weekday_mask` (`smallint` default `127`, `1..127`), `is_peak_override`, `hygiene_status`, `quarantine_reason`, `last_synced_at`, timestamps. SQL `CHECK` enforces `RT-01` (`exact` requires `hotel_id`; `or_similar_pool` requires `pool_label`), `valid_until >= valid_from` when `dated_slab`, and `idx_hrc_lookup` partial B-tree index (`WHERE hygiene_status = 'active'`).
3. **`visa_rate_cards`** (`rates.ts` — `D-10`): `id`, `supplier_id`, `vendor_rate_ref`, `visa_bundle_type`, `duration_band`, `currency`, `adult_payable`, `child_payable`, `infant_payable`, `vendor_roe_pkr_per_sar`, `retail_standalone_pkr`, `date_scope`, `valid_from`, `valid_until`, `is_peak_override`, `hygiene_status`, `quarantine_reason`, `last_synced_at`, timestamps. SQL `CHECK` enforces PKR `<= 200000` / SAR `<= 2500` sanity cap on active/non-null payables (structurally blocking TFC `450k` typo!).
4. **`transport_rate_cards`** (`rates.ts` — `D-10`): `id`, `supplier_id`, `vendor_rate_ref`, nullable `sector_id` FK `transport_sectors.id`, `service_kind`, `route_code`, `route_label`, `origin_city`, `destination_city`, `is_directed` (default `true`), `vehicle_id` FK `vehicles.id`, `booking_mode`, `currency`, `vendor_payable_amount > 0`, `vendor_roe_pkr_per_sar`, `date_scope`, `valid_from`, `valid_until`, `is_peak_override`, `hygiene_status`, `quarantine_reason`, `last_synced_at`, timestamps.
5. **`vehicle_aliases`** (`rates.ts` — `D-10`): `id`, `vehicle_id` FK `vehicles.id` (`ON DELETE CASCADE`), nullable `supplier_id` FK `suppliers.id`, `raw_label`, `normalized_label`, `created_at` with global + per-supplier partial unique indexes.
6. **`umrah_flight_groups`** (`packages-v2.ts` — `P-01`, `RT-05`, `RT-07`, `RT-11`): `id`, `batch_code` (unique), `supplier_id`, `vendor_external_ref`, `upstream_source`, `canonical_flight_key`, `package_mode` (`with_flight | land_only`), nullable flight fields (`departure_city_id`, `arrival_airport_code`, `airline_id`, `airline_name_snapshot`, `departure_date`, `return_date`, `duration_days`, OB/IB flight numbers/times/next-day, `is_direct`, `stops_count 0..3`, `via_airport_code`, `segments_json`, `outbound_baggage_kg`, `return_baggage_kg`, `hand_carry_kg`, `baggage_label`, `in_flight_meal_included`), seat pool (`total_seats`, `booked_seats`, `vendor_available_seats`, `local_unconfirmed_holds`, `vendor_reported_seats`, `seats_plus`, `status`, `closed_reason`, `visibility_mode`, self-FK `dedup_winner_group_id`), `archived_at`, `last_synced_at`, timestamps. SQL `CHECK`s: `with_flight` requires departure/return dates & `return_date > departure_date`; `booked_seats <= total_seats`; `idx_fg_live_search` partial B-tree index.
7. **`umrah_package_options`** (`packages-v2.ts` — `P-07`, `P-10`, `P-20`, `D-20`, `RT-07`, `RT-08`, `RT-11`, `SAER-WIN-06`): `id`, `flight_group_id` FK `umrah_flight_groups.id` (`ON DELETE CASCADE`), `slug` (unique), `option_code`, `title`, `tier` (`umrah_option_tier`), `supplier_id`, `vendor_external_ref`, `raw_option_ref`, `upstream_source`, `price_basis`, `com_type_flag`, `commission_deduction_pkr`, `total_makkah_nights`, `total_madinah_nights`, `hotel_meal_plan`, `includes_visa` (default `true`), `includes_transport` (default `true`), **`includes_ziyarat` (default `false` — `D-20`!)**, `gifted_inclusions` (`string[]`), `room_occupancy_rules_json`, `is_lead_option`, `is_featured`, `is_published`, `visibility_mode`, `seo_indexable` (default `false` — `RT-08`), `expired_redirect_slug`, `quarantine_reason`, 7 net PKR + 7 retail PKR (`NULL` not offered, `0` on request, `>= 5000` exact PKR `CHECK`), `lead_price_pkr`, `promo_discount_pkr`, `promo_ends_at`, `lock_retail_prices`, `lock_curated_hotels`, `custom_markup_mode`, `custom_markup_value`, `archived_at`, `last_synced_at`, timestamps, `idx_opt_live_sort` partial index.
8. **`umrah_package_stay_legs`** (`packages-v2.ts` — `Crack #6`, `RT-11`): `id`, `package_option_id` FK `umrah_package_options.id` (`ON DELETE CASCADE`), `leg_order >= 1`, `city`, nullable `hotel_id` FK `hotels.id`, `hotel_name_snapshot`, `stars_snapshot` (`1..5`), `distance_meters_snapshot` (`CHECK IS NULL OR > 0`), `is_shuttle`, `property_guarantee` (default `'or_similar_pool'`), `nights > 0`, `check_in_date`, `check_out_date`, unique `(package_option_id, leg_order)`, `idx_legs_hotel_city`.
9. **`customers`** (`crm-quotes.ts` — `D-06`, `RT-09`): `id`, `customer_code` (unique), `full_name`, `phone_e164` (unique), `whatsapp_e164`, `secondary_phones_json` (`string[]`), `email`, `city`, `country` (default `'Pakistan'`), `customer_type`, `preferred_gateway_id` FK `departure_cities.id`, `assigned_staff_id` (`text` FK `user.id`), `merged_into_customer_id` (self-FK), `notes`, 7 first-touch `utm_*` / `landing_page` / `http_referrer` cols, timestamps.
10. **`customer_quotes`** (`crm-quotes.ts` — `D-06`, `D-09`, `D-16`, `RT-17`): `id`, `quote_code` (unique), `customer_id` FK `customers.id`, `title`, `status`, `public_share_token` (unique), `adults >= 1`, `children >= 0`, `children_without_bed >= 0`, `infants >= 0`, `valid_until`, `customer_notes`, `internal_notes`, `created_by_user_id` (`text` FK `user.id`), `approved_discount_by_user_id` (`text` FK `user.id`), `approved_discount_at`, `version` (`>= 1`), timestamps.
11. **`customer_quote_options`** (`crm-quotes.ts` — `D-06`, `D-09`, `D-16`, `RT-07`, `RT-13`): `id`, `quote_id` FK `customer_quotes.id` (`ON DELETE CASCADE`), `option_order >= 1`, `label`, `source_kind` (`umrah_package | group_ticket | live_gds | custom_mix | hotels_only`), nullable FKs `source_package_option_id` (`ON DELETE SET NULL`), `source_group_ticket_id` (`ON DELETE SET NULL`), `source_live_gds_quote_id` (`ON DELETE SET NULL`), `primary_room_tier` (`room_type`), `room_mix_json`, `immutable_snapshot_json`, `total_retail_pkr >= 0`, `total_net_cost_pkr` (nullable `>= 0`), `margin_pkr` (nullable), `min_allowed_retail_pkr` (nullable `>= 0`), `below_min_margin` (default `false`), `is_recommended` (default `false`), `is_selected_by_customer` (default `false`), timestamps.
12. **`live_gds_quotes`** (`crm-quotes.ts` — `D-03`): `id`, `supplier_id` FK `suppliers.id`, `provider_adapter` (`vendor_adapter`), `cabin_class` (default `'economy'`), `is_round_trip`, `is_multi_city`, `origin_code`, `destination_code`, `departure_date`, `return_date`, `airline_iata`, `airline_name_snapshot`, `segments_json`, `baggage_json`, `fare_rules_json`, `currency`, `gross_fare_pkr >= 0`, `commission_deduction_pkr >= 0`, `net_payable_pkr >= 0`, `suggested_retail_pkr >= 0`, `hold_ttl_minutes`, `hold_pnr`, `hold_expires_at`, `expires_at`, `created_by_user_id` (`text` FK `user.id`), timestamps.
13. **`generated_documents`** (`crm-quotes.ts` — `D-06`, `D-09`, `RT-17`, `RT-19`): `id`, `doc_code` (unique), `template_kind`, `aspect_ratio`, nullable `customer_id`, nullable `customer_quote_id`, `selected_option_ids_json`, `selected_room_columns_json`, `render_snapshot_json`, `valid_until`, `r2_storage_key`, `r2_purged_at`, `created_by_user_id` (`text` FK `user.id`), timestamps.
14. **`booking_fulfillment_lines`** (`fulfillment.ts` — `D-05`, `P-33`, `RT-04`, `RT-11`, `RT-17`): `id`, `application_id` FK `applications.id` (`ON DELETE CASCADE`), `supplier_id` FK `suppliers.id` (`ON DELETE RESTRICT`), `line_kind`, `description`, `supplier_booking_ref`, `seat_fulfillment_mode` (default `'held_allotment'`), `hold_expires_at`, `currency`, `net_payable_amount` (`numeric(12,2) >= 0`), `roe_at_booking` (`numeric(8,4) > 0`), `net_payable_pkr >= 0`, `paid_to_supplier_pkr >= 0`, `payable_status`, `quote_drift_pkr` (default `0`), `supplier_cancellation_fee_pkr` (default `0`), `supplier_refund_received_pkr` (default `0`), `fx_variance_pkr` (default `0`), `version >= 1`, `notes`, timestamps, `idx_bfl_hold_expiry` partial index.
15. **`supplier_payments`** (`fulfillment.ts` — `D-05`, `RT-03`, `RT-15`, `RT-19`, `SAER-WIN-07`): `id`, `supplier_id` FK `suppliers.id` (`ON DELETE RESTRICT`), `entry_type` (`payment | refund | credit_note`), `amount_pkr > 0`, `unallocated_pkr >= 0`, `payment_method`, `bank_reference`, `duplicate_bank_ref_override_by_id` (`text` FK `user.id`), `source_fulfillment_line_id` (nullable FK `booking_fulfillment_lines.id`), `receipt_r2_key`, `r2_purged_at`, `notes`, `recorded_by_id`, `verified_by_id`, `verified_at`, `voided_by_id`, `voided_at`, `void_reason` (`>= 5` chars when voided `CHECK`), `created_at` + partial unique index on non-voided `bank_reference`.
16. **`supplier_payment_allocations`** (`fulfillment.ts` — `RT-03`): `id`, `supplier_payment_id` FK `supplier_payments.id` (`ON DELETE RESTRICT`), `fulfillment_line_id` FK `booking_fulfillment_lines.id` (`ON DELETE RESTRICT`), `allocated_pkr > 0`, `allocated_by_id` (`text` FK `user.id`), `created_at`, unique `(supplier_payment_id, fulfillment_line_id)`.
17. **`flight_schedule_alerts`** (`fulfillment.ts` — `SAER-WIN-01`): `id`, nullable `flight_group_id` FK `umrah_flight_groups.id` (`ON DELETE SET NULL`), nullable `group_ticket_id` FK `group_tickets.id` (`ON DELETE SET NULL`), `old_schedule_json`, `new_schedule_json`, `affected_application_ids_json` (`string[]`), `acknowledged_by_user_id` (`text` FK `user.id`), `acknowledged_at`, `customers_notified_at`, `created_at` + SQL `CHECK` requiring at least one flight target non-null.

#### C. Additive Columns on Existing Tables (`Migration 0019`)
- `suppliers`: `supply_role_by_vertical_json`, `d17_rate_policy_json`
- `group_tickets`: `hand_carry_kg`, `infant_policy`, `price_basis`, `commission_deduction_pkr`, `airline_validation_flags_json`, `vendor_available_seats`, `local_unconfirmed_holds`, `dedup_winner_ticket_id`, `promo_discount_pkr`, `promo_ends_at`, `quarantine_reason`, `archived_at` + SQL `CHECK`s (`oneway -> return_date IS NULL`, `child_price_pkr = 0 OR child_price_pkr <= adult_price_pkr`)
- `applications`: `customer_id`, `accepted_quote_option_id`, `room_mix_json`, `seats_currently_held`, `cancellation_fee_retained_pkr`, `payment_schedule_json`, `next_payment_due_date`, `own_flight_json`, `version`
- `application_hotel_stays`: `early_check_in_included`, `late_check_out_included`, `check_in_notes` (plus optional `quint?: number` in `privateRoomAllocationSchema`)
- `application_travellers`: `traveller_status`, `visa_status`, `e_visa_number`, `e_visa_r2_key`, `e_ticket_number`, `room_group_label`
- `application_payments`: `duplicate_bank_ref_override_by_id`, `r2_purged_at` + partial unique non-voided `bank_reference` index (`SAER-WIN-07`)
- `contact_messages`: `customer_id`

### State Transitions
- All existing application, voucher, payment, and seat-hold state machines remain untouched in Slice 1.
- New optimistic-concurrency `version` columns initialize at `1` (`CHECK version >= 1`) ready for Slice 6/7 actions.
- New `vendor_rate_limit_state` lease columns (`in_flight_owner`, `in_flight_lease_until`) support Slice 2 atomic `SELECT ... FOR UPDATE` locks.

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `web/db/backfill-v2.ts` | Guarded CLI script | `resolveGuardedScriptDatabaseUrl()` (`CONST-SEC-08`) | Internal canonical phone + JSONB parsers | `--confirm-env=<host>` (remote only) | Idempotent backfill counts `{ suppliersUpserted, customersUpserted, rateCardsUpserted, fulfillmentLinesInserted }` | `UnsafeScriptTargetError` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `umrah_package_options.includes_ziyarat` | Default `false` (`D-20`) | Column default (`packages-v2.ts`); overridden per-row only in Slice 2 normalizer |
| `customers.phone_e164` (backfill) | Canonical E.164 phone (`+92...`) | `web/lib/phone.ts` `normalizePhoneToE164()` over `applications.customer_phone` / `contact_messages.phone` |
| `direct_adhoc` supplier row | Single manual rate-card owner (`slug = 'direct_adhoc'`, `vendor_adapter = 'manual'`) | `web/db/backfill-v2.ts` idempotent `ON CONFLICT (slug)` upsert |
| Backfilled `visa_rate_cards` / `transport_rate_cards` / `hotel_rate_cards` | Active baseline tariffs | Existing `visa_rates`, `transport_rates`, and non-zero `hotels.*PriceSar` rows |
| Backfilled `booking_fulfillment_lines` | Initial single-supplier ledger rows | Existing `applications` with non-null `supplier_id` or positive `supplier_net_cost_pkr` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Schema-only + guarded CLI script slice; no public or unauthenticated endpoints added. All `user.id` FKs use `text` matching Better Auth `user.id` (`ON DELETE SET NULL`).
- **Input & XSS/SSRF Hygiene**: All new JSONB structures (`room_mix_json`, `payment_schedule_json`, `own_flight_json`, `d17_rate_policy_json`, `supply_role_by_vertical_json`, `airline_validation_flags_json`) have runtime Zod schemas & safe parsers in `web/db/schema/jsonb-parsers.ts`.
- **Wholesale Cost & PII Redaction**: `customer_quote_options.total_net_cost_pkr` / `margin_pkr`, `umrah_package_options.net_*`, `live_gds_quotes.net_payable_pkr`, and `booking_fulfillment_lines.net_payable_pkr` are separated cleanly from retail columns for Slice 6–8 `T-061` / `CONST-SEO-03` enforcement; `r2_purged_at` supports `RT-19` 2-tier retention.

### UI & Design Direction
N/A (backend schema & migration foundation slice; `UI Surface Mode: None`).

### Configuration Required
None — no new environment variables or secrets required (`drizzle.config.ts` and `db/backfill-v2.ts` default safely to `.env.audit` on `127.0.0.1:54329`).

---

## Build Plan

- [x] **Task 1**: Move/expand `shared-enums.ts` (`cabin_class` 4 values + shared V2 enums) and add V2 JSONB Zod schemas/parsers in `web/db/schema/jsonb-parsers.ts` (including optional `quint` on `privateRoomAllocationSchema`) — satisfies **AC-1**
- [x] **Task 2**: Create `web/db/schema/rates.ts`, `web/db/schema/packages-v2.ts`, `web/db/schema/crm-quotes.ts`, and `web/db/schema/fulfillment.ts` with all `16` new domain tables, Drizzle relations, `CHECK` constraints, and `5` partial B-tree indexes — satisfies **AC-1**, **AC-2**
- [x] **Task 3**: Upgrade `web/db/schema/suppliers.ts` (14-value `vendor_adapter`, `vendor_rate_limit_state`, additive `suppliers` cols), `web/db/schema/packages.ts` (`quarantined` close reason, additive `group_tickets` cols & checks), `web/db/schema/applications.ts` (additive cols on `applications`, `application_hotel_stays`, `application_travellers`, `application_payments` + partial unique TRN index), `web/db/schema/cms.ts` (`contact_messages.customer_id`), and export all modules cleanly in `web/db/schema/index.ts` — satisfies **AC-1**, **AC-2**
- [x] **Task 4**: Generate chained Drizzle migration `0019_v2_additive_schema_foundation.sql` + `meta/0019_snapshot.json` + `_journal.json` (`idx: 19`), and inspect generated SQL to verify zero destructive drops and zero intra-transaction new-enum-literal traps — satisfies **AC-1**, **AC-2**, **AC-4**
- [x] **Task 5**: Write idempotent guarded `web/db/backfill-v2.ts` + pure helper unit tests and SQL/schema contract tests in `web/tests/unit/v2-schema-and-backfill.test.ts` + update `web/tests/integration/db-migrations-and-seed.test.ts` table expectations, then run typecheck, lint, unit tests, and `cdd:check` — satisfies **AC-2**, **AC-3**, **AC-4**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-07` / `CONST-SYNC-01` | `web/tests/unit/v2-schema-and-backfill.test.ts` & `web/tests/integration/db-migrations-and-seed.test.ts` | `npm test` + `npm run cdd:check` |
| **AC-2** | `CONST-DOM-01`..`09` (`D-10`, `D-20`, `RT-01`..`19`) | `web/tests/unit/v2-schema-and-backfill.test.ts` & `web/drizzle/0019_*.sql` assertions | `npm test` |
| **AC-3** | `CONST-SEC-08` | `web/tests/unit/v2-schema-and-backfill.test.ts` (guard refusal + idempotent backfill builders) | `npm test` |
| **AC-4** | `CONST-SEC-02` | `npx next typegen && npm run typecheck && npm run lint && npm run cdd:check` | All static + CDD gates |

**Critical Test Scenarios**:
- **Happy Path**: Schema exports all `53` tables with zero circular imports; `0019` chains cleanly from `0018`; backfill builders map existing rows deterministically, covers **AC-1**, **AC-3**, **AC-4**.
- **Failure / Constraint Guards**: SQL `0019` contains structural `CHECK`s for `RT-01`, `D-20` (`DEFAULT false` on `includes_ziyarat`), `P-10` (`>= 5000`), `P-16` (`child <= adult`), TFC visa typo cap (`200000`/`2500`), SAER `distance_meters_snapshot > 0`, and `SAER-WIN-07` partial unique `bank_reference`; `backfill-v2.ts` refuses `neon.tech` hosts without `--confirm-env`, covers **AC-2**, **AC-3**.

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npx vitest run tests/unit/v2-schema-and-backfill.test.ts` (plus full `.env.audit` DB integration run once Docker Desktop PG `54329` is started)
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
Phase 1–3 forensic audits across Al Ramlah's codebase and all 13 B2B vendor portals identified 7 V1 schema cracks, 19 operational/accounting red-team breakers (`RT-01`–`RT-19`), 7 SAER production safeguards (`SAER-WIN-01`–`07`), and `D-20` per-package inclusions truth requirements. Because Slices `2`–`8` will incrementally migrate the sync engine, MCPs, Admin OS, and Public Storefront onto V2 tables, the schema foundation must be 100% additive now so live V1 code remains compiling and testable throughout the transition.

### Options Considered
1. **Option 1 — Additive Expand-Then-Contract (`Migration 0019` now, `Migration C` drop in Slice 9)** *(Chosen)*:
   - *Pros*: Zero downtime, zero broken live routes during Slices `1`–`8`, clean verification of backfill parity before removing legacy tables.
   - *Cons*: Temporarily carries `53` tables (`48` target + `5` deprecated V1 tables) until Slice 9.
2. **Option 2 — Big-Bang Drop & Rewrite**:
   - *Pros*: Reaches 48 tables immediately.
   - *Cons*: Breaks `>120` V1 queries, Server Actions, and tests simultaneously before Slices `2`–`8` are built.

### Rationale
Option 1 preserves strict Tracer Bullet velocity and green CI gates across every Phase 4 slice while locking every `D-10`, `D-17`, `D-20`, `RT-01`–`RT-19`, and `SAER-WIN-01`–`07` invariant into PostgreSQL immediately.

### Consequences
- **Positive**: All downstream slices (`Slice 2`–`Slice 8`) can build directly against typed V2 Drizzle tables and JSONB parsers.
- **Negative / Tradeoffs**: `db-migrations-and-seed.test.ts` requires Docker Desktop (`127.0.0.1:54329`) running to execute live PostgreSQL DDL/backfill assertions; until Docker is started, unit/static/SQL-contract tests validate Migration `0019` and backfill helpers hermetically.
- **Neutral**: Legacy V1 tables (`group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`) remain untouched until Slice 9.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`15-v2-target-database-and-rate-engine.md`](../redesign-notebook/15-v2-target-database-and-rate-engine.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
- [ ] Run live `npm test` + `npx tsx db/backfill-v2.ts` twice (idempotency check) on `.env.audit` (`127.0.0.1:54329`) once Docker Desktop is running.
