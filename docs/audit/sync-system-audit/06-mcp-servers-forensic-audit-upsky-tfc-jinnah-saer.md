# 06 — Forensic Audit of Vendor MCP Servers (`upsky-mcp`, `tfctours-mcp`, `jinnah-travels-mcp`, `saer-mcp`) & Cross-MCP Contract Drift

**Auditor**: `audit-mcps-core` (MCP Servers & 5-Vendor Compatibility Forensic Auditor)  
**Audit Date**: `2026-12-21 UTC`  
**Scope**: Exhaustive line-by-line source audit of all four sibling vendor MCP repositories (`C:\dev\upsky-mcp`, `C:\dev\tfctours-mcp`, `C:\dev\jinnah-travels-mcp`, `C:\dev\saer-mcp`), workspace multi-harness MCP configs (`.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/*`), and cross-contract comparison against `web/lib/validations/vendor-sync.ts`, `web/lib/domain/vendor-sync.ts`, and Pass-2 live vendor ground truth (`web/docs/vendors/**`).  
**Mode**: Strictly Read-Only · Zero Live Portal Scraping · Zero Secret Material

---

## 1. Executive Summary & Cross-Repo Severity Matrix

Across the four external MCP servers powering Al Ramlah Travels' Two-Phase Drip Vendor Sync (`npm run vendor:sync`), anti-ban foundations (`concurrency = 1`, persistent `cooldown.json`, `0` automatic retries on `429`/`403`/`5xx`/Cloudflare) are largely in place, **but severe parsing, completeness, and cross-repo schema drift defects corrupt live storefront pricing, drop over half of Jinnah's inventory in interactive search, mislabel inclusions on >90% of UpSky and TFC packages, and let expired or invalid-date tickets leak into sync/search.**

### 1.1 Master Severity Matrix

| ID | Severity | Repo / Layer | Finding Summary | Exact Source Location | Live Business / Sync Impact |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **MCP-01** | **P0** | `upsky-mcp` | `data-transport=""` causes `90.2%` (`111/123`) false-negative `includesTransport: false` despite `visa_type="transport"` bundling KSA shared bus on all `package2` cards | `C:\dev\upsky-mcp\src\site\packages.ts:360-362`, `src\formatters\alramlah-studio.ts:1037-1040` | Storefront shows "Transport Excluded" on `111` all-inclusive UpSky Umrah packages |
| **MCP-02** | **P0** | `upsky-mcp` | `childWithoutBed: null` & `infant: null` hardcoded on every Umrah package even though live `confirm-package-old.php` prices infants at `PKR 72,000` (`37k` visa + `35k` ticket) across `9/9` samples | `C:\dev\upsky-mcp\src\formatters\alramlah-studio.ts:1119-1120` | Every UpSky package displays infant price as `0` / `"On Request"` instead of `PKR 72,000 + markup` |
| **MCP-03** | **P0** | `upsky-mcp` + `web/` | UpSky emits `upstreamSource: "commission" \| "non_commission"`, but `web/db/schema/packages.ts:72-202` lacks `upstream_source` on `group_packages`; Studio commission edits subtract `22,000` from `non_commission` Air Sial rows | `C:\dev\upsky-mcp\src\site\packages.ts:303-304`, `src\formatters\alramlah-studio.ts:507-515, 1045`; `web/db/schema/packages.ts:72-202`; `web/app/actions/vendor-sync.ts:868-945` | Double-deducts `PKR 22,000` from true-net Air Sial packages whenever Super Admin edits UpSky commission in Studio |
| **MCP-04** | **P0** | `upsky-mcp` | V2 ticket parser validates ISO format and `returnDate >= outboundDate` but NEVER checks `outboundDate >= todayPKT`, allowing 3-day-expired `fixid=3769` (`18 Dec 2026`) into sync & search | `C:\dev\upsky-mcp\src\site\tickets.ts:481-501, 1024-1048` | Expired departure ticket leaks into interactive search and MCP payloads unless downstream runner filters it |
| **MCP-05** | **P0** | `tfctours-mcp` | `includesVisa: false` on `305/305 ecrm` (`visa: null`) and `includesTransport: false` on `567/604` (`93.9%` = `305 ecrm` + `262/299 upsky` where `transports: []` despite `visa.withTransport === true`), compounded by `.every()` matrix aggregation | `C:\dev\tfctours-mcp\src\site\packages.ts:368-369`, `src\formatters\alramlah-studio.ts:729, 802-803, 878-880` | Nearly all TFC Umrah packages advertise missing visa and/or missing KSA transport on the storefront |
| **MCP-06** | **P0** | `tfctours-mcp` | `parseMealBoolean()` regex `/^(yes\|true\|included\|1)$/i` rejects `"Meal Included"` on `299/299` UpSky-via-TFC packages, returning `null` (coerced to `false` by `web/`) | `C:\dev\tfctours-mcp\src\formatters\alramlah-studio.ts:512-518`; `web/lib/validations/vendor-sync.ts:74` | `100%` of TFC-resold UpSky flights lose in-flight meal badges |
| **MCP-07** | **P0** | `tfctours-mcp` | `ecrm` hotel distances (`305/305` rows) are silently lost (`null`) because parser only reads `h.location?.distance` and never falls back to embedded `(800 METER)` in `h.name` | `C:\dev\tfctours-mcp\src\site\packages.ts:247`, `src\formatters\alramlah-studio.ts:1008` | `305` TFC-ecrm packages show `"Location Details Pending"` instead of exact walking meters (`250m`–`1200m`) |
| **MCP-08** | **P0** | `jinnah-travels-mcp` | `/api/v1/groups` uses `DISTINCT ON (group_title)` hiding `100/205` groups (`1,645` pkgs / `4,377` seats = `57.36%`); `packagesSearch` and `exportAlramlah` (`groups_snapshot` & `full_filtered`) all default to `/groups` | `C:\dev\jinnah-travels-mcp\src\core.ts:994-995, 1464, 1553` | Interactive search and default exports miss `57.36%` of Jinnah seats and the cheapest `PKR 225,099` packages |
| **MCP-09** | **P0** | `jinnah-travels-mcp` | `/api/v1/groups` silently clamps `page > totalPages` to `totalPages` returning non-empty rows; `resolveJinnahPagination()` emits the clamped page with no `clamped: true` flag | `C:\dev\jinnah-travels-mcp\src\site\schemas.ts:162-206`, `src\core.ts:517-538` | Any external loop paginating until `items.length === 0` enters an infinite request loop and trips rate limits |
| **MCP-10** | **P1** | `upsky-mcp` | `parseHotelCell()` only captures first `.api-hotel-name` and first `(\d+)\s*Nights?` match — drops secondary segments on 3-leg `MAK->MAD->MAK` split stays; `cleanCatalogHotelName()` misses mid-string `"A n + B n"` | `C:\dev\upsky-mcp\src\site\packages.ts:252-279`, `src\domain\normalize.ts:348-354, 381` | Split-stay night counts under-reported and secondary hotels dropped |
| **MCP-11** | **P1** | `tfctours-mcp` | `getMargin()` checks `type === "percentage"`, silently treating `"percent"` as flat `"amount"`; `isShuttleHotel()` hardcodes `distanceMeters >= 1200` (falsely marking walking `Anwar Al Rayan` as shuttle) | `C:\dev\tfctours-mcp\src\site\tickets.ts:208, 730`, `src\domain\pricing.ts:275-279` | Margin miscalculation risk on `"percent"` rows + walking hotels misclassified as shuttle |
| **MCP-12** | **P1** | `tfctours-mcp` | `searchGroupTickets()` leaks `arv_date < dept_date` corrupt `upsky` tickets into interactive search; `calculators.ts` uses all-or-nothing `z.array().parse()` and fetches unused `/api/tour-visa-rates` | `C:\dev\tfctours-mcp\src\site\tickets.ts:350-374, 810-919`, `src\site\calculators.ts:112-115`, `src\core.ts:524` | Corrupt return-before-departure tickets surface in agent search; 1 bad calculator row crashes entire catalog |
| **MCP-13** | **P1** | `jinnah-travels-mcp` | Coordinator lock bypass (`role === "none"` falls back to `localCore` without failing!); missing `SIGINT`/`SIGTERM` token cleanup; allowlist blocks `/api/v1/filters`, `?code=`, `?rows=false`; strips `alternatives[]` | `C:\dev\jinnah-travels-mcp\src\index.ts:21-23`, `src\site\api.ts:37-72, 195-248`, `src\site\schemas.ts:208-212` | Parallel process can bypass coordinator rate-limit lock; wastes GETs on `?group=UG-*` fallback |
| **MCP-14** | **P1** | `saer-mcp` | `hotel.name.max(200)` exceeds `web/` `max(160)` (HTTP `400` batch rejection); missing date regex & `returnDate >= outboundDate` refine; `google_location_link` dropped; missing CWB charged at full adult rate | `C:\dev\saer-mcp\src\formatters\alramlah-studio.ts:100,108,148,159,167,175,194,218,221,485,740-767,965-968`; `src\domain\pricing.ts:166-216` | Latent HTTP `400` crash on long hotel strings and overquoted child fares if SAER is unpaused |
| **MCP-15** | **P1** | **All 4 MCPs + `web/`** | **4-way infant markup divergence** + inconsistent `pushAlRamlahVendorSync` return contracts (`throw` vs `{ ok: false }`) + missing schema fields (`googleMapsUrl`, `latitude`, `longitude`, `orSimilar`, `arrivesNextDay`, `giftedInclusions`, `reconciliation`) across UpSky/TFC/SAER local schemas | `upsky-mcp/src/formatters/alramlah-studio.ts:168-370,1465-1488`; `tfctours-mcp/src/domain/pricing.ts:4,114-135`; `jinnah-travels-mcp/src/domain/pricing.ts:46,187-220`; `web/lib/domain/vendor-sync.ts:510-530` | Divergent quotes across MCP tools vs Studio vs public checkout; fragile runner integrations |
| **MCP-16** | **P2** | Workspace Configs | `verify-cdd.mjs` Gate 3 validates `trigger` and `gsc` across all 4 harness configs, but **never checks the 4 vendor MCP entries**; `.agents/plugins/al-ramlah-workspace/mcp_config.example.json` uses hardcoded absolute Windows paths | `web/scripts/verify-cdd.mjs:387-609`; `.agents/plugins/al-ramlah-workspace/mcp_config.example.json` | Silent config drift across `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, and plugin configs |

---

## 2. Multi-Harness MCP Configuration & Transport Topology Audit

### 2.1 Workspace MCP Config Parity Check

All four live MCP configuration files register the four vendor MCPs using relative `dist/index.js` paths, while `verify-cdd.mjs` Gate 3 (`web/scripts/verify-cdd.mjs:387-609`) checks **only** `trigger` and `gsc` parity plus dead machine-path regexes:

| Config File | `upsky` Path | `saer` Path | `tfctours` Path | `jinnah` Path | Checked by `verify-cdd.mjs` Gate 3? |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `.mcp.json` | `../upsky-mcp/dist/index.js` | `../saer-mcp/dist/index.js` | `../tfctours-mcp/dist/index.js` | `../jinnah-travels-mcp/dist/index.js` | `trigger` & `gsc` only (vendor MCPs unchecked) |
| `web/.mcp.json` | `../../upsky-mcp/dist/index.js` (`L23-28`) | `../../saer-mcp/dist/index.js` (`L29-34`) | `../../tfctours-mcp/dist/index.js` (`L35-40`) | `../../jinnah-travels-mcp/dist/index.js` (`L41-46`) | `trigger` & `gsc` only |
| `.gemini/settings.json` | `../upsky-mcp/dist/index.js` (`L25-30`) | `../saer-mcp/dist/index.js` (`L31-36`) | `../tfctours-mcp/dist/index.js` (`L37-42`) | `../jinnah-travels-mcp/dist/index.js` (`L43-48`) | `trigger` & `gsc` only |
| `.agents/plugins/al-ramlah-workspace/mcp_config.json` | `${PLUGIN_ROOT}/../../../../upsky-mcp/dist/index.js` | `${PLUGIN_ROOT}/../../../../saer-mcp/dist/index.js` | `${PLUGIN_ROOT}/../../../../tfctours-mcp/dist/index.js` | `${PLUGIN_ROOT}/../../../../jinnah-travels-mcp/dist/index.js` | `trigger` & `gsc` only |

### 2.2 Coordinator, Transport & Anti-Ban Architecture Comparison

```mermaid
flowchart TD
  RUNNER["web/scripts/vendor-sync.ts (npm run vendor:sync)"] --> TRANS["web/lib/vendor-sync-runner/mcp-transport.ts"]
  TRANS -->|"HTTP :8788 + x-upsky-token (fallback LocalCore)"| UPK["upsky-mcp (Chrome CDP :9334 + WS filter proxy)"]
  TRANS -->|"HTTP :8789 + x-saer-token (fallback LocalCore)"| SAR["saer-mcp (Chrome CDP :9335 · PAUSED)"]
  TRANS -->|"HTTP :8790 + x-tfc-token (fallback LocalCore)"| TFC["tfctours-mcp (Chrome CDP :9336 + REST JSON)"]
  TRANS -->|"HTTP :8791 + x-jinnah-token (fallback LocalCore)"| JNH["jinnah-travels-mcp (Pure Node 22 fetch GET-only)"]
  UPK -->|"HTML scrape + PHPSESSID"| UPK_LIVE["upsky.pk (5-9s jitter · 60m cooldown)"]
  SAR -->|"HTML + ?flight= deep"| SAR_LIVE["saer.pk (4-8s / 8-14s jitter · 60m cooldown)"]
  TFC -->|"REST GET + Bearer JWT"| TFC_LIVE["api.tfctours.com (4-8s jitter · 60m cooldown)"]
  JNH -->|"Public REST GET"| JNH_LIVE["jinnahtravel.com (4-8s jitter · 15m/60m cooldown)"]
```

| Capability | `upsky-mcp` | `tfctours-mcp` | `jinnah-travels-mcp` | `saer-mcp` |
| :--- | :--- | :--- | :--- | :--- |
| **Coordinator Port & Header** | `127.0.0.1:8788` / `x-upsky-token` (`src/server.ts:11`) | `127.0.0.1:8790` / `x-tfc-token` (`src/server.ts:16`) | `127.0.0.1:8791` / `x-jinnah-token` (`src/server.ts:28`) | `127.0.0.1:8789` / `x-saer-token` |
| **Foreign Port Occupancy Guard (`role === "none"`)** | Throws (`src/server.ts:214-218`) — SAFE | Throws (`src/index.ts:13-17`) — SAFE | **FALLS BACK TO `localCore` (`src/index.ts:21-23`) — P1 BUG** | Throws — SAFE |
| **`SIGINT`/`SIGTERM` Token Cleanup** | **Missing** (`src/index.ts`) | Present (`src/index.ts:21-27`) | **Missing** (`src/index.ts`) | Present |
| **Browser / HTTP Engine** | Chrome CDP `:9334` + WS `browser_ui` filter proxy (`src/chrome.ts:26, 405-728`) | Chrome CDP `:9336` + REST `fetch` (`src/chrome.ts:25`, `src/site/api.ts`) | Pure Node 22 `fetch` GET-only (`src/site/api.ts:21`) — ZERO browser | Chrome CDP `:9335` + HTTP |
| **Concurrency Lock** | `concurrency = 1` FIFO `withBrowserPageLock` (`src/chrome.ts:51-65`) | `concurrency = 1` (`src/site/pacing.ts`) | `concurrency = 1` `runWithJinnahApiLock` (`src/site/pacing.ts:323-510`) | `concurrency = 1` (`src/site/pacing.ts`) |
| **Human Jitter Window** | `5_000..9_000 ms` (`src/site/pacing.ts:7-14`) | `4_000..8_000 ms` (`src/site/pacing.ts:7-29`) | `4_000..8_000 ms` (`src/site/pacing.ts:13-29`) | 2-tier: `4-8s` std, `8-14s` deep (`src/site/pacing.ts:10-19`) |
| **Retry Policy on `429/403/5xx/CF`** | `0` retries -> `60m` persistent `cooldown.json` (`src/site/pacing.ts:16-23, 300-349`) | `0` retries -> `60m` persistent `cooldown.json` (`src/site/pacing.ts:326-384`) | `0` retries -> `60m` cooldown + **`15m` protective cooldown at `ratelimit-remaining <= 10`** (`src/site/api.ts:478-499`) | `0` retries -> `60m` persistent `cooldown.json` |
| **RPC Export Method Name** | `exportAlramlah` (camelCase) | **`export_alramlah` (snake_case!)** (`web/lib/vendor-sync-runner/mcp-transport.ts:92`) | `exportAlramlah` (camelCase) | `exportAlramlah` (camelCase) |
| **In-Memory / Disk Cache** | Session cookies + in-memory page caches + `.slot.json` / `cooldown.json` | Cached `/api/umrahpackages/` list + token storage + `.slot.json` / `cooldown.json` | `180s` LRU (`max 256`, `src/site/api.ts:22-23, 269-341`) + `.slot.json` / `cooldown.json` | `maxFlightsToExpand <= 15` (`src/site/packages.ts:27`) + runner `saer-deep-cache.json` |

---

## 3. Forensic Audit: `C:\dev\upsky-mcp`

### 3.1 Architecture, Auth, Chrome Hardening & Pacing
- **Strengths**:
  - **Chrome 158+ CDP Proxy (`src/chrome.ts:35-39, 405-728`)**: Implements a localhost WebSocket filter proxy stripping `browser_ui` targets that otherwise deadlock Playwright `connectOverCDP`, paired with a deadlocked-tab preflight check (`src/chrome.ts:776-800`).
  - **Single-Login Paced Auth (`src/site/session.ts:284-577`)**: `ensureAuthenticated()` calls `waitForUpskyPacingSlot()` before submitting login POST (`src/site/session.ts:401`), attempts at most 1 auto-login from `~/.upsky-mcp/.env`, trips a 60m cooldown on login rejection/CAPTCHA, and handles mid-session `PHPSESSID` redirects via 1 recovery reload in `gotoAuthenticatedPortalUrl()` (`src/site/session.ts:532-576`).
  - **Pacing (`src/site/pacing.ts:7-23, 300-349`)**: Strictly enforces `concurrency = 1`, `5_000..9_000 ms` jitter persisted across processes in `.slot.json`, `0` retries on `{429, 403, 500, 502, 503, 504, 520..530}` and Cloudflare challenge markers (`Just a moment`, `_cf_chl_opt`, `cf-mitigated`, `challenge-platform`), and `60m` persistent `cooldown.json`.
- **Operational Gaps**:
  - `src/index.ts` lacks `SIGINT`/`SIGTERM` handlers to clean up `~/.upsky-mcp/token` on abrupt exit (leaving stale token files until next coordinator boot).
  - Jitter upper bound (`9_000 ms`) is tighter than the `4–14s` human jitter ceiling documented in root `AGENTS.md` (acceptable for 2-call Phase 1, but should widen for multi-tab Phase 2).

### 3.2 Line-by-Line Endpoint & Parsing Audit vs Pass-2 Live UpSky Truth (`web/docs/vendors/upsky/**`)

1. **[P0 — `MCP-01`] `data-transport=""` False Negative (`90.2%` = `111/123` Packages)**:
   - **Code**: `src/site/packages.ts:360-362` reads the card attribute `data-transport` and turns empty `""` into `null`. Then `src/formatters/alramlah-studio.ts:1037-1040` computes `includesTransport: Boolean(opt.transportRoute && !/^(no|none|n\/a|nil|without\s*transport|not\s*included)$/i.test(opt.transportRoute))`.
   - **Live Truth**: Pass-2 verification of `confirm-package-old.php` proved that `111/123` (`90.2%`) `package2/index.php` cards leave `data-transport=""` in HTML while the backend booking flow sets `visa_type="transport"` (`JED-MAK-MED-MAK-JED`) — KSA shared bus transport IS bundled on every `package2` Umrah card.
   - **Fix**: Treat `package2` `with_flight` Umrah cards as `includesTransport: true` unless `data-transport` explicitly matches a negation (`/^(no|none|without\s*transport|not\s*included)$/i`).

2. **[P0 — `MCP-02`] `infant: null` & `childWithoutBed: null` Hardcoded vs Live `PKR 72,000`**:
   - **Code**: `src/formatters/alramlah-studio.ts:1119-1120` literally hardcodes:
     - `childWithoutBed: null`
     - `infant: null`
   - **Live Truth**: Pass-2 `confirm-package-old.php` probing across `9/9` distinct UpSky packages proved UpSky prices infants at a uniform **`PKR 72,000`** (`PKR 37,000` Umrah visa + `PKR 35,000` infant air ticket).
   - **Fix**: Expose an optional `infantBaseNetPkr` / verified portal probe or pull `infant` from `confirm-package-old.php` (1 spot-check per sync cycle to verify `72,000` has not changed) instead of hardcoding `null`.

3. **[P0 — `MCP-03`] `comtype=0` vs `comtype=1` Tagging & Downstream Commission Bug**:
   - **Code**: `src/site/packages.ts:303-304` accurately parses `data-comtype="1"` -> `"commission"` vs `data-comtype="0"` -> `"non_commission"`. `src/formatters/alramlah-studio.ts:507-515` deducts `commissionPerPersonPkr` ONLY when `opt.tab === "commission"`, and line `1045` correctly emits `upstreamSource: opt.tab` (`"commission"` or `"non_commission"`).
   - **Downstream Failure (`web/`)**: `web/db/schema/packages.ts:72-202` has NO `upstream_source` column on `group_packages` (only `group_tickets` at line `312` and `vendor_sync_items` at line `129` have it). Consequently, `web/app/actions/vendor-sync.ts:868-945` (`updateSupplierMarkupAndRecalculateAction`) subtracts `commissionDelta` across ALL UpSky `group_packages`, corrupting Air Sial `non_commission` rows!

4. **[P0 — `MCP-04`] V2 Expired Ticket `fixid=3769` (`outboundDate < todayPKT`)**:
   - **Code**: `src/site/tickets.ts:481-501` and `1024-1048` validate `isValidIsoCalendarDate()` and `returnDate >= outboundDate`, but **never check `outboundDate >= todayPKT`**.
   - **Live Truth**: Pass-2 caught expired V2 ticket `fixid=3769` (`18 Dec 2026`, 3 days in the past on `21 Dec 2026`) still served by `groups-by-filter-new.php`.
   - **Fix**: Enforce `outboundDate >= getTodayPktIsoDate()` in `tickets.ts` (and filter `tickets` in `web/lib/vendor-sync-runner/mcp-transport.ts:296-308`, where `filterPayloadDepartureDates` currently only filters `payload.packages`, NOT `payload.tickets`!).

5. **[P1 — `MCP-10`] 3-Leg `MAK->MAD->MAK` Split-Stay Parsing & Trailing `" n"` Hotel Names**:
   - **Code**: `src/site/packages.ts:252-279` (`parseHotelCell`) uses `firstInnerTextByClass` for `.api-hotel-name` and `.api-hotel-meta` and matches only the FIRST `(\d+)\s*Nights?` occurrence. On 3-leg stays (`MAK -> MAD -> MAK`) or multi-hotel rows, the second Makkah block's nights and alternate hotel names are silently dropped.
   - **Code**: `src/domain/normalize.ts:348-354, 381` (`cleanCatalogHotelName`) strips trailing `\s+n$` at end-of-string and collapses `"A + A n"`, **missing mid-string** `"Hotel A n + Hotel B n"` and `" x "` dual-hotel separators.

6. **[P1] `UPV813` Blank `data-airline=""` Attribute**:
   - **Code**: `src/site/packages.ts:305-307` leaves `card.airline = ""` with zero fallback to `outboundLeg?.flightNumber` (`SV 735`). Interactive MCP search/details therefore show blank airline on `UPV813`. Note that at export time, `src/formatters/alramlah-studio.ts:914-917` calls `resolveAirlineMetadata(opt.airline, [flightNumber])`, which recovers `"SV"` — so `packages.ts` should apply the same fallback at parse time.

7. **[P1] `db_type=Umrah` vs Broken `UMRAH GROUP` & Dead `bahrain_one_way` Tab**:
   - **Good**: `src/site/selectors.ts:8` correctly uses `db_type=Umrah` (avoiding the broken `db_type=UMRAH GROUP` tab that returns 0 rows on live UpSky), while `oman_one_way` and `uk_one_way` correctly use `OMAN%20ONE%20WAY%20GROUP` and `UK%20ONE%20WAY%20GROUP`.
   - **Phantom Fetch Bug**: `src/core.ts:138, 162, 880-885` defines `bahrain_one_way` mapped to `"all"` (`groups-by-filter-new.php?groups=all`) + regex `/bahrain|bah/`. Because `web/lib/vendor-sync-runner/types.ts:18-25` includes `"bahrain_one_way"` in `UPSKY_TICKET_ROTATION_CATEGORIES`, Phase 2 wastes 1 full portal fetch every 6 cycles re-scraping `groups=all`.

8. **[P1] Baggage Asymmetry (`46/46 KG` vs `23/46 KG`) & Whole-Room Multiples (`double=2x`, `triple=3x`)**:
   - `src/formatters/alramlah-studio.ts:970-973, 1005-1008` emits per-leg `outboundFlight.baggage` and `returnFlight.baggage` (`46 KG`), while `formatTicketBaggage()` (`lines 677-686`) accurately preserves asymmetric `23 KG / 46 KG` on tickets.
   - `src/domain/pricing.ts` (`computeMixedRoomAllocationPricing`) does **not** enforce UpSky's whole-room multiples (`double` = 2x beds, `triple` = 3x beds, `quad` = 4x beds), allowing `beds: 1` on `double`/`triple` rooms in MCP quote calculators.

9. **[P2] Empty Hotel Rates, Unfiltered QA Junk & Mixed SAR/PKR Transport**:
   - `src/site/hotels.ts:168-417` scrapes `makkah-hotels-rates.php` and `madina-hotels-rates.php` (currently `0` active rows on live portal) with NO filter for QA junk rows (`"ABC HOTEL"`, `"xyz"`).
   - `src/formatters/alramlah-studio.ts:1326-1334` never exports `visas` or `transports` (`trate.php` mixes SAR `350–600` and PKR `25,000/40,000` without currency normalization — correctly avoided until currency parsing is implemented).

---

## 4. Forensic Audit: `C:\dev\tfctours-mcp`

### 4.1 Architecture, Auth, API Allowlist & Pacing
- **Strengths**:
  - **Strict Read-Only GET Allowlist (`src/site/api.ts:27-47, 167-352`)**: Blocks all mutating methods and **does NOT allow `GET /api/umrahpackages/:id`**. Because `src/site/packages.ts:583-609` resolves package details from the cached `GET /api/umrahpackages/` list, `tfctours-mcp` **safely avoids** the live TFC `500 CastError` on non-ObjectId `:id` paths that otherwise writes permanent failure traces into TFC's `/api/activity-logs`! *(Hard rule: never add `/api/umrahpackages/:id` to the allowlist without a strict `/^[0-9a-f]{24}$/i` ObjectId validator.)*
  - **401 Circuit Breaker (`src/site/api.ts:177-189`)**: Performs at most 1 automatic JWT refresh on `401`, guarded by a `120s` repeat-401 circuit breaker.
  - **Clean Shutdown (`src/index.ts:13-27`)**: Rejects `role === "none"` and cleans up `~/.tfctours-mcp/token` on `SIGINT`/`SIGTERM`.
  - **Pacing (`src/site/pacing.ts:7-29, 326-384`)**: `concurrency = 1`, `4_000..8_000 ms` jitter, `60m` persistent `cooldown.json`, `0` retries on `{429, 403, 500, 502-504, 520-530}` and Cloudflare challenges.
- **Operational Gaps**:
  - `src/site/session.ts:153` submits the browser login form without calling `waitForTfcPacingSlot()` first.
  - `getTfcSessionState(detailed = true)` (`src/site/session.ts:354-376`) fires 4 separate authenticated GETs — each logged inside TFC's `/api/activity-logs` audit trail.
  - `src/chrome.ts:198-358` implements `unstickWaitingDebuggerTargets()` rather than UpSky's full Chrome 158+ `browser_ui` WebSocket filter proxy.

### 4.2 Line-by-Line Endpoint & Parsing Audit vs Pass-2 Live TFC Truth (`web/docs/vendors/tfctours/**`)

1. **[P0 — `MCP-05`] `includesVisa` (`305/604`) & `includesTransport` (`567/604` = `93.9%`) Corruption**:
   - **Code**: `src/site/packages.ts:368-369` sets `transportRoute: raw.transports[0]?.route ?? null` and `visaIncluded: Boolean(raw.visa)`. `src/formatters/alramlah-studio.ts:729, 802-803` maps `includesVisa: Boolean(pkg.visaIncluded)` and `includesTransport: Boolean(pkg.transportRoute?.trim())`.
   - **Live Truth**:
     - On all **`305/305 ecrm`** (Rahimia-sourced) packages, TFC sets `visa: null` and `transports: []` -> BOTH `includesVisa` and `includesTransport` become `false`!
     - On **`262/299 upsky`** packages inside TFC, `transports: []` even though `raw.visa.withTransport === true` -> `includesTransport` becomes `false`!
   - **Compounding Bug**: `groupPackagesByFlightMatrix()` (`src/formatters/alramlah-studio.ts:878-880`) aggregates `includesVisa` and `includesTransport` across grouped options using `group.every(...)`, so a single option missing `transports[]` turns the entire flight group `false`!
   - **Fix**: Compute `includesTransport = Boolean(pkg.transportRoute?.trim() || raw.visa?.withTransport === true || pkg.upstreamSource === "ecrm" || pkg.upstreamSource === "upsky")`, and default `includesVisa = Boolean(raw.visa) || pkg.upstreamSource === "ecrm"`.

2. **[P0 — `MCP-06`] `parseMealBoolean()` Rejects `"Meal Included"` (`299/299 upsky` Packages)**:
   - **Code**: `src/formatters/alramlah-studio.ts:512-518` tests `raw.trim()` against `/^(yes|true|included|1)$/i`.
   - **Live Truth**: All `299/299` UpSky-sourced packages on TFC carry the literal string `"Meal Included"`. Because `"Meal Included"` fails `/^(yes|true|included|1)$/i`, `parseMealBoolean()` returns `null`, which `web/lib/validations/vendor-sync.ts:74` turns into `false`!
   - **Fix**: Expand matcher to `/^(yes|true|included|meal\s+included|1)$/i` (and explicit negatives `/^(no|false|not\s+included|none|0)$/i`).

3. **[P0 — `MCP-07`] `ecrm` Hotel Distances Lost (`305/305` Rows)**:
   - **Code**: `src/site/packages.ts:247` calls `parseDistanceMeters(h.location?.distance ?? null)` without falling back to `h.name`. The exact same omission occurs in `src/formatters/alramlah-studio.ts:1008` for calculator hotels.
   - **Live Truth**: On all `305/305 ecrm` (Rahimia) rows, `h.location?.distance` is empty and the real distance lives inside `h.name` (e.g., `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)`, `ANWAR AL RAYAN MAKKAH (1200 METER)`).
   - **Fix**: Pass `h.location?.distance || h.name` to `parseDistanceMeters()` (handling ranges like `500-550 METER` -> `550`).

4. **[P1 — `MCP-11`] `getMargin()` `"percentage"` vs `"percent"` & `>= 1200m` Shuttle Heuristic**:
   - **Code (`src/site/tickets.ts:208, 730`)**: `getMargin()` checks `if (margin.type === "percentage")`. If TFC sends `"percent"`, it silently falls through to the flat `"amount"` branch!
   - **Code (`src/domain/pricing.ts:275-279`)**: `isShuttleHotel()` sets `if (distanceMeters >= 1200) return true`. Live TFC/Rahimia stock contains walking hotel `ANWAR AL RAYAN MAKKAH (1200 METER)` (falsely flagged `isShuttle: true`), while shuttle hotel `Kiswah Tower` (`1000m`) is only caught because `"shuttle"` appears in its name. Remove the `>= 1200m` auto-shuttle heuristic and rely on explicit shuttle keywords/flags.

5. **[P1 — `MCP-12`] `arv_date < dept_date` Ticket Leak, Calculator Zod Crash & Dropped `mapUrl`**:
   - **`arv_date < dept_date` (`src/site/tickets.ts:350-374, 810-919`)**: Parser preserves corrupt `returnDate < outboundDate` on UpSky-resold tickets. `alramlah-studio.ts:1185-1195` drops them during v2 export (GOOD for DB sync), **but `searchGroupTickets()` (`tickets.ts:810-919`) still leaks corrupt rows to interactive MCP callers**.
   - **All-or-Nothing Calculator Crash (`src/site/calculators.ts:112-115`)**: Uses `z.array(...).parse()` — one malformed row crashes the entire hotel/visa/transport catalog export. Also `src/core.ts:524` fetches `/api/tour-visa-rates` unnecessarily during Umrah sync.
   - **Dropped Google Maps URL (`src/formatters/alramlah-studio.ts:538-568`)**: `packages.ts:69, 264` already parses `mapUrl`, yet `alramlah-studio.ts` omits `googleMapsUrl` from the exported hotel DTO!
   - **Split-Stay Hotel Concatenation**: `summarizeCityHotelStay` produces `"Hotel A (5N) + Hotel B (5N)"`, defeating single-hotel canonical matching in `web/lib/domain/hotel-canonical.ts`.
   - **Good (`upstreamSource` preserved)**: `src/formatters/alramlah-studio.ts:755, 1218` reliably preserves `upstreamSource` (`"upsky"`, `"ecrm"`, `"tfc"`), enabling `web/` `E-111` auto-staging of resold UpSky (and future Rahimia/`ecrm`) stock.

6. **[P2] Unused IATI GDS API & Infant Markup Floor Bug**:
   - `src/site/flights.ts:218-315` scrapes fragile React DOM flight cards and never parses `capturedPayloads` from `POST /api/flight-search/search`.
   - `src/domain/pricing.ts:4, 114-135` computes infant retail using `Math.max(2_500, pctAdd + flatAdd)` — injecting `+2,500 PKR` even when `markup = {}` (`0` markup requested).

---

## 5. Forensic Audit: `C:\dev\jinnah-travels-mcp`

### 5.1 Architecture, Coordinator Lock Bypass & Pacing
- **Strengths**:
  - Pure Node 22 `fetch` `GET`-only client (`src/site/api.ts:21`) — zero Chrome/Playwright overhead.
  - Strong rate-limit hygiene (`src/site/pacing.ts:13-29, 323-510`; `src/site/api.ts:478-499`): `concurrency = 1` (`runWithJinnahApiLock`), `4_000..8_000 ms` jitter, `60m` persistent `cooldown.json` on `429`/`403`/`5xx`/`520-530`/challenge, **plus a protective `15m` cooldown whenever `ratelimit-remaining <= 10`**, backed by a `180s` LRU cache (`max 256`, `src/site/api.ts:22-23, 269-341`).
  - Correctly serializes `4` complimentary Ziyarat gifts into `giftedInclusions[]` and `includesZiyarat: true` (`src/formatters/alramlah-studio.ts:424-436, 582-595`), `arrivesNextDay`, `orSimilar`, `portalMeta.priceBasis: "public_retail"`, and asymmetric OB/IB baggage (`23 kg` vs `2 × 23 kg (46 kg)` in `src/domain/aliases.ts:292-314`).
- **Operational & Security Bugs**:
  - **[P1 — `MCP-13`] Coordinator Lock Bypass (`src/index.ts:21-23`)**: Unlike `upsky-mcp` and `tfctours-mcp`, `jinnah-travels-mcp` does **NOT** reject `coord.role === "none"`. If port `8791` is occupied by a foreign process, it silently falls back to an unlocked `localCore` instance, bypassing cross-process concurrency serialization!
  - Missing `SIGINT`/`SIGTERM` cleanup of `~/.jinnah-travels-mcp/token`, missing MCP tool `annotations` (`readOnlyHint`, `idempotentHint`), and missing `try/catch` wrapper in `toJsonContent`.

### 5.2 Line-by-Line Endpoint & Parsing Audit vs Pass-2 Live Jinnah + FUP Truth (`web/docs/vendors/jinnah/**`)

1. **[P0 — `MCP-08`] `/api/v1/groups` `DISTINCT ON (group_title)` Hides `100/205` Groups (`57.36%` of Seats!)**:
   - **Code**: `src/core.ts:994-995` (`packagesSearch`) defaults to `source: "groups"`. `src/core.ts:1464, 1553` (`exportAlramlah`) queries `/api/v1/groups` in BOTH default `groups_snapshot` AND `full_filtered` modes! Only `syncMode: "packages_page"` reads `/api/v1/packages`.
   - **Live Truth**: Live PostgreSQL query on Jinnah's `/api/v1/groups` uses `DISTINCT ON (group_title)` which silently collapses duplicate-titled flight groups — hiding **`100` of `205` groups**, **`1,645` packages**, **`4,377` available seats (`57.36%`)**, and the cheapest `PKR 225,099` packages!
   - **Fix**: Switch `packagesSearch` and `full_filtered` defaults to `/api/v1/packages` (and reserve `/groups` purely for Phase 1 fast seat-snapshot patching paired with full `/packages` drip sweeps).

2. **[P0 — `MCP-09`] `/api/v1/groups` `page > totalPages` Clamping Infinite-Loop Trap**:
   - **Code**: Inside `fetchGroupsPaginated()` (`src/core.ts:517-538`), internal loops safely cap at `Math.min(pagination.totalPages, startPage + maxPages - 1)`. However, when an external caller passes `page > totalPages`, Jinnah's server silently clamps `response.page` back to `totalPages` and returns non-empty rows. `resolveJinnahPagination()` (`src/site/schemas.ts:162-206`) returns that clamped `page` without signaling `clamped: true` or returning empty items — causing any caller paginating until `items.length === 0` to loop infinitely!
   - **Fix**: Detect `requestedPage > resolved.totalPages` inside `resolveJinnahPagination()` and return `{ items: [], clamped: true, hasMore: false }`.

3. **[P1] Missing Allowlisted Endpoints/Params & `?group=UG-*` Wasted GET**:
   - `src/site/api.ts:37-72, 195-248` rejects `GET /api/v1/filters`, `?code=...` batch lookups on `/api/v1/packages`, and `?rows=false` on `/api/v1/groups`.
   - `JinnahSinglePackageEnvelopeSchema` (`src/site/schemas.ts:208-212`) strips `alternatives[]` returned by `/api/v1/packages/UP-*`.
   - `packageDetails()` (`src/core.ts:1240-1258`) calls `/groups?group=UG-*` first and only falls back to `/packages?group=UG-*` (`pageSize: 60`, page 1 only) on empty — wasting 1 GET on all `100` hidden groups and truncating groups with `>60` options.

4. **[P1] `Zad Al Bait` `"850 MERTER"` Null Distance, Guessed Meals & Dropped Hotel Geo/Images**:
   - `src/formatters/alramlah-studio.ts:268, 316` trusts API `distanceMeters` blindly (`null` on `Zad Al Bait` because upstream FUP misspelled `"850 MERTER"`), with no regex/alias fallback (`(\d+)\s*m(?:e?r?t(?:er|re)s?)?/i`).
   - `src/formatters/alramlah-studio.ts:438` fabricates `mealIncluded = !isLowCostCarrier(airlineIataCode)` instead of reporting `null` when unknown.
   - `mapJinnahHotelsToCalculatorCatalog()` (`src/formatters/alramlah-studio.ts:304-320`) drops `latitude`, `longitude`, and `images` even though `JinnahHotelSchema` (`src/site/schemas.ts:222-224`) already parses them!

5. **[P2] Untapped Upstream `fullumrahpackage.com` Capabilities & Schema Mismatches**:
   - `jinnah-travels-mcp` hardcodes `tickets: []`, leaving upstream `fullumrahpackage.com/api/tickets` (**`205` live-priced standalone group tickets / `7,623` seats**) and `fullumrahpackage.com/api/hotels` (**`23` folders / `311` real hotel photos**) completely untapped.
   - `src/formatters/alramlah-studio.ts:149` allows `airlineIataCode.max(4)`, whereas `web/lib/validations/vendor-sync.ts:23-32, 102, 165` (`nullableAirlineCodeSchema`) enforces `/^[A-Z0-9]{2,3}$/`.
   - Uses unprefixed `vendorExternalRef` (`"UP-*"`) and `flightGroupKey` (`"UG-*"`), `" & "` hotel option titles (vs UpSky `" (12N) + "` and TFC `" + "`), and `sorted.some(...)` for inclusion aggregation (opposite of TFC's `group.every(...)`).

---

## 6. Targeted Audit: `C:\dev\saer-mcp` & Dormant Blast Radius in `web/`

### 6.1 Shared & Latent Bugs in `saer-mcp`
Although SAER (`saer_mcp`) is currently paused (`isActive = false` / `disabledVendors`), its code remains compiled and callable via `npm run vendor:sync -- run --vendor=saer`:
- **[P1 — `MCP-14`] Hotel Name Length Mismatch (`max(200)` vs `web/` `max(160)`)**: `C:\dev\saer-mcp\src\formatters\alramlah-studio.ts:100, 108, 167, 175, 485, 743, 756` permits 200-char hotel names, while `web/lib/validations/vendor-sync.ts:35, 203` strictly rejects `>160` chars with HTTP `400` — causing an entire 20-package chunk to fail!
- **[P1] Missing Date & Size Guards**: `alramlah-studio.ts:148, 159, 194, 218, 221` lacks ISO date validation, lacks `returnDate >= outboundDate` refine, and lacks `.max(2000)` on `hotelOptions`.
- **[P1] Dropped `google_location_link` & Weaker Sync URL Guard**: `src/site/packages.ts:36, 385` parses `google_location_link` but `alramlah-studio.ts:740-767` omits `googleMapsUrl`. `assertAllowedAlRamlahSyncUrl()` (`line 965-968`) allows arbitrary HTTPS origins if configured via `ALRAMLAH_SYNC_URL`. `saer_package_vs_ticket` (`src/index.ts:204`) bypasses `tracker.runPatient()`.
- **[P1] Infant/CWB Pricing Distortion (`src/domain/pricing.ts:166-216`)**: Leaves infants unpriced (`0`, `"TBC"`) and charges missing `childWithoutBed` at **100% full adult rate** (`line 192`)!

### 6.2 Dormant SAER Blast Radius in `web/` (Does Pausing SAER Break Switches or Leave Stale Rows?)
1. **Clean Runner Skip (`web/lib/vendor-sync-runner/orchestrator.ts:2564-2609`)**:
   - Setting `suppliers.isActive = false` (returned by `GET /api/admin/vendor-sync/config`) OR adding `"saer"` to `~/.alramlah-vendor-sync/config.json` `disabledVendors` cleanly skips SAER with `0` MCP calls and `skippedReason = "vendor_disabled"`. No broken switches.
2. **Stale Published DB Rows Risk (IMPORTANT)**:
   - Because pausing SAER skips `runSingleVendorCycle("saer")`, **no reconciliation payload is sent for SAER**.
   - **Published rows (`group_packages`, `group_departures`, `group_tickets`)**: There is **NO** Trigger.dev daily expiry cron closing `group_departures` or `group_tickets` in `web/trigger/schedules.task.ts`; public storefront queries filter `departureDate >= todayPKT` at read time, while DB `status` stays `"open"` in `/admin/studio` until manually closed or re-synced. Any future-dated SAER departures published *before* pausing remain bookable on the storefront with **frozen seats and frozen prices** unless an admin explicitly disables them (`isActive = false` / `status = "closed"` in `/admin/studio`)!
   - **Staged/Dismissed/Orphaned rows (`vendor_sync_items`)**: `web/trigger/schedules.task.ts:1649-1669` runs `lt(lastSyncedAt, 14d) AND (status IN ('staged', 'dismissed') OR (itemKind IN ('umrah_package', 'group_ticket') AND publishedPackageId IS NULL AND publishedTicketId IS NULL))` — notice the **`OR`**, meaning `staged`/`dismissed` rows older than 14 days are pruned **even if `publishedPackageId` is non-null**, while `published` (and `removed_upstream` with a non-null `publishedPackageId`/`publishedTicketId`) rows are never auto-pruned by the 14-day cleanup.
   - **Status CLI & State Files**: `state.json` retains `state.saerQueue` and `~/.alramlah-vendor-sync/saer-deep-cache.json` persists on disk (harmless, ~few hundred KB, still displayed in `npm run vendor:sync -- status` at `orchestrator.ts:788`).

---

## 7. Cross-MCP Contract Drift Matrix (`export_alramlah` / `push_alramlah` vs `web/`)

### 7.1 Side-by-Side Payload Schema Comparison vs `web/lib/validations/vendor-sync.ts`

| Contract Field / Behavior | Canonical `web/lib/validations/vendor-sync.ts` | `upsky-mcp` (`alramlah-studio.ts:168-370, 1465-1488`) | `tfctours-mcp` (`alramlah-studio.ts:107-486, 1400-1423`) | `jinnah-travels-mcp` (`alramlah-studio.ts:149, 304-595`) | `saer-mcp` (`alramlah-studio.ts:100-968`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`vendor` enum** | `"upsky" \| "saer" \| "tfctours" \| "jinnah"` (`L247`) | `"upsky"` | `"tfctours"` | `"jinnah"` | `"saer"` |
| **`hotel.name` max length** | `max(160)` (`L35, L203`) | `max(160)` | `max(160)` | `max(160)` | **`max(200)` — DRIFT (400 error!)** |
| **`airlineIataCode` max length** | `2–3` chars via `nullableAirlineCodeSchema` (`L23-32, L102, L165`) | `max(3)` | `max(3)` | **`max(4)` — DRIFT** | `max(3)` |
| **`hotel.orSimilar`** | Optional boolean (`L40, L209`) | Supported | **Omitted** | Supported | Supported |
| **`hotel.googleMapsUrl` / `lat` / `lng`** | Optional (`L41-43, L210-212`) | **Omitted** | **Omitted** (even though `packages.ts:69` parses `mapUrl`!) | **Dropped in export** (even though `schemas.ts:222` parses it!) | **Omitted** (drops `google_location_link`) |
| **`arrivesNextDay`** | Optional boolean (`L69, L83`) | **Omitted** | **Omitted** | Supported | **Omitted** |
| **`giftedInclusions`** | Optional `string[]` (`L111`) | **Omitted** | **Omitted** | Supported (`4` Ziyarat gifts) | **Omitted** |
| **`portalMeta.priceBasis`** | Optional (`L255`) | **Omitted in local schema** | **Omitted** | `"public_retail"` | Optional |
| **`portalMeta.commissionAppliedPkr`** | Optional (`L253-254`) | `upskyCommissionAppliedPkr` | **Omitted** | `commissionAppliedPkr` | **Omitted** |
| **`reconciliation` block** | Optional (`L263-271`) | **Omitted in local schema** | **Omitted** | Supported | **Omitted** |
| **`vendorExternalRef` / `flightGroupKey` format** | `min(1).max(160)` (`L89-90`) | `upsky:*` prefixed | `tfc:*` prefixed | **Unprefixed `UP-*` / `UG-*`** | `saer:flight:*` prefixed |
| **Matrix Inclusions Aggregation** | Server trusts incoming booleans | Per-option / hardcoded visa | **`group.every(...)` (strict)** | **`sorted.some(...)` (permissive)** | Per-option |
| **Hotel Option Title Joiner** | Sanitized display title | `" (12N) + "` | `" + "` | `" & "` | `" + "` |
| **`pushAlRamlahVendorSync()` Error & Return Shape** | HTTP `200 { success, summary }` | **Throws on `!res.ok`**; `{ packagesPushed, ticketsPushed }` | Returns `{ ok: false }`; `{ packagesSent, ticketsSent }` | Returns `{ ok: false }`; `{ packagesSent, ticketsSent }` | Returns `{ ok: false }`; `{ packageCount, totalHotelOptionsCount, ticketCount }` |

> [!WARNING]
> **Runner-Side Compaction Loss (`web/lib/domain/vendor-sync-compact.ts:8-14, 154-160`)**: Even after fixing `upsky-mcp`, `tfctours-mcp`, and `jinnah-travels-mcp` to emit `orSimilar`, `googleMapsUrl`, `latitude`, and `longitude`, `CompactHotelTuple` in `web/` is currently a 5-element tuple `[name, stars, distanceMeters, isShuttle, road]` that strips all four fields from secondary matrix options `#2..#512`! Extend `CompactHotelTuple` (backwards-compatibly) alongside the MCP fixes.

### 7.2 Four-Way Infant Markup Formula Divergence

| Codebase | Exact Location | Formula for `fixed_pkr` (`markupValue = V`) | Formula for `percent` (`markupValue = P%`) | Behavior when `markup = 0` | Behavior when `netInfant = null/0` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`web/` (Canonical)** | `web/lib/domain/vendor-sync.ts:510-530` | `net + Math.max(2500, Math.round(V * 0.25))` | `net + Math.max(2500, Math.round(net * P / 100))` | Adds `+2,500` floor | Returns `0` (`"On Request"`) |
| **`tfctours-mcp`** | `C:\dev\tfctours-mcp\src\domain\pricing.ts:4, 114-135` | `net + Math.max(2500, flatAdd)` | `net + Math.max(2500, pctAdd)` | **Adds `+2,500` even for `{}`!** | `null` |
| **`jinnah-travels-mcp`** | `C:\dev\jinnah-travels-mcp\src\domain\pricing.ts:46, 187-220` | `net + (infantMarkupPkr ?? 2500)` (ignores `markupPkr`!) | Ignores `markupPercent` | Adds `+2,500` | `null` |
| **`saer-mcp`** | `C:\dev\saer-mcp\src\domain\pricing.ts:166-216` | Unpriced (`0`, `"TBC"`) | Unpriced (`0`, `"TBC"`) | `0` (`"TBC"`) | `0` (`"TBC"`) |
| **`upsky-mcp`** | `C:\dev\upsky-mcp\src\formatters\alramlah-studio.ts:1119-1120` | Hardcoded `infant: null` | Hardcoded `infant: null` | `null` | `null` |

---

## 8. Prioritized Remediation Blueprint

### Phase A — Immediate P0 Data-Integrity Fixes (Before Resuming Automated Drip Sync)
1. **`upsky-mcp`**:
   - Fix `includesTransport` default on `package2` cards (`src/formatters/alramlah-studio.ts:1037-1040`).
   - Add `outboundDate >= todayPKT` guard in `src/site/tickets.ts:481-501, 1024-1048` (and filter `payload.tickets` in `web/lib/vendor-sync-runner/mcp-transport.ts:296-308`).
   - Spot-check `confirm-package-old.php` once per sync cycle (or expose verified `infantBaseNetPkr = 72000`) to end `infant: null` on all UpSky packages.
   - Add `upstream_source` column to `web/db/schema/packages.ts` and gate `updateSupplierMarkupAndRecalculateAction` (`web/app/actions/vendor-sync.ts:868-945`) to skip `upstreamSource === "non_commission"`.
2. **`tfctours-mcp`**:
   - Fix `includesVisa` & `includesTransport` for `ecrm` (`305`) and `upsky` (`262`) (`src/site/packages.ts:368-369`, `src/formatters/alramlah-studio.ts:729, 802-803, 878-880`).
   - Fix `parseMealBoolean()` to accept `"Meal Included"` (`alramlah-studio.ts:512-518`).
   - Fall back to `h.name` for distance parsing on `ecrm` hotels (`packages.ts:247`, `alramlah-studio.ts:1008`).
   - Fix `getMargin()` to accept both `"percentage"` and `"percent"` (`tickets.ts:208, 730`), remove `>= 1200m` auto-shuttle heuristic (`pricing.ts:275-279`), and filter `arv_date < dept_date` inside `searchGroupTickets()`.
3. **`jinnah-travels-mcp`**:
   - Switch `packagesSearch` & `full_filtered` default from `/api/v1/groups` to `/api/v1/packages` (`src/core.ts:994-995, 1464, 1553`) to restore the hidden `57.36%` (`4,377` seats).
   - Detect `page > totalPages` clamping in `resolveJinnahPagination()` (`src/site/schemas.ts:162-206`).
   - Enforce `coord.role === "none"` rejection in `src/index.ts:21-23` + add `SIGINT`/`SIGTERM` token cleanup.

### Phase B — P1/P2 Contract Unification & Enrichment
1. **Unify Shared Schema & Infant Formula**: Align all 4 MCPs (and future `rahimia-mcp`) to `web/lib/validations/vendor-sync.ts` (`hotel.name.max(160)`, `airlineIataCode.max(3)`, `googleMapsUrl`/`latitude`/`longitude`/`orSimilar`/`arrivesNextDay`/`giftedInclusions`, standardized `exportAlramlah` RPC name, unified `max(2500, round(v*0.25))` infant markup).
2. **UpSky Cleanup**: Remove dead `bahrain_one_way` from `UPSKY_TICKET_ROTATION_CATEGORIES` (`web/lib/vendor-sync-runner/types.ts:24` & `upsky-mcp/src/core.ts:162`), add multi-segment split-stay parsing (`packages.ts:252-279`), and add `UPV813` flight-number airline fallback (`packages.ts:305-307`).
3. **Jinnah Enrichment**: Allowlist `/api/v1/filters`, `?code=`, `?rows=false`; parse `"850 MERTER"` fallback; preserve `latitude`/`longitude`/`images` on exported hotels; evaluate `fullumrahpackage.com/api/tickets` (`205` tickets) & `/api/hotels` (`311` photos).
4. **Governance & SAER Hygiene**: Extend `web/scripts/verify-cdd.mjs` Gate 3 to verify all vendor MCP entries across all 4 harness configs, and explicitly close any future-dated SAER departures in `/admin/studio` while SAER remains paused.
