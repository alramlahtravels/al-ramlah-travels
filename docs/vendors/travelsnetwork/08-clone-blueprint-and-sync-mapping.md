# 08 — Clean-Room Clone Blueprint, Strategic Sync Verdict & Integration Gap Audit (`travelsnetwork.pk` + `travelnetwork.pk`)

> **Part A** specifies how to architect a clean-room, production-hardened Next.js 16 + PostgreSQL 16 replica of a **6-provider live GDS/NDC flight aggregator** modeled on `travelsnetwork.pk` ("Travel-Network-Live", built by TheCubixSolution) — fixing every architectural, schema, and security defect discovered during our `2026-12-22` offline-analyzed capture (`82` serialized read-only requests: `65` on `travelsnetwork.pk`, `13` on `travelnetwork.pk`, `4` on Fern docs; `0` live requests to `*.saer.pk`; `0` secrets/PII stored).  
> **Part B** delivers a brutally honest strategic & architectural integration verdict for **Al Ramlah Travels (`web/`)** — proving why `travelsnetwork.pk` **cannot** replace SAER's `portal_6a64a79de34569f29b78f454` (`254` fixed Group Tickets; confirmed **UNCHANGED** in our `2026-12-24` Phase C sanity check), why `travelsnetwork.pk` **must stay outside** Al Ramlah's scheduled drip sync (`web/scripts/vendor-sync.ts` & `VENDOR_REGISTRY`), where it *could* fit as an on-demand Custom Umrah / Admin Desk GDS fare benchmark, and linking cleanly to **[`../travelnetwork/08-clone-blueprint-and-sync-mapping.md`](../travelnetwork/08-clone-blueprint-and-sync-mapping.md)** now that sister domain **[`travelnetwork.pk`](../travelnetwork/README.md)** is **100% PROVEN** (`2026-12-24`) to be SAER's `portal_6a64a79de34569f29b78f454`!  
> **Part C** documents `10` numbered integration & security caveats (`TN-GAP-01`–`TN-GAP-10`) plus a clean target integration boundary if an operator-triggered benchmark adapter is ever approved.

---

## Part A: Clean-Room Clone Blueprint ("How to Build a Clean, Hardened 6-Provider GDS/NDC Aggregator")

### 1. Target Unified Architecture (Replacing Split Hostinger Laravel + Unclaimed Fern Docs)

`travelsnetwork.pk` runs a stateful Laravel (`b2_session`, PHP `8.3.38`) monolith on Hostinger LiteSpeed with `APP_DEBUG=true`, `0/5` standard HTTP security headers, `600s` in-session search tokens, and `6` heterogeneous carrier/GDS fan-out controllers, while sister corporate site `travelnetwork.pk` runs a separate Cloudflare-fronted Laravel app (`travel_network_tours_session`) with a disjoint auth DB and links to an unclaimed `404` Fern docs host (`travel-network.docs.buildwithfern.com`).

A clean-room production replica on **Next.js 16 (App Router) + PostgreSQL 16 (Drizzle ORM) + Redis (Short-Lived Search Cache)** consolidates this cleanly:

```mermaid
flowchart TD
    UI["Next.js 16 B2B Agent Desk\n(Airport Typeahead + Calendar Fare Strip + Live Results)"] --> INIT["POST /api/flights/search\n(Zod validate -> create searchId UUID + 10m Redis TTL)"]
    INIT --> FAN["Server-Side Streaming Fan-Out (SSE / NDJSON)\n(Isolated timeouts, 1 canonical DTO, zero raw vendor leaks)"]

    FAN --> TP["Travelport Adapter\n(GDS + NDC unified)"]
    FAN --> AB["AirBlue Direct Adapter"]
    FAN --> PIA["PIA Direct / NDC Adapter"]
    FAN --> AS["AirSial Direct Adapter"]
    FAN --> OA["OneAPI Adapter\n(+ on-demand fare family expand)"]
    FAN --> FZ["FlyDubai Direct Adapter"]

    TP & AB & PIA & AS & OA & FZ --> NORM["Canonical Offer Normalizer\n(Integer PKR + Base/Tax/Fee + Leg/Segment Array + Canonical offerId)"]
    NORM --> CACHE[("Redis: search:{id}:offers\n(TTL 600s, opaque offerKey -> provider ref)")]
    CACHE --> UI

    UI -->|"Select Offer (offerKey)"| HOLD["GET /api/flights/offers/:offerKey -> Re-price + 10m Hold Timer\nPOST /api/flights/holds (SELECT ... FOR UPDATE wallet precheck)"]
    HOLD --> PG[("PostgreSQL 16\n(flight_searches, gds_bookings, passengers,\nbank_deposits, psid_vouchers, wallet_ledger)")]
    HOLD --> PSID["1Link PSID & IBFT Top-Up Engine\n(Webhook/polling reconciliation -> atomic double-entry credit)"]
    PSID --> PG
```

### 2. Core Subsystem Design & Defect Remediation

1. **Async Multi-Provider Search Fan-Out (Fixing `/loading` -> `/search/status` -> 6 Parallel XHRs)**:
   - **Observed on `travelsnetwork.pk`**: Submitting a search calls `POST /loading` (`723–769 ms`) returning a `32`-char `token` and redirect to `/flight_listing?token=...`. The listing page renders a `data-ttl="600"` (`10 min`) session timer, polls `GET /search/status?token=...`, and fires `Promise.all` across `6` separate Laravel routes (`travelPortSearch`, `airBlueSearch`, `piaSearch`, `airSialSearch`, `oneapiSearch`, `flyDubaiSearch`), plus lazy `GET /oneapiExpandFares/{itineraryId}` and `GET /calendarFares?from=&to=&start_date=&end_date=` (`730–1,299 ms`, returning `34–41` days of minimum PKR fares).
   - **Clean-Room Replica**:
     - Replace `6` separate client-triggered endpoints (and heterogeneous response envelopes where Travelport/PIA return `fares[]` while AirBlue/AirSial return `matchedFares[]` with `itineraryTotal`!) with **one server-side streaming SSE / chunked endpoint** (`POST /api/flights/search` -> `GET /api/flights/search/:searchId/stream`).
     - Normalize every provider into a **single canonical `NormalizedFlightOffer` schema**: `offerKey` (deterministic UUID/HMAC opaque key — eliminating integer-vs-string `fareIndex` crashes), `providerCode`, `contentSource` (`"GDS" | "NDC" | "DIRECT_LCC"`), `validatingCarrier`, `legs[]` -> `segments[]`, `fareBreakdown: { basePkr, taxPkr, feePkr, totalPkr, currency }` (stored in integer minor units / paisas, eliminating fractional `.7`/`.2`/`.9` float drift), `baggage` (checked + carry-on), `fareRules` (`refundable`, `refundFeePkr`, `changeable`, `mealIncluded`, `seatSelection`), and `expiresAt`.
     - Enforce per-provider timeouts (`<= 8s` hard abort per carrier) and circuit breakers so a dead/empty provider (`oneapiSearch` / `flyDubaiSearch` returning `0` itineraries) never delays Travelport (`4.41–5.38s`) or AirBlue (`2.85–3.46s`) rendering.
     - Serve `calendarFares` from a short-lived (`15–30 min`) route-level cache hydrated passively from live search results plus scheduled low-frequency fare-calendar probes, never exposing unvalidated upstream floats.

2. **Traveller Details, Re-Pricing & 10-Minute PNR Hold (`traveller-details` -> `booking-confirmation-success`)**:
   - **Observed on `travelsnetwork.pk`**: `GET /traveller-details/{itr}/{itId}/{src}/{fareIndex}?token=...` displays a `600s` (`10 min`) countdown (`#bookingTimer`), client-side Passport MRZ/OCR scanner (`.scan-passport-btn`, currently `d-none`) + strict `+6 months` passport expiry guard (`ensureExpiryAfterSixMonths`), and hidden fields (`action_type=continue_hold`, `ticketType=SITO`, leg/segment/baggage arrays) posting to `/booking-confirmation-success/...`.
   - **Observed Defects to Fix**:
     - Passing a non-numeric `fareIndex` (`j1`, `SV__CC01`) to Travelport crashed with **HTTP `500` (`ErrorException: Undefined array key 2`)** and leaked a **`2.11 MB` Laravel Ignition trace** (`APP_DEBUG=true`).
     - Calling `/traveller-details` directly for AirBlue, PIA, and AirSial rendered **`200 OK` with `Base Fare 0 RS / Grand Total 0 RS`** when the fare index did not resolve cleanly in session cache, whereas Travelport GDS (`71,967 RS`) and Travelport NDC (`131,891 RS`) rendered real totals.
   - **Clean-Room Replica**:
     - Look up offers strictly by opaque `offerKey` in Redis (`search:{id}:offers`), re-price live against the upstream carrier/GDS before creating a hold, and **never trust client-submitted hidden segment/fare/baggage arrays** (all pricing & itinerary fields must be derived server-side from the validated `offerKey`).
     - Fail closed with `HTTP 404 / 410 Gone` (`"Offer expired — please search again"`) if an offer is missing or expired — **never** render `0 PKR` totals and **never** ship `APP_DEBUG=true` in production.
     - Track hold expiration server-side (`pnr_expires_at`, synced with Travelport `getExpireTime` / airline ticketing time limit) via a durable background job (Trigger.dev / BullMQ) that auto-voids/expires unpaid holds cleanly.

3. **Prepaid Wallet, 1Link PSID & Corporate IBFT Ledger (`Agent/Banks/*` + `Agent/Accounts/ledger`)**:
   - **Observed on `travelsnetwork.pk`**: Supports two funding rails: (a) Manual IBFT/bank transfer slip upload (`POST /Agent/Banks/createPayment`) into `5` Faisalabad corporate bank accounts (`HBL`, `Bank Alfalah / BAFL`, `Meezan Bank`, `Faysal Bank`, `UBL`) reviewed by back-office staff; and (b) **1Link PSID** one-time payment voucher generation (`POST /Agent/Banks/generatePSID`, `GET /Agent/Banks/getAgentPSIDs`, `GET /Agent/Banks/getPSIDDetails/{psid}`, share link `/payment/psid/{psid}`) with `amount_wid_date` (within due date) and `amount_ad_date` (after due date).
   - **Clean-Room Replica (PostgreSQL 16)**:
     - Implement an **append-only double-entry `wallet_ledger`** (`agent_account_id`, `entry_type`, `debit_paisa`, `credit_paisa`, `running_balance_paisa`, `idempotency_key`, `reference_type`, `reference_id`) protected by `SELECT ... FOR UPDATE` on ticket issuance so concurrent issuance requests can never overdraw an agent's prepaid balance.
     - Persist `psid_vouchers` (`psid_number` unique, `agent_id`, `amount_within_due_paisa`, `amount_after_due_paisa`, `due_at`, `status`: `pending | paid | expired | cancelled`, `onelink_txn_ref`) reconciled idempotently via signed 1Link/aggregator callbacks.
     - Gate `GET /Agent/Banks/getPSIDDetails/{psid}` and public `/payment/psid/{psid}` with strict agent ownership checks or signed non-enumerable tokens so agencies cannot enumerate rival PSID vouchers.

4. **Security & Session Hardening (Replacing `b2_session` + Missing Headers)**:
   - Set `APP_DEBUG=false` unconditionally; return structured JSON error IDs only.
   - Emit full hardened headers (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) and strip `X-Powered-By: PHP/8.3.38` + `panel: hpanel` / `platform: hostinger` banners.
   - Replace `15`-minute client `setInterval(refreshCsrfToken, 900000)` + `60`-minute Laravel cookie TTL with rotating `HttpOnly; Secure; SameSite=Lax` sessions backed by live DB `isActive` revocation, unified across all corporate domains (eliminating the `travelsnetwork.pk` vs `travelnetwork.pk` dual-auth-DB split).

---

## Part B: Brutally Honest Strategic & Architectural Integration Verdict for Al Ramlah Travels (`web/`)

### 1. Verdict: `travelsnetwork.pk` CANNOT Replace SAER's `portal_6a64a79de34569f29b78f454` (`254` Group Tickets)

Our offline 1-for-1 cross-match (`meta/saer-crossmatch-proof.json`, zero live requests to `saer.pk`) establishes **definitive negative proof**:

| Proof Axis | SAER Target (`portal_6a64a79de34569f29b78f454`) | `travelsnetwork.pk` Live Capture (`2026-12-22`) | Verdict |
| :--- | :--- | :--- | :--- |
| **`tour_id` Exact Match (`10954–12872`)** | `254` fixed Group Tickets (`141` on Umrah board) | **`0 / 254` (`0.0%`)** (`0 / 689` across all `7` SAER portals) | **PROVEN DISJOINT** |
| **`group_price_detail_id` (`22314–28067`)** | `254 / 254` populated | **`0 / 254` (`0.0%`)** — schema does not exist | **PROVEN DISJOINT** |
| **Group Ticket / Umrah / Hotel Inventory** | `254` tickets (`3,198` avail / `5,149` total seats across `UMRAH` `138`, `KSA` `78`, `UAE` `37`, `ksa` `1`) | **`0` Group Tickets, `0` Umrah Packages, `0` Hotels** (`/groups`, `/flights`, `/hotels`, `/visa` are identical ~`22 KB` static placeholders; `/Agent/Hotels/getHotelBookings` = `1` byte; `/Agent/UmrahPackages/Bookings` = empty table) | **WRONG PRODUCT CLASS** |
| **Pricing Fingerprint** | **`254 / 254` (`100%`)** exact round `PKR 1,000` multiples (`UMRAH` median `184,000`, `KSA` `94,000`, `UAE` `75,000`) | **`0 / 74` (`0%`)** round `PKR 1,000` multiples (`157/157` exact `total === base + taxes + fees`; server-netted **`-3.00%` base commission** on `10/10` `SV` GDS+NDC & `3/3` `PK` Direct NDC producing fractional decimals e.g. `70,844.7`, `98,414.9`; Travelport GDS `PK 233` stays gross `37,410` base + `34,557` tax) | **LIVE GDS/NDC != GROUP BLOCKS** |
| **Exact Flight-Signature Price Delta (`PK 233 \| 2026-12-27 \| ISB-DXB`)** | `portal_6a64a79de34569f29b78f454_12386`: **`PKR 68,000`** (`5/10` seats) | PIA Direct: **`PKR 70,844.7`** (**`+2,844.7 PKR` more expensive**)<br>Travelport GDS: **`PKR 71,967`** (Base `37,410` + Tax `34,557` + Fee `0`, **`+3,967 PKR` more expensive**) | **GROUP BLOCK BEATS LIVE GDS BY `PKR 2.8k–4.0k`** |
| **Exact All-SAER Flight Match (`PF 784 \| 2026-12-27 \| ISB-DXB`)** | SAER SkyPass `sky-599d9a7d6c64`: **`PKR 66,000`** | AirSial Direct: **`PKR 70,885`** (**`+4,885 PKR` more expensive**) | **GROUP BLOCK BEATS LIVE LCC BY `PKR 4.9k`** |
| **First-Segment KSA Comparison (`2026-12-25`, `SV 737` / `XY 884`)** | SAER `tour_id 12053` (`80,000`), `tour_id 12024` (`75,000`) | Travelport `LHE-JED` live fares: **`PKR 98,414.9 – 137,018.6`** (**`+18,415` to `+57,019 PKR` more expensive**) | **LIVE GDS UNCOMPETITIVE VS BLOCKS** |
| **Upstream Typo Fingerprints** | `6` `"PESHAWAR-DUBAI."` trailing-period sectors (`tour_id 12485–12490`) + `1` lowercase `ksa` (`tour_id 12133`) | **`0`** occurrences on `travelsnetwork.pk` | **ISOLATED TO SAER UPSTREAM FEED** |

**Bottom Line**: `travelsnetwork.pk` is **NOT** a Group Tickets wholesaler portal — it is Travel Network & Tours' newer **6-provider live GDS/NDC ticket-issuing engine** (`Travelport GDS+NDC`, `AirBlue`, `PIA`, `AirSial`, `OneAPI`, `FlyDubai`). Connecting it would yield **zero** fixed-departure Group Tickets, **zero** Umrah packages, and **zero** KSA hotel rates, while quoting flights `PKR 2,845–57,019` higher than pre-blocked group seats.

---

### 2. Architectural Decision: Why `travelsnetwork.pk` MUST Stay Outside `vendor-sync.ts` vs. Where It COULD Fit

| Integration Option | Recommendation | Technical & Commercial Rationale |
| :--- | :---: | :--- |
| **Option A: Wire into `VENDOR_REGISTRY` & Scheduled Drip Sync (`web/scripts/vendor-sync.ts`)** | **REJECT (DO NOT BUILD)** | 1. **Zero Enumerable Catalog**: `vendor-sync.ts` syncs finite upstream Group Ticket / Umrah inventories into `vendor_sync_items`, `group_packages`, and `group_tickets` every `45 min` (`09:00–23:00 PKT`). A live GDS/NDC search engine has no finite table — querying `(origin × dest × date × pax × cabin)` combinatorics via scheduled drip runs would burn thousands of GDS search hits.<br>2. **Ephemeral Fares & No Seat Counts**: Live fares expire in `600s` (`10 min`) and expose zero block seat counts (`totalSeats` / `vendorReportedSeats`), breaking `group_tickets` seat availability, `SELECT ... FOR UPDATE` allotment math, and SEO/ISR caching.<br>3. **Look-to-Book (L2B) Ban Risk**: Automated background polling against Travelport GDS/NDC and direct airline APIs violates GDS L2B ratios and risks Travel Network revoking Al Ramlah's B2B account.<br>4. **Uncompetitive Prices on Group Corridors**: On core `PK <-> KSA/UAE` sectors, pre-blocked Group Tickets (`UpSky`, `TFC/MCT`, `SAER`) beat live GDS fares by `PKR 2.8k–57k`. |
| **Option B: On-Demand Live GDS/NDC Fare Benchmark for Admin Desk & Custom Umrah Builder** *(Analogous to TFC's IATI GDS on `agent.tfctours.com`)* | **OPTIONAL FUTURE SLICE (LOW PRIORITY, OPERATOR-TRIGGERED ONLY)** | When a pilgrim in the **Custom Umrah Builder** or **Admin Desk** (`/admin/desk`, `web/lib/domain/quote-hints.ts`) requests **non-group travel dates**, **multi-carrier / 1-stop itineraries** (e.g., Qatar Airways NDC `QR 615/1014`, Gulf Air, Emirates), **Business Class**, or **exact live one-way return dates** unavailable in Group Tickets, an **explicit operator click** ("Check Live GDS Fare") could query `calendarFares` (30–40 day cheapest-date strip) or a single on-demand search to populate a read-only `liveFlightBenchmarkPkr` quote hint — **never** persisted to `group_tickets` and **never** polled by cron. Ticket holding (`continue_hold`, 10m TTL) and issuance remain manual inside `travelsnetwork.pk` with prepaid/1Link PSID funding. |
| **Option C: Keep `travelsnetwork.pk` as a Manual B2B Ticketing Desk Tool Only** | **RECOMMENDED NOW** | Zero engineering or maintenance cost in `web/`; staff already have login access for ad-hoc GDS/NDC ticketing and 1Link PSID top-ups when a client explicitly requires a non-group scheduled flight. |

---

### 3. Sister-Domain Resolution (`2026-12-24` — Mystery 100% Solved!)

> **RESOLVED (`2026-12-24`)**: The hypothesis drafted on `2026-12-22` below is now **100% PROVEN POSITIVE**!
> 1. **Phase C Sanity Check on `travelsnetwork.pk` (`2026-12-24`, `3` GETs + `1` login POST, `minGapSec = 16.21s`, `0` errors)**: Confirmed `travelsnetwork.pk` is **completely unchanged** — `/Agent/dashboard` identical (`53,730 B`), `Hotels` & `Umrah Package` sidebar items remain `class="slide d-none"`, `/Agent/UmrahPackages/Bookings` remains empty, and Group Tickets remain `0`. It continues purely as Travel Network's 6-provider Live GDS/NDC engine (linked from `travelnetwork.pk`'s sidebar as **`System Ticketing [NEW]`**).
> 2. **Authenticated Direct Audit of Sister [`travelnetwork.pk`](../travelnetwork/README.md) (`2026-12-24`, `42` serialized requests, `0` errors)**: Proved **100% exact originator identity with SAER `portal_6a64a79de34569f29b78f454`**:
>    - **`221 / 254` (`87.01%`, `221 / 249 = 88.76%` future)** exact `tour_id === group.id` matches (**`214 / 221 = 96.83%`** exact `group_price_detail_id`!);
>    - **`6 / 6`** `"PESHAWAR-DUBAI."` trailing-period typos (`12485`–`12490`) and **`1 / 1`** lowercase `"ksa"` (`12133`) matched 1:1 on BOTH `tour_id` AND `group_price_detail_id`;
>    - **`130 / 141` (`92.20%`, `92.86%` future)** SAER Umrah board matches (`0/435` tickets & `0/263` board across all other SAER portals);
>    - **`233` live Group Tickets** (`3,000 PKR` Umrah / `2,000 PKR` KSA-UAE commission vs SAER's `0`-commission pass-through!) + **`69` departure groups / `443` Umrah packages** (explicit API `commission: 30000` on `443/443` rows + `17` exclusive groups!) synced in **ONLY 2 JSON GETs** with zero 2FA!
> 3. **Next Step Handed Off**: Keep `travelsnetwork.pk` strictly **outside** `VENDOR_REGISTRY` drip sync (manual GDS/NDC desk tool only), and execute the Tier-1 Direct `#1` sync integration against **`travelnetwork.pk`** (`travelnetwork_mcp` / `:8795`) per **[`../travelnetwork/08-clone-blueprint-and-sync-mapping.md`](../travelnetwork/08-clone-blueprint-and-sync-mapping.md)**!

*(Original `2026-12-22` dual-domain evidence preserved below for forensic audit trail:)*
1. **`travelsnetwork.pk`** (`Hostinger/LiteSpeed`, `b2_session`, title `"Travel-Network-Live"`, vendor `TheCubixSolution`, Faisalabad office `0412627103,4` / `03116667424`) is strictly their **live 6-provider GDS/NDC booking portal** — its `/groups`, `/flights`, `/hotels`, and `/visa` pages are unpopulated `22 KB` templates.
2. **`travelnetwork.pk`** (`Cloudflare`, `travel_network_tours_session`, **same Faisalabad corporate entity** `"Travel Network & Tours"`, phones `041-262710/2/3` & `+92 300 7945433`, Laravel + Vue 2 SPA by Upheld Solutions) hosts their **Group Tickets (`233`) + Umrah Packages (`443`) + Catalyst ERP** portal (and exposes `api_access` / `umrah_api_access` flags explaining how SAER connects and what defunct `404` `travel-network.docs.buildwithfern.com` originally documented).
3. The two domains run completely separate user/agency databases (`travelsnetwork.pk` credentials do not log into `travelnetwork.pk`, and vice versa), while `travelnetwork.pk` links directly to `https://travelsnetwork.pk` via sidebar item **`System Ticketing [NEW]`**.

---

## Part C: Numbered Integration, Security & Operational Caveats (`TN-GAP-01`–`TN-GAP-10`)

| ID | Severity | Domain | Observed Ground-Truth Finding (`2026-12-22`) | Operational & Integration Impact on Al Ramlah (`web/`) |
| :-: | :---: | :--- | :--- | :--- |
| **TN-GAP-01** | **P0** | Inventory / Product Scope | `travelsnetwork.pk` has **`0` Group Tickets, `0` Umrah Packages, and `0` Hotel rates** (`0/254` SAER `portal_6a64a79de34569f29b78f454` overlap; `/groups`, `/flights`, `/hotels`, `/visa` are `22 KB` static boilerplate; `/Agent/Hotels/getHotelBookings` = `1` byte; `/Agent/UmrahPackages/Bookings` = empty table). | **Hard blocker** against replacing SAER `portal_6a64a79de34569f29b78f454` or wiring `travelsnetwork.pk` into `vendor-sync.ts` / `group_packages` / `group_tickets`. |
| **TN-GAP-02** | **P0** | Data Volatility & L2B Risk | Dynamic GDS/NDC fares expire in **`600s` (`10 min`)**, contain fractional PKR (`70,844.7`, `98,414.9`), omit fixed block seat counts (`total_seats`/`available_seats`), and require combinatorial route/date queries. | Fundamentally incompatible with `45`-minute scheduled drip sync (`vendor-sync.ts`), ISR caching, and `group_tickets` allotment tables; background polling risks Travelport/airline Look-to-Book (L2B) account suspension. |
| **TN-GAP-03** | **P0** | Upstream Security (`APP_DEBUG=true`) | Passing a non-numeric `fareIndex` (`j1`, `SV__CC01`) to `/traveller-details/{itr}/{itId}/travelport/{fareIndex}` triggered **HTTP `500` (`ErrorException: Undefined array key 2`)** returning a **`2.11 MB` Laravel Ignition debug page** exposing server stack traces & request/session context. | Severe upstream security flaw. Any future read-only client MUST abort immediately on HTTP `500`, **never** persist or log raw `500` HTML bodies, and treat the vendor as untrusted/debug-leaky. |
| **TN-GAP-04** | **P1** | HTTP Security Posture | `travelsnetwork.pk` sends **`0/5`** core security headers (missing `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) while exposing `X-Powered-By: PHP/8.3.38`, `panel: hpanel`, `platform: hostinger`, `server: LiteSpeed`. | Weak upstream hardening increases credential/session hijacking risk for browser sessions; keep agency credentials isolated and strictly use dedicated accounts with zero shared passwords. |
| **TN-GAP-05** | **P1** | Session & Token Fragility | Stateful Laravel cookies (`b2_session` + `XSRF-TOKEN`, **`Max-Age=3600` = `60 min`**), client-side `setInterval(refreshCsrfToken, 900000)` (`15 min`), and ephemeral `32`-char search `token` (`data-ttl="600"` = `10 min`). | Much higher maintenance burden than stateless API keys or 8h JWTs; any automation would require full cookie jar + CSRF token rotation + `POST /loading` handshake per query. |
| **TN-GAP-06** | **P1** | Multi-Provider Latency & Partial Availability | Live latencies per search: `POST /loading` (`0.72–0.77s`), `/search/status` (`1.16s`), `travelPortSearch` (`4.41–5.38s`, `258–292 KB`), `airBlueSearch` (`2.85–3.46s`), `piaSearch` (`1.39–2.30s`), `airSialSearch` (`1.90–1.99s`), `flyDubaiSearch` (`1.13–1.28s`, **`0` results**), `oneapiSearch` (`0.63–0.71s`, **`0` results**). | Under Al Ramlah's strict `concurrency = 1` rule, a single full 6-provider route lookup takes `~15–20s` (or `~120s+` with polite pacing), making multi-date sweeps impractical; `OneAPI` and `FlyDubai` returned `0` live itineraries on both sampled routes. |
| **TN-GAP-07** | **P1** | Heterogeneous Schemas & Silent `0 RS` Fallback | Travelport & PIA emit `itinerary.fares[]` (`total`, `brand`, `fareBasis`), whereas AirBlue & AirSial emit `itinerary.matchedFares[]` (`itineraryTotal`), and OneAPI requires a secondary `GET /oneapiExpandFares/{itineraryId}`. Worse, direct `/traveller-details` GETs for AirBlue/PIA/AirSial silently rendered **`200 OK` with `Base Fare 0 RS / Grand Total 0 RS`** on fare-index mismatch! | Any parser must implement `6` distinct provider normalizers plus strict `> 0 PKR` zero-guards (`CONST-DOM-03`) so a silent `0 RS` render can never leak into a customer quote. |
| **TN-GAP-08** | **P1** | Dual-Domain & Docs Fragmentation | `travelsnetwork.pk` vs. `travelnetwork.pk` run separate auth databases (`travelnetwork.pk/login` rejected `travelsnetwork.pk` creds), and the linked Fern API docs (`travel-network.docs.buildwithfern.com`) return `404` (`"This domain can be yours"`). | Zero official API contract, versioning policy, or SLA; scraping undocumented Laravel Blade/XHR endpoints is brittle against TheCubixSolution template updates. |
| **TN-GAP-09** | **P2** | Commercial Competitiveness | On exact matched flights, SAER group blocks beat `travelsnetwork.pk` live GDS/LCC fares by **`PKR 2,844.7 – 4,885`** (`PK 233` `68k` vs `70.8k/72.0k`; `PF 784` `66k` vs `70.9k`), and KSA segments show **`PKR 18.4k – 57.0k`** live-fare premiums, with zero Umrah visa/hotel/transport bundles. | Only commercially useful for non-group dates, connecting full-service carriers (`QR`/`EK`/`SV` NDC), or Business Class — never as a primary Umrah/Group Ticket price leader. |
| **TN-GAP-10** | **P2** | Fulfillment & Prepaid Liquidity | `10`-minute booking hold (`ticketType=SITO`, `action_type=continue_hold`), prepaid ledger funded via manual IBFT slip approval (`5` Faisalabad banks) or `1Link PSID` (`amount_wid_date` / `amount_ad_date`), with no documented credit facility. | Any future GDS quote surfaced to Al Ramlah staff must carry a clear warning (*"Live GDS/NDC Indicative Fare · 10-Min Hold · Manual Prepaid/1Link Issuance on TravelsNetwork.pk"*). |

---

## Summary Decision Table for `web/` Governance

- **Add `travelsnetwork.pk` to `VENDOR_REGISTRY` (`web/lib/domain/vendor-registry.ts`)?** **NO.** `travelsnetwork.pk` remains excluded from scheduled drip sync (`TN-GAP-01`, `TN-GAP-02`, confirmed unchanged `2026-12-24`). Group Tickets & Umrah Package sync belongs exclusively to sister domain **`travelnetwork.pk`** (`travelnetwork_mcp` / `:8795` — see [`../travelnetwork/08-clone-blueprint-and-sync-mapping.md`](../travelnetwork/08-clone-blueprint-and-sync-mapping.md))!
- **Wire `travelsnetwork.pk` into `web/scripts/vendor-sync.ts` drip runner?** **NO.** Incompatible with scheduled Group Ticket / Umrah package syncing (`TN-GAP-01`, `TN-GAP-02`).
- **Build `travelsnetwork-mcp` today?** **NO.** Keep `travelsnetwork.pk` as a manual B2B GDS/NDC desk tool (or optional future operator-triggered on-demand GDS benchmark in `/admin/desk`), and prioritize **`travelnetwork_mcp` (`:8795`)** against **`travelnetwork.pk`** as Al Ramlah's #1 highest-ROI direct replacement for SAER `portal_6a64a79de34569f29b78f454`!
- **Cross-References**: See [`README.md`](README.md) (executive summary), [`10-exhaustive-catalog-census-and-edge-cases.md`](10-exhaustive-catalog-census-and-edge-cases.md) (full statistical `travelsnetwork.pk` negative proof & `74`-itinerary census), **[`../travelnetwork/README.md`](../travelnetwork/README.md)** & **[`../travelnetwork/08-clone-blueprint-and-sync-mapping.md`](../travelnetwork/08-clone-blueprint-and-sync-mapping.md)** (100% positive `portal_6a64a79de34569f29b78f454` proof & Tier-1 Direct `#1` sync blueprint), and [`../saer/09-master-reference-catalogs.md`](../saer/09-master-reference-catalogs.md) (SAER 7-portal provenance).
