# 0068. Multi Vendor Sync Foundation, Deduplication, Runner Resilience, and MCP v2.1 Contract

**Date**: 2026-12-23
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../../scope/scope.md) Feature #93 (Slice 89)
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-DOM-07`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-05`, `CONST-SEC-08`, `CONST-SEO-02`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `web/db/schema/shared-enums.ts`
- `web/db/schema/jsonb-parsers.ts`
- `web/db/schema/suppliers.ts`
- `web/db/schema/packages.ts`
- `web/db/schema/applications.ts`
- `web/db/seed.ts`
- `web/drizzle/0016_*`
- `web/drizzle/meta/*`
- `web/lib/domain/vendor-registry.ts`
- `web/lib/domain/vendor-sync.ts`
- `web/lib/domain/hotel-canonical.ts`
- `web/lib/domain/inquiry-snapshot.ts`
- `web/lib/domain/application-drift.ts`
- `web/lib/domain/inventory-revision.ts`
- `web/lib/validations/vendor-sync.ts`
- `web/lib/validations/catalog.ts`
- `web/lib/umrah/vendor-winner-comparator.ts`
- `web/lib/umrah/flight-matrix-engine.ts`
- `web/lib/umrah/display-formatters.ts`
- `web/lib/seo/public-queries.ts`
- `web/lib/vendor-sync-runner/**` (including `web/lib/vendor-sync-runner/AGENTS.md` and paired `web/lib/vendor-sync-runner/CLAUDE.md`)
- `web/scripts/vendor-sync.ts`
- `web/scripts/verify-cdd.mjs`
- `web/app/api/admin/vendor-sync/**`
- `web/app/actions/vendor-sync.ts`
- `web/app/actions/studio-queries.ts`
- `web/app/actions/groups.ts`
- `web/app/actions/catalog.ts`
- `web/app/actions/applications.ts` (minimal nullable `mealIncluded ?? false` compatibility guard only)
- `web/components/public/group-ticket-booking-modal.tsx` (minimal nullable `mealIncluded ?? false` compatibility guard only)
- `web/components/public/voucher-loader.ts` (minimal nullable `mealIncluded ?? false` compatibility guard only)
- `web/components/admin/studio/vendor-sync-inbox-client.tsx`
- `web/components/admin/studio/group-tickets-studio-client.tsx`
- `web/components/admin/hubs/studio-hub-client.tsx`
- `web/components/admin/settings/config-health.ts`
- `web/trigger/schedules.task.ts`
- `web/.mcp.json`
- `web/tests/unit/spec-0068-*.test.ts`
- `web/tests/integration/spec-0068-*.integration.test.ts`
- `C:\dev\upsky-mcp\**`
- `C:\dev\tfctours-mcp\**`
- `C:\dev\jinnah-travels-mcp\**`
- `C:\dev\rahimia-mcp\**`
**UI Surface Mode**: Operate (Admin Studio sync alert badges, per product auto publish toggles, and Settings config health panel aligned to `DESIGN.md`; public storefront and booking modal redesigns live in Slice 90)

---

## Summary

This specification hardens Al Ramlah Travels' shared multi vendor sync engine, PostgreSQL schema, deduplication comparator, hotel matcher, and local sync runner before onboarding SAER v2, SkyPass, and KPT Travels. It fixes critical live defects discovered in two adversarial audits (missing canonical flight keys, lowest price overrides by static priority rank, cross vertical mass wipes, 14 day deletion of active staged items, 300 second timeout lockouts, and hotel false merges) while unifying existing vendor adapters onto the canonical `al-ramlah-vendor-sync/v2.1` contract. The sync runner also becomes operating system agnostic so the same single runner works on Windows today and drops cleanly into a dedicated Linux cloud VM in a follow up slice. Done means Migration `0016` chains cleanly at `17/17` parity, all core sync, deduplication, hotel, resilience, alert, and adapter checks pass automated tests, and every CDD gate passes with zero regressions.

---

## Requirements

**User stories**:
- As a Super Admin, I want all seven scheduled vendors to share one reliable schema, price fair direct comparator, safe standby failover, and noise free hotel matcher so adding SAER v2, SkyPass, and KPT increases inventory without creating duplicates, junk hotel pages, or accidental wipes.
- As a Super Admin, I want the sync runner to fit inside its scheduled window, classify auth, 2FA, WAF, and timeout failures accurately, surface every supplier alert in Studio and Settings without eviction, and run on either Windows locally or a Linux cloud VM later without duplicating sync code.
- As a Platform Engineer, I want all vendor adapters and `web/` ingestion to speak one canonical `al-ramlah-vendor-sync/v2.1` contract (with temporary `v2` compatibility) and enforce parity automatically through `npm run cdd:check`.

**Acceptance criteria**:
- **AC-1 (Migration `0016`, `17/17` Drizzle Parity, Safe Enum Seeding, and `VENDOR_REGISTRY` Governance)**:
  - Given the `0015` snapshot (`id: "10cd9aec-98b2-4a6c-a2e0-88b696b5b640"`), when Migration `0016` is generated and applied to a fresh or existing database, PostgreSQL shall add `'skypass_mcp'` and `'kpt_mcp'` to `vendor_adapter`, add `'madinah_makkah_madinah'` to `city_sequence`, create enum `seat_fulfillment_mode` (`'held_allotment' | 'prepaid_unheld' | 'on_request'`), add `suppliers.{seat_fulfillment_mode, bank_settlement_ready, hold_policy_summary, requires_portal_2fa, auto_publish_packages, auto_publish_tickets}`, add `group_departures.{is_direct, stops_count, via_airport_code, segments_json, seats_plus}` while keeping `group_departures.{outbound,return}_flight_number` as `text` (no narrowing rewrite), add `group_tickets.{allows_children, allows_infants, is_direct, stops_count, via_airport_code, segments_json, seats_plus}`, widen `group_tickets.{outbound,return}_flight_number` from `varchar(32)` to `varchar(64)`, make `group_tickets.meal_included` nullable with no false default, add `idx_group_tickets_supplier_upstream`, make `vendor_sync_items.payload_json` nullable (`DROP NOT NULL`), rebuild `uq_hotel_aliases_supplier_vendor_ref` on `(supplier_id, city, vendor_hotel_ref)` and split `uq_hotel_aliases_city_normalized` into supplier scoped uniqueness so every supplier stores its own vendor hotel references, add native SAR, validity, and `is_active` columns (`currency`, `roe_pkr_per_sar`, `valid_from`, `valid_until`, `meal_plan`, `rates_jsonb`, `is_active`) to `vendor_catalog_rates`, and add `warnings_json` and `failure_kind` to `vendor_sync_runs`.
  - Migration `0016` DML shall match existing suppliers strictly by `vendor_adapter` (never by `slug`), shall never insert rows referencing newly added `vendor_adapter` enum values inside the same migration transaction (`SQLSTATE 55P04` safety), shall backfill `canonical_flight_key`, `canonical_ticket_key`, and `arrival_airport_code` using the exact grammar specified in Feature Design, shall clean unverified placeholder hotels and recompute unverified hotel canonical keys, and shall preserve `hotels.distance_meters >= 0` so seeded `Fairmont Makkah Clock Royal Tower` (`0m`) remains valid.
  - `db/seed.ts` and `ensureSupplierForVendorTx` shall hydrate all supplier governance columns directly from the complete 7 vendor `VENDOR_REGISTRY` table (`BUG-5`), idempotently seeding paused `skypass_mcp` and `kpt_mcp` rows across two consecutive seed runs with zero errors.
- **AC-2 (Core Sync Bugs `BUG-1` to `BUG-13`, Canonical Keys, Lowest Net Direct Winner, and Scoped `E-111` Standby Failover)**:
  - When any package, departure, or group ticket is ingested via `lib/domain/vendor-sync.ts`, `app/actions/vendor-sync.ts`, or `app/actions/groups.ts`, the system shall persist `canonical_flight_key`, `canonical_ticket_key`, `arrival_airport_code`, flight times, next day flags, baggage weights, connecting flight metadata (`is_direct`, `stops_count`, `via_airport_code`, `segments_json`), `seats_plus`, `allows_children`, `allows_infants`, tri state `meal_included`, `stay_legs_json`, `makkah_or_similar`, `madinah_or_similar`, `in_flight_meal_included`, `hotel_meal_plan`, `room_occupancy_rules_json`, and `visibility_mode` (`BUG-1`), and `MATRIX_DEPARTURE_SELECT` shall read `arrival_airport_code`.
  - `normalizeFlightCodeToken` and `normalizeFlightNumberKey` shall prepend `airlineIataCode` to bare numeric flight numbers (`"739"` + `"SV"` becomes `"SV739"`), normalize multi leg chains identically (`"FZ 392+827"` and `"FZ 392 / FZ 0827"` both become `"FZ392+FZ827"`), encode stops via colon free tokens (`0S` or `${stopsCount}S-${viaAirportCode}`, never `1S:<HUB>`) at fixed field positions (9 fields for flights, 8 fields for tickets), include `airlineIataCode` and `:ANY:` return folding on ticket keys, and reject non 3 letter airport codes in Zod (`^[A-Z]{3}$`).
  - `compareVendorCandidatesForTier` and `deduplicatePublicGroupTickets` shall compare candidates strictly in order `open -> live -> supplierTier (direct < consolidator < reseller) -> lowest positive net price (when both have positive net, reading netAdultPkr privately via WeakMap for tickets) -> lowest retail price -> priorityRank (tie breaker only)`, unify `supplierTier(null)` as `1` (`direct`), and enforce `filterActiveStandbyMembers` on both packages and tickets.
  - `VENDOR_REGISTRY` shall declare per vendor `resoldStagingScopes` (`tfc_mcp`: `["umrah_package", "group_ticket"]`; `saer_mcp`: `["group_ticket"]` only, keeping SAER 40 hotel packages `live`) and map SAER portal hashes (`portal_6a47f347cb7e30814815e0c6` to `upsky_mcp`, `portal_6a47f3cfcb7e30814815e0c8` to `skypass_mcp`). Resold matches shall publish with `visibility_mode = 'backup_standby'`, and `supersedeResoldTfcEcrmPackagesTx` and `supersedeResoldGroupTicketsTx` shall flip existing non curated resold rows to `visibility_mode = 'backup_standby'` (keeping them published and open) so read time failover automatically promotes standby rows whenever direct inventory sells out (`seatsRemaining === 0`) or the direct supplier is deactivated (`suppliers.is_active === false`, filtering inactive suppliers in public loaders and bumping `inventory_revision` on active status toggles).
  - All remaining Pass 1 defects shall be closed: `inquiry-snapshot.ts` reads `stays` (`BUG-3`), `application-drift.ts` preserves `"consolidator"` (`BUG-4`), `suppliers.{autoPublishPackages, autoPublishTickets, infantMarkupMode, infantMarkupValue, cwbMarkupValue}` actively govern ingestion and pricing (`BUG-6`), commission deduction uses exact `=== "commission"` parity (`BUG-8`), explicit `giftedInclusions: []` clears stale gifts (`BUG-9`), package and option hotels pass and look up `vendorHotelRef` (`BUG-10`), `flight-matrix-engine.ts` uses `resolveLeadPackageInfantPricePkr` (`BUG-11`), Rahimia ingestion proceeds with 0 packages when tickets exist and childless `with_flight` curated packages deactivate cleanly (`BUG-12`), legacy hardcoded defaults in `validations/catalog.ts` (`258299`, `65000`, `"23-KG Outbound / 46-KG Return"`) are removed (`BUG-13`), `findCanonicalSiblingPackageIds` stops cross carrier contamination and `slice(0,25)` truncation, `buildCanonicalOptionPairKey` preserves `makkah>madinah` vs `madinah>makkah` order, `seatsRemaining` returns `0` whenever `status === "sold_out"`, and existing TS readers of `group_tickets.meal_included` coalesce `mealIncluded ?? false` safely until Slice 90 adds full tri state public UI.
- **AC-3 (Cross Vendor Hotel Entity Resolution Hardening)**:
  - `canonicalizeHotelName` shall decode HTML entities (`&amp;`, `&apos;`, `&#39;`, `&quot;`, `&nbsp;`) before normalization, retain property type disambiguators (`tower`, `plaza`, `suites`, `residence`, `convention`) whenever stripping them would leave one or fewer tokens (preventing `Al Kiswah Tower` / `Kiswah Plaza`, `Hilton Hotel` / `Hilton Suites`, `Safa Tower` / `Safa Plaza`, and SAER `MED-0054` / `MED-0050` false merges), accept real 5 star `"Makkah Hotel"`, invoke expanded `isQaPlaceholderHotelName` (blocking `ABC`, `testing hotel`, `test hotel`, `on cash`, `out source`, `kpt special`, `apna hotel`, `transport`, `ziarat`, and bare or city prefixed `markazia`), normalize KPT/SAER/SkyPass spelling variants (`fubdaq`, `fndaq`, `vocco`, `premiuam`, `primum`, `qilla`, `ajayad`, `ajiyad`, `lolo`, `hiujra`, `madain`, `johra`, `shutle`), scrub vendor/supplier codes (`kpt`, `kahror pacca`, `sei`, `anas`, `afg`, `ard`), exclude `/ old <name>` from `orSimilar`, extract inline distances, and coerce vendor reported `distanceMeters < 50` to `null` while leaving verified seeded hotel records intact.
  - `syncCanonicalHotelsAndCatalogRatesTx` shall run Tier 0 `(supplierId, city, vendorHotelRef)` matching against `hotel_aliases` before falling back to canonical key and Jaccard matching, and shall persist per supplier alias rows without starvation when two suppliers share a normalized hotel name.
- **AC-4 (Per Chunk Scaling, Safe Cross Vertical Reconciliation, Batched Staged Publish, Nightly Expiry, and Cache Coherence)**:
  - `ingestVendorSyncPayloadTx` shall project lightweight columns from `vendor_sync_items` (omitting `payload_json` unless needed for curated pruning or final reconciliation, handling `payload_json === null` safely), eliminate the three global unfiltered full table scans (`BUG-7`), scope `SELECT ... FOR UPDATE` strictly to chunk touched departure IDs, use bulk SQL `UPDATE ... FROM (VALUES ...)` during reconciliation, and skip `bumpInventoryRevisionTx` when `x-skip-revalidate: 1` is sent (bumping only on final chunk or `x-force-revalidate: 1`).
  - Both runner and ingestion shall evaluate `packageScanHealthy` and `ticketScanHealthy` independently per vertical (never `packages.length > 0 || tickets.length > 0`) and refuse automatic `0` item wipes unless explicit empty scope or `--force-reconcile` is asserted.
  - Runner `state.json` `itemHashes.{packages,tickets}` shall store mode prefixed hashes (`"pub:sha256:<hex>"` vs `"stg:sha256:<hex>"`) so staged feeds (SkyPass Umrah) delta skip cleanly, keep drop breaker coverage, and auto re sync whenever Studio flips `autoPublishPackages` or `autoPublishTickets`. Normal runner pushes shall omit `x-auto-publish*` headers (sending `"0"` only on explicit CLI `--stage-only`), letting DB `suppliers.auto_publish_{packages,tickets}` govern (`auto_publish_new_items` mirrored as `auto_publish_packages && auto_publish_tickets`). `POST /api/admin/vendor-sync` shall return `quarantinedRefs[]` so the runner never commits hashes for quarantined rows.
  - `POST /api/admin/vendor-sync/publish-staged` shall query `vendor_sync_items WHERE status = 'staged'` (plus optional `supplierId` and `itemKind`) ordered by `id ASC` with UUID keyset `id > cursor` (`maxItems` default `100`, `LIMIT maxItems + 1`, returning `hasMore` and `nextCursor`), run `normalizeExistingPrefixes` only when `!cursor`, and scope duplicate checks to the current batch.
  - `POST /api/admin/vendor-sync/revalidate` shall accept `VENDOR_SYNC_TOKEN` bearer auth or `super_admin` session, atomically invoke `bumpInventoryRevisionTx`, and purge Next.js inventory caches (also used by the runner's `needsRevalidation` recovery path after a mid run chunk crash). `trigger/schedules.task.ts` shall keep active `staged` and `backup_standby` items untouched by the 14 day purge, null `payload_json` on `removed_upstream` rows older than 30 days, prune `vendor_sync_runs` older than 90 days, close past dated `sold_out` departures, deactivate childless `group_packages` strictly where `package_mode = 'with_flight'` (protecting `land_only` packages), soft expire `vendor_catalog_rates` (`is_active = false WHERE valid_until < todayPkt`), and invoke `POST /api/admin/vendor-sync/revalidate` from the cron wrapper only (injectable / skipped in `.env.audit` tests, guarding non production URLs). `api/admin/vendor-sync/route.ts` shall also revalidate when `closedMissingDepartures > 0` or `syncedCatalogRates > 0`.
- **AC-5 (OS Agnostic Cloud Ready Runner, Structured Failure State Machine, Studio Alert Visibility, and Config Health)**:
  - `web/lib/vendor-sync-runner/` shall isolate Windows Task Scheduler logic behind an OS pluggable scheduler interface (`scheduler-win32.ts` on `win32`, clean `systemd` / container mode on `linux`), keep `orchestrator.ts`, `state-store.ts`, `delta-ingestor.ts`, and `mcp-transport.ts` OS neutral (supporting `*_MCP_DIR` / `*_MCP_HOME` env overrides), cap startup jitter at 3 minutes, compute the 34 minute soft deadline after jitter, pass remaining `deadlineAtMs` into RPC calls, honor `cadenceMinutes` from `/api/admin/vendor-sync/config`, persist a round robin vendor cursor in `state.json`, renew `sync.lock` `heartbeatAtMs` (+ `hostname`) on each chunk and RPC so long `bootstrap` / `--manual` runs are never stolen and container PID 1 collisions recover cleanly after 15 minutes of missed heartbeats, fail closed when `liveVendorConfigs[v]?.isActive !== true`, align chunk POST timeout to 65 seconds, preserve partial chunk telemetry on `DeltaIngestionError`, and scrub `x-[a-z0-9-]+-token`, `authorization`, `cookie`, and `api_key` in logs (`BUG-14`).
  - `mcp-transport.ts` shall remove strict upfront whole payload parsing so server side per row quarantine works (`BUG-2`), classify failures into structured `VendorFailureKind` (`auth_expired`, `totp_required`, `waf_cooldown` honoring `Math.max(3600s, Retry-After + 120s)`, `transient_reload` 4 minute deferral for SAER `:59..:03` `502`, `rpc_timeout`, `partial_chunk_failure`, `discount_canary`), separate `churnedExternalIds` (`404`) from `failedIds`, and **disable in process `LocalCore` CDP fallback for CDP backed vendors (`upsky`, `tfctours`, legacy `saer`) during scheduled runs including on `ECONNREFUSED`** (failing fast with a clear alert while keeping `localCoreLoader` injectable for unit tests).
  - `GET /api/admin/vendor-sync/config` shall return all supplier governance and per kind auto publish fields. `POST /api/admin/vendor-sync/runs` shall accept both `"tfctours"` and legacy `"tfc"` plus `warningsJson` and `failureKind`.
  - `loadStudioSyncControlPlaneInternal` (`studio-queries.ts`) shall compute `latestBySupplier` via `DISTINCT ON (supplier_id) ... ORDER BY supplier_id, started_at DESC` (eliminating `LIMIT 25` alert eviction), widen `StudioSyncAlertDto.kind` to the 9 value union (`cooldown`, `drop_breaker`, `failed`, `auth_expired`, `totp_required`, `waf_cooldown`, `discount_canary`, `partial_chunk_failure`, `runner_stale`), allow `discount_canary` alerts to coexist alongside `succeeded` or `partial_chunk_failure` for the same supplier, compute runner staleness strictly against active window elapsed time (`now - Math.max(latestRunAtMs, todayWindowStartPktMs) > 2 * cadenceMinutes * 60_000` to prevent `09:01 PKT` morning false alerts), expose per kind `autoPublishPackages` and `autoPublishTickets` toggles in Studio UI, and fix `getSystemConfigHealthAction()` (`catalog.ts`) to pass all three sync health signals to `evaluateSystemConfigHealth()` (`ConfigHealthSnapshot` / `ConfigSubsystemStatus`).
- **AC-6 (Canonical MCP `v2.1` Contract, Existing Adapter Residual Fixes, and CDD Gate Parity)**:
  - `web/lib/validations/vendor-sync.ts` and runner ingestion shall accept both `"al-ramlah-vendor-sync/v2"` and `"al-ramlah-vendor-sync/v2.1"`, derive `vendor` from `VENDOR_REGISTRY`, enforce the exact `v2.1` Zod field contracts specified below (including explicit `stays[].hotelName -> StayLeg.name` mapping, `images.max(20)`, and native SAR `calculatorCatalog` conversion to `primary_net_pkr`), and preserve nullable tri state `mealIncluded`.
  - Four existing sibling MCP servers shall upgrade to `al-ramlah-vendor-sync/v2.1` with `vendor: z.literal("<slug>")` and close all residual defects:
    - `C:\dev\tfctours-mcp`: fix ungrouped meal regex (`tickets.ts:459,463,464,560`) and airline fallback order (`alramlah-studio.ts:786,1291`, `tickets.ts:408`).
    - `C:\dev\upsky-mcp`: remove dead `"bahrain"` tab handling (`core.ts`, `alramlah-studio.ts`).
    - `C:\dev\jinnah-travels-mcp`: wire `/filters`, `?code=`, typed `alternatives[]`, clean `syncMode` parameter forwarding, and `reconciliation.pagination` inside the envelope.
    - `C:\dev\rahimia-mcp`: emit `v2.1` envelope with optional `v2.1` metadata fields.
  - `web/.mcp.json` shall match Windows `cmd /c npx` parity on `trigger`, nested `web/lib/vendor-sync-runner/AGENTS.md` and paired `web/lib/vendor-sync-runner/CLAUDE.md` shall be added (satisfying Gate 1), and `web/scripts/verify-cdd.mjs` shall check raw `trigger` `cmd /c npx` command parity before `normalizeMcpCommand` strips `cmd /c` in Gate 3 (keeping `expectedVendorMcps` at 5 until Slices 92 and 93 create `skypass-mcp` and `kpttravels-mcp`) and extend `doneSpecsInScope` stale status enforcement to `0026+` specs in Gate 7.

---

## Decision

**Chosen option**: Option 1: Strangler Foundation Hardening with Dual `v2`/`v2.1` Support and OS Agnostic Runner.

We fix all shared data integrity, deduplication, hotel resolution, per chunk scaling, alert visibility, and runner resilience defects once in Slice 89 using a backwards compatible `v2`/`v2.1` strangler boundary and an OS agnostic runner ready for a dedicated static IP Linux cloud VM.

**Implementation skills**: `architect` (`web/.agents/skills/architect/`) · `develop` (`web/.agents/skills/develop/`) · `test` (`web/.agents/skills/test/`) · `check` (`web/.agents/skills/check/`) · `trigger-authoring-tasks` (`web/.agents/skills/trigger-authoring-tasks/`)

## Rationale

Reasoning, context, and options considered: see [rationale.md](rationale.md).

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch

**Migration `0016_multi_vendor_sync_foundation_and_resilience.sql`** (generated via `npx drizzle-kit generate`, chaining `prevId` to `0015_snapshot.json` `id: "10cd9aec-98b2-4a6c-a2e0-88b696b5b640"`, `17/17` parity):

| Entity | Schema Additions, Constraints, and Indexes | Notes and Invariants |
| :--- | :--- | :--- |
| `vendor_adapter` (pgEnum) | `ALTER TYPE vendor_adapter ADD VALUE IF NOT EXISTS 'skypass_mcp'`, `'kpt_mcp'` | No DML referencing these two new values inside `0016.sql` (`SQLSTATE 55P04` tx safety); seeded in `db/seed.ts` and `ensureSupplierForVendorTx`. |
| `city_sequence` (pgEnum) | `ALTER TYPE city_sequence ADD VALUE IF NOT EXISTS 'madinah_makkah_madinah'` | Supports KPT `MUX` to `MED` to `MUX` 3 leg itineraries. |
| `seat_fulfillment_mode` (new pgEnum in `shared-enums.ts`) | `CREATE TYPE seat_fulfillment_mode AS ENUM ('held_allotment', 'prepaid_unheld', 'on_request')` | Governs Desk policy cues and Slice 90 prepaid QR voucher gating. |
| `suppliers` | Add `seat_fulfillment_mode` (`NOT NULL DEFAULT 'held_allotment'`), `bank_settlement_ready` (`boolean NOT NULL DEFAULT true`), `hold_policy_summary` (`text`), `requires_portal_2fa` (`boolean NOT NULL DEFAULT false`), `auto_publish_packages` (`boolean NOT NULL DEFAULT true`), `auto_publish_tickets` (`boolean NOT NULL DEFAULT true`). | Backfill existing rows strictly via `WHERE vendor_adapter = ...` (copy `auto_publish_new_items` into both per kind columns; set `saer_mcp` to `supplier_tier = 'consolidator'`, `priority_rank = 35`, `seat_fulfillment_mode = 'prepaid_unheld'`; set `jinnah_mcp` to `seat_fulfillment_mode = 'on_request'`). Keep `auto_publish_new_items = auto_publish_packages AND auto_publish_tickets` mirrored during transition. |
| `group_departures` | Add `is_direct` (`boolean NOT NULL DEFAULT true`), `stops_count` (`smallint NOT NULL DEFAULT 0`), `via_airport_code` (`varchar(8)`), `segments_json` (`jsonb`), `seats_plus` (`boolean NOT NULL DEFAULT false`). Keep `outbound_flight_number` and `return_flight_number` as `text` (no narrowing rewrite). Add `CHECK (stops_count >= 0 AND stops_count <= 3)`. | Backfill `arrival_airport_code` from linked `vendor_sync_items.payload_json->>'arrivalAirportCode'` where valid 3 letter IATA, and backfill `canonical_flight_key` joining `group_packages -> departure_cities` (`airport_code`) and `group_packages -> airlines` (`iata_code`) using the exact 9 field grammar below. |
| `group_tickets` | Add `allows_children` (`boolean NOT NULL DEFAULT true`), `allows_infants` (`boolean NOT NULL DEFAULT true`), `is_direct` (`boolean NOT NULL DEFAULT true`), `stops_count` (`smallint NOT NULL DEFAULT 0`), `via_airport_code` (`varchar(8)`), `segments_json` (`jsonb`), `seats_plus` (`boolean NOT NULL DEFAULT false`). Alter `meal_included` (`DROP NOT NULL`, `DROP DEFAULT`). Widen `outbound_flight_number` and `return_flight_number` from `varchar(32)` to `varchar(64)`. Add `CHECK (stops_count >= 0 AND stops_count <= 3)` and `idx_group_tickets_supplier_upstream (supplier_id, upstream_source)`. | Backfill `canonical_ticket_key` joining `airlines` (`iata_code`) using the exact 8 field grammar below. Keep `total_seats > 0` check; downstream seat math enforces `status === 'sold_out' ? 0 : Math.max(0, total_seats - booked_seats)`. |
| `hotel_aliases` | `DROP INDEX IF EXISTS uq_hotel_aliases_supplier_vendor_ref;` then `CREATE UNIQUE INDEX uq_hotel_aliases_supplier_vendor_ref ON hotel_aliases (supplier_id, city, vendor_hotel_ref) WHERE supplier_id IS NOT NULL AND vendor_hotel_ref IS NOT NULL;`. Replace `uq_hotel_aliases_city_normalized` with `uq_hotel_aliases_global_city_normalized ON hotel_aliases (city, normalized_alias) WHERE supplier_id IS NULL` and `uq_hotel_aliases_supplier_city_normalized ON hotel_aliases (supplier_id, city, normalized_alias) WHERE supplier_id IS NOT NULL`. | `city` column already exists (`NOT NULL` from `0013`). Allows every supplier to store its own `(supplier_id, city, vendor_hotel_ref)` row without alias collisions. `0016` also deletes unreferenced unverified QA placeholder hotels (`ABC`, `KPT SPECIAL`, `ON CASH`, `TRANSPORT`, etc.) and recomputes unverified hotel `canonical_key` / drops polluted single token aliases (`tower`/`plaza`/`suites`). |
| `vendor_sync_items` | `ALTER TABLE vendor_sync_items ALTER COLUMN payload_json DROP NOT NULL;` | Enables Trigger.dev 30 day `removed_upstream` JSONB pruning while preserving row audit history and FK links. |
| `vendor_catalog_rates` | Add `currency` (`varchar(8) NOT NULL DEFAULT 'PKR'`), `roe_pkr_per_sar` (`numeric(8,4)`), `valid_from` (`date`), `valid_until` (`date`), `meal_plan` (`varchar(32)`), `rates_jsonb` (`jsonb`), `is_active` (`boolean NOT NULL DEFAULT true`). Add `CHECK (currency IN ('PKR', 'SAR'))` and `CHECK (roe_pkr_per_sar IS NULL OR roe_pkr_per_sar > 0)`. | Unified Wholesale Benchmarks storage for PKR and native SAR rates; `is_active = false` supports clean soft expiry on `valid_until < todayPkt`. |
| `vendor_sync_runs` | Add `warnings_json` (`jsonb`), `failure_kind` (`varchar(40)`). | Stores canary drift warnings (SAER `16,000 PKR`, KPT `df_roe`) and structured runner failure taxonomy. |

### Canonical Key Grammar & Complete 7 Vendor Registry

**Exact Canonical Key Formats (Colon Free Stop Token)**:
- **Flight code normalizer (`normalizeFlightCodeToken(raw, airlineIataCode)`)**: split multi leg chains on `/`, `+`, `,`, or `;`; for each leg strip whitespace/hyphens, strip leading zeros on numeric suffix, prepend `airlineIataCode` if digits only, and join legs with `"+"` (for example `"739"` + `"SV"` -> `"SV739"`, `"FZ 392 / FZ 0827"` -> `"FZ392+FZ827"`).
- **Stop token (`buildStopToken(stopsCount, viaAirportCode)`)**: `"0S"` when `stopsCount === 0`; `${stopsCount}S-${viaAirportCode}` when `stopsCount > 0` and 3 letter `viaAirportCode` is present (e.g. `"1S-DXB"`); `${stopsCount}S` when `stopsCount > 0` without a known hub. Never contains `":"`.
- **Package `canonical_flight_key` (9 fields, `split(":").length === 9`)**:
  `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${normReturnOrANY}:${packageMode}:${stopToken}`
  (`:ANY:` folding groups on fields `0..5, 7, 8`).
- **Ticket `canonical_ticket_key` (8 fields, `split(":").length === 8`)**:
  `${origin}:${dest}:${outboundDate}:${returnDateOrOW}:${airline}:${normOutbound}:${normReturnOrOWOrANY}:${stopToken}`
  (`returnDateOrOW = "OW"` and `normReturnOrOWOrANY = "OW"` when `isRoundTrip === false`; `normReturnOrOWOrANY = "ANY"` when `isRoundTrip === true` and `returnFlightNumber` is empty; `:ANY:` folding groups on fields `0..5, 7`).

**Complete 7 Vendor `VENDOR_REGISTRY` Specification**:

| `key` | `runnerKey` | `slug` | `adapter` | `codePrefix` | Port / Header | Dir / Home | Tier / Rank | Basis / Comm | Fulfillment / Bank / 2FA | Default Auto Publish (Pkg / Tkt) | Default Markups (Umrah / Tkt) | `resoldStagingScopes` | Upstream Aliases / Scrub Tokens |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `upsky` | `upsky` | `upsky` | `upsky_mcp` | `UPK` | `8788` / `x-upsky-token` | `upsky-mcp` / `.upsky-mcp` | `direct` / `10` | `commission_gross` / `true` | `held_allotment` / `true` / `false` | `true` / `true` | `20000` / `4000` | `[]` | `["upsky","portal_6a47f347cb7e30814815e0c6"]` / `upsky` |
| `rahimia` | `rahimia` | `rahimia` | `rahimia_mcp` | `RHM` | `8792` / `x-rahimia-token` | `rahimia-mcp` / `.rahimia-mcp` | `direct` / `15` | `b2b_net` / `false` | `held_allotment` / `true` / `false` | `true` / `true` | `20000` / `4000` | `[]` | `["ecrm","rahimia"]` / `rahimia group` |
| `skypass` | `skypass` | `skypass` | `skypass_mcp` | `SKY` | `8794` / `x-skypass-token` | `skypass-mcp` / `.skypass-mcp` | `direct` / `16` | `b2b_net` / `false` | `held_allotment` / `true` / `false` | `false` / `true` | `20000` / `4000` | `[]` | `["skypass","portal_6a47f3cfcb7e30814815e0c8"]` / `skypass` |
| `kpttravels` | `kpt` | `kpttravels` | `kpt_mcp` | `KPT` | `8793` / `x-kpt-token` | `kpttravels-mcp` / `.kpttravels-mcp` | `direct` / `18` | `b2b_net` / `false` | `held_allotment` / `true` / `true` | `true` / `true` | `20000` / `4000` | `[]` | `["kpt","kpttravels"]` / `kpt`, `kahror pacca` |
| `jinnah` | `jinnah` | `jinnah` | `jinnah_mcp` | `JNH` | `8791` / `x-jinnah-token` | `jinnah-travels-mcp` / `.jinnah-travels-mcp` | `direct` / `20` | `public_retail` / `false` | `on_request` / `true` / `false` | `true` / `true` | `0` / `0` | `[]` | `["jinnah"]` / `jinnah travels` |
| `saer` | `saer` | `saer` | `saer_mcp` | `SAR` | `8789` / `x-saer-token` | `saer-mcp` / `.saer-mcp` | `consolidator` / `35` | `b2b_net` / `false` | `prepaid_unheld` / `true` / `false` | `true` / `true` | `20000` / `4000` | `["group_ticket"]` | `["saer"]` / `saer` |
| `tfctours` | `tfc` | `tfctours` | `tfc_mcp` | `TFC` | `8790` / `x-tfc-token` | `tfctours-mcp` / `.tfctours-mcp` | `reseller` / `50` | `b2b_net` / `false` | `held_allotment` / `true` / `false` | `true` / `true` | `20000` / `4000` | `["umrah_package","group_ticket"]` | `["tfc","tfctours"]` / `tfc`, `flight centre` |

### Canonical `al-ramlah-vendor-sync/v2.1` Zod Contract (Shared Across `web/` and 4 Upgraded MCPs)

`web/lib/validations/vendor-sync.ts` accepts `schemaVersion: z.enum(["al-ramlah-vendor-sync/v2", "al-ramlah-vendor-sync/v2.1"])`, derives `vendor` from `VENDOR_REGISTRY`, and defines exact `v2.1` shapes (all new fields optional with safe defaults for `v2` compatibility):
- **`authHealth`**: `{ authenticated: boolean; authMode: "none" | "session_cookie" | "bearer_jwt" | "totp_seed" | "totp_manual_24h" | "cdp_session"; sessionExpiresAtIso: string | null; requiresOperatorLogin: boolean; cooldownActive: boolean; cooldownUntilIso: string | null; reason: string | null }`.
- **`pricingModel`**: `{ priceBasis: "b2b_net" | "commission_gross" | "public_retail"; supportsCommissionDeduction: boolean; commissionAppliedPkr: number; portalMarkupDetectedPkr: number | null; portalMarkupStrippedPkr: number | null; preDeductedDiscountPkr: number | null }` (replaces vendor specific `upskyCommissionAppliedPkr`, mapped transparently from `v2`).
- **`fulfillmentPolicy`**: `{ supplierTier: "direct" | "consolidator" | "reseller"; seatFulfillmentMode: "held_allotment" | "prepaid_unheld" | "on_request"; holdTtlMinutes: number | null; bankSettlementReady: boolean; warnings: string[] }`.
- **`discountCanary`**: `{ checked: boolean; checkedAtIso: string | null; discountGroupId: string | null; expectedPackageDiscountPkr: number | null; observedPackageDiscountPkr: number | null; expectedTicketDiscountPkr: number | null; observedTicketDiscountPkr: number | null; observedRoePkrPerSar: number | null; drifted: boolean; note: string | null }`.
- **`FlightSegmentV2_1`**: `{ leg: number (1..6); carrierIata: string (/^[A-Z0-9]{2,3}$/) | null; flightNumber: string (max 32); originCode: string (/^[A-Z]{3}$/); destinationCode: string (/^[A-Z]{3}$/); departureDate: string (YYYY-MM-DD); departureTime: string (HH:MM) | null; arrivalDate: string | null; arrivalTime: string (HH:MM) | null; arrivesNextDay: boolean; equipment: string | null }`.
- **Package `v2.1` fields**: `isLandOnly: boolean`, `citySequence: "makkah_madinah" | "madinah_makkah" | "makkah_madinah_makkah" | "madinah_makkah_madinah" | "makkah_only" | "madinah_only"`, `stays[]` (`max 10`: `{ leg, city, hotelName, vendorHotelRef, stars, distanceMeters, isShuttle, orSimilar, nights, checkInDate?, checkOutDate?, mealPlan }` mapped explicitly to `StayLeg.name` in `jsonb-parsers.ts`), `roomOccupancyRules: { doubleMultiple, tripleMultiple, quadMultiple, quintMultiple }`, `hotelMealPlan`, `seatsPlus: boolean`, `seatsEstimated: boolean`, `upstreamRefs: Record<string, string>`, `giftedInclusions: string[]`, and `outboundFlight.segments[]` / `returnFlight.segments[]`.
- **Ticket `v2.1` fields**: `isDirect: boolean`, `stops: number (0..3)`, `viaAirportCode: string (/^[A-Z]{3}$/) | null`, `outboundSegments[]`, `returnSegments[]`, `outboundArrivesNextDay: boolean`, `returnArrivesNextDay: boolean`, `outboundBaggageKg: number | null`, `returnBaggageKg: number | null`, `mealIncluded: boolean | null`, `seatsPlus: boolean`, `seatsEstimated: boolean`, `adultOnly: boolean`, `allowsChildren: boolean`, `allowsInfants: boolean`, `infantPolicy: "priced" | "on_call" | "not_allowed"`, `upstreamSource: string | null`, `upstreamRefs: Record<string, string>`.
- **Top level & Reconciliation `v2.1` fields**: `churnedExternalIds: string[]`, `failedIds: string[]`, `quarantineWarnings: string[] (max 50)`, `quarantinedItems: Array<{ itemKind: "umrah_package" | "group_ticket" | "catalog_rate"; vendorExternalRef: string; reason: string }> (max 200)`, `reconciliation.pagination: { page, pageSize, totalPages, paginationReliable, total }`.
- **`calculatorCatalog` `v2.1` fields** (`images.max(20)` unified across all MCPs): `currency: "PKR" | "SAR"`, `roePkrPerSar: number | null`, `validFrom: string | null`, `validUntil: string | null`, `mealPlan: string | null`, `nightlyRatesSar?: { sharing?, quint?, quad?, triple?, double?, room?, hexa? }` on hotels, and native `*Sar` amounts on visas and transports.

### State Transitions

1. **Per Kind `E-111` Resold Visibility State Machine**:
   - When supplier `S` has `resoldStagingScopes` containing `itemKind` AND `upstreamSource` resolves via `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` to direct adapter `D`:
     - If `D` has `suppliers.isActive === true`, resold items publish with `visibility_mode = 'backup_standby'` (hidden while an open `live` sibling exists).
     - `supersedeResoldTfcEcrmPackagesTx` and `supersedeResoldGroupTicketsTx` flip existing non curated resold rows to `visibility_mode = 'backup_standby'` while keeping them published and open.
     - On public read, loaders exclude rows where `suppliers.is_active === false` (toggling `suppliers.is_active` bumps `inventory_revision` and revalidates cache tags), and `filterActiveStandbyMembers` automatically promotes the lowest net open `backup_standby` offer whenever no open `live` sibling exists (`seatsRemaining === 0` or direct supplier deactivated).
     - When `S = saer_mcp`, `resoldStagingScopes` is strictly `["group_ticket"]`, so SAER `umrah_package` items always publish `visibility_mode = 'live'` and compete per hotel pair in `flight-matrix-engine.ts`.
2. **Runner Failure Classification & Cooldown State Machine**:
   - `ok` -> normal mode prefixed hash commit + optional reconciliation.
   - `auth_expired` (`401`, `/login`, `/agent-login.php`, `LoginVerify.aspx`) -> 0 retries, persist `failureKind: "auth_expired"`, emit Studio alert, skip reconciliation.
   - `totp_required` (KPT 2FA expired or clock skew `> 15s`) -> 0 retries, `60m` cooldown, persist `failureKind: "totp_required"`, emit Studio alert.
   - `waf_cooldown` (`403`, `429`, Cloudflare/Sucuri HTML) -> 0 retries, cooldown `Math.max(3600s, retryAfterSec + 120s)`, persist `failureKind: "waf_cooldown"`, emit Studio alert.
   - `transient_reload` (SAER `:59..:03` `502` or short upstream restart) -> 0 immediate retries, defer vendor by `4m` (no 60m lockout), log `partial`.
   - `rpc_timeout` (local `DEFAULT_RPC_TIMEOUT_MS` / remaining `deadlineAtMs` breach) -> abort current vendor cleanly, keep previous hashes, emit `failureKind: "rpc_timeout"` (never misclassified as 60m WAF ban).
   - `churnedExternalIds` (`404` on expired single flight or stale SkyPass URL) -> drop individual ref cleanly **without** setting `partialDeepFailure` or blocking reconciliation.
3. **Sync Item Retention State Machine (`trigger/schedules.task.ts`)**:
   - Active `staged` and `backup_standby` rows: **never deleted** by the 14 day purge while still listed upstream.
   - `removed_upstream` rows older than 30 days: set `payload_json = NULL` (preserving row and FK audit trail while eliminating Neon JSONB bloat); delete only unlinked `quarantined` rows older than 30 days.
   - `vendor_sync_runs` rows older than 90 days: hard pruned nightly.
   - `vendor_catalog_rates` rows where `valid_until < todayPkt`: soft expired (`is_active = false`).
   - Childless `group_packages` deactivation: scoped strictly to `package_mode = 'with_flight'` (never deactivating `land_only` packages).

### API Surface (Server Actions & Route Handlers)

| Endpoint or Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/admin/vendor-sync` | `POST` | `VENDOR_SYNC_TOKEN` bearer (`>= 24`) or `super_admin` | `vendorSyncEnvelopeSchema` (`v2 \| v2.1`) | Payload (`<= 3.5 MB`), optional `x-auto-publish-packages`, `x-auto-publish-tickets` (omitted on normal runs so DB flags govern), `x-skip-revalidate`, `x-force-revalidate` | `{ success, ...summary, quarantinedRefs, autoPublishPackages, autoPublishTickets }` | `400`, `401`, `403`, `413`, `429`, `500` |
| `/api/admin/vendor-sync/config` | `GET` | `VENDOR_SYNC_TOKEN` bearer or `super_admin` | None (queryless) | None | `{ success, vendors: [{ ...governance, autoPublishPackages, autoPublishTickets, infantMarkupMode, infantMarkupValue, cwbMarkupValue, seatFulfillmentMode, bankSettlementReady, requiresPortal2fa }], serverPktNowIso, inventoryRevision, syncSettings }` | `401`, `403`, `429`, `500` |
| `/api/admin/vendor-sync/publish-staged` | `POST` | `VENDOR_SYNC_TOKEN` bearer or `super_admin` | `publishStagedVendorSyncSchema` | `{ vendor?, supplierId?, itemKind?, maxItems=100, cursor? (UUID), normalizeExistingPrefixes=true }` | `{ success, published, hasMore, nextCursor, summary }` | `400`, `401`, `403`, `404`, `413`, `422`, `429`, `500` |
| `/api/admin/vendor-sync/runs` | `POST` | `VENDOR_SYNC_TOKEN` bearer or `super_admin` | `vendorSyncRunLogSchema` | `{ runId, vendor ("tfctours" \| "tfc" \| ...), phase, status, failureKind?, warningsJson?, ...counts }` | `{ success, id }` | `400`, `401`, `403`, `404`, `413`, `422`, `429`, `500` |
| `/api/admin/vendor-sync/revalidate` *(NEW)* | `POST` | `VENDOR_SYNC_TOKEN` bearer or `super_admin` | `vendorSyncRevalidateSchema` | `{ packagesMutated, ticketsMutated, hotelsMutated, reason }` | `{ success, revalidatedTags, revalidatedPaths, inventoryRevision }` (atomically bumps `inventory_revision`) | `400`, `401`, `403`, `422`, `429`, `500` |
| `toggleSupplierSyncFlagsAction` / `updateSupplierSyncPolicyAction` | Server Action | `requireSuperAdmin()` | `updateSupplierSyncPolicySchema` | `{ supplierId, autoPublishPackages, autoPublishTickets, isActive?, ...markups }` | `{ success, supplier }` (bumps `inventory_revision` + revalidates when `isActive` changes) | `401`, `403`, `422` |
| `getSystemConfigHealthAction` | Server Action | `requireSuperAdmin()` | None | None | `ConfigHealthSnapshot` including `vendorSyncGlobalEnabled`, `vendorSyncAlertCount`, `vendorSyncLatestRunAt`, and active window runner staleness (`ConfigSubsystemStatus`: `"ready" \| "partial" \| "missing"`) | `401`, `403` |

### Value Sourcing

| Action or Surface | Value Produced or Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `ingestVendorSyncPayloadTx` | `group_departures.canonical_flight_key` | `buildNormalizedCanonicalFlightKey` (9 fields: `gateway:arrival:outboundDate:returnDate:airline:normOutbound:normReturnOrANY:packageMode:stopToken`) |
| `ingestVendorSyncPayloadTx` | `group_tickets.canonical_ticket_key` | `buildCanonicalTicketFlightKey` (8 fields: `origin:dest:outboundDate:returnDateOrOW:airline:normOutbound:normReturnOrOWOrANY:stopToken`) |
| `ingestVendorSyncPayloadTx` | `visibility_mode` (`live` vs `backup_standby`) | `VENDOR_REGISTRY[vendor].resoldStagingScopes` + `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP[upstreamSource]` + live `suppliers.isActive` of mapped direct adapter |
| `ingestVendorSyncPayloadTx` | Effective `autoPublish` per vertical | Explicit request header (`x-auto-publish-packages` / `x-auto-publish-tickets`, sent `"0"` only on CLI `--stage-only`) -> legacy `x-auto-publish` / `?autoPublish` -> DB `suppliers.auto_publish_packages` / `suppliers.auto_publish_tickets` |
| `ingestVendorSyncPayloadTx` | `vendor_catalog_rates.primary_net_pkr` for `currency: "SAR"` | `Math.round(primarySar * (roePkrPerSar ?? agencySettings.sarToPkrRate))` (or `0` only if neither ROE exists, with native SAR stored in `rates_jsonb`) |
| `ingestVendorSyncPayloadTx` | Retail `infantPricePkr` and `childWithoutBedPricePkr` | `netInfantPkr` / `netChildWithoutBedPkr` + DB `suppliers.{infant_markup_mode, infant_markup_value, cwb_markup_value}` (`0` when net is `0` per `CONST-DOM-03`) |
| `ingestVendorSyncPayloadTx` | `commissionDeductionPkr` applied | Applied strictly when `suppliers.supports_commission_deduction === true` AND `upstreamSource === "commission"` |
| `ingestVendorSyncPayloadTx` | `hotels.distance_meters` on synced items | Vendor reported distance coerced to `null` when `< 50m` (`vendor-sync.ts` + Zod), preserving DB `hotels.distance_meters` for verified seeded records (`Fairmont = 0m`) |
| `compareVendorCandidatesForTier` & `deduplicatePublicGroupTickets` | Winning direct or standby offer | Strict sort tuple: `open -> live -> supplierTier (direct=1 [incl. null] < consolidator=2 < reseller=3) -> lowest positive net (both positive; private WeakMap netAdultPkr for tickets) -> lowest retail -> suppliers.priority_rank` |
| `flight-matrix-engine.ts` & `public-queries.ts` | `seatsRemaining` | `status === "sold_out" ? 0 : Math.max(0, totalSeats - bookedSeats)` |
| `delta-ingestor.ts` | Delta skip hash per item | Mode prefixed `"pub:sha256:<hex>"` or `"stg:sha256:<hex>"` in `state.json` `itemHashes.{packages,tickets}` (omitted for `quarantinedRefs[]`) |
| `orchestrator.ts` | Scheduled run deadline, lock liveness, and vendor order | `runDeadlineAtMs = Date.now() + 34m` after `0..3m` jitter; `sync.lock` `heartbeatAtMs` renewed per chunk/RPC (stale if `> 15m` silent + dead PID or new hostname); vendor order rotated via `state.json` `roundRobinCursor`; vendor skipped if `now - lastRunAt < syncSettings.cadenceMinutes` |
| `orchestrator.ts` | `packageScanHealthy` and `ticketScanHealthy` | Independently evaluated: `packages.length > 0 \|\| explicitEmptyPackageScope === true` and `tickets.length > 0 \|\| explicitEmptyTicketScope === true` |
| `loadStudioSyncControlPlaneInternal` | Per supplier latest run & Studio alerts (`9` kinds) | `DISTINCT ON (supplier_id) ... ORDER BY supplier_id, started_at DESC` + `vendor_sync_runs.{status, failure_kind, cooldown_until, warnings_json}` + active window staleness `now - Math.max(latestRunAtMs, todayWindowStartPktMs) > 2 * cadenceMinutes * 60_000` |
| `getSystemConfigHealthAction` | `ConfigHealthSnapshot` `vendor_sync` (`ConfigSubsystemStatus`) | `loadStudioSyncControlPlaneInternal()` (`vendorSyncGlobalEnabled`, `vendorSyncAlertCount`, `vendorSyncLatestRunAt`) evaluated against PKT window `syncSettings.windowStartPkt..windowEndPkt` |
| `piiAndMediaRetentionPurgeSchedule` | Trigger.dev revalidation target URL & token | `process.env.APP_URL \|\| process.env.NEXT_PUBLIC_APP_URL` + `process.env.VENDOR_SYNC_TOKEN` (cron wrapper only, skipped in `.env.audit` tests, rejecting preview/non prod URLs) |

### Security, AuthZ, Zod & SAR-Redaction Check

- **AuthN / AuthZ**: All five `/api/admin/vendor-sync/*` endpoints enforce timing safe `VENDOR_SYNC_TOKEN` (`len >= 24`) or `requireSuperAdmin()` with rate limit buckets (`CONST-SEC-02`). Studio sync policy mutations and `getSystemConfigHealthAction` require `requireSuperAdmin()`.
- **Input & Log Hygiene**: Every new endpoint, `v2.1` field, and query param validates strictly through Zod (`CONST-SEC-03`), zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`. `scrubRunnerSecrets` masks `x-[a-z0-9-]+-token`, `authorization`, `cookie`, and `api_key` without over redacting normal prose (`CONST-SEC-05`).
- **Wholesale Cost & PII Redaction**: `upstreamRefs`, `pricingModel`, `nightlyRatesSar`, `roe_pkr_per_sar`, `warnings_json`, `internalGroupTicketMeta.netAdultPkr`, and `trueNetPkr` stay strictly inside `super_admin` and internal sync paths; zero `*Sar` or vendor net fields serialize into public DTOs or staff responses (`CONST-SEC-04`, `CONST-SEO-03`).

### UI & Design Direction

- **Surface Mode**: `Operate` (`../../../DESIGN.md`, `../../../PRODUCT.md`).
- **Scope of UI edits in Slice 89**: Strictly Admin Studio (`vendor-sync-inbox-client.tsx`, `studio-hub-client.tsx`, `group-tickets-studio-client.tsx`) for per kind `autoPublishPackages` / `autoPublishTickets` switches and the nine structured alert badges, plus Admin Settings Config Health refresh (`config-health.ts`) using semantic `--status-*` tokens, `tabular-nums`, and Base UI `render` composition (`CONST-UI-01` to `CONST-UI-05`). Minimal `mealIncluded ?? false` coercion guards in `applications.ts`, `group-ticket-booking-modal.tsx`, and `voucher-loader.ts` preserve current public UI behavior until Slice 90.

### Configuration Required

- **No new required environment variables in `web/`**: Trigger.dev nightly revalidation reuses existing `VENDOR_SYNC_TOKEN` and `APP_URL` / `NEXT_PUBLIC_APP_URL` (logging a structured warning without failing the DB expiry sweep if unset in local dev, and skipped in `.env.audit` tests).
- **Optional OS agnostic runner overrides** (used later on the Linux Cloud VM): `*_MCP_DIR`, `*_MCP_HOME`, `*_MCP_PORT`, `*_MCP_COOLDOWN_FILE`, `ALRAMLAH_SYNC_SCHEDULER_MODE` (`win32 | systemd | manual`).

---

## Migration Plan

**Strategy**: Expand then contract (strangler pattern, zero downtime single additive migration `0016` + backwards compatible `v2`/`v2.1` receiver).

**Phases**:
1. **Phase 1 (Additive Schema and Backfill, `0016`)**: Apply `0016_multi_vendor_sync_foundation_and_resilience.sql` (enum additions, nullable or defaulted columns, `group_tickets` `varchar(64)` widening, `vendor_sync_items.payload_json DROP NOT NULL`, supplier scoped `hotel_aliases` unique indexes, `vendor_catalog_rates.is_active` + SAR columns, `vendor_adapter` matched backfill of existing 5 suppliers, SQL backfill of `canonical_flight_key`, `canonical_ticket_key`, and `arrival_airport_code`, and cleanup of unverified QA placeholder hotels and polluted aliases). Zero DML references to newly added `'skypass_mcp'` or `'kpt_mcp'` literals inside `0016.sql`.
2. **Phase 2 (Dual Receiver, Core Fixes, and Idempotent Seed)**: Deploy `web/` accepting both `v2` and `v2.1` envelopes, running idempotent `seed.ts` (or `ensureSupplierForVendorTx`) to create paused `skypass_mcp` and `kpt_mcp` supplier records, and enforcing all comparator, hotel, scaling, alert, and expiry fixes.
3. **Phase 3 (Sibling MCP `v2.1` Rollout)**: Upgrade and rebuild `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, and `C:\dev\rahimia-mcp` to emit `al-ramlah-vendor-sync/v2.1` while `C:\dev\saer-mcp` stays working on `v2` until Slice 91.

**Rollback**:
- Reverting `web/` code to a pre `0016` binary requires two quick SQL safety steps if Phase 2 already ran: (1) delete the two paused `suppliers` rows where `vendor_adapter IN ('skypass_mcp', 'kpt_mcp')` (which have zero linked inventory until Slices 92 and 93) so pre `0016` 6 value `VendorAdapter` queries do not fail, and (2) coalesce any `NULL` values in `group_tickets.meal_included` to `false`. All other new columns are nullable or carry safe defaults, and `auto_publish_new_items` stays mirrored.

**Risks**:
- **PostgreSQL `SQLSTATE 55P04` enum transaction error**: Mitigated by forbidding any `INSERT`/`UPDATE` referencing `'skypass_mcp'` or `'kpt_mcp'` inside `0016.sql`.
- **Existing `group_tickets.meal_included` and `vendor_sync_items.payload_json` nullable TypeScript consumers**: Mitigated by explicit null guards across `Owned Paths` verified by `npm run typecheck`.
- **SQL vs TypeScript canonical key backfill drift**: Mitigated by an integration test asserting SQL backfilled keys equal `buildNormalizedCanonicalFlightKey` and `buildCanonicalTicketFlightKey` output byte for byte.

---

## Build Plan

Ordered into four Tracer Bullet milestones so the data foundation lands first, core business logic and scaling prove end to end next, runner resilience and Studio observability close the operational loop, and sibling MCP `v2.1` upgrades + CDD gates lock parity across every repo:

### Milestone 1 (`68A`: Migration `0016`, Schema, Seed, `VENDOR_REGISTRY`, and `v2.1` Zod Contracts)
- [x] **Task 1**: Update `web/db/schema/{shared-enums,jsonb-parsers,suppliers,packages,applications}.ts`, generate Drizzle Migration `0016` chaining `prevId` to `0015_snapshot.json` (`17/17` parity) with `vendor_adapter` backfills, `group_tickets` `varchar(64)` widening (leaving `group_departures` as `text`), `vendor_sync_items.payload_json DROP NOT NULL`, supplier scoped `hotel_aliases` indexes, `vendor_catalog_rates` SAR + `is_active` columns, exact 9 field / 8 field `canonical_*_key` backfills, and unverified placeholder hotel cleanup (verified live on `.env.audit` `17/17` `db:migrate` + `2x db:seed`), satisfies **AC-1**
- [x] **Task 2**: Update `web/lib/domain/vendor-registry.ts` with all 7 complete `VendorRegistryEntry` records (`resoldStagingScopes`, SAER portal hashes, supplier governance metadata) and wire `web/db/seed.ts` + `ensureSupplierForVendorTx` (`BUG-5`, paused `skypass_mcp` and `kpt_mcp` seeds), satisfies **AC-1**, **AC-2**
- [x] **Task 3**: Upgrade `web/lib/validations/vendor-sync.ts` (dual `v2`/`v2.1`, registry derived `vendor`, strict 3 letter IATA codes, nullable tri state `mealIncluded`, full `v2.1` Zod shapes + `stays[].hotelName -> StayLeg.name`, SAR catalog fields, `warningsJson`, `failureKind`) and remove hardcoded defaults in `web/lib/validations/catalog.ts` (`BUG-13`), satisfies **AC-2**, **AC-6**

### Milestone 2 (`68B`: Core Ingestion Fixes, Canonical Keys, Lowest Net Comparator, `E-111` Standby Failover, Hotels, and Per Chunk Scaling)
- [x] **Task 4**: Persist all Migration `0014` and `0016` columns across `web/lib/domain/vendor-sync.ts`, `web/app/actions/vendor-sync.ts`, and `web/app/actions/groups.ts` (`BUG-1`), fix `BUG-3`, `BUG-4`, `BUG-6`, `BUG-8`, `BUG-9`, `BUG-10`, `BUG-11`, `BUG-12` (childless `with_flight` curated packages), `sold_out` `seatsRemaining = 0`, SAR to `primary_net_pkr` conversion, and minimal `mealIncluded ?? false` compatibility guards in `applications.ts`, `group-ticket-booking-modal.tsx`, `voucher-loader.ts`, and `group-tickets-studio-client.tsx`, satisfies **AC-2**
- [x] **Task 5**: Fix `vendor-winner-comparator.ts`, `display-formatters.ts`, `flight-matrix-engine.ts` (`MATRIX_DEPARTURE_SELECT`, `findCanonicalSiblingPackageIds`, `buildCanonicalOptionPairKey`), and `public-queries.ts` (`priorityRank` after positive net and retail, private WeakMap `netAdultPkr`, colon free stop tokens `0S`/`1S-DXB`, bare numeric + multi leg keys, ticket `:ANY:` folding, inactive supplier filtering + `backup_standby` filtering, `supplierTier(null) = 1`) plus scoped `E-111` `backup_standby` publishing and `supersedeResoldTfcEcrmPackagesTx` / `supersedeResoldGroupTicketsTx` flipping rows to `backup_standby`, satisfies **AC-2**
- [x] **Task 6**: Harden `web/lib/domain/hotel-canonical.ts` and `syncCanonicalHotelsAndCatalogRatesTx` (HTML entity decoding, single token property disambiguators, `"Makkah Hotel"` unblock, `isQaPlaceholderHotelName`, KPT/SAER/SkyPass typos, vendor scrub tokens, `/ old` guard, `< 50m -> null` coercion in vendor sync, Tier 0 `(supplierId, city, vendorHotelRef)` alias lookup, and per supplier alias persistence without starvation), satisfies **AC-3**
- [x] **Task 7**: Eliminate per chunk scaling bottlenecks in `vendor-sync.ts` and `inventory-revision.ts` (lightweight column projection without `payload_json`, zero global full table scans `BUG-7`, chunk scoped `FOR UPDATE`, bulk SQL reconciliation `UPDATE`, deferred `bumpInventoryRevisionTx` on `x-skip-revalidate: 1`), add per kind DB default auto publish + `quarantinedRefs[]` in `POST /api/admin/vendor-sync`, add UUID keyset batching (`WHERE status = 'staged' AND id > cursor`) to `POST /api/admin/vendor-sync/publish-staged`, create `POST /api/admin/vendor-sync/revalidate` (atomically bumping `inventory_revision`), and fix `trigger/schedules.task.ts` retention, `with_flight` childless deactivation, `vendor_catalog_rates` soft expiry, and cron wrapper revalidation, satisfies **AC-4**

### Milestone 3 (`68C`: OS Agnostic Cloud Ready Runner, Failure State Machine, Studio Alerts, and Config Health)
- [x] **Task 8**: Refactor `web/lib/vendor-sync-runner/` (`orchestrator.ts`, `mcp-transport.ts`, `delta-ingestor.ts`, `state-store.ts`, `types.ts`, `index.ts`, `scheduler.ts`, `scheduler-win32.ts`) for OS pluggable scheduling, 3 minute jitter cap + 34 minute post jitter deadline passed to RPCs, `cadenceMinutes` enforcement, round robin cursor, `sync.lock` `heartbeatAtMs` renewal + `hostname`, independent per vertical health checks, mode prefixed `pub:`/`stg:` delta hashes + omitting `x-auto-publish*` on normal runs, `BUG-2` upfront parse removal, `BUG-12` Rahimia tickets only fix, `BUG-14` secret scrub, fail closed active config, `65s` chunk timeout + partial telemetry preservation + `/revalidate` recovery on `needsRevalidation`, structured `VendorFailureKind` + `churnedExternalIds` separation, and disabling `LocalCore` fallback for CDP vendors on scheduled runs (including `ECONNREFUSED`), satisfies **AC-4**, **AC-5**
- [x] **Task 9**: Upgrade `GET /api/admin/vendor-sync/config`, `POST /api/admin/vendor-sync/runs`, `web/app/actions/studio-queries.ts` (`DISTINCT ON` per supplier alert query, 9 value `StudioSyncAlertDto.kind`, coexisting `discount_canary` alerts, and `todayWindowStartPktMs` active window staleness guard), `web/app/actions/catalog.ts` (`getSystemConfigHealthAction` parity and `upsertSupplier`/`softDeactivateSupplier` `inventory_revision` + revalidation), `web/components/admin/settings/config-health.ts` (`ConfigHealthSnapshot` / `ConfigSubsystemStatus`), and Studio UI (`vendor-sync-inbox-client.tsx`, `studio-hub-client.tsx`) for per kind auto publish switches and structured alerts, satisfies **AC-5**

### Milestone 4 (`68D`: Existing 4 MCP `v2.1` Upgrades, Residual Bug Fixes, Nested Runner Context, and CDD/Test Certification)
- [x] **Task 10**: Upgrade `C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, and `C:\dev\rahimia-mcp` to `al-ramlah-vendor-sync/v2.1` (`vendor: z.literal`), fixing `tfctours` meal regex + airline fallback, `upsky` dead `"bahrain"` tab, and `jinnah` `/filters`, `?code=`, typed `alternatives[]`, `syncMode`, and envelope `reconciliation.pagination`, and verify all 4 MCP builds and unit suites, satisfies **AC-6**
- [x] **Task 11**: Fix `web/.mcp.json` `cmd /c npx` parity on `trigger`, add `web/lib/vendor-sync-runner/AGENTS.md` and paired `web/lib/vendor-sync-runner/CLAUDE.md`, harden `web/scripts/verify-cdd.mjs` Gate 3 (checking raw `trigger` command parity before `normalizeMcpCommand`, keeping `expectedVendorMcps` at 5 until Slices 92 and 93) and Gate 7 (`doneSpecsInScope` on `0026+`), and add comprehensive Vitest unit and `.env.audit` PostgreSQL integration tests (`web/tests/unit/spec-0068-*.test.ts`, `web/tests/integration/spec-0068-*.integration.test.ts`) covering **AC-1** through **AC-6**, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-08`, `CONST-SYNC-01` | `web/tests/integration/spec-0068-migration-and-seed.integration.test.ts` | `npm test` (`.env.audit` `17/17` migrate + `2x` seed + SQL/TS key parity) + `cdd:check` Gate 9 |
| **AC-2** | `CONST-DOM-03`, `CONST-DOM-07`, `CONST-SEC-04` | `web/tests/unit/spec-0068-dedup-e111-and-canonical-keys.test.ts` | `npm test` |
| **AC-3** | `CONST-SEO-03`, `CONST-SYNC-03` | `web/tests/unit/spec-0068-hotel-canonical-hardening.test.ts` | `npm test` |
| **AC-4** | `CONST-SEO-02`, `CONST-SYNC-03` | `web/tests/integration/spec-0068-scaling-reconciliation-and-expiry.integration.test.ts` | `npm test` (`.env.audit`) |
| **AC-5** | `CONST-SEC-02`, `CONST-SEC-05`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-UI-02` | `web/tests/unit/spec-0068-runner-resilience-and-alerts.test.ts` | `npm test` + `npm run ui:lint` |
| **AC-6** | `CONST-SEC-03`, `CONST-SYNC-01` | `web/tests/unit/spec-0068-v2-1-contract-and-cdd.test.ts` + 4 sibling MCP Vitest suites | `npm test` + `cdd:check` Gates 1, 3, 5, 7 + sibling MCP `npm test && npm run build` |

**Critical Test Scenarios**:
- **Happy Path**: Fresh `.env.audit` `db:migrate` (`17/17`) + `2x db:seed` succeeds with Fairmont `0m` intact, `saer_mcp` set to `consolidator`/`prepaid_unheld`, paused `skypass_mcp`/`kpt_mcp`, and SQL backfilled canonical keys matching TypeScript helpers byte for byte; ingesting overlapping `direct` UpSky (`250k`, rank `10`) and `direct` KPT (`225k`, rank `18`) picks KPT as lowest net winner, while SAER `portal_6a47f3cf` group tickets publish as `backup_standby` and SAER 40 hotel packages stay `live`, covers **AC-1**, **AC-2**.
- **Failure / Concurrency / Mass Wipe Guard**: Dual vertical payload with `0` packages and `40` tickets sets `packageScanHealthy = false` and refuses to wipe live packages across consecutive runs; chunk 2 of 5 failing on `504` preserves `postsSent`, skips `inventory_revision` thrash on intermediate chunks, recovers via `/revalidate` (bumping `inventory_revision`), and refuses hashing `quarantinedRefs`; nightly sweep preserves `land_only` packages while deactivating childless `with_flight` packages and soft expiring `vendor_catalog_rates`; `sync.lock` heartbeat renewal protects active 60 minute `bootstrap` runs; CDP vendor `ECONNREFUSED` or timeout fails fast without launching in process `LocalCore`, covers **AC-4**, **AC-5**.
- **Hotel & Adapter Data Hygiene**: `canonicalizeHotelName` separates `Al Kiswah Tower` from `Kiswah Plaza`, `Hilton Hotel` from `Hilton Suites`, and SAER `MED-0054` from `MED-0050`, accepts `Makkah Hotel`, decodes `&amp;`, blocks `KPT SPECIAL` and `MAKKAH HOTEL ON CASH`, persists separate `vendor_hotel_ref` rows for two suppliers sharing a hotel name, and coerces vendor `8m` to `null`; `tfctours-mcp` marks `"Not Included"` meal as `false`, covers **AC-3**, **AC-6**.
- **AuthZ, Redaction & Alert Visibility**: Unauthenticated or `staff` calls to `POST /api/admin/vendor-sync/revalidate`, `POST /api/admin/vendor-sync/publish-staged`, and `getSystemConfigHealthAction` return `401`/`403`; 30 consecutive SAER runs do not evict a `failed` or `totp_required` alert for another supplier in Studio; `09:01 PKT` does not trigger a false `runner_stale` alert; `scrubRunnerSecrets` masks `x-skypass-token` and `x-kpt-token`, covers **AC-4**, **AC-5**.

**Release Gates Required**:
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors) and `npm run ui:lint -- components/admin/studio components/admin/hubs/studio-hub-client.tsx components/admin/settings`
- `npm test` (hermetic `.env.audit` on `127.0.0.1:54329`)
- Sibling MCP `npm test && npm run build` across `upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, and `rahimia-mcp`
- `npm run build`
- `npm run cdd:check` (`9/9` gates passing)

---

## Consequences

**Positive**:
- Unblocks SAER v2 (Slice 91), SkyPass (Slice 92), and KPT Travels (Slice 93) on a single verified schema without follow up enum migrations or ad hoc ingestion patches.
- Protects live revenue and SEO by eliminating cross vertical mass wipes, Day 14 staged deletion, `land_only` nightly deactivation, false hotel merges, junk hotel pages, and `priorityRank` overpricing of direct originators.
- Ensures every supplier outage, 2FA expiration, WAF cooldown, or discount drift canary stays visible in Admin Studio and Config Health without false morning staleness alarms.
- Prepares the exact canonical sync runner for clean static IP Linux cloud VM deployment without duplicating sync code.

**Negative / tradeoffs**:
- Dual accepting `v2` and `v2.1` envelopes adds temporary schema union code in `web/lib/validations/vendor-sync.ts` until Slice 91 retires legacy `saer-mcp` `v2`.
- Disabling in process `LocalCore` CDP fallback on scheduled runs means a crashed local coordinator halts that vendor until restarted rather than attempting an in process rescue (intentionally trading automatic fallback for zero Chrome profile corruption).
- Keyset batching on `publish-staged` requires Admin Studio's bulk publish button to loop until `hasMore === false` for very large backlogs.

**Neutral**:
- `group_tickets.meal_included` becomes nullable tri state (`true | false | null`); existing rows remain `false` until refreshed by the next vendor sync cycle, and Slice 89 keeps existing public UI display unchanged via `mealIncluded ?? false` until Slice 90.
- `auto_publish_new_items` stays mirrored (`auto_publish_packages && auto_publish_tickets`) on `suppliers` during transition and can be retired in a future cleanup migration.

---

## Follow-up

- [ ] Enroll a dedicated **Linux Cloud Sync VM Deployment** slice in `web/docs/scope/scope.md` (enrolled as Feature `#98` / Slice `94`) scheduled right after Slices 91 to 93 (SAER v2, SkyPass, and KPT) complete.
- [ ] Run `/architect` for **Slice 90 (Feature #94: End to end booking, swap, voucher safety, storefront, and SEO truthfulness)** immediately after Slice 89 ships (consuming the new `seat_fulfillment_mode`, `allows_children`, `is_direct`/`segments_json`, `madinah_makkah_madinah`, and `upstreamRefs` columns landed here).
- [ ] Retire legacy `al-ramlah-vendor-sync/v2` compatibility branch in `web/lib/validations/vendor-sync.ts` once **Slice 91 (SAER v2)** finishes upgrading `C:\dev\saer-mcp` to `v2.1`.
- [ ] Sync `web/lib/vendor-sync-runner/AGENTS.md` pointer into root `AGENTS.md` and `web/AGENTS.md` via `/sync` upon Slice 89 completion.
