# Phase 2.10 — Group D2: SAER.PK (`agent.saer.pk` / `api.saer.pk` / `saer.pk`)

> **Forensic Source**: [`web/docs/vendors/saer/`](../vendors/saer/README.md) (`01`, `03`, `06`, `08`, `09`, `10` — `295` serialized live requests + `239/404` deep flight expansions totaling `48,065` rows + `689`/`691` group tickets + `40` standalone hotel tariffs + `207` Land-Only packages + offline React/SvelteKit decompilation) + live MCP codebase [`C:\dev\saer-mcp`](file:///C:/dev/saer-mcp/src/site/client.ts) (port `:8789`, **already Pure-HTTP v2.1** except one legacy Chrome `export.ts` module).  
> **Portal Number**: **#12 of 13** · **Role**: **Hybrid — `100%` Multi-Portal Reseller on Flights/Group Tickets (`0` native flights) + `100%` DIRECT Crown-Jewel on 40-Hotel KSA SAR Tariffs & 207 Structured Land-Only Umrah Packages**  
> **Provisional Verdict**: **STRONG `KEEP — RE-SCOPED`** — Stop burning SAER's silent `180–200 req/hr` quota expanding `337` resold flights we already pull directly from Travel Network, SkyPass, UpSky, and Al-Saboor. Instead, run SAER in **Ultra-Low-Volume Mode (`3–5` Pure-HTTP calls/cycle)** as: (1) our **`40`-Hotel KSA SAR Rate Engine (`75.50 PKR/SAR`)** feeding **`D-10`**, (2) our **ONLY Structured `207`-Package Land-Only Umrah Supplier** across all 13 portals, (3) a **Gap-Filler** for the `2` remaining unsolved upstream portals (`#3` `69` tix / `67` board + `#7` `14` Gulf OW), and (4) **`E-111` Hot Failover** if a direct portal goes down. Delete legacy `chrome.ts`/`export.ts` from `saer-mcp` (`D-06` + `D-12`).

---

## 1. Ten-Point Forensic Scorecard

| # | Dimension | Verified Ground Truth |
| :-: | :--- | :--- |
| **1** | **Company & Dual Architecture** | **Saer Karo Travel and Tours (SMC-Private) Limited** (`agent.saer.pk` React 19 + Vite SPA on LiteSpeed; `saer.pk` SvelteKit B2C behind Caddy; `api.saer.pk` FastAPI/Uvicorn + MongoDB behind Caddy; `branch.saer.pk` internal). `100%` prepaid agency wallet (`credit_limit: 0`, `agency_type: "full"`). |
| **2** | **True Supply-Chain Role (Proven 100%)** | **Split-Personality Hybrid**: **(A) Flights & Group Tickets = `0%` Direct / `100%` Consolidator** (`404/404` Umrah board flights & `689/689` group tickets carry `portal_<24hex>_<upstreamId>` across `7` upstream feeds — and **we solved `5 / 7` portals = `88.0%` of tickets & `83.4%` of board flights**!). **(B) KSA Land & Hotels = `100%` Direct Proprietary Engine** (`40` contracted Makkah/Madinah hotels priced in exact integer `SAR` + `207` structured Land-Only packages — **unique across all 13 portals**). |
| **3** | **Data Verticals** | **40 Contracted Haramain Hotels (`19` MAK + `21` MED, exact integer `SAR` × `75.50`)** · **207 Structured Land-Only Umrah Packages** · **404 Umrah Board Flights (`71,850` generated hotel-combo rows; `337` resold + `67` from unsolved `#3`)** · **689/691 Group Tickets (`411` RT + `278` OW; `606` resold + `83` from unsolved `#3`/`#7`)** · **0 Live GDS Flights** (`17` `agency.flight_*` JWT permissions disabled on our account). |
| **4** | **Pricing & Commission Math** | **`NEW AGENCIES DISCOUNT` = `PKR 16,000`** (`discount_group_id`) is **ALREADY PRE-SUBTRACTED server-side** in authenticated API responses (`commissionDeductionPkr = 0`, `priceBasis = "b2b_net"` — **NEVER subtract `16k` twice!** Applies to Adult/Child/CWB; `0` on Infant; `0` on Group Tickets). Exact `0.00 PKR` closed-form formulas proven below (§3). |
| **5** | **Auth, API & Quota Profile** | **Zero-2FA Stateless HS256 Bearer JWT** (`POST /api/agencies/unified-login`, `8h` TTL, Bearer-to-Bearer `POST /api/auth/refresh` every `12m`). **DEADLY HIDDEN QUOTA**: silent **`~180–200 req/hr`** application-level cap on `api.saer.pk` (`HTTP 429` + **`retry-after: 2103s` = `35m` lockout** with **zero** `X-RateLimit-*` warning headers on `200 OK`!) + **top-of-hour `:00` Uvicorn restart (`HTTP 502`)** + behavioral telemetry (`POST /api/agency-activity/events`). |
| **6** | **Fulfillment & Seat-Hold Risk** | **CRITICAL OPERATIONAL GATE (`SAER-EC-04`)**: Unlike direct wholesalers, **SAER does NOT hold Umrah seats or hotels when an order is created** — agency MUST manually confirm hotel availability on SAER WhatsApp first, fund the `100%` prepaid wallet, then click `send-to-desk`! |
| **7** | **Current MCP Status (`:8789`)** | [`C:\dev\saer-mcp`](file:///C:/dev/saer-mcp/src/site/client.ts) is **ALREADY upgraded to Pure-HTTP v2.1** (`client.ts`, `auth.ts`, `pacing.ts`, hardcoded read-only allowlists, reload-window `:59–:03` guard, `HotelStayTariffEntry`, `QuarantinedSaerItem`). **Two remaining V2 cleanups**: (a) map the other `4` solved `portal_<24hex>` hashes in `aliases.ts` (only `travelnetwork` is mapped today!), and (b) delete legacy Chrome/Playwright `chrome.ts` + `export.ts` (`saer_package_export`). |
| **8** | **Unique Features to Adopt** | (1) **Closed-Form Dynamic Land + Flight Packaging Engine** (`LandBase + HotelSAR × ROE ÷ Pax + Ticket`) for our Admin Custom Umrah Quote Builder (`D-10`!), (2) **Instant Land-Only Umrah Catalog** (`207` hotel-pair combos without flight lock-in), (3) **Server-Side Itemized Quote Breakdown (`POST /umrah-orders/quote`)** as a live price-verification check before quoting/booking, (4) **24-Hour Board Summary + Lazy Expand** architectural pattern. |
| **9** | **Data Traps & Edge Cases** | `20` empirically verified anomalies (`SAER-EC-01`..`SAER-EC-20`, §5): silent `180–200/hr` `429`, `:00` `502`, ignored `offset=`, universal `return_trip: null`, false `"1-Stop"` on `432` direct RTs, `"SAUDI ARABIAN AIRLINES"` `22`-char `airline_code` on `47` flights, `37` internal cross-portal dupes (`77` cards), `9,321` missing-`sharing` rows on `3` MAK hotels, `95.9%` fractional PKR `triple` prices, `distance_meters = 0` (`SAWAD & AFKAR`, `WAQAR ROTANA`), `0/40` hotel photos/GPS, `v=YOUR_LINK` placeholder, inverted `-11d` `3797` + expired `3769`, `"10 IKG"` typo, `status: "Inactive"` with `is_active: true` banks. |
| **10** | **Sync vs On-Demand Verdict** | **SCHEDULED ULTRA-LIGHT SYNC (`3–5` HTTP calls/cycle)**: `POST /hotel-stays` (`40` SAR hotels → `D-10`) + `POST /search` (`207` **Land-Only** packages) + `GET /flights/agency` filtered strictly to unsolved portals `#3` & `#7` (`83` tickets). **STOP bulk `?flight=` board expansion of `337` resold flights!** Keep `saer_packages_search`, `saer_land_packages_search`, and `saer_package_verify_price` live on-demand in `saer-mcp` + `E-111` failover. |

---

## 2. The 7-Portal Forensic Breakdown — `88.0%` Solved Directly!

Every single flight (`404/404`) and group ticket (`689/689`) on SAER carries the prefix `portal_<24hex>_<upstreamId>`. Across Phases 2.1–2.9, we **mathematically proved the exact identity of `5` of SAER's `7` upstream feeds**:

| # | SAER Portal Hash (`portal_<24hex>`) | Group Tickets | Umrah Board Flights | Proven Upstream Direct Vendor | Status in `saer-mcp` `aliases.ts` Today | V2 Direct-First Action |
| :-: | :--- | ---: | ---: | :--- | :--- | :--- |
| **#1** | `portal_6a64a79de34569f29b78f454` | `254` (36.9%) | `141` (34.9%) | **Travel Network (`travelnetwork.pk`)** — Phase 2.1 (`:8795`) | Mapped (`"travelnetwork"`) | **PULL DIRECT from TN** (saves SAER markup + keeps `-30k` pkg / `-3k` Umrah / `-2k` OW comm!) |
| **#2** | `portal_6a47f3cfcb7e30814815e0c8` | `210` (30.5%) | `84` (20.8%) | **SkyPass (`skypass.pk`)** — Phase 2.8 (`:8794`) | **UNMAPPED** (raw hash!) | **PULL DIRECT from SkyPass** (`236` direct tix across 10 airlines; map hash → `"skypass"`!) |
| **#4** | `portal_6a47f347cb7e30814815e0c6` | `65` (9.4%) | `65` (16.1%) | **UpSky (`upsky.pk`)** — Phase 2.3 (`:8788`) | **UNMAPPED** (raw hash!) | **PULL DIRECT from UpSky** (keeps `-22k` comm on `comtype=1`; map hash → `"upsky"`!) |
| **#5** | `portal_6a47f395cb7e30814815e0c7` | `44` (6.4%) | `47` (11.6%) | **Al-Saboor (`alsaboorportal.com`)** — Phase 2.4 (`:8797`) | **UNMAPPED** (raw hash!) | **PULL DIRECT from Al-Saboor** (plus zero-2FA Sabre GDS+NDC; map hash → `"alsaboor"`!) |
| **#6** | `portal_6a5f3dd5649a787125d1f92c` | `33` (4.8%) | `0` (0.0%) | **Al-Haider (`alhaidertravel.pk`)** — Phase 2.9 (`:8796`) | **UNMAPPED** (raw hash!) | **PULL DIRECT from Al-Haider** (if kept in 2.12; map hash → `"alhaider"`!) |
| | **SOLVED SUBTOTAL (`5 / 7` Portals)** | **`606 / 689` (`88.0%`)** | **`337 / 404` (`83.4%`)** | **All 5 are Direct B2B Portals we already have accounts on!** | Only `1/5` mapped! | **Eliminates `>83%` of SAER's `?flight=` quota burn & double-reseller risk!** |
| **#3** | `portal_6a47f417cb7e30814815e0c9` | `69` (10.0%) | `67` (16.6%) | **Unsolved External Portal #3** (`seats_plus: true` on `63/69`, verbose baggage `"OB 20 / IB 30 IN 02 PCS + 10 KG HAND CARRY"`, 4-digit IDs `1893–2166`, multi-sector `MED/SKT/LYP`) | Unmapped | **KEEP via SAER Gap-Filler** (only `69` tickets / `67` Umrah flights!) |
| **#7** | `portal_6a5f38a5649a787125d1f929` | `14` (2.0%) | `0` (0.0%) | **Unsolved External Portal #7** (Gulf OW connecting `MUX-SHJ-ELQ` Air Arabia/SalamAir, IDs `719–837`, `child/infant > 0`) | Unmapped | **KEEP via SAER Gap-Filler** (`14` tickets in the exact same single `/flights/agency` GET!) |

> **Forensic Clue (`SEC-10`)**: `agent.saer.pk`'s JS bundle hardcodes `https://trade.newchoudhary.com/flight/images/airlines/{EK,FZ,G9,PF,QR}.png` (New Choudhary Travels) and references `nct-out-*` IDs in lineage hints. We do **not** assume either `#3` or `#7` is NCT without direct verification, so both stay cleanly tagged as unsolved `portal_*` feeds filled via SAER.

### Why This Single Discovery Saves Our Entire SAER Sync
- **Before (Current `web/` + `saer-mcp` Behavior)**: `saer-mcp` expands `flight-board?flight=...` across all `404` flights (`337` of which are duplicates of our own direct portals, PLUS `37` internal cross-portal duplicates inside SAER itself!), burning hundreds of requests right up against SAER's silent **`~180–200 req/hr`** `HTTP 429` ban cliff!
- **After (V2 Direct-First Architecture)**:
  - **Every direct flight** comes straight from Travel Network, SkyPass, UpSky, Al-Saboor (and Al-Haider if kept) — **cheaper (no SAER margin/discount lag), instant seat holds, zero manual WhatsApp wait, zero SAER quota burn!**
  - **SAER focuses `95%` of its role on what ONLY SAER owns directly**: its **40-hotel KSA SAR engine** and **207 Land-Only Umrah packages**, plus `1` single `GET /api/flights/agency?limit=1000&landing=0` filtering out solved hashes to capture the `83` gap-filler tickets from `#3` & `#7`!

---

## 3. Crown-Jewel Pricing Engine — Exact `0.00 PKR` Verified Math

SAER's entire Umrah catalog is generated deterministically from **`4` atomic constants** (`0.00 PKR` error across `48,065` audited rows + `2` live `/umrah-orders/quote` responses):

1. **Hotel SAR Tariffs (`POST /api/public-packages/hotel-stays` — `1` call, `21.6 KB`)**:
   - **`40` Contracted KSA Hotels**: **`19` Makkah (`50–375 SAR/night`)** + **`21` Madinah (`125–555 SAR/night`)**.
   - **Exact Integer SAR Rate × `75.50 PKR/SAR` ROE** (`expectedRoePkrPerSar = 75.50`; `saer-mcp` already checks `roeDrifted` automatically!).
   - **Bed Divisors**:
     - `sharing` = `(Room_SAR × Nights × ROE) ÷ 5` *(Note: **`3` Makkah hotels omit `sharing` completely** → `FUNDAQ BILAL`, `AL KISWAH TOWER`, `AKABIR HIJRAH/AREEJ WAFA/MATHER/ELITE` = `9,321 / 48,065` rows -> store `null`, NEVER `0` or `quad`!)*
     - `quad` = `÷ 4` · `triple` = `÷ 3` · `double` = `÷ 2` · `quint`/`single` = **Not offered (`null`)**.
   - **Meal Plan & Ziyarat**: **`100%` Room Only (`mealPlan = "room_only"`)** and **`0` Ziyarats included** (`includesZiyarat = false`, `ziyarats: []`).
   - **Or-Similar Pools**: **`10 / 40` hotels** contain slash lists (`/`), `OR SIMILAR`, or `ANY HOTEL IN MARKAZIA` → MUST tag `property_guarantee = 'or_similar_pool'` in our **`D-10`** rate card so staff & customers never mistake a pool for a guaranteed single property!
2. **Land-Only Umrah Formula (`POST /api/public-packages/search`, `with_flight: false` — `207` Packages)**:
   - **Fixed Land Base (Visa + Shared Bus Transport, net after pre-deducted `16,000` agency discount)**:
     - **Adult / Child-with-Bed / CWB**: **`PKR 69,025`** + `HotelShare_PKR` (`0` HotelShare for CWB → **`CWB = PKR 69,025`** flat!).
     - **Infant (Land-Only Visa)**: **`PKR 42,230`** flat (`0` discount applied to infants).
   - **Why This Is Huge**: **SAER is the ONLY vendor among all 13 portals that gives us an instant, structured, API-backed `207`-package Land-Only Umrah catalog** (for customers who already bought their own Emirates/Saudia/Qatar tickets or Miles tickets and only need Visa + Makkah/Madinah Hotels + Transport)!
3. **With-Flight Umrah Formula (`0.00 PKR` Error Across All Rows)**:
   - **Adult / Child-with-Bed**: `(GroupTicket.adult_selling - 1,000) + 69,025 + HotelShare_PKR` = **`GroupTicket.adult_selling + 68,025 + HotelShare_PKR`** (verified `-1,000 PKR` flight-bundle delta!).
   - **Child Without Bed (CWB)**: **`GroupTicket.adult_selling + 68,025`** *(Note: `flight-board` omits CWB & Infant; `/search` & `/quote` prove this exact formula!)*.
   - **Infant (With-Flight)**: **`PKR 72,230`** (`42,230` Visa + `30,000` default Infant ticket when `infant_fare_pending: false`).
4. **Pre-Deducted `PKR 16,000` Agency Discount Guard (`SAER-EC-03`)**:
   - Our SAER account belongs to `NEW AGENCIES DISCOUNT` (`package_discount: 16,000 PKR` on Adult/Child/CWB, `0` on Infant, `0` on Group Tickets).
   - Authenticated API responses (`flight-board`, `/search`, `/quote`) **ALREADY return post-discount net totals (`base_total === total`)**.
   - **HARD RULE**: `commissionDeductionPkr = 0` (`priceBasis: "b2b_net"`). Never subtract `16,000` twice!

---

## 4. Architecture & Security Audit of `agent.saer.pk` + `C:\dev\saer-mcp`

### 4.1 What Is Already Excellent in `C:\dev\saer-mcp` (`:8789`)
Unlike `upsky-mcp` and `tfctours-mcp` (which still depend on Chrome CDP), **`C:\dev\saer-mcp` was already refactored to Pure-HTTP v2.1**:
- **Hardcoded Read-Only Allowlists (`src/site/client.ts`)**: `GET` and `POST` allowlists strictly permit only read/quote endpoints (`/api/agencies/me`, `/api/discounts/:id`, `/api/public-packages/hotel-stays`, `/api/public-packages/search`, `/api/umrah-orders/quote`, `/api/flights/umrah-seats/summary`, `/api/flights/agency`, `/api/public-packages/flight-board`), making accidental booking/mutation structurally impossible.
- **Enterprise-Grade Pacing (`src/site/pacing.ts`)**: Rolling hourly request caps (`DEFAULT_HOURLY_REQUEST_CAP = 90`, `DEFAULT_FLIGHT_BOARD_HOURLY_CAP = 60`), `:59`..`:03` top-of-hour Uvicorn reload window guard (`isInSaerReloadWindow`), `Retry-After` + `120s` buffer circuit breaker, and pre-JSON Cloudflare challenge detection.
- **Structured Hotel Tariff Extractor (`src/site/packages.ts`)**: `HotelStayTariffEntry` + `HotelStaysTariffSnapshot` with automatic `ROE = 75.5` drift detection and `sharingExcluded` flags already exist!

### 4.2 Two Mandatory V2 Upgrades for `C:\dev\saer-mcp`
1. **Map All 5 Solved Portal Hashes in `src/domain/aliases.ts`** (`SAER_PORTAL_UPSTREAM_SOURCE_ALIASES` currently maps ONLY `travelnetwork` — add `skypass`, `upsky`, `alsaboor`, `alhaider` so downstream dedup & unsolved-portal filtering work with 100% precision!).
2. **Delete Legacy Chrome/Playwright Dead Weight (`src/chrome.ts`, `src/site/export.ts`, `src/site/selectors.ts`, `src/site/session.ts`)**: `export.ts` (`saer_package_export`) is the **sole remaining caller of Chrome/Playwright** in `saer-mcp` — only used to click SAER's own white-label Export button! Since **`D-06`** gives Al Ramlah its own native 3-template Branded Poster & Quotation PDF Studio inside `web/`, removing `export.ts` & Playwright cuts `saer-mcp` down to **~25 MB RAM Pure-HTTP** on our droplet (`D-12`)!

### 4.3 Security Context (`agent.saer.pk`)
- `agent.saer.pk` itself has weak browser-side posture (`localStorage` auto-refreshing JWT, `?token=` URL injection without `replaceState`, missing CSP/HSTS, `ACAO: *` + `ACAC: true`, and `agency-activity/events` behavioral telemetry). Our Pure-HTTP `saer-mcp` **completely bypasses the SPA**, stores the JWT strictly in RAM/encrypted vault (never URLs/logs), sends zero browser telemetry, and uses only our `21` granted JWT permissions (never touching disabled `/api/flight-search/*` GDS routes).

---

## 5. New Platform Invariants Collected (`P-32` – `P-35`)

| ID | Invariant | Why It Matters (Empirical Proof) |
| :--- | :--- | :--- |
| **`P-32`** | **Silent-Quota Rolling Cap + Top-of-Hour Reload Guard (`SG-02`)** | `api.saer.pk` enforces an undocumented `~180–200 req/hr` quota with **zero `X-RateLimit-*` warning headers** (tripping `HTTP 429` + `retry-after: 2103s` even at `2.81 req/min`) and drops `HTTP 502` on `:00` Uvicorn reloads. Steady-state sync MUST stay `<= 25–30 req/hr`, skip `:59–:03`, and honor `Retry-After` with `0` retries. |
| **`P-33`** | **Unheld-Seat Manual WhatsApp Fulfillment Badge (`SG-07`)** | SAER is `100%` prepaid (`credit_limit: 0`) and **does NOT hold seats/hotels on order creation** until manual WhatsApp confirmation + `send-to-desk`. Admin Desk MUST display an explicit `"Unheld — Confirm Hotel on SAER WhatsApp Before Paying"` warning badge and rank SAER as `consolidator` on flight-bundled packages (`priorityRank: 35`) while `direct` on Land-Only & Hotels-Only! |
| **`P-34`** | **SAER Ingestion Hygiene Bundle (`SAER-EC-05..20`)** | (a) Fetch `/flights/agency?limit=1000&landing=0` in **1 single call** (`offset=` is ignored!); (b) parse return legs from `legs[1]`/`ret_raw` (`return_trip` is `100%` `null`) and derive stops from `legs.length` (`432` direct RTs falsely say `"1-Stop"`!); (c) normalize `airline_code: "SAUDI ARABIAN AIRLINES"` → `"SV"` on `47` flights; (d) dedup `37` internal cross-portal dupes before expansion; (e) treat `404` mid-board churn as single-flight skip; (f) coerce `distance_meters <= 0` → `null` (`SAWAD & AFKAR`, `WAQAR ROTANA` — never show `"0m from Haram"`!); (g) strip `youtube.com/results?` & `v=YOUR_LINK`; (h) quarantine `-11d` `3797`, expired `3769`, and `< 2d` departures; (i) normalize `"IKG"` → `"KG"`; (j) `Math.round` fractional PKR (`95.9%` of triples); (k) preserve `null` `sharing` on `3` MAK hotels (`9,321` rows); (l) preserve `MED` 2-leg `Madinah → Makkah` stay order (`12` flights). |
| **`P-35`** | **Dual-Vertical Direct vs Consolidator Role Split** | A single B2B vendor can simultaneously be **`direct`** on one vertical (SAER's `40` contracted SAR hotels & `207` Land-Only packages) and **`consolidator`** on another (SAER's `100%` resold flight seats). V2 `vendor_registry` MUST score `supplyRole` **per vertical (`packages_with_flight`, `packages_land_only`, `group_tickets`, `hotel_rates`, `live_gds`)**, NOT as one flat vendor-wide flag! |

---

## 6. How SAER Plugs Cleanly Into Our V2 Platform

1. **`D-10` Best-Price Multi-Vendor Hotel Rate Engine**:
   - **KPT (`37` SAR hotels)** + **SAER (`40` SAR hotels)** + **TFC (`30` hotels — auditing next in 2.11!)** feed our unified `hotel_rate_cards` table!
   - When the same canonical hotel (e.g., *Al Kiswah Tower* or *Emaar Andalusia*) exists on both KPT and SAER, V2 stores **each vendor's exact SAR rate, ROE (`75.5` vs KPT's ROE), validity dates, meal plan (`RO` vs `BB`), `property_guarantee` (`named` vs `or_similar_pool`), and `sharing_excluded` flag** — and automatically surfaces the **cheapest verified net PKR** to Admin Quote Builder while letting staff compare KPT vs SAER side-by-side!
   - Because SAER has `0/40` photos/GPS/Google Maps, our canonical `hotels` master table supplies verified photos & coordinates once and shares them across every vendor's rate card!
2. **Storefront "Land-Only Umrah" Vertical (`D-08`)**:
   - SAER's `207` Land-Only packages (`POST /api/public-packages/search`, `with_flight: false`) are **100% unique across all 13 vendors** — letting Al Ramlah serve overseas Pakistanis (UK/USA/UAE/Europe) and frequent flyers who already have tickets and want instant Visa + Makkah/Madinah Hotel + Transport packages!
3. **Zero-Waste Gap-Filler & Failover**:
   - `1` calm `GET /api/flights/agency?limit=1000&landing=0` per sync cycle filters out our `5` direct portals (`#1`, `#2`, `#4`, `#5`, `#6`) and ingests only the `83` gap-filler tickets from unsolved `#3` & `#7` — costing **1 HTTP call** instead of `200+`!
   - If any of TN / SkyPass / UpSky / Al-Saboor goes down or enters cooldown, SAER automatically stands by as `E-111` hot failover!
4. **Local Agent Ad-Hoc Tooling (`D-11`)**:
   - Keep `saer-mcp` (`:8789`, zero-Chrome Pure-HTTP) running for fast local queries (`saer_land_packages_search`, `saer_package_verify_price` live `/umrah-orders/quote` check, `saer_packages_search` spot checks).

---

## 7. Quick Commercial Check Before Moving to Phase 2.11 (TFC Tours — The 13th & Final Portal!)

No blockers here — SAER's economics and architecture are 100% mathematically clear:
- **Re-Scoped SAER Role**: **KEEP** as our **40-Hotel SAR Rate Feed + Unique 207 Land-Only Umrah Supplier + 2-Unsolved-Portal Gap-Filler** (`3–5` calm HTTP calls/cycle, zero Chrome, zero `429` risk), while stopping wasteful `?flight=` expansion of the `337` resold flights we pull directly!
- Next up is **Phase 2.11 — TFC Tours (`groups.tfctours.com` + 5-portal ecosystem + `C:\dev\tfctours-mcp` `:8790`)**, the **13th and final portal**! After TFC, Phase 2.12 brings everything together into the **Final 13-Vendor Supply-Chain Map (Archify diagram) & Keep / Upgrade / Build / Drop Roster**!
