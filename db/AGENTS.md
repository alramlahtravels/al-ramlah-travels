# Database, Schema & Seed (`db`)

## Overview

Dual-driver PostgreSQL 16 data layer (`db/index.ts`), Drizzle ORM definitions (exact **`48`** V2 target `pgTable` tables, `61` `pgEnum` enums, `61` SQL `check()` constraints across `db/schema/`), `22` ordered SQL migrations (`drizzle/0000`–`0021`), idempotent bootstrap seeding (`seed.ts` + `seed-v2.ts`) & V2 backfill (`backfill-v2.ts`), and hermetic audit DB guards.

## Key files

| File | Owns |
|---|---|
| [index.ts](./index.ts) | `db`, `createDatabaseClient()`, `isNeonServerlessUrl()`, `withTransaction()` |
| [migrate.ts](./migrate.ts), [seed.ts](./seed.ts), [seed-v2.ts](./seed-v2.ts) & [backfill-v2.ts](./backfill-v2.ts) | Dual-driver migration runner, idempotent `2×`-safe bootstrap + full V2 seed (14 adapters, V2 inventory, rate cards, CRM/quotes, live GDS, fulfillment/payables, alerts) & guarded V2 additive backfill |
| [schema/index.ts](./schema/index.ts) | Barrel exporting all schema modules (`48` tables, `61` enums, `61` checks) |
| [schema/rates.ts](./schema/rates.ts) | Unified `D-10` multi-vendor rate cards (`hotel_rate_cards` w/ `RT-01`/`RT-18`, `visa_rate_cards` w/ typo cap, `transport_rate_cards`, `vehicle_aliases`) |
| [schema/packages-v2.ts](./schema/packages-v2.ts) | Normalized V2 sellable inventory (`umrah_flight_groups`, `umrah_package_options` w/ `D-20` `includes_ziyarat=false` & `RT-08`, `umrah_package_stay_legs`) |
| [schema/crm-quotes.ts](./schema/crm-quotes.ts) | Customer CRM (`customers`), Multi-Option Quotes (`customer_quotes`, `customer_quote_options`), Admin Live GDS (`live_gds_quotes`), and Poster/PDF Studio (`generated_documents`) |
| [schema/fulfillment.ts](./schema/fulfillment.ts) | Multi-vendor fulfillment & payables (`booking_fulfillment_lines`, `supplier_payments`, `supplier_payment_allocations`) and `flight_schedule_alerts` (`SAER-WIN-01`) |
| [schema/applications.ts](./schema/applications.ts) | `applications` (direct financials + `flightGroupId`/`packageOptionId`/`groupTicketId` + `varchar(160)` `selected_hotel_option_code`), hotel stays, transport segments, `application_payments`, `application_travellers`, `application_documents` |
| [schema/audit-logs.ts](./schema/audit-logs.ts) | Immutable `audit_logs` & Postgres-backed `rate_limit_buckets` |
| [schema/packages.ts](./schema/packages.ts) | `group_tickets` (`closedReason`), `hajj_packages` (legacy `group_packages` & `group_departures` dropped in Migration `0021`) |
| [schema/suppliers.ts](./schema/suppliers.ts) | `suppliers` (`vendorAdapter`, markups, `commissionDeductionPkr`), `vendor_sync_items` (`publishedFlightGroupId`, `publishedOptionId`, `publishedTicketId`, `removed_upstream`), `hotel_aliases` (`vendor_catalog_rates` dropped in Migration `0021`) |
| [0002_production_hardening_foundation.sql](../drizzle/0002_production_hardening_foundation.sql) | `trg_audit_logs_immutable` trigger, `deposit_paid`, `revision_requested`, `17` checks |
| [0003_seo_lead_attribution.sql](../drizzle/0003_seo_lead_attribution.sql) | 7 first-touch UTM/landing/referrer attribution columns on leads & messages |
| [0004_pilgrim_document_portal.sql](../drizzle/0004_pilgrim_document_portal.sql) | `application_travellers`, `application_documents`, `document_portal_token_*`, and `5` document/traveller checks |
| [0005_hero_slides_video_url.sql](../drizzle/0005_hero_slides_video_url.sql) | Nullable `hero_slides.video_url` and `chk_hero_slides_non_empty_video_url` |
| [0007_platform_simplification_and_vendor_sync.sql](../drizzle/0007_platform_simplification_and_vendor_sync.sql) | Drops `17` obsolete tables/`16` unused enums; adds `group_tickets`, `vendor_sync_items`, `quint`, direct `applications` financials (`OD-12`) |
| [0009_financial_ledger_and_schema_hardening.sql](../drizzle/0009_financial_ledger_and_schema_hardening.sql) | Adds `refund_pending`/`refunded`, `payment_entry_type`, void columns, `hajj_package_id`, `ON DELETE RESTRICT` supplier FKs, and duplicate-passport unique index (`Spec 0035`) |
| [0010_studio_curation_vendor_seats_and_social_locks.sql](../drizzle/0010_studio_curation_vendor_seats_and_social_locks.sql) | Adds `is_curated_in_studio`, `has_custom_markup`, `vendor_reported_seats`, and `scheduled_posts.claimed_at`/`retry_count` (`Spec 0036`) |
| [0012_add_jinnah_vendor_adapter.sql](../drizzle/0012_add_jinnah_vendor_adapter.sql) | Adds `'jinnah_mcp'` to `vendor_adapter` (`Spec 0045`) |
| [0013_platform_hardening_canonical_hotels_and_vendor_rates.sql](../drizzle/0013_platform_hardening_canonical_hotels_and_vendor_rates.sql) | Adds `hotel_aliases`, `vendor_catalog_rates`, `commission_deduction_pkr`, `inventory_closed_reason`, nullable hotel ratings/distances, `removed_upstream`, widened `selected_hotel_option_code`, and `ON DELETE RESTRICT` FKs (`Spec 0046`) |
| [0014_sync_data_integrity_snapshots_and_pricing_safety.sql](../drizzle/0014_sync_data_integrity_snapshots_and_pricing_safety.sql) | Adds `'rahimia_mcp'`, `'quarantined'`, `supplier_tier`/`vendor_price_basis`/`inventory_visibility_mode`, `group_packages.upstream_source`/`lock_retail_prices`/`lock_curated_hotels`/`stay_legs_json`, `applications.inquiry_snapshot_json`/`children_without_bed`, `vendor_sync_runs`, `vendor_sync_settings`, and `agency_settings.inventory_revision` (`Spec 0062`) |
| [0015_rahimia_five_vendor_and_hotel_integrity.sql](../drizzle/0015_rahimia_five_vendor_and_hotel_integrity.sql) | Defaults `hotels.is_verified` to `false`; adds `uq_hotel_aliases_supplier_vendor_ref`, `idx_vendor_sync_runs_run_supplier_phase`, `chk_vendor_sync_settings_drop_ratio_bounds`, `idx_vsi_supplier_status_kind_upstream`, and `idx_vsi_published_departure` (`Spec 0065`) |
| [0018_drop_social_scheduler.sql](../drizzle/0018_drop_social_scheduler.sql) | Drops retired Social Scheduler tables (`scheduled_post_targets`, `scheduled_posts`, `social_integrations`) and 7 enums (`D-07`, `Spec 0077`) |
| [0019_v2_additive_schema_foundation.sql](../drizzle/0019_v2_additive_schema_foundation.sql) | Adds `17` normalized V2 tables, `23` enums, `29` SQL `CHECK`s, `5` partial B-tree indexes, `SAER-WIN-07` unique TRN indexes & `RT-01`–`RT-19` cols (`Spec 0078`) |
| [0020_v2_booking_and_sync_fks.sql](../drizzle/0020_v2_booking_and_sync_fks.sql) | Adds additive V2 inventory FKs on `applications` (`flight_group_id`, `package_option_id`, `ON DELETE restrict`) & `vendor_sync_items` (`published_flight_group_id`, `published_option_id`, `ON DELETE set null`) (`Spec 0086`) |
| [0021_v2_drop_legacy_v1_tables.sql](../drizzle/0021_v2_drop_legacy_v1_tables.sql) | Final Contract cutover: drops `group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`, 2 obsolete enums (`package_tier`, `vendor_catalog_rate_kind`), 4 legacy FKs, and 11 flat `hotels` tariff columns → exact **`48`-table** V2 target schema (`Spec 0087`) |
| [_guard.ts](../scripts/_guard.ts) & [audit-guard.ts](../tests/helpers/audit-guard.ts) | Host allowlist blocking live `neon.tech` during seeds, scripts & tests |

## Commands (run inside `web/`)

```bash
npm run db:generate   # Generate Drizzle SQL migrations from db/schema/*
npm run db:migrate    # Apply pending migrations to guarded DB target
npm run db:seed       # Run idempotent seed (requires .env.audit or local target)
npm run db:backup     # Logical backup helper
```

## Conventions

- **Dual-Driver Transactions ([index.ts](./index.ts))**: `isNeonServerlessUrl()` routes `.neon.tech` URLs to `@neondatabase/serverless` (`NeonPool` + `ws`) and local/Docker/CI URLs to `pg.Pool` (`node-postgres`). Use `withTransaction(fn)` for real SQL `BEGIN ... COMMIT / ROLLBACK` across both drivers; verify Drizzle APIs against [services/drizzle-orm](../../services/drizzle-orm/).
- **Atomic Group Package & Ticket Seat Holds (`T-022`, `OD-12`, `Spec 0087`)**: Confirming a V2 flight-group package or standalone `group_tickets` booking on `approved` status (`actions/applications.ts`, `actions/quotes.ts`, `actions/groups.ts`) must lock `umrah_flight_groups` / `group_tickets` via `SELECT ... FOR UPDATE` inside `withTransaction()` and check `bookedSeats + (adults + children) <= totalSeats` (`Infants` occupy `0` beds/seats).
- **Direct Application Financials & Immutable Logs (`OD-03`, `OD-12`, `Spec 0035`)**: `agreed_total_pkr`, `deposit_required_pkr` (`25%` default on fixed quotes), `amount_paid_pkr`, `payment_status` (incl. `refund_pending` & `refunded`), `supplier_net_cost_pkr`, and `commission_pkr` live directly on `applications`. `application_payments` enforces `onDelete: "restrict"` on `applicationId`, `amountPkr > 0`, `entry_type` (`payment \| refund`), and `voided_at` / `void_reason` (`chk_app_payments_void_reason`), while all `supplier_id` FKs enforce `onDelete: "restrict"`. `trg_audit_logs_immutable` raises SQLSTATE `55000` on any `UPDATE`/`DELETE` against `audit_logs`.

## Gotchas

- **Hermetic Audit DB Safety**: NEVER point `npm test`, `npm run test:e2e`, `db:migrate`, or `db:seed` at `web/.env` (`neon.tech`). [tests/helpers/audit-guard.ts](../tests/helpers/audit-guard.ts) (`assertAuditSafeEnvironment()`) and [scripts/_guard.ts](../scripts/_guard.ts) (`resolveGuardedScriptDatabaseUrl()`) hard-abort on non-loopback or `.neon.tech` URLs; always target `.env.audit` (`127.0.0.1:54329/alramlah_audit`).
- **Idempotent Seed Discipline**: Re-running `npm run db:seed` twice back-to-back must produce zero constraint failures or duplicate rows (`ibanVerified: false`, `mustChangePassword: true` on seeded admin; production requires `ADMIN_BOOTSTRAP_PASSWORD >= 12` chars; `suppliers` seeds `upsky`, `saer`, `tfc`, and `jinnah` idempotently on `slug`).
- **Attribution & Public Projection Parity**: Adding wholesale SAR or vendor net columns (`netSharingPkr`, `netQuintPkr`, `netAdultPkr`, etc.) to catalog, package, or ticket schemas requires updating [public-queries.ts](../lib/seo/public-queries.ts) so public DTOs never serialize supplier wholesale rates.
- **Quoted Mixed-Case `"imageUrl"` Columns & Drizzle Parity (`E-029`, `Spec 0046`)**: `hotels`, `vehicles`, and `ziyarat_places` (`db/schema/catalog.ts`) define camelCase `"imageUrl"` identifiers in PostgreSQL (NOT `image_url`); always reference `"imageUrl"` in raw SQL and verify `_journal.json` / snapshot alignment via `npm run cdd:check` (`Check 9`).

## Related specs

- [Spec 0002 — Data Model](../docs/specs/0002-data-model.md)
- [Spec 0024 — Production Readiness Audit & Hardening](../docs/specs/0024-production-readiness-audit-and-hardening.md)
- [Spec 0025 — Public Site SEO Readiness](../docs/specs/0025-public-site-seo-readiness.md)
- [Spec 0029 — Pilgrim Document Upload Portal and Staff Verification](../docs/specs/0029-pilgrim-document-upload-portal/index.md)
- [Spec 0030 · Hybrid Hero Video and Admin Media Uploader](../docs/specs/0030-hybrid-hero-video-and-uploader/index.md)
- [Spec 0031 · End-to-End Umrah Package Lifecycle & Storefront Redesign](../docs/specs/0031-umrah-package-lifecycle-and-storefront-redesign/index.md)
- [Spec 0032 · Platform Simplification, Direct Booking Ledger & Multi-Vendor MCP Sync](../docs/specs/0032-platform-simplification-and-vendor-mcp-sync/index.md)
- [Spec 0035 · Slice C Financial Ledger, Schema Sync & Inventory Lifecycle](../docs/specs/0035-slice-c-financial-ledger-schema-and-inventory.md)
- [Spec 0036 · Slice D Studio, Multi-Vendor MCP Sync, Admin Desk & Durable Jobs](../docs/specs/0036-slice-d-studio-vendor-sync-desk-and-jobs.md)
- [Spec 0045 · Jinnah Travels Public API MCP & Fourth-Vendor Drip Sync Integration](../docs/specs/0045-jinnah-travels-mcp-and-fourth-vendor-drip-sync.md)
- [Spec 0046 · Platform Core Hardening, Reconciliation, Booking Fidelity & Canonical Hotels](../docs/specs/0046-platform-core-reconciliation-booking-and-canonical-hotels.md)
- [Spec 0062 · Sync Data Integrity, Immutable Inquiry Snapshots & Pricing Safety](../docs/specs/0062-sync-data-integrity-immutable-snapshots-and-pricing-safety.md)
- [Spec 0077 · V2 Slice 0 — Social Scheduler Decommission (`D-07`)](../docs/specs/0077-v2-slice-0-social-scheduler-decommission.md)
- [Spec 0078 · V2 Slice 1 — Additive Drizzle Schema Foundation, Migration `0019` & Backfill](../docs/specs/0078-v2-slice-1-additive-schema-and-backfill.md)
- [Spec 0086 · V2 Slice 9A — Live V2 Dual-Write Sync Bridge, 12-Vendor Runner, Migration `0020` & Full V2 Seed](../docs/specs/0086-v2-slice-9a-live-sync-bridge-12-vendor-runner-and-v2-seed.md)
- [Spec 0087 · V2 Slice 9C — Final V1 → V2 Schema Cutover, Migration `0021` & Exact `48`-Table V2 Target Schema](../docs/specs/0087-v2-slice-9c-final-v1-cutover-and-48-table-schema.md)
