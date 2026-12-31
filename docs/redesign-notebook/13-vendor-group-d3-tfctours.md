# Phase 2.11 — Group D3: The Flight Centre / TFC Tours (`groups.tfctours.com` + 5-Portal Ecosystem)

> **Forensic Source**: [`web/docs/vendors/tfctours/`](../vendors/tfctours/README.md) (`01`, `04-api-catalog/flights-iati.md`, `06`, `08`, `09` — Pass-1 + Pass-2 `337` paced read-only requests across `192` unique `groups.tfctours.com/api` endpoints + `14` sibling endpoints + 100% static decompilation of `3.41 MB` Agency SPA & `4.37 MB` Admin SPA) + live MCP codebase [`C:\dev\tfctours-mcp`](file:///C:/dev/tfctours-mcp/src/site/api.ts) (port `:8790`, currently Chrome CDP `playwright-core`).  
> **Portal Number**: **#13 of 13 (Final Vendor Audit!)** · **Role**: **5-Portal Multi-Vendor Meta-Aggregator (`100%` resold packages & group tickets!) + Native Haramain Calculator Catalogs (`Basma Emaar`) + Zero-2FA IATI 8-PCC Live GDS/NDC/LCC**  
> **Provisional Verdict**: **`KEEP — RE-SCOPED & CONVERTED TO PURE-HTTP (ZERO PACKAGE/TICKET SYNC!)`** — Stop syncing TFC's `604` resold Umrah packages (`100%` Rahimia `ecrm` + UpSky with **PKR 7k–10k/pax worse commission** and stripped inclusions!) and stop syncing TFC's `404` resold group tickets (`100%` MCT/UpSky/Al-Haider/Amaar-Shoaib with stacked server + `+1,000 PKR` markups!). Instead, convert `tfctours-mcp` (`:8790`) off Chrome CDP to **Pure-HTTP (`POST /api/auth/login` 7-day Bearer JWT)** and keep TFC strictly for its **TWO genuinely valuable native verticals**: (1) **On-Demand Admin Live GDS/NDC/LCC Search (`D-03`)** via IATI 8 PCCs (`SABRE`, `GALILEO`, `TFC NDC EK`, `PIA TFC`, `Air Blue AVT` — zero 2FA!), and (2) **Once/Twice-Daily `3`-GET Haramain Rate-Card Sync into `D-10`** (`24` Haramain hotels + **`62` KSA Transport & Paid Ziyarat routes** — richest transport/Ziyarat catalog across all 13 portals! + `2` Umrah visa tiers).

---

## 1. Ten-Point Forensic Scorecard

| # | Dimension | Verified Ground Truth |
| :-: | :--- | :--- |
| **1** | **Company & 5-Portal Ecosystem** | **The Flight Centre Travel & Tours** (Gujranwala, IATA, 20+ yrs). Operates **5 portals across 3 decoupled stacks**: (1) `groups.tfctours.com` Agency SPA (`3.41 MB`) + hidden `/admin-portal/` TailAdmin SPA (`4.37 MB`) on Ubuntu Nginx (`72.60.193.91`, Express + MongoDB + Zip Accounts); (2) White-labeled **IATI** Java EE B2B (`agent.tfctours.com`, Multi-City) & AeroBilet B2C (`www.theflightcentre.pk`); (3) Standalone Next.js 16 Vercel B2C site (`www.tfctours.com`, zero API link to `groups.tfctours.com`). |
| **2** | **True Supply-Chain Role (Proven 100%)** | **(A) Fixed Umrah Packages (`604`) = `100%` Resold** (`305` `ecrm` = **Rahimia direct** + `299` `upsky` = **UpSky direct**; **`0` native packages**!). **(B) Unified Group Tickets (`404`) = `100%` Resold** (`287` MCT + `47` UpSky + `40` Al-Haider + `30` Amaar Shoaib; `21` native blocks are `Private` / unsellable!). **(C) Native Assets = TWO True Gems**: **IATI 8-PCC Live GDS/NDC/LCC** (`249` live `LHE→JED` flights across `17` carriers) + **Haramain Calculator Catalogs** (`24` Haramain hotels, **`62` KSA Transport & Paid Ziyarat routes**, `2` Umrah visas via `Basma Emaar`). |
| **3** | **Data Verticals** | **Live IATI GDS/NDC/LCC** (`POST /api/flight-search/search` & `/flight-detail`, Economy/EcoHigh/Business/Promo, `8` PCCs) · **Calculator Rate Cards** (`24` Haramain hotels + `6` non-Haramain skip, `62` transport/Ziyarat routes, `2` Umrah visas; skip `10` tour visas per **`D-08`**) · Resold Packages (`604` — **DO NOT SYNC**) · Resold Group Tickets (`404` — **DO NOT SYNC**). |
| **4** | **Pricing & Commission Math** | **Umrah Packages**: Server-side `supplier-margin` + `package-margin` baked in (`incentive: 0`); Owner-verified `-15,000 PKR` offline commission (**worse by 7k–10k/pax** than direct UpSky `-22k` and Rahimia `-25k`!). **Group Tickets**: Stacked 3-scope server `PricingRule` (`provider+sector+group`) **PLUS** `+PKR 1,000` client `/api/sector/getMargin` (making logged-in B2B pay **+1k MORE** than anonymous `/groups`!), `0` fixed commission! **IATI Live GDS**: `total_fare = base + tax + supplement + service_fee` (`service_fee`: `0–2,000 PKR`; `supplement`: `0–37,000 PKR`; `agency_commission: 0`; toggle `"Remove Agency Commission"` shows raw TFC B2B net). **Calculators**: Al Ramlah's buy cost is **`selling*`** (ignore leaked wholesale `buying*` fields!). |
| **5** | **Auth, API & Quota Profile** | **Zero-2FA Stateless HS256 Bearer JWT (`7-day` / `604,800s` TTL)** in `localStorage.frontend_token` (`POST /api/auth/login` + `Authorization: Bearer <jwt>`). Zero CAPTCHA, zero Turnstile on `groups.tfctours.com/api`. **100% Pure-HTTP capable!** Note: TFC permanently logs errors/requests to `/api/activity-logs` — stay strictly read-only, zero `500 CastError` triggers, `<= 3` calm GETs/day for calculators + on-demand GDS only! |
| **6** | **Fulfillment & Accounting** | Dynamic per-provider time-of-day hold slabs (`booking_hold_duration`) + Zip Accounts double-entry GL (`Agency DR` / `Supplier CR` / `Ticket Income CR`). IATI Multi-City is NOT supported via `groups.tfctours.com` API (`agent.tfctours.com` separate Spring Security portal). |
| **7** | **Current MCP Status (`:8790`)** | [`C:\dev\tfctours-mcp`](file:///C:/dev/tfctours-mcp/src/site/api.ts) is currently **Chrome CDP (`playwright-core`)**, has **14 verified forensic gaps** (567/604 `includesTransport: false`, 305/604 `includesVisa: false`, `"Meal Included"` → `null`, missing `ecrm` distance, `"percentage"` vs `"percent"` bug, `tfc_flights_search` Chrome evaluate fragility). **V2 Upgrade**: Convert completely to **Pure-HTTP Bearer JWT** (delete Chrome/Playwright per `D-12`!), focus strictly on **IATI Live GDS + 3 Calculator Rate-Card GETs** (keeping ad-hoc package/ticket inspection tools read-only for local agent fallback if needed, with all P0/P1 guards fixed!). |
| **8** | **Unique Features to Adopt** | (1) **Paid Ziyarat & Detour Routes inside Transport Rate Cards** (`Makkah Ziyarat`, `Jurana`, `Madinah Ziyarat`, `Via Badar Extra`, `Taif Visit` — fits `D-10` Law #8 `service_kind` natively!), (2) **Per-Provider Time-of-Day Booking Hold Slabs** (`expiresAt` countdown rules in Admin Bookings!), (3) **Client-Side Tesseract.js Passport MRZ OCR** (optional future Phase 4+ enhancement for Admin Booking Desk passport entry!), (4) **"Remove Agency Commission" Net-View Toggle** for `super_admin` inside Admin Live GDS Desk! |
| **9** | **Data Traps & Edge Cases** | `14` verified gaps + `13` OWASP findings on TFC's own server: `GET /api/umrahpackages/:id` **`HTTP 500 CastError`** on 100% of `ecrm_*`/`upsky_*` IDs (logged in `/api/activity-logs`!), unauthenticated `public/groups` omits `upsky: 0` & `-1,000 PKR`, leaked `buying*`/`pnr`/`718` Zip Accounts GL, `450,000` 10× child visa typo, `Kiswah Tower` shuttle at `1000m` vs `Anwar Al Rayan` non-shuttle at `1200m`, `LHE` corrupted `latitude: 5`, `2` UpSky tickets with `arv_date < dept_date`, `20/30` hotels with `rateSlabs: []`, `6` non-Haramain `"Any Hotel"` placeholders, `Kuwait (KWI)` → `OMAN ONE WAY GROUP` portal bug. |
| **10** | **Sync vs On-Demand Verdict** | **DROP FROM PACKAGE & GROUP-TICKET SYNC (`0` calls)!** **KEEP AS PURE-HTTP FOR TWO ROLES ONLY**: (1) **On-Demand Admin Live GDS/NDC/LCC (`D-03`)** — 3rd Zero-2FA GDS pillar (`SABRE`, `GALILEO`, `TFC NDC EK`, `PIA`, `AirBlue`!), and (2) **Daily/Twice-Daily `3`-GET Rate-Card Sync into `D-10`** (`24` Haramain hotels + `62` KSA Transport/Ziyarat routes + `2` Umrah visas — **literally `3` HTTP calls/day!**). |

---

## 2. Brutally Honest Supply-Chain Audit: Why Syncing TFC Packages & Group Tickets Costs Us Money

| Vertical on TFC | TFC Live Rows | True Direct Source (Already Audited!) | Why Direct Beats TFC Every Single Time |
| :--- | :---: | :--- | :--- |
| **`ecrm` Umrah Packages** | `305` | **Rahimia Group (`rahimiagroup.pk`, `:8792`)** — Phase 2.6 | **PKR 10,000+/pax cheaper direct** (`-25k` Rahimia comm vs `-15k` TFC comm + TFC server `supplier-margin`!), **100% complete data** (TFC strips `visa: null`, `transports: []`, `598/610` baggage empty, `610/610` meals empty, and drops hotel distance into names!). |
| **`upsky` Umrah Packages** | `299` | **UpSky (`upsky.pk`, `:8788`)** — Phase 2.3 | **PKR 7,000+/pax cheaper direct** (`-22k` UpSky `comtype=1` comm vs `-15k` TFC comm + TFC server markup!), **real Infant (`72k`) & CWB prices** (TFC zeroes `0/299`!), plus clean direct seat holds. |
| **Native Umrah Packages** | `0` | *(None live)* | Nothing unique to sync. |
| **Unified Group Tickets** | `404` | **MCT (`287`) + UpSky (`47`) + Al-Haider (`40`) + Amaar Shoaib (`30`)** — Phases 2.3, 2.5, 2.8, 2.9 | **100% of all `404` rows** come from direct portals we already audited — PLUS TFC stacks `PricingRule` (`provider+sector+group`) **AND `+1,000 PKR`** client margin on top with `0` automated commission! |
| **Native Group Tickets** | `21` | `internalStatus: "Private"`, `showSeat: false` | Private internal TFC blocks — must NOT be published or synced. |

> **Honest Conclusion**: Syncing TFC Umrah Packages or TFC Group Tickets in V2 adds **0% unique inventory**, **loses PKR 1,000 to PKR 10,000+ per passenger in margin**, degrades data quality (stripped visas/transports/baggage/infants), and wastes sync complexity! **Turn TFC Package & Group-Ticket scheduled sync completely OFF in V2** (leaving TFC strictly for its **2 genuine native assets** below!).

---

## 3. TFC's Two Genuine Crown Jewels Worth Keeping (Pure-HTTP!)

### 3.1 Gem #1: Zero-2FA IATI 8-PCC Live GDS / NDC / LCC Engine (`D-03`)
One single stateless Pure-HTTP `POST https://groups.tfctours.com/api/flight-search/search` (`Authorization: Bearer <jwt>`, **zero Chrome, zero 2FA, zero CAPTCHA!**) returned **`249` live itineraries (`251` fares) across `17` airlines and `8` distinct PCCs** (`PKR 102,080` – `2,325,785`):

| IATI PCC (`provider_key`) | Live Coverage & Unique Edge Inside Our 3-Engine Admin Live GDS Desk | `service_fee` / `supplement` |
| :--- | :--- | :--- |
| **`SABRE TFC`** (`87` flights) & **`GALILEO TFC`** (`30` flights) | Multi-GDS Economy, `ECOHIGH` (Premium Economy), and **Business Class** across `17` carriers (`SV`, `EK`, `QR`, `EY`, `TK`, `PK`, `WY`, `GF`, `KU`, `RJ`, `FZ`, `XY`, `OV`, `ET`, `TG`, `PF`, `PA`). | `1,000`–`1,200 PKR` |
| **`TFC NDC EK`** (`15`) & **`Sabre Ndc TFC`** (`40`) & **`TFC NDC`** (`60`) | **Direct Emirates (`EK`), Qatar (`QR`), Etihad (`EY`), Saudia (`SV`), Flynas (`XY`), FlyDubai (`FZ`) NDC fares** (often avoiding GDS EDIFACT surcharges!). | `1,000`–`2,000 PKR` |
| **`PIA TFC`** (`6`) & **`Air Blue AVT`** (`1` / `3` fares) & **`TFC 1`** (`10`) | **Direct Pakistani domestic/regional carriers (`PK`, `PA`, `PF` AirSial)** via IATI! | `0`–`1,000` + supplement |

- **How TFC Completes Our Admin Live GDS Triad (`D-03`, ALL ZERO-2FA PURE HTTP!)**:
  1. **TravelsNetwork.pk** (Primary): 6-provider Travelport+NDC with **`-3%` SV/PK airline commission** + **10-min `SITO` hold**.
  2. **Al-Saboor** (Primary): **Sabre GDS + Sabre NDC** + **31-day Low-Fare Calendar** + **Live Fare Rules / Refund Penalties**.
  3. **TFC Tours** (Primary/Complement): **IATI 8-PCC** (adds **Galileo**, **Emirates NDC (`TFC NDC EK`)**, **AirBlue (`AVT`)**, **AirSial (`TFC 1`)**, and **PIA direct**!).
  4. **KPT Travels** (Optional 4th Backup): Travelport GDS (requires TOTP key once user provides it).
- *(Multi-City Limitation: IATI's `/api/flight-search/search` supports `one_way` and `round_trip` (`ECONOMY` / `BUSINESS`); for Multi-City open-jaw itineraries, Al-Saboor Sabre & TravelsNetwork cover multi-leg or Admin opens `agent.tfctours.com` manually.)*

### 3.2 Gem #2: Richest KSA Transport, Paid Ziyarat & 3rd Hotel Rate Feed (`D-10` — Just `3` GETs/Day!)
In literally **`3` calm Pure-HTTP GET requests** once or twice per day (`09:00–23:00 PKT`), TFC enriches our **`D-10`** Custom Quote Rate Engine with:
1. **`GET /api/transport-route-rates` (`62` Routes — `Basma Emaar`)**: **`5` vehicle classes × `21` directed KSA routes**, including **explicit Paid Ziyarat & Detour rates** (`Makkah Ziyarat`, `Makkah Ziyarat With Jurana`, `Madinah Ziyarat`, `Via Badar Extra`, `Taif Visit`). No other vendor among all 13 gives us structured Ziyarat & inter-city KSA transport rates this deep!
2. **`GET /api/hotels/all` (`24` Haramain Hotels — `15` Makkah + `9` Madinah)**: Joins **KPT (`37` SAR hotels)** and **SAER (`40` SAR hotels)** as our **3rd multi-vendor hotel rate source** (`10` SAR-slab at `sellingRoe: 77` + `20` flat PKR; filter out `6` international `"Any Hotel"` placeholders!).
3. **`GET /api/ummrah-visa` (`2` Umrah Visa Tiers — `Basma Emar`)**: `PKR 50,000` (with transport) / `PKR 45,000` (without transport), benchmarking alongside **KPT (`3` visas)**, **Amaar Shoaib (`500 SAR`)**, and **SAER (`69,025` land base)**! *(Skip `/api/tour-visa-rates` completely per `D-08`!)*

---

## 4. Security, Architecture & Pure-HTTP Migration of `C:\dev\tfctours-mcp` (`:8790`)

- **Why Chrome CDP Is 100% Unnecessary on TFC (`D-12`)**:
  - `groups.tfctours.com/api` uses a completely standard **7-day stateless HS256 Bearer JWT** (`POST /api/auth/login` `{ email, password }` → `Authorization: Bearer <token>`), zero 2FA, zero Cloudflare challenge, zero cookies needed!
  - Today, [`C:\dev\tfctours-mcp\src\site\api.ts`](file:///C:/dev/tfctours-mcp/src/site/api.ts) and [`flights.ts`](file:///C:/dev/tfctours-mcp/src/site/flights.ts) boot Playwright + Chrome CDP ONLY to run `page.evaluate(() => fetch(...))` — which causes background-tab `55s` hangs (`BROWSER_EVALUATE_OUTER_TIMEOUT_MS`) and burns `300+ MB` RAM!
  - **V2 Upgrade**: Replace `chrome.ts` / `session.ts` / `selectors.ts` with a ~120-line Pure-HTTP `client.ts` + `auth.ts` (matching `saer-mcp` v2.1's architecture!), keep strictly read-only allowlists (`POST /api/auth/login`, `POST /api/flight-search/search`, `POST /api/flight-search/flight-detail`, `GET /api/hotels/all`, `GET /api/transport-route-rates`, `GET /api/ummrah-visa`, plus read-only ad-hoc inspection tools for local agent convenience), and strip all leaked `buying*`, `audit.request_ip`, and `pnr` fields before returning!
- **Security Hygiene (`SEC` Findings on TFC's Server)**:
  - Never call `/api/zip-accounts/*` (leaks 718 GL accounts), never ingest `/api/group-ticketing` (`21` Private blocks), never call `/api/umrahpackages/:id` on `ecrm_*`/`upsky_*` IDs (`HTTP 500 CastError` logged to `/api/activity-logs`!), and never log/store TFC's `audit.request_ip` or `buying*` fields.

---

## 5. New Platform Invariants Collected (`P-36` – `P-39`)

| ID | Invariant | Why It Matters (Empirical Proof) |
| :--- | :--- | :--- |
| **`P-36`** | **Strict MongoDB ObjectId Guard + Zero-500 Activity-Log Hygiene** | `GET /api/umrahpackages/:id` crashes with **`HTTP 500 CastError`** on `100%` of `ecrm_*` and `upsky_*` IDs, and every `500` is permanently logged in TFC's `/api/activity-logs` (`outcome: "failure"`). Never call `/:id` unless `/^[0-9a-f]{24}$/i.test(id)`. |
| **`P-37`** | **Strict B2B-Payable (`selling*`) Ingestion & Private/Leak Quarantine** | TFC leaks its own internal `buyingPrice`/`buyingRate`/`buyingRoe`, `21` `Private` blocks, `718` Zip GL accounts, and `357` public PNRs; unauthenticated `public/groups` omits `upsky` & `-1,000 PKR`. Always authenticate with Bearer JWT, ingest strictly `selling*` as Al Ramlah's `vendor_payable_amount` (`D-10` Law #4), and hard-block Private/ERP/unauth endpoints. |
| **`P-38`** | **TFC Calculator Rate-Card Hygiene (`D-10` Stress-Test)** | (a) Skip `6` non-Haramain `"Any Hotel"` placeholders & `/api/tour-visa-rates` (`D-08`); (b) support `rateSlabs: []` as `date_scope = 'unbounded_base'` (`20/30` hotels); (c) detect shuttle strictly by hotel name regex (`Kiswah Tower` is shuttle at `1000m`, `Anwar Al Rayan` at `1200m` is NOT); (d) quarantine `450,000` 10× child visa typo; (e) classify `Makkah Ziyarat` / `Jurana` / `Madinah Ziyarat` / `Via Badar Extra` / `Taif Visit` under `service_kind = 'ziyarat_tour' \| 'via_detour'`; (f) ignore corrupted IATI airport coords (`LHE latitude: 5`). |
| **`P-39`** | **Ultra-Conservative Human-Speed Global Rate Budget (`D-17`)** | Never run high-frequency polling against ANY vendor. Enforce globally across ALL vendor daemons: **`concurrency = 1`**, randomized **`8–15s` inter-request pacing** (`<= 3–4 req/min` burst ceiling), **hard per-vendor hourly ceiling `<= 15–25 req/hr` steady-state (`<= 30 req/hr` absolute max)**, **PKT business-hours window (`09:00–23:00 PKT`)**, delta-hash short-circuiting, **shared rate-limit ledger** across background sync + Live GDS + local MCP queries, and **`0` retries + `60m+` (or `Retry-After + 120s`) cooldown** on ANY `403`/`429`/`5xx`/Cloudflare challenge! |

---

## 6. Milestone Reached: ALL 13 Portals Audited (`13 / 13` = `100%`)!

With **TFC Tours** complete, we have forensically dissected **every single one of Al Ramlah's 13 B2B vendor portals** from raw API captures and MCP source code!

Next step is **Phase 2.12 — Cross-Vendor Master Synthesis** (`14-cross-vendor-master-synthesis.md` + interactive Archify diagram `diagrams/03-vendor-supply-chain.html`), where we put all **13 portals side-by-side** in one crystal-clear decision table (**Keep & Upgrade MCP** vs **Build New Thin Pure-HTTP MCP** vs **Re-Scope** vs **Drop**), finalize our **exact per-vendor API request budgets (`D-17`)**, lock **`D-10` (Unified Rate-Card Architecture)**, and get your final sign-off on the **V2 Vendor Roster** before entering Phase 3 (Clean-Sheet V2 Architecture)!
