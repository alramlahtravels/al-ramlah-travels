# 00 — Executive Master Audit Report: Al Ramlah Travels Multi-Vendor Sync System

**Audit Suite**: 12-Report Exhaustive Forensic Audit ([`INDEX.md`](INDEX.md))  
**Audit Date**: `2026-12-21 UTC` (`today_pkt = 2026-12-21`, `Asia/Karachi`)  
**Scope**: Full vertical audit across **`web/`** (Next.js 16 App Router, Drizzle ORM, Public Storefront/SEO/ISR, Inquiry/Voucher Pipeline, Admin Studio/Desk/Catalog/Settings, Trigger.dev v4, `npm run vendor:sync`), **live PostgreSQL `18.7`** (100% read-only `SELECT`), **all 4 external MCP servers** (`C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, `C:\dev\saer-mcp`), and **5th-vendor Rahimia Group (`rahimia_mcp`)** onboarding readiness.  
**Compliance**: Strictly read-only code & DB audit · Zero runtime code modified · Zero PII, credentials, tokens, connection strings, or PNRs recorded.

---

## 1. Executive Verdict & Policy Scorecard

Al Ramlah Travels' sync architecture has strong engineering bones — `100%` Drizzle-to-PostgreSQL structural parity (`37` tables, `43` enums, `31` `CHECK` constraints, `50` FKs, append-only `audit_logs` trigger), strong `SELECT ... FOR UPDATE` seat-hold locks, deterministic payment-ledger void/refund netting, and disciplined anti-ban foundations (`concurrency = 1`, `0`-retry `60m` cooldowns, paused-by-default `09:00–23:00 PKT` runner).

**However, end-to-end forensic verification across all 10 specialist layers (`01`–`10`, `110` cataloged edge cases in [`Report 11`](11-exhaustive-edge-case-catalog-and-failure-modes.md)) proves the current system is NOT ready for live commission edits, unpaused drip sync, or high-volume bookings without executing [`Specs 0062–0064`](12-target-state-sync-architecture-and-migration-blueprint.md#8-phased-sdd-rollout-roadmap-spec-0062spec-0067) first.**

> [!IMPORTANT]
> **Unique Pre-Launch Golden Window**: Live PostgreSQL `18.7` currently holds **`0` rows in `applications`** (`Report 02 §7`) and **`0` historical Studio commission edits** (`audit_logs`). This gives Al Ramlah Travels a **zero-backfill, zero-customer-impact window** to ship Migration `0014` (`applications.inquiry_snapshot_json`, `group_packages.upstream_source`, `vendor_sync_runs`, `lock_retail_prices`, `inventory_revision`) **before** real pilgrim bookings land.

### Scorecard Against Owner's 6 Ratified Business Rules

| # | Ratified Business Policy Rule | Grade | Live Forensic Reality (Verified Across Reports `01`–`10`) |
| :-: | :--- | :---: | :--- |
| **1** | **Strict Immutable Inquiry-Time Snapshot** | **F** | `applications` has **NO `inquiry_snapshot_json`**, NO `vendorExternalRef`, NO raw `optionRef` (only one-way SHA-256 `OPT-8hex`), and collapses `childrenWithoutBed` into `children`. Removing 1 hotel option + editing `customerPriceNotes` causes **Tier-4 Silent Hotel Substitution** on `/track` & `/voucher/[token]` ([`Report 09`](09-inquiry-booking-traceability-and-post-edit-forensics.md)). |
| **2** | **Direct-Beats-Reseller Precedence** | **D** | Only partial write-time `E-111` staging for TFC `upsky` (which breaks hot failover — goes **100% dark** if UpSky removes a flight!). `105` active TFC `ecrm` (= Rahimia resale) packages are live today; read-time dedup has **zero** Direct > Reseller comparator ([`Report 04`](04-ingestion-dedup-hotels-dates-and-flights-resolution.md), [`Report 08`](08-public-storefront-matrix-and-seo-staleness-audit.md)). |
| **3** | **Lowest-Net-Cost Winner (No Shadowing)** | **F** | Matrix & ticket dedup rank strictly by **lowest RETAIL** (`defaultLowestPkr`/`adultPricePkr`), never `net*Pkr` — letting high-net/low-markup resellers beat cheaper-net direct suppliers. `getComparisonBedPrice` compares only `Math.min(sharing..double)`, shadowing cheaper Double/Triple/Quint offers by up to PKR 40k ([`Report 08`](08-public-storefront-matrix-and-seo-staleness-audit.md)). |
| **4** | **Backup Vendor Visibility in Admin Desk** | **F** | `/admin/applications/[id]` displays option `#1` lead master hotels & hardcoded fake rates (`258299`/`275000`), omits upstream vendor IDs (`UP-*`/`UG-*`/`UPV*`), shows **0** price-drift warnings, and surfaces **0** backup/competing vendors despite `23` active cross-vendor flight overlaps (`56` rows) in live PG ([`Report 09`](09-inquiry-booking-traceability-and-post-edit-forensics.md), [`Report 10`](10-admin-studio-desk-catalog-and-pricing-cascade-audit.md)). |
| **5** | **Rahimia 5-Vendor Direct Sync (`rahimia_mcp`)** | **D** | Physically blocked by `vendor_adapter` PG enum, Zod schema, and **29 distinct files (23 audit rows, 55+ sites)** hardcoding 4 vendors — including a dangerous catch-all `tfc` fallthrough at `orchestrator.ts:2059` ([`Report 07`](07-rahimia-onboarding-and-5-vendor-compatibility-audit.md)). |
| **6** | **Anti-Ban Discipline & Fresh Storefront** | **C-** | Strong `concurrency = 1` / `60m` cooldown foundation, undermined by **stale-lock TOCTOU** (`R3-01`), **UpSky empty hotel infinite polling** (`R3-02`, ~18x/day), **exact-string drop-breaker deadlock** (`R3-03`), **missing `maxDuration`** (`R3-04`), and **75-minute multi-lambda `globalThis` + ISR split-brain** (`PUB-01`). |

---

## 2. Live PostgreSQL `18.7` Production Snapshot (`2026-12-21T12:24:31Z`)

Full read-only census from [`Report 02`](02-live-database-state-and-anomalies-forensics.md):

| Live Metric | Exact Count | Live Forensic Health Verdict |
| :--- | ---: | :--- |
| **Schema Parity** | `37` tables · `43` enums · `31` checks · `50` FKs · `14` migrations | **PASS** — `100%` Drizzle parity; total sync footprint `~5.7 MB` (`vsi` = `2,592 kB`) |
| **`vendor_sync_items`** | `1,345` total (`735` pub · `131` E-111 staged · `479` removed · `0` SAER) | `100%` (`539/539`) compact 5-tuple (losing `orSimilar`/coords); `0` SAER rows despite `is_active = true` |
| **`group_packages` / `departures`** | `411` total (`326` active: `123` UpSky · `105` TFC `ecrm` · `98` Jinnah · `2,328` options) | `105/105` TFC `ecrm` **`visa=F & transp=F`**; `111/123` UpSky **`transp=F`**; `6` stale UpSky `non_commission` rows (`commissionNormalizedPkr=22000`); `1` expired active Jinnah dep (`2026-12-20`) |
| **Jinnah Catalog Coverage** | `98` active flights (`1,723` options) vs `205` live groups (`3,443` pkgs) | **`~52%` of Jinnah live catalog missing** + `111/111` rows carry phantom `+2,500 PKR` infant markup despite `umrah_markup_value = 0` |
| **`group_tickets`** | `735` total (`409` open/fast: `355` TFC · `54` UpSky; `326` closed) | **`326/326` (`100%`) closed tickets still have `is_active = true`**; `33` active dup ticket groups (`66` rows); `100%` (`663/663`) TFC tickets have `child=0`/`infant=0` |
| **Cross-Vendor Flight Overlaps** | `23` cross-vendor dup flights (`56` rows) + `39` intra-vendor (`80` rows) | Spreads up to **`PKR 70,801`** (`SV735` `2027-01-06`); TFC `upsky` properly staged (`87` pkgs + `44` tkts, saving avg **`+PKR 15.3k–20.3k`**) |
| **`hotels` / `hotel_aliases`** | `102` hotels (`98` active; `102/102` `is_verified = true`) · `159` aliases | **`101/102` (`99%`) lack GPS coords**; `75/98` active lack stars; **`Safeer Sakni 2` (58 active pkgs) has 0 photos**; duplicate Maps CID (`Nuzul Waqar`/`Waqar International`); `Retaj Rawdah` active + alias conflict; `Mather Al Jewar` cross-city anomaly |
| **`vendor_catalog_rates`** | `76` rows (`100%` TFC: `13` hotels · `2` visas · `61` routes) | **100% write-only dead data (`0` SELECTs in `web/`)** & 10 days stale (`2026-12-11`) |
| **`applications` / `payments`** | **`0` / `0`** | **Clean pre-launch window** (`agency_settings.iban_verified = false`, `sar_to_pkr_rate = 75.0000`) |

---

## 3. Master Consolidated Severity-Ranked Defect Register (`P0`–`P3`)

Deduplicated across all 10 specialist reports (`01`–`10`) and mapped directly to Edge Cases (`EC-*` in [`Report 11`](11-exhaustive-edge-case-catalog-and-failure-modes.md)) and SDD Specs (`0062`–`0067` in [`Report 12`](12-target-state-sync-architecture-and-migration-blueprint.md)):

### 3.1 Priority `P0` — Critical Financial, Data-Corruption, Security & Availability Blockers (`19` Consolidated Defects)

| Rank | Defect Summary | Source Reports | Edge Cases | Target Spec |
| :-: | :--- | :--- | :--- | :---: |
| **P0-01** | **Dual `G-01` Commission Blast (`group_packages` lacks `upstream_source`)**: Both Studio (`actions/vendor-sync.ts:868-975`) & duplicate Catalog (`actions/catalog.ts:3340-3795`) recalc engines subtract `22,000` from all `49` UpSky Air Sial `non_commission` net cards (`140` combos), driving prices below invoice cost & diverging from `flight-matrix-engine.ts:1245`. | `01`, `02`, `04`, `06`, `10` | `EC-076` | `Spec 0062` |
| **P0-02** | **100% Manual Studio Price Overrides Silently Overwritten on Next Sync (`ADM-01` / `L5-01`)**: Auto-publish persists non-null `markupMode`/`markupValue`; Studio edits (`groups.ts:466-573, 1946-2052`) never clear them, so `resolveInventoryMarkupRule` (`vendor-sync.ts:713-741`) sets `preserveFlatCustomPrices = false` and wipes manual retail prices within 45m (plus curated hotel IDs/snapshots at `L3820-3835`). | `05`, `10` | `EC-077`, `EC-078` | `Spec 0062` |
| **P0-03** | **ZERO Immutable Inquiry Snapshot + Tier-4 Silent Hotel Substitution on `/track` & `/voucher/[token]`**: `applications` lacks `inquiry_snapshot_json`, `vendorExternalRef`, raw `optionRef`, `children_without_bed`; removing 1 hotel option + editing `customerPriceNotes` causes `voucher-itinerary.ts:410-563` to silently print the cheapest lead master hotel on official pilgrim vouchers! | `01`, `09` | `EC-094`, `EC-095` | `Spec 0062` |
| **P0-04** | **Admin Desk Dossier Shows Wrong Hotel & Hardcoded Fake Rates + Unchecked Drift / Broken Swap**: `application-dossier.tsx:800-876` renders option `#1` hotel + hardcoded `258299/275000` fallbacks; `quotes.ts` approves +PKR 15k drifted nets & removed `OPT-` options; `swapApprovedApplicationInventoryAction` (`quotes.ts:2726-2765`) has 0 UI callers & leaves `supplierId`/`supplierNetCostPkr`/`selectedHotelOptionCode` stale. | `09`, `10` | `EC-096`, `EC-097` | `Spec 0062`, `Spec 0067` |
| **P0-05** | **`CONST-SEO-03` Violation — 6 Wholesale Visa `*Sar` Columns Leaked in Public RSC Props**: `sanitizeHomePlannerCatalog` (`trust-home-overview.tsx:117-131`) & `custom-umrah/page.tsx:58-63` expose internal Nusuk Masar wholesale SAR brackets in public HTML. | `08` | `EC-107` | `Spec 0062` |
| **P0-06** | **Multi-Lambda `globalThis` Split-Brain + ISR Re-Freeze (Up to `75 Min` Stale Pricing/Seats)**: `revalidateInventorySeoPaths` clears `globalThis` on Lambda A only; warm Lambda B serves 15m stale data into 30–60m Edge ISR (`PUB-01`). | `04`, `08` | `EC-102` | `Spec 0063` |
| **P0-07** | **Zero Direct-Beats-Reseller, Lowest-Retail-Not-Net Ranking & Room-Tier Shadowing**: Dedup compares `Math.min(sharing..double)` retail only (`flight-matrix-engine.ts:958-1003, 3532-3548`), hiding PKR 40k cheaper Double/Triple/Quint offers and breaking ties by random UUID instead of Direct > Lowest Net. | `04`, `08` | `EC-065`, `EC-066` | `Spec 0066` |
| **P0-08** | **Cross-Vendor `giftedInclusions`/`mealIncluded` Bleed & Phantom `Math.max` Seat Inflation**: Merging flights unions Jinnah's 4 Free Ziyarats onto UpSky/Rahimia combos (`flight-matrix-engine.ts:3629-3632, 3676`) and assigns `Math.max(seats)` onto cheaper 2-seat vendors (`L3551`, `public-queries.ts:1774`), causing checkout rejections. | `04`, `08` | `EC-067`, `EC-068` | `Spec 0066` |
| **P0-09** | **Live Inclusion Corruption (`90.2%` UpSky Transport + `100%` TFC `ecrm` Visa & Transport + `100%` TFC `upsky` Meals + `305` TFC `ecrm` Distances)**: Verified live in PG (`111/123` UpSky `transp=F`, `105/105` TFC `ecrm` `visa=F & transp=F`) across `upsky-mcp` & `tfctours-mcp`. | `02`, `06` | `EC-022`, `EC-024`..`026` | `Spec 0064` |
| **P0-10** | **UpSky Hardcoded `infant: null` vs Live `PKR 72,000` & V2 Expired Ticket `fixid=3769`**: `upsky-mcp/src/formatters/alramlah-studio.ts:1119-1120` hides `72k` net (`168/168` live PG rows `infant=0`); `tickets.ts:481-501` leaks expired past-date tickets. | `02`, `06` | `EC-023`, `EC-039` | `Spec 0064` |
| **P0-11** | **Jinnah `/api/v1/groups` `DISTINCT ON` Hides `57.36%` (`100/205` Groups / `4,377` Seats) + `page > totalPages` Clamping Loop**: Live PG holds only `98/205` Jinnah groups (`1,723/3,443` pkgs); `jinnah-travels-mcp` defaults `packagesSearch`/`exportAlramlah` to `/groups`. | `02`, `06` | `EC-027` | `Spec 0064` |
| **P0-12** | **All-or-Nothing Array Zod `.parse()` Batch Crash & Rahimia `UP-101570` 48-Day Typo**: 1 corrupt `returnDate < outboundDate` ticket aborts all `604` TFC packages & `404` tickets (`mcp-transport.ts:293`, `route.ts:179`); zero `abs((ret-dep)-nights)<=2` guard publishes Rahimia's 48-day typo live. | `01`, `04`, `05`, `06`, `07` | `EC-036`, `EC-057` | `Spec 0063`, `Spec 0064` |
| **P0-13** | **`CompactHotelTuple` Strips `orSimilar`/Maps/Coords (`539/539` Live Rows) & Madinah UI Omits `orSimilar`**: Drops Jinnah's `16/16` `orSimilar: true` flags, coordinates, and Rahimia `HotelOid` GUIDs; board & drawer omit `orSimilar` on Madinah cells. | `01`, `02`, `04`, `08` | `EC-046` | `Spec 0064`, `Spec 0066` |
| **P0-14** | **`E-111` Staged Ticket Re-Staging Loop (`ADM-03`) & Direct-to-Reseller Dark-Out Failover (`L5-03`)**: Next TFC sync flips manually approved TFC-UpSky tickets back to `staged` with `publishedTicketId=null` (`vendor-sync.ts:4367-4386`); if UpSky removes a flight or cools down, TFC's staged backup never promotes. | `05`, `10` | `EC-069`, `EC-071` | `Spec 0062`, `Spec 0065` |
| **P0-15** | **Stale-Lock TOCTOU Race (`R3-01`) & Concurrent `publish-staged` vs Push Race (`L5-08`)**: Concurrent runners can unlink each other's live `sync.lock` (`state-store.ts:692-710`); `autoPublishStagedSyncItemsTx` acquires no vendor advisory lock. | `03`, `05` | `EC-001`, `EC-086` | `Spec 0063` |
| **P0-16** | **UpSky Empty Hotel-Rate Infinite Polling (`R3-02`, ~18x/Day)**: `orchestrator.ts:1915-1931` never updates `lastHotelRatesAtIso` when `extraHotels.length === 0`. | `03` | `EC-002` | `Spec 0063` |
| **P0-17** | **Exact-String Drop-Ratio Breaker Permanent Deadlock (`R3-03`) & `--stage-only` Hash Poisoning (`R3-05`)**: Any 1-item seasonal fluctuation (`100->35` then `100->34`) locks breaker at `1/2` forever; `--stage-only` commits `itemHashes`, stranding items on live switch. | `03`, `05` | `EC-003`, `EC-004` | `Spec 0063` |
| **P0-18** | **Missing `export const maxDuration` on `POST /api/admin/vendor-sync` (`R3-04`)**: Client waits `120s` while Vercel route has no `maxDuration`, risking `504` timeouts on 20-package / 2 MB chunks. | `03` | `EC-012` | `Spec 0063` |
| **P0-19** | **No Server-Side `vendor_sync_runs` / `vendor_sync_settings` Tables (`DB-03`, `ADM-09`)**: Production PostgreSQL has zero queryable failure, `429`/cooldown, or drop-breaker history. | `01`, `02`, `10` | `EC-013` | `Spec 0062`, `Spec 0067` |

### 3.2 Priority `P1` — High-Impact Operational, Integrity, Security & 5-Vendor Defects (Summary)

1. **Security & `T-061` Masking (`EC-108`, `EC-109`)**: Remove unauthenticated `"use server"` export `inspectPgErrorCodeForDiagnostics` (`catalog.ts:150`); apply `maskPublicVendorCode()` across 7 `staff`/public sites (`desk/page.tsx`, `applications/page.tsx`, `applications/[id]/page.tsx`, `command-lookup.ts`, `studio-queries.ts`, `voucher-loader.ts`); build `VENDOR_REGISTRY` de-hardcoding **29 distinct files (23 audit rows)** + `orchestrator.ts:2059` catch-all `tfc` fallthrough.
2. **Runner & Transport Resilience (`EC-005`..`008`, `EC-014`..`019`)**: Fail-closed `/config` fallback, `LocalCore` timeout, narrow anti-ban regex (no bare `500` match), `3.5 MB` budget checks after catalog/reconciliation attachment, post-fit hashing, Jinnah `totalPages` shrink tolerance, SAER Phase 2 silent-empty eviction guard, post-jitter deadline + `SIGINT`/`SIGTERM` handlers.
3. **Dates, Stays, Expiry & Baggage (`EC-058`..`062`)**: Rahimia PKT `UTC+5` `/Date(ms)/` conversion, UpSky 3-leg `MAK -> MAD -> MAK` split-stay modeling, nightly Trigger.dev expiry sweep (fixing expired active `2026-12-20` departure + paused SAER drift), `326/326` closed `group_tickets` `is_active = false` backfill, drop hardcoded `'23-KG Outbound / 46-KG Return'` default.
4. **Pricing, Infant, Multiples & Overrides (`EC-079`..`083`, `EC-087`..`090`)**: Fix Jinnah phantom `+2,500 PKR` infant markup & 4-way infant divergence, drop `65000`/`258299` SQL defaults, enforce whole-room multiples (`2x`/`3x`/`4x`), stop bulk recalc from clobbering departure overrides & CWB, preserve `dismissed` tombstones in nightly Trigger.dev purge (`L5-04`), split `autoUpdatePublishedOnSync` vs `autoPublishNewItems`.
5. **Hotels, Aliases & Catalog (`EC-047`..`052`, `EC-041`)**: Strip trailing `" n"`, split `" + "`, parse `"MERTER"` & `"500-550 METER"`, block QA junk (`ABC HOTEL`/`xyz`), flip `hotels.is_verified DEFAULT false`, add `uq_hotel_aliases_supplier_vendor_ref` (`12/12` Rahimia `HotelOid`s), backfill `99%` missing GPS + `Safeer Sakni 2` photos + duplicate CID/Retaj/Mather anomalies, add `currency`/`valid_from`/`valid_until`/`is_active` to `vendor_catalog_rates`.
6. **Public Truthfulness, Leads & SEO (`EC-070`, `EC-072`..`074`, `EC-098`..`100`, `EC-103`..`104`)**: Generalize `E-111` for TFC `ecrm`, fix `canonicalFlightKey` (`durationDays` split), canonical `307` sibling failover redirects, add national duration spokes to `INVENTORY_REVALIDATED_HUBS`/IndexNow, include synced packages in `sitemap.ts` `umrahUpdatedAt`, embed compact IDs in direct `wa.me` CTAs, route `QuickHotelQuoteDrawer` into structured `applications`.

### 3.3 Priority `P2` / `P3` — Hygiene, Documentation Drift & Governance Items

1. **Documentation vs. Runtime Drifts Caught in Audit**:
   - Production engine is **PostgreSQL `18.7`** (managed cloud TLS `aivencloud.com` constrained-pool path), not PG 16 / Neon (`AGENTS.md`, `web/db/AGENTS.md`).
   - `inventory_closed_reason` enum is `manual_admin | vendor_missing | expired` (not `sold_out | removed_upstream | ...` cited in `_current-repo-sync-and-cdd-audit.md:77`).
   - `vendor_catalog_rates` columns are `rate_kind`, `vendor_ref`, `primary/secondary/tertiary_net_pkr`, `includes_transport`, `metadata_json` — missing `currency`, `valid_from`, `valid_until`, `is_active` (contrary to `_current-repo-sync-and-cdd-audit.md:81`).
   - `suppliers` lacks `lastSyncedAt`/`lastSyncSummaryJson` (`_current-repo-sync-and-cdd-audit.md:74`), `POST /api/admin/vendor-sync` rate limit is `60 req/min` (not `30 req/min`), and real CLI subcommands are `status | run | bootstrap | pause | resume | publish-staged | schedule:*` (not `once | enable | config | reset-cooldown`).
   - `web/components/admin/settings/config-health.ts:505, 514` cites wrong path `/api/vendor-sync` and omits Jinnah/Rahimia.
2. **Governance & Cleanup (`EC-009`..`011`, `EC-020`..`021`, `EC-043`..`045`, `EC-053`..`056`, `EC-091`..`093`, `EC-110`)**: Extend `verify-cdd.mjs` Gate 3 to verify all 5 vendor MCP configs, fail fast on unknown CLI flags, drop phantom `bahrain_one_way` tab & `tabOnlyRefs` 4.5h retention, add `arrivesNextDay` to departures/tickets, preserve old alias on hotel rename, and wire/retire dead Server Actions.

---

## 4. Immediate Recommended Execution Order

1. **Do NOT edit `commissionDeductionPkr` in Studio/Catalog and keep drip sync paused** until **`Spec 0062`** (Migration `0014` + pricing cascade unification + Tier-0 immutable inquiry snapshot + `CONST-SEO-03` SAR strip + `T-061` masking fixes) is deployed.
2. Execute **`Spec 0063`** (runner TOCTOU/polling/breaker/maxDuration/per-row quarantine + `inventory_revision` cross-lambda cache + nightly expiry sweep) and **`Spec 0064`** (4-MCP data-integrity upgrades + `CompactHotelTuple` v2) before resuming automated `09:00–23:00 PKT` drip sync.
3. Execute **`Spec 0065`** (`VENDOR_REGISTRY`, `rahimia-mcp` `:8792`, Migration `0015`, 4-step TFC `ecrm` -> Rahimia cutover), followed by **`Spec 0066`** (Direct-Beats-Reseller + Lowest-Net per-tier engine & public truthfulness) and **`Spec 0067`** (Admin Desk Drift Gate, Backup Vendor Drawer & Studio Sync Control Plane).
