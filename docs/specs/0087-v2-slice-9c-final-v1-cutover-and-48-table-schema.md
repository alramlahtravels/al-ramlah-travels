# 0087. V2 Slice 9C — Final V1 → V2 Schema Cutover, Migration `0021` & Exact `48`-Table V2 Target Schema

**Date**: 2026-12-31
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #112
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-07`, `CONST-DOM-08`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SEO-01`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`
**Owned Paths (Touch Boundary)**:
- **Wave 1 (Rate Cards, Catalog, Quotes & CI)**: `web/lib/domain/quote-hints.ts`, `web/lib/validations/catalog.ts`, `web/lib/seo/public-queries.ts` *(visa & hotel projections)*, `web/app/(public)/custom-umrah/page.tsx`, `web/app/sitemap.ts`, `web/app/actions/catalog.ts`, `web/app/admin/(dashboard)/catalog/page.tsx`, `web/app/admin/(dashboard)/applications/[id]/page.tsx`, `web/components/admin/catalog/**`, `web/components/admin/hubs/catalog-hub-client.tsx`, `web/components/planner/**`, `web/components/seo/trust-home-overview.tsx`, `web/.github/workflows/ci.yml`
- **Wave 2 (Umrah Matrix, Public Storefront, Bookings, Vendor Sync, Cron & Legacy Admin Redirects)**: `web/lib/umrah/flight-matrix-engine.ts`, `web/lib/seo/{public-queries,package-redirects,hotel-spokes,corridor-queries,umrah-facets}.ts`, `web/lib/public/v2-storefront-queries.ts`, `web/lib/domain/{vendor-sync,application-drift,inquiry-snapshot,voucher-itinerary}.ts`, `web/lib/v2-engine/v2-sync-bridge.ts`, `web/app/actions/{applications,groups,public-booking,quotes,command-lookup,pilgrim-documents,studio-queries,vendor-sync}.ts`, `web/app/api/admin/vendor-sync/**`, `web/app/admin/(dashboard)/{studio,groups,visa,transport}/page.tsx`, `web/components/admin/dashboard/**`, `web/components/admin/hubs/studio-hub-client.tsx`, `web/components/admin/studio/{package-workbench-client,package-builder-sheet,group-tickets-workbench-client,vendor-sync-inbox-client}.tsx`, `web/components/layout/**`, `web/trigger/schedules.task.ts`, `web/next.config.ts`
- **Wave 3 (Schema Drop, Migration `0021` `48` Tables, Seed/Backfill & Tests)**: `web/db/schema/{catalog,packages,suppliers,applications,jsonb-parsers,index}.ts`, `web/drizzle/0021_*`, `web/drizzle/meta/**`, `web/db/seed.ts`, `web/db/seed-v2.ts`, `web/db/backfill-v2.ts`, `web/tests/**`, `web/docs/{INDEX.md,scope/scope.md}`, `web/db/AGENTS.md`, `web/app/admin/AGENTS.md`, `web/app/(public)/AGENTS.md`, `AGENTS.md`
**UI Surface Mode**: Operate & Persuade (existing surfaces preserved with zero visual regressions)

---

## Summary

Complete the final Contract phase of the V2 Clean-Sheet Platform Redesign (`Phase 3.1` → `48` tables). Migrate every remaining runtime reader, writer, booking transaction, SEO matrix/sitemap query, Admin Dashboard widget, vendor sync ingestor, Trigger.dev expiry cron, and CI SQL check off the 5 legacy V1 tables (`group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`), the 4 legacy V1 FK columns (`applications.{group_package_id,group_departure_id}`, `vendor_sync_items.{published_package_id,published_departure_id}`), and the 11 flat legacy tariff columns on `hotels` (`sharing/room/quad/triple/double_price_sar`, `breakfast/lunch/dinner/full_board_price_sar_per_pax`, `valid_from`, `valid_until`) onto the normalized V2 schema (`umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `hotel_rate_cards`, `visa_rate_cards`, `transport_rate_cards`). Drop those 5 legacy tables, 2 obsolete enums (`package_tier`, `vendor_catalog_rate_kind`), and legacy columns via chained Drizzle Migration `0021`, landing cleanly on the exact **`48`-table** V2 target schema verified on `.env.audit`.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As the **Platform Owner**, I want a single normalized source of truth (`48` tables) with zero split-brain V1 tables (`visa_rates`, `transport_rates`, `vendor_catalog_rates`, `group_packages`, `group_departures`) and pure identity-only `hotels` rows so pricing, bookings, quotes, posters, and multi-vendor sync can never diverge.
- As an **Engineer**, I want chained Migration `0021` to pass both in-place (`0020` → `0021`) and fresh (`0000` → `0021`) PostgreSQL migrations on `.env.audit` with `2× db:seed`, `2× db/backfill-v2.ts`, full hermetic tests, standalone `next build`, Playwright + Axe QA, and `cdd:check` (`9/9`).

**Acceptance criteria**:
- **AC-1 (Single Source of Truth for `D-10` Rate Cards)**: Zero runtime files shall read or write `visa_rates`, `transport_rates`, `vendor_catalog_rates`, or the 11 dropped flat tariff columns on `hotels`. Public visa rates, Custom Journey Builder, Quote Hints (`quote-hints.ts`), Admin Catalog (`catalog.ts` & `/admin/catalog`), `app/sitemap.ts`, and `.github/workflows/ci.yml` Gate 5 shall resolve strictly from `visa_rate_cards`, `transport_rate_cards`, and `hotel_rate_cards` (`direct_adhoc` + synced suppliers) with zero wholesale SAR leakage in public DTOs (`CONST-SEO-03`).
- **AC-2 (Single Source of Truth for Normalized Umrah Inventory & Bookings)**: `lib/umrah/flight-matrix-engine.ts`, `lib/seo/public-queries.ts`, `lib/seo/package-redirects.ts`, `lib/seo/hotel-spokes.ts`, `lib/public/v2-storefront-queries.ts`, `app/sitemap.ts`, `components/admin/dashboard/overview-queries.ts`, and `trigger/schedules.task.ts` shall read/write solely `umrah_flight_groups`, `umrah_package_options`, and `umrah_package_stay_legs` (zero `group_packages` / `group_departures` queries). All booking confirmations, cancellations, swaps, and pilgrim document locks (`applications.ts`, `public-booking.ts`, `quotes.ts`, `pilgrim-documents.ts`, `command-lookup.ts`) shall reference `applications.{flight_group_id,package_option_id}` and lock `umrah_flight_groups` via `SELECT ... FOR UPDATE` (`CONST-DOM-07`).
- **AC-3 (Pure V2 Vendor Sync & Retired Legacy Studio Redirects)**: `POST /api/admin/vendor-sync` and `lib/domain/vendor-sync.ts` shall ingest packages, tickets, and rate cards solely into V2 tables (`umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `group_tickets`, `hotel/visa/transport_rate_cards`, `flight_schedule_alerts`) and link `vendor_sync_items.{published_flight_group_id,published_option_id,published_ticket_id}`. Retired V1 `/admin/studio` and `/admin/groups` routes shall cleanly redirect to `/admin/inventory` (and `/admin/sync` for `?tab=sync`) while preserving `/admin/inventory/studio` and `/admin/catalog` reference tables (`hotels`, `airlines`, `departure_cities`, `vehicles`, `transport_sectors`, `ziyarat_places`, `hajj_packages`, `suppliers`).
- **AC-4 (Chained Migration `0021` — Exact `48` Tables)**: Drizzle Migration `0021_v2_drop_legacy_v1_tables.sql` (with `_journal.json` `idx: 21` and `meta/0021_snapshot.json`) shall drop `group_packages`, `group_departures`, `vendor_catalog_rates`, `visa_rates`, `transport_rates`, enums `package_tier` and `vendor_catalog_rate_kind`, legacy FKs `applications.{group_package_id,group_departure_id}` and `vendor_sync_items.{published_package_id,published_departure_id}`, and the 11 flat legacy tariff columns on `hotels`. Both fresh (`0000`–`0021`) and in-place (`0020` → `0021`) migrations on `alramlah_audit` shall yield **exact `48` public tables** and **`22` applied migrations**, followed by idempotent `2× db:seed` and `2× db/backfill-v2.ts`.
- **AC-5 (Test Parity, RBAC, Build & Visual QA)**: Zero `.ts`/`.tsx` runtime files outside historical `drizzle/0000`–`0020` SQL shall reference dropped V1 tables/columns. `T-078` (`server-actions-authz.test.ts`), `db-migrations-and-seed.test.ts` (asserting `48` tables), `gate-b-seo-invariants.test.ts`, full hermetic `npm test`, standalone `next build`, Playwright + Axe QA (`j28-v2-platform-visual-and-a11y.spec.ts`), `tsc --noEmit`, `eslint`, and `npm run cdd:check` (`9/9`, `22/22` migrations chained) shall all pass cleanly against `.env.audit`.

---

## Decision & Implementation Skills

**Chosen option**: Staged 3-Wave Contract Cutover (`Wave 1: D-10 Rate Cards` → `Wave 2: V2 Umrah Matrix, Bookings, Sync & Redirects` → `Wave 3: Schema Drop, Migration 0021 & Test Alignment`), keeping `alramlah-audit-pg` (`127.0.0.1:54329`) as the live verification harness and stopping strictly before any live Neon write or Vercel deployment.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`)

---

## Feature Design & Value Sourcing

### Value Sourcing Table

| Target Surface | V1 Legacy Source (Removed) | V2 Authoritative Source | Invariant Preserved |
| :--- | :--- | :--- | :--- |
| Standalone Umrah Visa Pricing (`30d` / `90d` + Masar) | `visa_rates` | `visa_rate_cards` (`direct_adhoc` + synced suppliers) | `CONST-DOM-03`, `CONST-SEO-03`, `OD-09a` (`<=30d` `42,500`, `31–90d` `68,000`) |
| 2D Transport Route Rates | `transport_rates` | `transport_rate_cards` (`direct_adhoc` + synced suppliers) | `D-10`, directed asymmetry (`JED->MAK` vs `MAK->JED`) |
| Hotel Wholesale Tariffs & Validity | `hotels.{sharing,room,quad,triple,double}_price_sar`, `hotels.*_price_sar_per_pax`, `hotels.valid_{from,until}`, `vendor_catalog_rates` | `hotel_rate_cards` (`RT-01`, `RT-18`, `D-10` 2-stage resolver) | `D-10`, `T-061`, `CONST-SEO-03` |
| Sellable Umrah Packages & Departures | `group_packages`, `group_departures`, `multi_hotel_options` JSONB | `umrah_flight_groups` + `umrah_package_options` + `umrah_package_stay_legs` | `CONST-DOM-07` (`FOR UPDATE` seats), `D-20` (`includesZiyarat`), `P-10` (`>=5000`), `RT-08` |
| Booking Inventory Foreign Keys | `applications.{group_package_id,group_departure_id}` | `applications.{flight_group_id,package_option_id}` (`ON DELETE RESTRICT`) | `CONST-DOM-07`, `Spec 0086` |
| Vendor Sync Published Pointers | `vendor_sync_items.{published_package_id,published_departure_id}` | `vendor_sync_items.{published_flight_group_id,published_option_id,published_ticket_id}` | `CONST-SYNC-01..03` |
| Retired V1 Admin Studio / Groups | `/admin/studio`, `/admin/groups`, `/admin/visa`, `/admin/transport` | Redirects → `/admin/inventory`, `/admin/inventory/studio`, `/admin/sync` | `D-06`, `D-07`, `Spec 0084` |

---

## Build Plan

- **Milestone 1 (Wave 1 — `D-10` Rate Card Cutover)**: Migrate all readers/writers of `visa_rates`, `transport_rates`, `vendor_catalog_rates`, and the 11 flat legacy `hotels` tariff columns (`public-queries.ts`, `custom-umrah/page.tsx`, `sitemap.ts`, `quote-hints.ts`, `catalog.ts`, `validations/catalog.ts`, `/admin/catalog`, `applications/[id]/page.tsx`, `components/admin/catalog/*`, `components/planner/*`, `trust-home-overview.tsx`, `ci.yml`) onto `visa_rate_cards`, `transport_rate_cards`, and `hotel_rate_cards`. *(satisfies AC-1)*
- **Milestone 2 (Wave 2 — V2 Umrah Matrix, Storefront, Bookings, Sync & Cron Cutover)**: Migrate `flight-matrix-engine.ts`, `public-queries.ts`, `package-redirects.ts`, `hotel-spokes.ts`, `v2-storefront-queries.ts`, `sitemap.ts`, `applications.ts`, `public-booking.ts`, `quotes.ts`, `command-lookup.ts`, `pilgrim-documents.ts`, `vendor-sync.ts`, `POST /api/admin/vendor-sync`, `overview-queries.ts`, `schedules.task.ts`, and retired `/admin/studio` redirects strictly onto `umrah_flight_groups`, `umrah_package_options`, and `umrah_package_stay_legs`. *(satisfies AC-2, AC-3)*
- **Milestone 3 (Wave 3 — Schema Drop, Chained Migration `0021`, `seed.ts` / `backfill-v2.ts` Cleanup)**: Remove the 5 legacy V1 tables, 2 unused enums, 4 legacy FK columns, and 11 flat `hotels` tariff columns from `web/db/schema/`, update `db/seed.ts` & `db/backfill-v2.ts`, and generate chained Drizzle Migration `0021_v2_drop_legacy_v1_tables.sql` (`48` tables). *(satisfies AC-4)*
- **Milestone 4 (Test Suite Alignment & Live `.env.audit` Verification)**: Align affected unit/integration/SEO/W3/W6/E2E tests to the `48`-table V2 schema, run fresh + in-place migrations, `2× db:seed`, `2× db/backfill-v2.ts`, full `npm test`, standalone `next build`, Playwright + Axe QA (`j28`), `typecheck`, `eslint`, and `cdd:check` (`9/9`). *(satisfies AC-4, AC-5)*
