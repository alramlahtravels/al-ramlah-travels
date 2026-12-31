# Phase 2.1 — Group A: The 2 TravelNetwork Dashboards (`travelnetwork.pk` + `travelsnetwork.pk`)

**Verified Against**: `web/docs/vendors/travelnetwork/*` (`16` files), `web/docs/vendors/travelsnetwork/*` (`16` files), and `C:\dev\travelnetwork-mcp\src\*` (`20` files)  
**Corporate Owner**: **Travel Network & Tours**, Regency Road, Civil Lines, Faisalabad (5 corporate banks: HBL, BAFL, Meezan, Faysal, UBL)  
**Key Insight**: Travel Network operates **two completely separate Laravel portals** with **two separate login databases** and **two totally different business functions**, linked from `travelnetwork.pk`'s sidebar as `System Ticketing [NEW] → travelsnetwork.pk`.

---

## Side-by-Side Anatomy of the Two Dashboards

| Dimension | Dashboard #1: `https://travelnetwork.pk` *(Group Blocks + Umrah)* | Dashboard #2: `https://travelsnetwork.pk` *(Live GDS/NDC)* |
| :--- | :--- | :--- |
| **Stack & Builder** | Laravel + Vue 2.7 SPA (`3.15 MB` `app.js`, 55 SFCs) by **Upheld Solutions** + **Catalyst ERP**, behind **Cloudflare** | Laravel Blade SSR (Spruko Ynex + `newfront`) by **TheCubixSolution**, on **Hostinger LiteSpeed PHP `8.3.38`** |
| **Auth & 2FA** | Standard Laravel `/login` (`travel_network_tours_session`) · **ZERO 2FA / ZERO CAPTCHA** | Separate auth DB `/Agent/login` (`b2_session` + `XSRF-TOKEN`) · **ZERO 2FA / ZERO CAPTCHA** |
| **Supply-Chain Role** | **Tier-1 Direct Hard-Risk Originator** — **100% PROVEN SAER's #1 Largest Upstream Portal (`portal_6a64a79de34569f29b78f454`: `36.9%` of SAER tickets & `34.9%` of SAER Umrah board!)** AND MCT `gms_id=2` (`74` tix) | **Non-Sync 6-Provider Live GDS/NDC Ticketing Engine** (`0` Group Tickets, `0` Umrah Packages, `0` Hotels — `/groups`, `/hotels`, `/visa` are static Lorem Ipsum placeholders!) |
| **Sync Verdict** | **P0 SCHEDULED DRIP SYNC (`travelnetwork_mcp` `:8795`, Rank `12`)** — entire catalog in **ONLY 2 JSON GETs!** (`~2.7 req/hr`) | **NEVER CRON-SYNCED — P0 ADMIN ON-DEMAND LIVE GDS BRIDGE** (`D-03` via Droplet loopback `:8795` `liveFlightsSearch`!) |

---

## Dashboard #1 — `https://travelnetwork.pk` (10-Point Forensic Scorecard)

### 1. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Coverage |
| :--- | :---: | :--- |
| **Fixed Umrah Packages (`with_flight`)** | **YES (Goldmine!)** | **`69` departure groups** (`52` shared + **`17` package-exclusive groups holding `352` seats where standalone ticket seats = `0`!**) → **`443` variants**, `1,114` pkg seats (`SV 28`, `PK 28`, `FZ 9` via DXB to **`MED`**, `XY 4`; sectors: `LHE-JED`, `LYP-JED`, `LYP-DXB-MED`, `ISB-JED`; `6M+8Md` to `13M+8Md`). |
| **Land-Only Umrah** | No | `0` land-only packages. |
| **Group Tickets (Economy)** | **YES (Goldmine!)** | **`233` live flights** (`3,065` avail / `4,554` total seats across **`10` carriers** [`SV 86`, `PK 73`, `PF 13`, `F3 13`, `RX 13` Riyadh Air!, `XY 11`, `FZ 8`, `OV 7`, `9P 6`, `G9 3`] and **`22` sectors**): **`131` Umrah RT**, **`68` KSA OW** (`67` `KSA` + `1` lowercase `ksa`), **`34` UAE OW**, `0` Oman/UK. |
| **Standalone Hotel / Visa / Transport Rates** | **No** *(Embedded constants only)* | No standalone hotel/transport rate sheets exposed to agents. Every Umrah package embeds constants: **`ROE = 76 PKR/SAR`**, **`visa_rate = 550 SAR`** (with sharing bus), **`ziarat = false`**. *(Implied combined hotel SAR is reverse-engineerable per package, NOT standalone nightly hotel cards.)* |
| **Live GDS Flights** | No | Handed off to Dashboard #2 (`travelsnetwork.pk`). |

### 2. Pricing & Commission Math (Triple-Verified!)
- **Umrah Packages**: **Gross portal prices** (`commission: 30000` explicitly returned on `443/443` rows + `app.js` formula + login promo banner `"DISCOUNT PKR 30,000"`).
  - Exact formula: `Gross = round((Hotel_SAR + Visa_550_SAR + Ziarat_SAR) * 76 + 30,000 + Profit + Ticket_PKR)`.
  - **`True Net B2B = Gross - 30,000 PKR`** (Sharing net: `233,280–339,168 PKR`).
  - **Infant**: `infant_ticket_fare (30k–45k) + infant_package_fare (40k–45k)` = **`70,000–90,000 PKR`** (0 commission deducted).
  - **CWB**: `200,000–230,000 PKR` (no `30k` commission proven — verify at desk).
  - **UI Rounding Trap**: Catalog screen rounds to nearest `100 PKR`, while API & checkout use exact unrounded integers (`±1–50 PKR` difference) — **always ingest exact API numbers**.
- **Group Tickets**: **Gross portal prices** (`100%` exact `1,000 PKR` multiples, `57k–190k`).
  - Owner-verified commission: **`-3,000 PKR` on Umrah tickets** (`157k–187k` true net) and **`-2,000 PKR` on KSA/UAE/Other tickets** (`55k–122k` true net).
  - **Direct Cash Savings vs. SAER**: SAER resells Travel Network's **gross** price at `0 PKR` markup and pays `0` ticket commission → connecting directly saves **`+3,000 PKR` / Umrah ticket** and **`+2,000 PKR` / KSA-UAE ticket** across `36.9%` of SAER's ticket feed!
- **3-Slab Dynamic Seat Pricing (`price_details[1..3]`)**: Every ticket supports up to 3 sequential seat slabs (e.g., first 8 seats @ `65k`, next 2 seats @ `68k`). When Slab 1 sells out, `group_price_detail_id` & `price` automatically roll up to Slab 2!

### 3. Hold SLA, Settlement & Unique Features Worth Stealing for Al Ramlah V2
- **Hold Auto-Cancel SLA (`app.js`)**:
  - `0–48h` before departure → **`45 min`** hold
  - `49–120h` before departure → **`180 min` (3 hours)** hold
  - `121+h` before departure → **`360 min` (6 hours)** hold
- **Settlement**: Manual IBFT slip upload across 5 Faisalabad banks (`HBL`, `BAFL`, `MZB`, `FBL`, `UBL`).
- **Unique Features Worth Adopting into Al Ramlah V2**:
  1. **Live Hold-Expiry Countdown Timers** (`auto_cancel_after` → show ticking red/amber countdown badges on our V2 Admin Command Dashboard for every held supplier PNR so staff never lose a held seat!).
  2. **Red-Eye Early Check-In Night Flag**: `146/443` (`33%`) of TN packages set `accommodation_start_date = dept_date - 1` for dawn Jeddah arrivals (e.g., landing `05:15 AM`) so pilgrims get immediate room access without waiting until 4 PM! Our Quote Builder & Quotation PDF should explicitly highlight **"Early Dawn Check-In Included"** when applicable.
  3. **Dual Independent Seat Pools** (Ticket pool vs. Package pool) & **Partner API Opportunity**: `App\Models\User` has native `api_access` & `umrah_api_access` flags — Al Ramlah can ask Faisalabad desk (`041-2627101/2`) to enable official API keys long-term while our 2-GET session sync runs on Day 1!

### 4. Critical Edge Cases & Data Traps (Must Guard in V2!)
1. **P0 Security Leak (`pnr` & `purchase_price`)**: `233/233` tickets leak live airline **`pnr`** and `74/233` leak Travel Network's wholesale **`purchase_price`**! **MUST strip in parser RAM before writing to disk/DB/logs** (`CONST-SEC-04`).
2. **P0 `10×` CWB Typo (`groupId 10919`)**: All `8` variants of `groupId 10919` carry `child_without_bed_rate = "2050000.00"` (PKR 2.05 Million instead of `205,000`!). Guard: `cwb > 500_000 || cwb > sharing` → quarantine/null CWB!
3. **`17` Package-Exclusive Groups (`352` seats)**: Always read Umrah seats from `available_package_no_of_pax`, NEVER `available_no_of_pax` (which is `0` on those 17 groups!).
4. **`52/52` Shared Groups Diverge Between `ticket_price` & Standalone `price`**: Package-embedded `ticket_price` is `-2k to -6k` lower on `49/52` groups (`+2k` higher on `3/52`). Never cross-mix the two feeds!
5. **`100%` `"OR SIMILER"` Hotels**: All `8` Makkah + `7` Madinah hotels append `"OR SIMILER"` (misspelled!). Strip suffix during canonical alias matching AND set `orSimilar = true` (`property_guarantee = 'or_similar_pool'` per **`D-10`**!).
6. **Dirty Strings & Multi-Leg Stays**: Normalize `"PESHAWAR-DUBAI."`, `"peshawar-dubai"`, `"ksa"`; preserve 4-leg FlyDubai `LYP-DXB-MED-DXB-LYP` (`MAD→MAK→MAD`, `47/443` packages) and `18` 1-stop KSA tickets (`OV` via `MCT`, `G9` via `SHJ`).
7. **Cookies Missing `Secure` Flag + Cloudflare WAF**: Pin cookie jar strictly to `https://travelnetwork.pk`, keep `15–20s` spacing between the 2 GETs, `0` retries + 60m cooldown on any Cloudflare challenge.
8. **Commission/ROE Canary**: Monitor `commission === 30000`, `rate_of_exchange === 76`, `visa_rate === 550` (and `profit > 0` outliers like `pkgId 1650`) on every sync — alert immediately if TN silently changes commission!

---

## Dashboard #2 — `https://travelsnetwork.pk` (10-Point Forensic Scorecard)

### 1. Data Verticals Available
- **Live On-Demand 6-Provider GDS/NDC Flights ONLY** (`one_way`, `round_trip`, `multi_city`; `Economy`, `Business`, `First`):
  1. **`/travelPortSearch`** — **Travelport GDS + Travelport NDC** (`SV`, `XY`, `WY`, `PK`, `GF`, `QR`, `EK`, `EY`, `KU` — Economy/Business/First)
  2. **`/piaSearch`** — **PIA Direct IATA NDC XML** (`PK`: `ECO LIGHT`, `SMART`, `FREEDOM`)
  3. **`/airBlueSearch`** — **AirBlue Direct** (`PA`: `Value`, `Flex`, `Extra`)
  4. **`/airSialSearch`** — **AirSial Direct** (`PF`: `NIL BAGGAGE`, `STANDARD`, `VALUE`, `PLUS`)
  5. **`/oneapiSearch` + `/oneapiExpandFares/{id}`** — **OneAPI NDC** (lazy 2-step fare expansion)
  6. **`/flyDubaiSearch`** — **FlyDubai Direct**
- **Bonus Utility Endpoints**: `GET /calendarFares` (34–41 day lowest-fare calendar strip!) and `GET /ajax/airports?q=`.
- **Group Tickets / Umrah / Hotels / Visas**: **ZERO** (`0/254` SAER overlap; hidden `d-none` stubs).

### 2. Exact Pricing & Server-Netted Commission Math
- **`Total = NetBase + Taxes + Fees` (`Service Fee = 0 RS`)** — returned `total` is **final B2B net payable**!
- **Proven Server-Netted `-3.00%` Base Commission (`PublishedBase × 0.97`)**:
  - **`10/10` Saudia (`SV`)** fares across BOTH Travelport GDS & Travelport NDC!
  - **`3/3` PIA (`PK`)** fares on **PIA Direct NDC** (`piaSearch`) — **saves PKR 1,122+ over booking the exact same `PK 233` seat via Travelport GDS (`0%` comm) on the same portal!**
  - Non-commissionable carriers (`XY`, `WY`, `GF`, `EK`, `EY`, `KU`, `PA`, `PF`) price at `100%` gross base.
- **Commercial Comparison vs. Group Blocks**: On identical flights (`PK 233`, `PF 784`), synced **Group Tickets** beat live GDS by **`-2,845` to `-4,885 PKR`** (and up to **`-57,000 PKR`** on close-in `SV`/`XY` KSA). Use **Group Tickets FIRST** for Economy group dates, and **TravelsNetwork Live GDS** for Business/First, non-group dates, multi-city, or branded flexible fares!

### 3. Hold Mechanics, Settlement & Unique Features Worth Stealing for Al Ramlah V2
- **`SITO` Ticketing + `10-Minute` Quote Session Timer**: `POST /loading` mints a `32`-char `itr` token valid **10 minutes** (`TOKEN_EXPIRES_AT`); checkout uses `ticketType = "SITO"`, `action_type = "continue_hold"`.
- **Automated Hold Expiry Poller (`GET /getExpireTime`)**: Refreshes airline PNR ticketing deadlines across `Hold / Ticketed / Cancelled / Refunded / Voided / Manual Cancel`.
- **1Link PSID Top-Up (`POST /Agent/Banks/generatePSID`)** + 5 Faisalabad banks (same 5 banks as `travelnetwork.pk`!).
- **Hidden Client-Side Passport MRZ OCR (`Tesseract.js v5`)**: Built right into `/traveller-details` — **a killer feature worth adopting in Al Ramlah V2's Pilgrim Document Portal & Admin Dossier** so uploading a passport photo auto-fills Name, Passport #, Expiry Date, and checks the **6-month Saudi passport validity rule** automatically!
- **34–41 Day Fare Calendar Strip (`/calendarFares`)**: Awesome UX for our Admin Live Flight Search screen so consultants instantly see cheaper ±3 day travel dates!

### 4. Audit of Existing `C:\dev\travelnetwork-mcp` Codebase (`:8795`)
Inspecting `C:\dev\travelnetwork-mcp\src\` revealed it is ALREADY surprisingly strong — with **3 concrete V2 upgrades needed**:
- **Already Built**:
  - Pure-HTTP `travelnetwork.pk` 2-GET sync (with `30k` pkg / `3k` Umrah tkt / `2k` other tkt defaults & `pnr`/`purchase_price` stripping).
  - Pure-HTTP `travelsnetwork.pk` **`liveFlightsSearch()`** (`src/site/travelsnetwork-flights.ts`) exposed on loopback HTTP RPC `:8795` supporting `one_way`, `round_trip`, `multi_city`, `Economy/Business/First`, and `Travelport + AirSial + AirBlue + PIA Direct NDC`!
- **3 Concrete Upgrades Needed for V2**:
  1. **Interactive Latency Fix (`78s` → `~8–15s`)**: `travelsnetwork-flights.ts` currently sets `MIN_SPACING_MS = 15_500` sequentially across `POST /loading` + 4 provider GETs (~`78 seconds` per search!). Because `travelsnetwork.pk`'s own `/flight_listing` fires its 6 providers simultaneously for a single search token, our on-demand Admin Live Flight Bridge should execute one user's single search token cleanly (with strict global `concurrency = 1` across users + streaming results back to the Admin UI as each provider responds!) AND add `/oneapiSearch`, `/flyDubaiSearch`, and `/calendarFares` to the read-only allowlist.
  2. **Preserve Branded Fare Metadata**: Capture `fareIndex` / `combinabilityCode`, `base` vs `taxes+fees`, refund/change rules, and **`isPiaDirectNdc` vs `Travelport GDS`** badges so consultants immediately see the `-3%` cheaper NDC option on PIA & Saudia!
  3. **Thin-Adapter Cleanup (`D-11`)**: Move Al Ramlah markup/WhatsApp formatting logic out of `travelnetwork-mcp/src/formatters/*` into `web/` (keeping MCP tools working for local AI agent queries).

---

## Stress-Test Against `D-10` (Did TravelNetwork Break Any Assumption?)
- **Hotel/Visa/Transport Rate Cards**: TravelNetwork has **NO standalone rate sheets** (only bundled package constants `ROE 76`, `visa 550 SAR`), so it adds **zero** conflicts to `D-10` — and confirms **Breaker #3 (`property_guarantee: 'or_similar_pool'`)** because `100%` of TravelNetwork's 15 hotels append `"OR SIMILER"`!
- **New Package-Sync Invariant Caught (`D-10` / Package Matrix Rule)**:
  - **Rule P-01 (Separate Package vs. Ticket Seat Pools)**: A departure group can have **`0` standalone ticket seats** while holding **`352` live package seats** (`17` TN exclusive groups). Package seat counts and ticket seat counts MUST NEVER share or overwrite each other!
  - **Rule P-02 (Early Dawn Check-In Night Offset)**: Package `stay_start_date` can legally be **`departure_date - 1`** (`146/443` TN packages for 05:15 AM Jeddah arrivals) — validation MUST allow `stayStartDate >= departureDate - 1 day` instead of rejecting it as a corrupt date!
  - **Rule P-03 (Tiered Seat-Slab Price Rollover)**: A single ticket group (`tvn-tix-{id}`) changes price dynamically when Slab 1 sells out and `group_price_detail_id` advances to Slab 2 — hash on `group_price_detail_id` + surface remaining seats *in the current price slab* so consultants warn customers when only 2 seats remain before a `+3,000 PKR` jump!
