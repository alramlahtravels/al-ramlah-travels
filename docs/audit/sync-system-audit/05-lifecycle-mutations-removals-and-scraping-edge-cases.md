# 05 — Lifecycle Mutations, Removals, Manual Overrides, Failover & Scraping Edge-Cases Audit

**Auditor**: `audit-runner-ingest`  
**Audit Date**: `2026-12-21`  
**Scope**: `web/lib/domain/vendor-sync.ts`, `web/lib/vendor-sync-runner/{orchestrator.ts,delta-ingestor.ts,priority-queue.ts,mcp-transport.ts}`, `web/app/actions/{groups.ts,vendor-sync.ts}`, `web/lib/umrah/flight-matrix-engine.ts`, `web/trigger/schedules.task.ts`, `web/db/schema/{packages.ts,suppliers.ts,applications.ts}`, and vendor forensic baselines (`web/docs/vendors/*`)  
**Mode**: Strictly read-only line-by-line forensic code audit (zero runtime modifications, zero secrets).

---

## 1. Executive Summary & Highest-Severity Lifecycle Findings

Tracing every upstream mutation, removal, reappearance, manual admin override, multi-vendor failover, nightly Trigger.dev purge, and upstream scraping failure mode uncovered **16 critical lifecycle defects** — led by a **newly discovered P0 manual-price overwrite bug**, a **broken `E-111` failover gap**, a **nightly Trigger.dev dismissed-item resurrection bug**, and **silent SAER Phase 2 eviction on session expiry**:

| ID | Severity | Scenario & Exact Code Path | Summary of Verified Defect |
| :--- | :---: | :--- | :--- |
| **L5-01** | **P0** | **Manual Price Override Overwritten by Sync** (`web/lib/domain/vendor-sync.ts` L713–741, L4150–4151, L4620–4621 + `web/app/actions/groups.ts` L499–574) | Auto-published packages/tickets ALWAYS store non-null `markup_mode` & `markup_value`. When Super Admin manually overrides retail prices in Studio, `groups.ts` sets `hasCustomMarkup = true` **without clearing `markupMode`/`markupValue`**. On the next sync, `resolveInventoryMarkupRule` evaluates `preserveFlatCustomPrices = Boolean(hasCustomMarkup && !hasExplicitRule)` = **`false`**, **immediately overwriting Super Admin's manual retail prices!** |
| **L5-02** | **P0** | **Drop-Ratio Breaker Permanent Deadlock** (`web/lib/vendor-sync-runner/delta-ingestor.ts` L156–188, L281–289) | `evaluateDropBreaker` requires two consecutive identical `${prevCount}->${currCount}` strings. Any 1-item seasonal fluctuation (`100->35` then `100->34`) resets confirmation to `1/2` forever, permanently preventing removal of vanished flights/tickets. |
| **L5-03** | **P0** | **Multi-Vendor Direct-to-Reseller Failover Goes Dark** (`web/lib/domain/vendor-sync.ts` L3089–3118, L3404–3407, L4343–4347) | Because `E-111` stages TFC `upsky` rows (`status: "staged", publishedPackageId: null`) whenever `suppliers(upsky_mcp).isActive === true`, if UpSky removes a flight or enters a 60m cooldown/outage, TFC's staged backup **never auto-promotes** — the flight goes **100% dark** on `/umrah-packages`. |
| **L5-04** | **P1** | **Nightly Trigger.dev Purge Resurrects Dismissed Items** (`web/trigger/schedules.task.ts` L1649–1669) | `runPiiAndMediaRetentionPurge` deletes `vendor_sync_items` where `lastSyncedAt < now - 14d` AND `status IN ('staged', 'dismissed')`. If an admin dismisses a bad vendor package and that vendor is paused for 14+ days, the `dismissed` tombstone is deleted — on resume, **the dismissed package auto-publishes live!** |
| **L5-05** | **P1** | **Curated Package Hotel Metadata Overwritten by Sync** (`web/lib/domain/vendor-sync.ts` L3806–3842) | Even on `isCuratedInStudio === true` packages, sync overwrites `makkahHotelId`, `madinahHotelId`, `makkahHotelNameSnapshot`, `makkahDistanceMeters`, `makkahStars`, and `makkahIsShuttle` (`L3820–3835`), wiping manual hotel/distance fixes. |
| **L5-06** | **P1** | **SAER Phase 2 Silent Session Expiry Evicts Live Flights** (`web/lib/vendor-sync-runner/orchestrator.ts` L1638–1663) | If SAER session expires between Phase 1 and Phase 2 and returns HTTP `200` with `packages: []` and `failedFlightIds: []`, `evictedFlightIds` deletes all 12 requested flights from `deepCache`, `saerQueue`, and `activePackageRefs`, causing reconciliation to **close 12 live flights**. |
| **L5-07** | **P1** | **All-or-Nothing Batch Rejection on Upstream Schema Drift** (`web/lib/vendor-sync-runner/mcp-transport.ts` L288–294, `web/app/api/admin/vendor-sync/route.ts` L179–190) | Strict array-level Zod `.parse()` rejects the ENTIRE vendor batch (e.g., all 604 TFC packages + 404 tickets) if **1 single row** has `returnDate < outboundDate`, `stars > 7`, `distanceMeters > 50000`, or type drift. |
| **L5-08** | **P1** | **Concurrent `publish-staged` vs Live Push Race** (`web/lib/domain/vendor-sync.ts` L3037–3040 vs L4972–5046) | `ingestVendorSyncPayloadTx` acquires `pg_advisory_xact_lock('alramlah:vendor-sync:<vendor>')` + `FOR UPDATE` row locks, but `autoPublishStagedSyncItemsTx` (`publish-staged`) acquires **neither** — concurrent execution races on inserts and unique slugs/batch codes. |
| **L5-09** | **P1** | **Direct Slug URL 404 When Cheaper Vendor Disappears** (`web/lib/umrah/flight-matrix-engine.ts` L3532–3550, L6548–6565) | When Vendor A (primary winner) removes a flight and Vendor B promotes on `/umrah-packages`, bookmarked/Google-indexed links to `/umrah-packages/<vendor-a-slug>` return closed/404 instead of redirecting to Vendor B's live sibling slug for the same canonical flight. |
| **L5-10** | **P1** | **Curated `with_flight` Zombie Active Packages** (`web/lib/domain/vendor-sync.ts` L3850–3852, L4817–4830) | When all curated options vanish (`allOptionsVanished`) or reconciliation closes every departure on a `isCuratedInStudio === true` `with_flight` package, `group_packages.isActive` remains `true` forever with 0 open departures. |
| **L5-11** | **P2** | **Booked-Seat Jump on Vendor Seat Tick** (`web/lib/domain/vendor-sync.ts` L1191–1204) | With `bookedSeats = 3, prevVendor = 12`: while `nextVendor === 12`, remaining seats stay `9`. The moment vendor ticks `12 -> 11` (1 external booking), `totalSeats = booked + 11 = 14`, **jumping remaining seats upward `9 -> 11` (+2 phantom seats)** if local bookings weren't yet ticketed upstream! |
| **L5-12** | **P2** | **Slug / Content Drift on In-Place Flight Number or Date Edit** (`web/lib/domain/vendor-sync.ts` L4023–4031, L4261–4276) | When a vendor edits flight number or departure date under the same `vendorExternalRef`, `group_departures` updates in-place while `group_packages.slug` retains the old flight number and date permanently. |
| **L5-13** | **P2** | **Unbounded `removed_upstream` Growth in `vendor_sync_items`** (`web/trigger/schedules.task.ts` L1649–1669) | Nightly purge only deletes rows matching `status IN ('staged', 'dismissed')` OR `(publishedPackageId IS NULL AND publishedTicketId IS NULL)`. Published-then-`removed_upstream` rows keep their `publishedPackageId` and are **never pruned**. |
| **L5-14** | **P2** | **Local PC vs Vercel `sin1` Midnight Clock Skew** (`priority-queue.ts` L27–60 vs `vendor-sync.ts` L671–678) | Runner computes `todayPkt` from the Windows host clock while Vercel computes `todayPktIso` from cloud UTC+5; clock drift near `00:00 PKT` causes premature pruning or immediate server-side `expired` closures. |
| **L5-15** | **P2** | **Small-Catalog Drop Breaker Bypass (`prevCount < 10`)** (`delta-ingestor.ts` L167) | If a vendor or ticket category has `< 10` active items and glitches to `0` on 1 scan, the drop-ratio breaker does not trigger — all rows close immediately on scan #1. |
| **L5-16** | **P2** | **TFC `:id` `500 CastError` Audit-Log Footprint & Cooldown Trigger** (`web/docs/vendors/tfctours/08-clone-blueprint-and-sync-mapping.md` #9 + `mcp-transport.ts` L256) | Any call to TFC's `GET /api/umrahpackages/:id` on `ecrm_*`/`upsky_*` logs a permanent HTTP `500` failure in TFC's `/api/activity-logs` (account-review risk) AND trips `mcp-transport.ts`'s `500` anti-ban cooldown for 60 minutes. |

---

## 2. Forensic Trace of Every Mutation & Removal Scenario

### 2.1 Scenario A — Whole Flight Departure Removed by Vendor

```mermaid
flowchart TD
    REM["Vendor Removes Flight Departure"] --> SCAN{"Scan Health & Completeness?"}
    SCAN -->|"Unhealthy / Phase 2 Error / Jinnah Mid-Sweep"| SUPP["Reconciliation Suppressed (Flight Stays Open)"]
    SCAN -->|"Healthy + Complete"| DROP{"evaluateDropBreaker: prev>=10 & curr < 50%?"}
    DROP -->|"Tripped (1/2) or Signature Changed (100->35 then 100->34)"| DEADLOCK["DEADLOCK: Reconciliation Suppressed Indefinitely!"]
    DROP -->|"Passed (or --force-reconcile)"| REC["Final Chunk Attaches reconciliation.activePackageRefs"]
    REC --> TX["ingestVendorSyncPayloadTx() L4702-4864"]
    TX --> DEP{"group_departures.bookedSeats > 0?"}
    DEP -->|"Yes (booked > 0)"| SOLD["status='sold_out', closedReason=NULL, vendorReportedSeats=0, totalSeats=booked"]
    DEP -->|"No (booked == 0)"| CLOSED["status='closed', closedReason='vendor_missing', vendorReportedSeats=0, totalSeats=1"]
    CLOSED --> PKG{"group_packages.isCuratedInStudio?"}
    PKG -->|"false"| DEACT["group_packages.isActive = false"]
    PKG -->|"true"| ZOMBIE["group_packages.isActive stays TRUE (Zombie Row!)"]
    DEACT --> VSI["vendor_sync_items.status = 'removed_upstream'"]
    ZOMBIE --> VSI
```

**Verified Code Trace (`vendor-sync.ts` L4702–4864)**:
- **Healthy scan**: Final chunk attaches `reconciliation.activePackageRefs` (`delta-ingestor.ts` L497–503). `ingestVendorSyncPayloadTx` builds `activePkgRefSet` + `activeChildOptionRefsFromParents` + `activePublishedPackageIds` (`L4708–4752`), skips any package still matched, and closes missing departures (`L4789–4812`).
- **Unhealthy scan / partial page fetch**: `canReconcilePackages = false` (`orchestrator.ts` L1186, L1705, L1973) — reconciliation is cleanly suppressed so transient outages never wipe inventory.
- **Drop-ratio breaker (`L5-02` / `L5-15`)**: `evaluateDropBreaker` (`delta-ingestor.ts` L156–188) compares exact strings `${prevCount}->${currCount}`. Any 1-item drift between runs resets confirmation to `1/2` forever; meanwhile `prevCount < 10` (`L167`) bypasses protection completely.
- **Reappearance after removal (`vendor-sync.ts` L4052–4059, L1220–1225)**: If a removed flight reappears with `seatsAvailable > 0` and `departureDate >= todayPktIso`, `existingSync.status === "removed_upstream"` triggers `canReactivate = true`, reopening `group_packages.isActive = true` and `group_departures.status = "open"/"filling_fast"` (because `closedReason === "vendor_missing"`, NOT `"manual_admin"`). **Clean!**

### 2.2 Scenario B — Single Hotel Combination Removed Out of 18 on an Active Flight

| Package Type | Exact Code Path | What Happens to DB & Storefront | What Happens to Live Inquiries (`applications`) |
| :--- | :--- | :--- | :--- |
| **Auto-published (`isCuratedInStudio: false`, `multiHotelOptions: []`)** | `vendor-sync.ts` L3409–3413, L3933, L4061–4109, L4321–4334 | `vendor_sync_items.payload_json` is replaced with the 17-option compacted payload (no ghost options!). `group_packages` lead columns update to the cheapest of the 17 remaining options. | `applications` holds `ON DELETE RESTRICT` FKs to `groupPackageId` & `groupDepartureId` (`applications.ts` L236–248) plus locked `agreedTotalPkr` and `selectedHotelOptionCode` — **existing applications are never broken or deleted**. If a pilgrim attempts a *new* booking or pre-quote price lookup via `resolveServerBookingOptionPricing` (`flight-matrix-engine.ts` L6716–6764) with the removed `optionCode`, it safely returns `null` (no silent substitution). |
| **Studio-curated (`isCuratedInStudio: true` or `multiHotelOptions.length > 0`)** | `vendor-sync.ts` L3505–3895 (`E-015`) | `optionBelongsToThisFlight` (`L3595–3607`) identifies and prunes the vanished option from `group_packages.multi_hotel_options` (`L3627–3630`). If the primary option vanished, `pickCheapestSurvivingCuratedOption` (`L3710–3718`) promotes the cheapest remaining curated option to lead columns. If ALL curated options vanished (`L3726–3728`), closes `group_departures` with `closedReason = "vendor_missing"` (`L3872`), **but leaves `group_packages.isActive = true` for `with_flight` packages (`L5-10`, `L3850–3852`)**. | Same FK safety. **Edge case**: If `vendor_sync_items` row was purged or `vendorExternalRef` changed, `previousFlightOwnedRefs` (`L3540–3550`) is empty and pruning relies on fallback heuristics (`L3599–3606`). |

### 2.3 Scenario C — Vendor Edits Price, Seats, Hotel Name, Flight Number, or Departure Time

#### 1. Price Edits & The P0 Manual-Override Overwrite Bug (`L5-01`)
Trace of what happens when Super Admin manually edits a synced package's retail price in `/admin/studio`:
1. Sync originally auto-publishes a package (`vendor-sync.ts` L4150–4152):
   ```ts
   markupMode: mode,     // "fixed_pkr" (NON-NULL!)
   markupValue: value,   // 20000       (NON-NULL!)
   hasCustomMarkup: false,
   ```
2. Super Admin opens Studio and manually overrides `quadPricePkr` from `280,000` to `269,000` (`web/app/actions/groups.ts` L499–574):
   - `retailPriceChanged` is `true` → sets `hasCustomMarkup = true` (`L502–503`, `L573`) and `isCuratedInStudio = true` (`L535–536`).
   - **Crucially**, `groups.ts` leaves `markupMode = "fixed_pkr"` and `markupValue = 20000` **NON-NULL** in PostgreSQL!
3. Next vendor sync arrives (`vendor-sync.ts` L3560–3568 → `resolveInventoryMarkupRule` at `L713–741`):
   ```ts
   const hasExplicitRule =
     entity?.markupMode !== null &&
     entity?.markupMode !== undefined &&
     entity?.markupValue !== null &&
     entity?.markupValue !== undefined
   return {
     mode: hasExplicitRule ? entity.markupMode! : defaultMode,
     value: hasExplicitRule ? entity.markupValue! : defaultValue,
     preserveFlatCustomPrices: Boolean(
       entity && entity.hasCustomMarkup === true && !hasExplicitRule
     ),
   }
   ```
   Because `markupMode` and `markupValue` are **non-null**, `hasExplicitRule` is **`true`**, forcing `preserveFlatCustomPrices = Boolean(true && !true)` = **`false`**!
4. Line `3761–3804` enters the `else` branch and **immediately overwrites Super Admin's manual retail prices (`269,000`) back to `net + 20,000` (`280,000`)!**
5. The exact same defect applies to auto-published `group_tickets` (`vendor-sync.ts` L4388–4413, L4620–4621)!
6. Additionally, on `isCuratedInStudio === true` packages, `vendor-sync.ts` L3820–3835 **unconditionally overwrites** `makkahHotelId`, `madinahHotelId`, `makkahHotelNameSnapshot`, `makkahDistanceMeters`, `makkahStars`, and `makkahIsShuttle` (`L5-05`), erasing any manual hotel/distance correction Super Admin saved in Studio (whereas `title`, `slug`, `highlights`, and `includes*` are preserved).

#### 2. Seat Edits (`12 -> 0` Sold Out vs `0 -> 5` Reopened)
- Handled via `SELECT ... FOR UPDATE` (`vendor-sync.ts` L2749–2882) + `computeSyncedTotalSeats` (`L1151–1205`) + `computeSyncedInventoryStatus` (`L1207–1245`):
  - `12 -> 0` (`booked = 0`): `totalSeats = 1, vendorReportedSeats = 0, status = "sold_out", closedReason = null`.
  - `0 -> 5` (`booked = 0`): `previousVendorReportedSeats === 0` (`L1173`) → `totalSeats = 5, vendorReportedSeats = 5, status = "filling_fast"` (zero `+1` phantom seat!).
  - **Admin-Closed Preservation (`L1220–1225`)**: If Super Admin manually closed a departure (`status = "closed", closedReason = "manual_admin"`), vendor sync preserves `"closed"` even if vendor reports `seatsAvailable = 20`. **Clean!**
  - **Seat Tick Jump Edge Case (`L5-11`, `L1191–1204`)**: Suppose `vendor = 12, booked = 0` (`total = 12`). Then 3 pilgrims get `approved` locally (`booked = 3, remaining = 9`) before staff books them on vendor portal. While vendor still reports `12`, `vendorSeats === prevVendor` (`L1191`) keeps `total = 12` (`remaining = 9`). Next cycle, vendor sells 1 seat elsewhere (`nextVendor = 11`). Now `11 !== 12`, so `L1200` computes `totalSeats = booked + vendorSeats = 3 + 11 = 14`, **jumping storefront `remaining` UPWARD from `9` to `11` (+2 oversell risk!)**.

#### 3. Hotel Name, Flight Number, or Departure Time Edits
- **Hotel Name (`"Mira Shaeb"` → `"Mira Shaeb Or Similar"`)**:
  - `canonicalizeHotelName` strips `"Or Similar"` → produces identical `canonicalKey = "mira-shaeb"` → matches Tier 2 in `hotels` (no duplicate hotel row), updates `makkahHotelNameSnapshot` in-place.
  - **Failure case**: If UpSky appends trailing `" n"` (`"Mira Shaeb n"`), `canonicalKey` becomes `"mira-shaeb-n"` → **mints a duplicate unverified hotel row** (`H-02`). If the vendor embeds the hotel name inside `optionRef`, `ART-OPT-*` / `OPT-*` changes and breaks `selectedHotelOptionCode` lookups.
- **Flight Number or Departure Time / Date Change**:
  - **Stable `vendorExternalRef`** (e.g., UpSky `UPV813`, SAER `flightId`, Rahimia `UG-101084`): Updates `group_departures` (`outboundFlightNumber`, `returnFlightNumber`, `departureDate`, `returnDate`, `flightScheduleSummary`) **in-place** (`vendor-sync.ts` L4261–4276) and `group_packages.title` in-place (`L4064`). Does NOT mint a duplicate `ART-UF-*` row. **Side effect (`L5-12`)**: `group_packages.slug` (`L4028–4031`) is NOT regenerated, leaving the old flight number/date in the URL slug forever.
  - **Composite `vendorExternalRef`** (when a vendor builds its external ID from flight number + date): Mints a **brand-new `ART-UF-*` `group_packages` + `group_departures` row** and orphans the old one until healthy-scan reconciliation closes the old row.

### 2.4 Scenario D — Multi-Vendor Disappearance & Failover

| Overlap Topology | What Happens When Vendor A (Winner) Removes the Flight/Combo | Automatic Failover? | Verified Gap |
| :--- | :--- | :---: | :--- |
| **Both Vendor A & Vendor B are live (`published`)** (e.g., UpSky vs Jinnah, or Rahimia vs Jinnah) | Vendor A's `group_departures` closes (`vendor_missing`) and `group_packages.isActive = false`. On next `buildFlightMatrixIndex()`, `deduplicateCanonicalBoardFlights` selects Vendor B as primary winner! | **YES** *(on `/umrah-packages` board)* | 1) **15-minute multi-lambda split-brain** (`globalThis.__alRamlahFlightMatrixCache`) leaves Vendor A visible on warm `sin1` lambdas.<br>2) **Direct slug 404 (`L5-09`)**: Any link to `/umrah-packages/<vendor-a-slug>` fails instead of redirecting to Vendor B's canonical sibling. |
| **Vendor A is direct (`upsky_mcp`) & Vendor B is `E-111` auto-staged (`tfc_mcp` `upsky`)** | Vendor A removes the flight (or enters 60m cooldown/outage). `suppliers(upsky_mcp).isActive` is STILL `true`! TFC's copy remains locked in `vendor_sync_items (status = 'staged', publishedPackageId = NULL)`. | **NO — GOES 100% DARK (`L5-03`)** | No automatic promotion of `E-111`-staged reseller rows when direct supply vanishes or cools down. |
| **Single hotel option vanishes on Vendor A, exists on Vendor B** | Both flights stay open; `winnersByPairKey` (`flight-matrix-engine.ts` L3567–3615) drops Vendor A's vanished option and promotes Vendor B's matching `(makkahKey, madinahKey, nights)` option automatically. | **YES** *(after cache rebuild)* | `OPT-<sha256(packageId:rawRef)>` changes because `packageId` switched from Vendor A to Vendor B! |

### 2.5 Nightly Trigger.dev Interaction Audit (`web/trigger/schedules.task.ts`)

Audited all 5 Trigger.dev schedules in `web/trigger/`:
- `sweep-due-social-posts`, `proactive-social-token-refresh`, `sync-recent-social-analytics`, `sla-overdue-quote-monitor`: Zero mutations on `group_packages`, `group_departures`, `group_tickets`, or `vendor_sync_items`.
- **`pii-and-media-retention-purge` (`03:30 PKT` nightly, `schedules.task.ts` L1649–1670)**:
  - Executes:
    ```sql
    DELETE FROM vendor_sync_items
    WHERE last_synced_at < now - interval '14 days'
      AND (
        status IN ('staged', 'dismissed')
        OR (item_kind IN ('umrah_package', 'group_ticket')
            AND published_package_id IS NULL
            AND published_ticket_id IS NULL)
      )
    ```
  - **Defect 1 (`L5-04`)**: Deletes `status = 'dismissed'` rows after 14 days! If a vendor is paused >14 days (e.g., `saer_mcp`) or an item disappears for 15 days and returns, the `dismissed` decision is erased and the item **auto-publishes live**!
  - **Defect 2 (`L5-13`)**: `removed_upstream` rows that were previously published retain their non-null `published_package_id`/`published_ticket_id` and are **never purged**, growing `vendor_sync_items` (with full JSONB payloads) unboundedly!
  - **Missing Cron**: There is **no nightly Trigger.dev expiry sweep** for `group_departures` / `group_tickets` whose `departureDate < todayPktIso` when a vendor is paused (public queries filter `gte(departureDate, todayPktIso)`, but DB `status` stays `'open'` in Studio until either re-synced or manually toggled).

---

## 3. Scraping, Transport & Concurrency Edge-Case Matrix

| # | Scraping / Operational Edge Case | Current Code Behavior | Blast Radius & Root Cause |
| :-: | :--- | :--- | :--- |
| **S-01** | **Session expiry mid-scrape** (UpSky `login.php` 200 HTML, Rahimia `Login.aspx` 200 HTML, TFC `401`) | If Phase 1 returns `0` items → `skipped_empty` (safe, reconciliation suppressed). **If Phase 2 returns `200` HTML parsed as `0` items**: SAER `evictedFlightIds` (`orchestrator.ts` L1640–1650) **evicts all 12 requested flights** (`L5-06`); UpSky clears that category's cache (`L1884–1886`). | **HIGH**: Silent eviction of live flights on SAER Phase 2; empty category cache on UpSky Phase 2. |
| **S-02** | **Cloudflare challenge returning HTTP `200` HTML instead of JSON** (`Just a moment`, `_cf_chl_opt`) | `mcp-transport.ts` L267–269 detects CF markers ONLY if an Error is thrown containing them. If an MCP HTTP client parses `200` HTML as empty DOM/JSON without throwing, runner treats it as `0` rows (or `null` JSON in `L508–519`). | **HIGH**: Fails to open 60m cooldown; hits portal again in 45m (ban risk). |
| **S-03** | **Pagination clamping infinite loop (Jinnah `/api/v1/groups`)** | Jinnah `/groups` clamps `page > totalPages` to `totalPages`. Runner's Phase 2 `/packages` loop (`orchestrator.ts` L1113) breaks on `currentPage >= pageTotalPages` (safe); `jinnah-travels-mcp` `/groups` must enforce the same termination guard. | **MEDIUM**: Infinite loop risk in `jinnah-travels-mcp` interactive calls if not guarded; runner Phase 2 is safe. |
| **S-04** | **Broken vendor tabs returning `0` rows** (UpSky `db_type=UMRAH GROUP`, `bahrain_one_way`) | `bahrain_one_way` hits `groups=all` redundantly (`R3-15`); if `db_type=UMRAH GROUP` were ever called, `state.upskyCursor.categoryTicketsCache["umrah"] = []` (`L1884`) silently clears cached Umrah category tags. | **MEDIUM**: Unnecessary portal hits + category tag loss. |
| **S-05** | **Silent upstream schema drift** (e.g., `stars: 8`, `distanceMeters: 60000`, `returnDate < outboundDate`, new field type) | `alRamlahVendorSyncPayloadV2Schema.parse()` (`mcp-transport.ts` L293, `route.ts` L179) aborts the **entire** payload/chunk (`L5-07`). | **CRITICAL**: 1 malformed upstream row freezes updates for all 604 TFC / 3,443 Jinnah / 305 Rahimia packages. |
| **S-06** | **Duplicate concurrent pushes** (`POST /api/admin/vendor-sync` vs `POST` vs `publish-staged`) | Concurrent `POST` for same vendor: serialized cleanly by `pg_advisory_xact_lock('alramlah:vendor-sync:<vendor>')` (`vendor-sync.ts` L3039) + hotels advisory lock (`L2217`) + sorted `FOR UPDATE` locks (`L2749–2882`). **Concurrent `POST` vs `publish-staged`**: `autoPublishStagedSyncItemsTx` (`L4972+`) acquires **no vendor advisory lock and no `FOR UPDATE` locks** (`L5-08`)! | **HIGH**: Concurrent `publish-staged` and scheduled sync can race on duplicate inserts / unique constraint violations. |
| **S-07** | **Clock skew (Windows host vs Vercel `sin1`)** | `getPktClock` (`priority-queue.ts` L27–60) uses local Windows clock; server uses Vercel UTC+5 (`vendor-sync.ts` L671–678) (`L5-14`). | **MEDIUM**: Near midnight PKT, same-day departures can flap between active and `expired`. |
| **S-08** | **TFC `:id` `500 CastError` audit-log footprint** | Calling `GET /api/umrahpackages/:id` on `ecrm_*`/`upsky_*` logs `500 failure` in TFC's `/api/activity-logs` AND triggers `mcp-transport.ts` L256 60m cooldown (`L5-16`). | **HIGH**: Leaves noisy failure trail in vendor's MongoDB audit log + self-inflicts 60m cooldown. |

---

## 4. Prioritized Remediation Roadmap

1. **Fix P0 Manual Retail Price Overwrite (`vendor-sync.ts` L713–741 & `groups.ts` L499–574)**:
   - Update `resolveInventoryMarkupRule` so `preserveFlatCustomPrices` checks `Boolean(entity?.hasCustomMarkup === true)` directly — OR have `groups.ts` clear `markupMode = null, markupValue = null` whenever manual flat retail prices are saved (and introduce an explicit `hasManualRetailPriceOverride` vs `hasCustomMarkupRule` distinction).
   - Protect manually curated `makkahHotelId` / `madinahHotelId` / hotel distance overrides on `isCuratedInStudio === true` packages from blind overwrites (`L3820–3835`).
2. **Enable Automatic `E-111` Backup Failover Without Going Dark (`vendor-sync.ts` & `flight-matrix-engine.ts`)**:
   - Instead of hiding TFC `upsky`/`ecrm` rows inside unpublishable `staged` rows, consider publishing backup suppliers with an explicit `supplierTier: "reseller_backup"` (or `isBackupSupply: true`) flag that is **excluded from storefront whenever a direct supplier has an open departure for the same canonical flight**, and **automatically promotes to live** if the direct supplier removes the flight or drops to `0` seats — while ALWAYS visible to Super Admin in `/admin/studio` & `/admin/desk`!
3. **Fix Nightly Trigger.dev Purge (`trigger/schedules.task.ts` L1649–1669)**:
   - **NEVER** delete `status = 'dismissed'` rows automatically (or retain for `365d` / separate tombstones table) so dismissed vendor packages never resurrect!
   - Prune `status = 'removed_upstream'` rows older than `30–60d` whose linked `group_departures` have `bookedSeats = 0` and `departureDate < today - 30d`, and add a nightly expired-departure closure sweep (`departureDate < todayPktIso → status = 'closed', closedReason = 'expired'`).
4. **Harden Concurrent `publish-staged` & SAER Phase 2 Eviction (`vendor-sync.ts`, `orchestrator.ts`)**:
   - Acquire `pg_advisory_xact_lock('alramlah:vendor-sync:<vendor>')` inside `autoPublishStagedSyncItemsTx` per supplier.
   - Refuse SAER Phase 2 bulk eviction when `deepPkgs.length === 0 && selectedFlightIds.length >= 2`, and verify HTML/CF-challenge detection in every MCP before returning empty arrays.
5. **Canonical Flight Redirects for Removed Winner Slugs (`web/app/(public)/umrah-packages/[slug]/page.tsx`)**:
   - When a visitor lands on an inactive/closed `vendor_missing` package slug whose `canonicalFlightKey` has an active sibling package from another supplier, issue a `302` / `307` redirect (or render the live sibling) instead of showing a dead/404 page!
