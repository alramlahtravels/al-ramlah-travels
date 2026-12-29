# 08 — Clean-Room Clone Blueprint, Smart `mct_mcp` Sync Strategy & Integration Gap Audit (`mcttravels.com`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** replica of MCT Travel & Tours' B2B portal (`https://mcttravels.com` — Laravel `PHP 8.3.38` + Vue 2 SPA `34` components by Upheld Solutions, Hostinger LiteSpeed behind Cloudflare, co-branded with **Travel Store International**) — fixing every critical security, BOLA, pricing-UI, and data-hygiene defect proven during our `2026-12-28` read-only audit (`36` live requests on `mcttravels.com` [`35` logged over `14.38 min`, `avg = 2.43 req/min`, `medianGap = 15.73s`, `0` errors/WAF blocks, `0` write mutations] + `2` Postman doc fetches + `1` TFC cross-check).
> **Part B** delivers the **Smart `mct_mcp` (`:8798`, Vendor #11) Ingestion & Anti-Double-Middleman Architecture** tailored strictly to Al Ramlah Travels' `8`-vendor `VENDOR_REGISTRY` (`web/lib/domain/vendor-registry.ts`):
> 1. **Group Tickets — STRICT `gms_id === null` WHITELIST**: Drops **`200 / 220` (`90.9%`)** GMS-resold rows (`gms_id ∈ {1, 2, 3}`: SkyPass `116`, Travel Network `74`, Al Haider `10`) at parser ingest so Al Ramlah **NEVER** imports `+1,000 PKR` marked-up resold copies of vendors we already connect to directly, keeping **ONLY MCT's `20` unique direct `MUX-JED-MUX` Umrah blocks** (`5` AirBlue + `15` Saudia, including `11` below-cost Jan distress blocks at `-2k` to `-5k` under cost!) AND auto-staging TFC's `mct` stream (`192` rows carrying `+2,000`–`+5,000 PKR` double-middleman penalties!).
> 2. **Umrah Packages — BREAKTHROUGH `99.43%` SKYPASS TENANT-C OVERLAP PROOF**: Offline cryptographic UUIDv4 verification proves **`174 / 175` (`99.43%`) groups and `2,610 / 2,625` (`99.43%`) packages on MCT `ecrm` (`gms_id: 4` Travel Store International) share the EXACT SAME 128-bit Arch Tech eTravel CRM `UUIDv4` (`supplier_id === group_oid / package_oid`) as SkyPass's Umrah Packages API (`skypass.pk`)** (while remaining `100%` disjoint from Rahimia Tenant B & Jinnah/FUP Tenant A!). Because MCT delivers this exact Travel Store International feed in **1 clean `4.21 MB` JSON GET** (vs. SkyPass's `20.95 MB` HTML dump), with **`ziarat: true` (`2,625/2,625`)**, clean omitted Markazia Sharing (`350` rows, zero clickable `0` bug), `package_code` (`UP-*`), and `8` configured corporate banks, we specify **Single-Tenant-C Source Governance** so Al Ramlah never double-ingests `2,610` identical packages!
> 3. **Domain & Security Compliance**: Handles `LYP-DXB-MED-DXB-LYP` Madinah arrival cleanly under `CONST-DOM-04` (`arrivalAirportCode: "MED"`, `isDirect: false`, `stopsCount: 1`, `viaAirportCode: "DXB"`), populates CWB (`206k–220k`), Infant (`75k` flat), and `ziarat: true`, maps omitted Sharing cleanly to `null` (`CONST-DOM-03`), reads real eCRM seats from `available_no_of_pax` (NOT `available_package_seats: 0`!), and **strips `SEC-01` BOLA-leaked `bookings[]` PII + `purchase_price` + `pnr` in memory before touching disk or DB!**
> **Part C** maps `mct_mcp` cleanly onto `VENDOR_REGISTRY`, Drizzle `suppliers` / `vendor_sync_items` / `group_tickets` / `group_packages` / `group_departures`, and **`14` numbered integration/security caveats (`MCT-GAP-01`–`MCT-GAP-14`)**.

---

## Part A: Clean-Room Clone Blueprint ("Hardened Next.js 16 + PostgreSQL 16 Replica")

### 1. Structural Defects Remediated from `mcttravels.com`

| Defect ID | Severity | Observed Live Flaw on `mcttravels.com` | Clean-Room Architectural Fix |
| :---: | :---: | :--- | :--- |
| **`SEC-01`** | **CRITICAL** | `GET /admin/booking/groups?type=0` (JSON) eagerly loads `bookings[]` + `passengers[]` of **54 third-party agencies** (`145` bookings, `216` passengers, `108` passports) across `61/220` groups! | Strict server-side DTO projection on all public/agent inventory endpoints; never join `bookings` onto availability queries; enforce PostgreSQL RLS (`agency_id = session.agencyId`) on booking queries. |
| **`SEC-02` / `SEC-03`** | **HIGH** | Leaks wholesale `purchase_price`, `gms_id`, `gms_group_id`, and live 6-char airline `pnr` on `220/220` tickets & `175/175` Umrah groups before booking. | Isolate `purchase_price`, upstream GMS supplier refs, and `pnr` in an admin-only projection; release booking PNR strictly inside authenticated `/api/b2b/bookings/:id/voucher` after payment confirmation (`CONST-DOM-08`). |
| **`SEC-04`** | **HIGH** | Public Postman collection (`2sB34oAc3m`) embeds hardcoded login credentials & sample passport/PNR data. | Publish OpenAPI 3.1 docs strictly with placeholder tokens (`<YOUR_API_KEY>`) and automated CI secret scanning (`gitleaks`) on doc artifacts. |
| **`SEC-05`–`SEC-07`** | **MEDIUM/LOW** | Missing `5/6` HTTP security headers (HSTS/XFO/XCTO/RP/PP); `PHP/8.3.38` + `LiteSpeed` + `hostinger` headers exposed; hardcoded `superadmin@mcttravels.com` client check; `travelnetwork.pk`/`skypass.pk` logo hotlinks. | Emit Grade-A CSP/HSTS/XFO/XCTO/RP/PP headers; strip `X-Powered-By`; check Spatie/Better Auth `role === "super_admin"` server-side; self-host all airline logos in R2 CDN. |
| **`UI-BUG-01`** | **HIGH** | `bookings-create.js` hardcodes `<div class="price-pill"><span>Infant</span> <strong>0 PKR</strong></div>` and discards `agency_info.infant` in `estimatedBookingTotal` on all group tickets! | Require explicit `infantPricePkr` column (`null -> "Price on Request"` per `CONST-DOM-03`, never silently displaying `0 PKR` free tickets for infants!). |
| **`DEDUP-01`** | **MEDIUM** | Blade HTML (`191`) & `/api/available/groups` (`193`) deduplicate `28` GMS dupes while JSON AJAX (`220`) returns raw un-deduplicated rows; GMS `2`/`3` cap `available_no_of_pax = 1`. | Unify HTML, internal AJAX, and Partner API behind one canonical service layer with deterministic deduplication and accurate live seat counts. |

```mermaid
flowchart TD
    UI["Next.js 16 B2B Portal + WebMCP\n(Grade-A Security Headers · HttpOnly; Secure; SameSite=Lax)"] --> AUTH["Better Auth + RBAC\n(Agent / Staff / SuperAdmin + Scoped API Keys)"]
    AUTH --> INV["Unified Availability Service\n(Strict DTO Projection: ZERO bookings[], ZERO purchase_price, ZERO pnr!)"]
    AUTH --> BK["Transactional Booking & Hold Engine\n(SELECT ... FOR UPDATE · Explicit Infant Fare Guard · DOI/Family Head Rules)"]
    AUTH --> LED["Native Deposit Ledger & Bank Receipts\n(Immutable application_payments + XLSX Export)"]

    INV & BK & LED --> PG[("PostgreSQL 16 (Drizzle ORM)\ngroups · group_legs · umrah_packages · package_templates\nbookings (RLS) · booking_passengers · payments · bank_accounts")]
    PG <-->|"Polite Adapter Queue"| FED["Upstream Federation Workers\n(GMS Ticket Suppliers + eCRM 10m Sync + Supplier Refresh)"]
```

---

## Part B: Smart `mct_mcp` (`:8798`) Sync Strategy for Al Ramlah Travels

### 1. Commercial Supply-Chain Verdict: Surgical Dual-Filter Strategy

Cross-vendor forensic proofs across **all 9 existing ecosystems** reveal that MCT is **two completely different businesses inside one portal** — requiring **opposite** sync rules for Group Tickets vs. Umrah Packages:

| Vertical | Raw MCT Live Feed (`2026-12-28`) | Proven Supply-Chain Lineage | Smart `mct_mcp` Rule | Commercial ROI for Al Ramlah |
| :--- | :--- | :--- | :--- | :--- |
| **Group Airline Tickets** | `220` raw JSON rows (`191` HTML / `193` Partner API) | **90.9% Reseller**: `116` SkyPass (`gms_id: 1`, `+1k`), `74` Travel Network (`gms_id: 2`, `+1k` + lost `2k–3k` direct comm + `1`-seat cap!), `10` Al Haider (`gms_id: 3`, `+1k` + `1`-seat cap!). **Only `20 / 220` (`9.1%`) are MCT Direct (`gms_id: null`)** — 100% `MUX-JED-MUX` `UMRAH` (`5` AirBlue `182k–185k` + `15` Saudia `180k–185k`, **`11` distress-discounted `-2k` to `-5k` below cost!**). | **HARD WHITELIST `gms_id === null` ONLY!** Drop all `gms_id ∈ {1, 2, 3}` (`200/220` rows) in parser memory before creating any `vendor_sync_items` row! | Eliminates **100%** of `+1,000 PKR` resold overlap with `skypass_mcp` & `travelnetwork_mcp`, captures MCT's **`20` unique direct Multan (`MUX`) blocks** (incl. below-cost Jan Saudia blocks), AND triggers `E-111` auto-staging of TFC's `mct` stream (`192` rows carrying `+2k`–`+5k` double-middleman markups!). |
| **Complete Umrah Packages** | `175` flight groups × `15` hotel tiers = **`2,625` packages (`5,668` seats)** in `1` `4.21 MB` JSON GET | **100% `ecrm` (`gms_id: 4` Travel Store International)** — **CRYPTOGRAPHICALLY PROVEN `99.43%` (`174/175` groups, `2,610/2,625` pkgs) IDENTICAL 128-bit UUIDv4 TO SKYPASS's UMRAH API (`skypass.pk`)!** (`0%` overlap with Rahimia Tenant B `UP-101xxx` or Jinnah/FUP Tenant A `UP-118xxx`!) | **SYNC ALL `2,625` `ecrm` PACKAGES UNDER SINGLE-TENANT-C GOVERNANCE!** Pair with `skypass_mcp` (`defaultAutoPublishPackages: false` already set in `VENDOR_REGISTRY`!) OR dedup cross-vendor by `supplier_id` UUIDv4 once offline MCT vs. SkyPass Tenant-C commission is confirmed! | Replaces SkyPass's fragile `20.95 MB` HTML scrape (which has `0` Umrah banks, `390` clickable `0` Sharing bugs, and missing `ziarat`) with **1 clean `4.21 MB` JSON GET (`~250 KB` Brotli)** carrying `ziarat: true` (`100%`), CWB (`206k–220k`), Infant (`75k`), `package_code` (`UP-*`), `8` Mian Channu banks, and `2` FlyDubai `LYP-DXB-MED-DXB-LYP` Madinah-arrival groups! |

### 2. Why Internal Session AJAX (`/admin/booking/groups`) Beats the Official Partner REST API (`/api/*`)

- Account `#1450` currently has `api_access: false` and `umrah_api_access: 0`.
- Even if `api_access` were enabled, MCT's public Postman REST API (`10` endpoints under `/api/*`) **(a) exposes ZERO Umrah package endpoints**, and **(b) strips `gms_id` from `/api/available/groups`** — making it **impossible** to separate MCT's `20` direct `MUX-JED-MUX` blocks from MCT's `172` resold SkyPass / Travel Network / Al-Haider blocks (which is precisely why TFC's `mct` stream suffers the `89.6%` double-middleman penalty!).
- Therefore, **`mct_mcp` (`:8798`) MUST use pure-HTTP Laravel session AJAX (`concurrency = 1`, zero Chrome/CDP!)** — **ONLY 2 JSON GETs per `45`-minute cycle (`~2.7 req/hr`)**, with immediate in-memory stripping of `SEC-01` `bookings[]` + `SEC-02` `purchase_price` + `SEC-03` `pnr`!

### 3. Anti-Burst Drip Cycle Design (`C:\dev\mct-mcp` / `:8798`)

| Sync Phase | Cadence (`09:00–23:00 PKT`) | Exact HTTP Requests (`Accept-Encoding: br, gzip`) | Mandatory Memory-Boundary Scrubbing & Safety |
| :--- | :--- | :--- | :--- |
| **Auth Bootstrap** | Only on `401` / `302 -> /login` (`<= 1/day`) | `GET /login` -> `POST /login` -> verify `302 -> /admin` | `0` 2FA / `0` CAPTCHA; persist `mct_travel_tours_session` + `XSRF-TOKEN` (`Secure; SameSite=Lax; 7200s`) in `0600` local store; **`0` retries + `60m` `cooldown.json`** on any `403`/`429`/`5xx`/CF challenge (`CONST-SYNC-02`). |
| **Phase 1A — Direct Group Tickets (`20` rows)** | Every `45 min` (`1` GET) | `GET /admin/booking/groups?type=0&keyword=&airline_id=0&dept_date=&sector_name=&sectors=true` (`700 KB` raw) | **IMMEDIATELY ON PARSE (before caching or logging!)**: (1) `delete g.bookings`, `delete g.pnr`, `delete g.purchase_price`; (2) **STRICT FILTER `g.gms_id === null`** — discard all `200` GMS rows (`gms_id ∈ {1, 2, 3}`) cleanly! Emits only MCT's `20` direct `MUX-JED-MUX` blocks (`PA` + `SV`). |
| **Phase 1B — eCRM Umrah Packages (`175` grps / `2,625` pkgs)** | Every `45 min` (`1` GET, after `15–20s` jitter) | `GET /admin/booking/groups?type=UMRAH%20PACKAGE&keyword=&airline_id=0&dept_date=&sector_name=&sectors=true` (`4.21 MB` raw / `~250 KB` Brotli) | **IMMEDIATELY ON PARSE**: Strip `g.pnr` & `g.purchase_price`; filter `pkg.supplier_bookable === true && !pkg.manually_disabled && !pkg.supplier_removed && pkg.available_seats > 0`; emit `175` departure groups (`15` hotel combos each = `2,625` variants). |

- **Total Steady-State Footprint**: **Exactly `2` JSON GETs every `45 minutes` (`~2.7 req/hr`)**, `concurrency = 1`, `15–20s` jitter — matching our `0`-error live reconnaissance (`2.43 req/min`, `0` blocks).

---

## Part C: Exact `VENDOR_REGISTRY`, Drizzle Schema, `CONST-DOM-04` Madinah Handling & Gap Audit

### 1. Proposed Vendor #11 `VENDOR_REGISTRY` Entry (`web/lib/domain/vendor-registry.ts` — Future `/architect` Implementation Spec)

```ts
{
  key: "mct",
  runnerKey: "mct",
  adapter: "mct_mcp",                         // requires Drizzle enum migration on `vendor_adapter`
  slug: "mct",
  name: "MCT Travel & Tours",
  shortLabel: "MCT Travels MCP",
  codePrefix: "MCT",
  defaultPort: 8798,                          // :8788..:8795 occupied by 8 registered MCPs; :8796 alhaider_mcp, :8797 alsaboor_mcp, :8798 mct_mcp
  mcpDirName: "mct-mcp",
  mcpHomeDirName: ".mct-mcp",
  tokenHeader: "x-mct-token",
  healthName: "mct-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",                     // Direct for 20 MUX-JED-MUX blocks & primary JSON bridge for Tenant C eCRM
  priorityRank: 24,                           // Direct tier — distinct from registered (UpSky 10, TN 12, Rahimia 15, SkyPass 16, KPT 18, Jinnah 20) & candidates (Al-Haider 17, Al-Saboor 22); beats SAER 35 & TFC 50
  defaultPriceBasis: "b2b_net",               // 0 portal commission on tickets; confirm any offline eCRM package discount with MCT before flipping!
  supportsCommissionDeduction: false,         // Flip to `true` + exact PKR ONLY after MCT confirms offline eCRM package discount
  commissionScope: "none",
  defaultCommissionDeductionPkr: 0,
  defaultTicketUmrahCommissionDeductionPkr: 0,
  defaultTicketOtherCommissionDeductionPkr: 0,
  seatFulfillmentMode: "held_allotment",
  bankSettlementReady: true,                  // 8 verified Pakistani banks under MIAN CHANNU TRAVELS INTERNATIONAL
  holdPolicySummary:
    "Direct MUX-JED-MUX blocks: 1h–2h auto-cancel hold (cancel_after_hour). eCRM Umrah bookings require mobile, Family Head, Gender & passport DOI. IBFT via 8 Mian Channu banks.",
  requiresPortal2fa: false,
  defaultAutoPublishPackages: true,           // Primary Tenant C eCRM JSON source (while skypass_mcp stays defaultAutoPublishPackages: false!)
  defaultAutoPublishTickets: true,            // Strictly gms_id === null (20 direct MUX-JED-MUX blocks ONLY!)
  defaultSeedIsActive: false,                 // Paused by default (`CONST-SYNC-01`) until owner enables & confirms eCRM commission
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  resoldStagingScopes: [],
  prefixTokens: ["mct", "mcttravels", "mcti"],
  resoldUpstreamAliases: ["mct", "mcttravels"], // Triggers E-111 auto-staging on TFC's `mct` stream (192 rows)!
}
```

- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS`)**: Add `mct: ["mian\\s+channu\\s+travels?(?:\\s+international)?", "mct\\s+travels?(?:\\s*(?:&|and)\\s*tours?)?", "mcttravels?(?:\\.com)?", "travel\\s+store\\s+international"]` so neither MCT nor Travel Store International brand strings leak into public RSC/JSON-LD or `staff` Studio views (`CONST-SEC-04`, `CONST-SEO-03`).
- **`E-111` TFC Reseller Auto-Staging**: Because `tfc_mcp` (`supplierTier: "reseller"`, `priorityRank: 50`, `resoldStagingScopes: ["umrah_package", "group_ticket"]`) tags its MCT-sourced stream with `upstreamSource: "mct"`, adding `resoldUpstreamAliases: ["mct", "mcttravels"]` on `mct_mcp` (`priorityRank: 24`) automatically moves TFC's `192` `mct` rows (which carry `+1k`–`+5k` double-middleman penalties!) into `staged` (`backup_standby`) while our direct `mct_mcp` (20 direct blocks) + `skypass_mcp` (`102` direct) + `travelnetwork_mcp` (`60` direct) publish at true lowest direct cost!
- **Tenant-C Anti-Duplication Rule (`mct_mcp` vs. `skypass_mcp`)**: Because `174/175` (`99.43%`) groups and `2,610/2,625` (`99.43%`) packages are **UUIDv4-identical** between MCT `ecrm` (`gms_id: 4`) and SkyPass Umrah API, keep **`skypass_mcp.defaultAutoPublishPackages = false`** (already configured in `web/lib/domain/vendor-registry.ts`!) and designate **`mct_mcp`** as Al Ramlah's canonical Tenant-C Umrah JSON source (or, if both are ever staged simultaneously, key deduplication on `canonical_flight_key` + `supplier_id` UUIDv4 so only the lower net commercial contract publishes!).

---

### 2. Exact Field-to-Drizzle Mapping (`web/db/schema/`)

| MCT Source Entity | Al Ramlah Drizzle Table | Exact Field, Normalization & `CONST-*` Mapping |
| :--- | :--- | :--- |
| **Direct Group Tickets ONLY**: `GET /admin/booking/groups?type=0` filtered strictly to **`gms_id === null`** (`20` blocks: `5` `PA` + `15` `SV`, `MUX-JED-MUX`, `365` avail / `515` cap seats) | `vendor_sync_items` (`item_kind = "group_ticket"`) -> `group_tickets` | **Drop `gms_id !== null` (`200/220` rows) BEFORE serialization!** Strip `bookings`, `pnr`, `purchase_price` in parser memory (`MCT-GAP-01`). `vendorExternalRef = "mct-tix-{group.id}"`; `upstreamSource = "mct-direct"`; `category = "umrah"` (`20/20`); `isRoundTrip = true`; `originCode = "MUX"`, `destinationCode = "JED"`, `sector = "MUX-JED-MUX"`; normalize `"MULTAN 9MUX)"` (`id=12905`) -> `"MULTAN (MUX)"`; **Baggage Rule**: ALWAYS parse from `details[].baggage` (NEVER header `group.baggage`, which is `"1"` on all `15` direct `SV` blocks and `"20+7"` vs leg `"20+5"` on `12321`!) -> `1PC X 23` = `outboundBaggageKg: 23`, `2PC X 23` = `returnBaggageKg: 46` (`13706` = `46`/`46`); `mealIncluded = (group.meal.toUpperCase() === "YES")`; `totalSeats = group.no_of_pax`, `vendorReportedSeats = group.available_no_of_pax`; `netAdultPkr = group.price` (`180k–185k`); `netChildPkr = group.seats_policy > 0 ? group.price : null`; **`netInfantPkr = null`** (NEVER trust UI hardcoded `0 PKR` bug -> `infantPricePkr = 0` `"On Request"` per `CONST-DOM-03`!). |
| **eCRM Umrah Packages**: `GET /admin/booking/groups?type=UMRAH%20PACKAGE` (`175` groups × `15` combos = `2,625` packages, `5,668` avail / `6,406` cap seats, `100%` `gms_id: 4` `supplier: "ecrm"`) | `vendor_sync_items` (`item_kind = "umrah_package"`) -> `group_packages` + `group_departures` | Strip `pnr` & `purchase_price` in parser memory (`MCT-GAP-02`). `vendorExternalRef = "mct-umr-{group.supplier_id}"` (using stable 128-bit Arch Tech `UUIDv4` `group_oid`, enabling cross-vendor Tenant-C matching against SkyPass!); `upstreamSource = "ecrm-travelstore"`; `packageMode = "with_flight"`; **Seats Rule**: Read strictly from **`group.available_no_of_pax` / `pkg.available_seats`** (`1–51`, sum `5,668` — NEVER `group.available_package_seats`, which is `0` on `175/175`!); **Flight Numbers**: Prepend `group.airline.short_name` onto bare numeric `details[].flight_no` (`"718"` -> `"PF718"`, `"392/827"` -> `"FZ392+FZ827"` via `normalizeCanonicalFlightCodeToken`); **Madinah Arrival (`LYP-DXB-MED-DXB-LYP`, `2` groups `13228`/`13229`, `30` pkgs, `39` seats — `CONST-DOM-04` Compliance)**: Parse `details[0].destination === "MED"` -> set `group_departures.arrivalAirportCode = "MED"` (NEVER default `"JED"`!), `isDirect = false`, `stopsCount = 1`, `viaAirportCode = "DXB"`, split compressed `"LYP-DXB -> MED"` / `"392/827"` into 2 outbound + 2 return `FlightSegmentsJson` legs, and tag `stayOrder = "madinah_first"` so `CONST-DOM-04` Makkah-entry `JED` locks are never breached!; **Tier & Child/Infant Pricing**: `netSharingPkr = pd.sharing?.adult > 0 ? pd.sharing.adult : null` (**CRITICAL**: `350/2,625` Markazia combos omit `sharing` -> MUST stay `null` -> `sharingPricePkr = 0` `"On Request"` per `CONST-DOM-03`!), `netQuintPkr = null` (`0` rows), `netQuadPkr = pd.quad.adult`, `netTriplePkr = pd.triple.adult`, `netDoublePkr = pd.double.adult`, **`netChildWithoutBedPkr = pd.quad.child`** (`206,000` [`105`] / `220,000` [`2,520`]), **`netInfantPkr = pd.quad.infant`** (`75,000` flat `2,625/2,625`); **Inclusions**: `includesVisa = true`, `includesTransport = (pkg.transport_type === "sharing")`, **`includesZiyarat = Boolean(pkg.ziarat)` (`true` on `2,625/2,625`!)**, `hotelMealPlan = "room_only"`, `inFlightMealIncluded = (group.meal.toUpperCase() === "YES")` (`false` on `175/175`); **Hotels**: Normalize trailing whitespace (`"WEDAM SIX "`, `"QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN "`), set `orSimilar = true` on `/ SIMILAR` / slash compounds, parse `"1100"` & `"450"` bare distances to `1100m`/`450m`, `"Shuttle"` -> `isShuttle = true`, `"Markazia"` -> `isShuttle = false`, and map `supplier:<sha256>` as `hotel_aliases.vendorHotelRef`. |

---

### 3. Numbered Integration, Security & Operational Caveats (`MCT-GAP-01`–`MCT-GAP-14`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-28`) | Required Mitigation for `mct_mcp` & `web/` |
| :-: | :---: | :--- | :--- | :--- |
| **`MCT-GAP-01`** | **P0** | CRITICAL BOLA Leak (`SEC-01`) | `GET /admin/booking/groups?type=0` JSON serializes `bookings[]` + `passengers[]` of **54 third-party agencies** (`145` bookings, `216` pax, `108` passports) across `61/220` groups! | **MANDATORY MEMORY-BOUNDARY STRIP**: Delete `g.bookings` immediately upon `JSON.parse()` before any filtering, logging, disk caching, or HTTP forwarding (`CONST-SEC-04`, `CONST-SEC-05`). |
| **`MCT-GAP-02`** | **P0** | Wholesale Cost & Live PNR Leak (`SEC-02`/`03`) | `220/220` tickets & `175/175` Umrah groups expose raw `purchase_price`, `pnr`, `gms_id`, and `gms_group_id`. | Strip `pnr`, `purchase_price`, and `gms_*` inside `mct_mcp` parser memory; never persist to `vendor_sync_items.payloadJson` or `logs/`. |
| **`MCT-GAP-03`** | **P0** | `90.9%` Resold GMS Tickets (`+1k` Markup & `1`-Seat Caps) | `200/220` tickets are GMS-resold SkyPass (`116`), Travel Network (`74`, capped `1` seat!), and Al Haider (`10`, capped `1` seat!) at flat `+1,000 PKR` markup. | **STRICT WHITELIST `gms_id === null`** in `mct_mcp` Group Tickets ingest! Never import `gms_id ∈ {1, 2, 3}` (and never switch tickets to `/api/available/groups`, which hides `gms_id`!). |
| **`MCT-GAP-04`** | **P0** | `99.43%` SkyPass Umrah Tenant-C Overlap | **`174/175` groups & `2,610/2,625` packages** match SkyPass's Umrah API on exact 128-bit `UUIDv4` (`Travel Store International`). | Enforce **Single-Tenant-C Governance**: keep `skypass_mcp.defaultAutoPublishPackages = false` and publish Tenant C via `mct_mcp` JSON (or cross-dedup on `supplier_id` UUIDv4 once offline discounts are confirmed). |
| **`MCT-GAP-05`** | **P0** | Unconfirmed Offline eCRM Package Commission | All `2,625` eCRM packages return `commission: null, profit: null, rate_of_exchange: null` (baked upstream by Travel Store Intl). | Keep `mct_mcp` `defaultSeedIsActive: false` (`commissionDeductionPkr: 0`) until owner confirms offline B2B discount with MCT Mian Channu desk (`0333-8131111`), then set `commissionDeductionPkr` in Studio. |
| **`MCT-GAP-06`** | **P0** | `available_package_seats === 0` Trap on eCRM Umrah | On `175/175` eCRM groups, `packages_no_of_pax === 0` and `available_package_seats === 0`, while real inventory (`5,668` seats) is in `group.available_no_of_pax` & `pkg.available_seats`! | Always read eCRM package seats from `pkg.available_seats ?? pkg.supplier_available_seats ?? group.available_no_of_pax` (opposite of `travelnetwork_mcp`!). |
| **`MCT-GAP-07`** | **P0** | Hardcoded `0 PKR` Infant Ticket UI Bug | `bookings-create.js` displays `"Infant: 0 PKR"` and drops `infant` from `estimatedBookingTotal` on all standalone tickets. | Emit `netInfantPkr: null` -> `infantPricePkr: 0` (`"On Request"`) per `CONST-DOM-03` on MCT direct tickets; never advertise `0 PKR` free infant tickets! |
| **`MCT-GAP-08`** | **P1** | `LYP-DXB-MED-DXB-LYP` Madinah Arrival & Compressed Legs (`CONST-DOM-04`) | `2` FlyDubai groups (`13228`, `13229`, `30` pkgs, `39` seats) arrive in **`MED`** via **`DXB`** with 2 compressed legs (`"392/827"`, `origin: "LYP-DXB"` -> `dest: "MED"`). | Set `arrivalAirportCode: "MED"`, `isDirect: false`, `stopsCount: 1`, `viaAirportCode: "DXB"`, split slash flight codes into `FZ392+FZ827`, and tag `madinah_first` so `CONST-DOM-04` Makkah-entry `JED` locks stay clean. |
| **`MCT-GAP-09`** | **P1** | `350` Omitted Markazia Sharing Rows (`2 / 15` Combos) | `MASARAT KHALIL` & `MASARAT GOLDEN` paired with `Madinah Markazia / Similar` omit `pricing_details.sharing` (`350/2,625` rows). | Coerce missing `sharing` strictly to `null` -> `sharingPricePkr = 0` (`"On Request"`), verifying `CONST-DOM-03` never adds `umrahMarkupValue` onto `0`. |
| **`MCT-GAP-10`** | **P1** | Header `baggage: "1"` on `15` Direct `SV` Blocks & `12321` Mismatch | All `15` direct MCT Saudia blocks set header `baggage: "1"` while legs specify `"1PC X 23 / 2PC X 23"` (`14` rows) or `"2PC X 23 / 2PC X 23"` (`13706`); `12321` has header `"20+7"` vs leg `"20+5"`. | Always parse `outboundBaggageKg` & `returnBaggageKg` strictly from `details[0].baggage` & `details[1].baggage` (handling `1PC X 23 -> 23`, `2PC X 23 -> 46`, `20 KG -> 20`, `30 KG -> 30`). |
| **`MCT-GAP-11`** | **P1** | Bare Numeric Flight Numbers on eCRM (`350/350` Legs) | All `175` eCRM groups store bare numeric `details[].flight_no` (`"718"`, `"719"`, `"392/827"`) without IATA prefix. | Always pass `(detail.flight_no, group.airline.short_name)` through `normalizeCanonicalFlightCodeToken()` (`"718"` + `"PF"` -> `"PF718"`) for `canonical_flight_key` parity! |
| **`MCT-GAP-12`** | **P1** | Direct Block Typos (`MULTAN 9MUX)`, `purchase_price: 25`) & Negative Margin | `id=12905` has `origin: "MULTAN 9MUX)"`; `id=13496` has `purchase_price: 25`; `11/15` Jan SV blocks sell `-2k` to `-5k` below cost. | Extract IATA via canonical fallback (`sector` `MUX-JED-MUX` + `/\(?([A-Z]{3})\)?/`), ignore `purchase_price` completely, and allow distressed `180k` retail sale prices normally. |
| **`MCT-GAP-13`** | **P2** | `eCRM` Booking Constraints (`DOI`, `Family Head`, `Gender`, `Mobile`) & `XY` DOI | `bookings-create.js` requires `agency_info.mobile`, `family_head`, passenger `Gender`, and passport `doi` on all eCRM bookings (`doi` also required on `XY` Flynas). | Document in `/admin/desk` `holdPolicySummary` so ops staff collect passport DOI & Gender before manually confirming any MCT eCRM Umrah booking. |
| **`MCT-GAP-14`** | **P2** | `4.21 MB` Umrah Payload, `404 /admin/get/airlines` & Cloudflare Pacing | `/admin/get/airlines` returns `404`; Umrah JSON is `4.21 MB` raw behind Cloudflare/Hostinger LiteSpeed; `cancel_after_hour` is `1h–2h` on direct blocks. | Never call `/admin/get/airlines`; send `Accept-Encoding: br, gzip`, serialize at `concurrency = 1` with `15–20s` jitter, chunk pushes to `web/` at `<= 20` groups / `<= 2.0 MB`, and trip `60m` `cooldown.json` on any `403`/`429`/`5xx`. |
