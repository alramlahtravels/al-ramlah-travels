# Phase 2.4 — Group B3: Al-Saboor Portal (`alsaboorportal.com` + Candidate `alsaboor-mcp` `:8797`)

**Verified Against**: `web/docs/vendors/alsaboor/*` (`16` files; audited `2026-12-28`, `59` serialized requests, `0` blocks/2FA/CAPTCHA)  
**Corporate Owner**: **Al-Saboor Travels (Pvt) Ltd / Arbab Chaudhry Travel**, Allama Iqbal Town, Lahore (`23` real Lahore corporate banks + cash + `1` QA test row `Demo Bank | Mr Demo`)  
**Account Profile**: Al Ramlah Travels · Agent Code `3760` · `Debit ID` (`PKR 0` balance/credit) · **Sabre PNR Access: `Hold: ON · Cancel: OFF · Issue: OFF`**  
**Platform DNA**: Rare **Dual-PHP** deployment on Hostinger `hcdn` — EOL **`PHP/5.6.40`** running **Journey Online ERP** (Quartet #3: group tickets + `/newusers/*`) paired with modern **`PHP/8.5.14`** under `/flights/*` running white-labeled **Gondal Viaggi Live Sabre GDS + Sabre NDC**. **ZERO 2FA, ZERO CAPTCHA, ZERO Cloudflare WAF.**

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **SMOKING-GUN SAER Elimination (`100%` Mathematical Proof)**:
  - **SAER `portal_6a47f395cb7e30814815e0c7` === `alsaboorportal.com`**!
  - Offline verification proves **`37 / 43` (`86.0%`)** exact `fixid === tour_id` in SAER `flights/agency` (`39/43 = 90.7%` in `flight-board`), **`37 / 37` (`100%`)** identical `totSeats` (`15/20/50/51`), **`37 / 37` (`100%`)** exact **`+0 PKR` pass-through**, and `36/37` monotonic seat depletion (`Dec 22 → Dec 28`).
  - Also has a configured TFC slot (`alSaboorGroups` / `ALSABOOR`) returning `0` live rows on TFC while Al-Saboor holds `43` live blocks directly.
- **Dual Supply-Chain Tier**:
  1. **Umrah Group Tickets (Tier-2 Aggregator)**: Aggregates **`43` Saudia (`SV`) blocks (`772/1,972` seats)** from two Lahore/Pakistani wholesalers (`IDARA AL HARMAIN PVT LTD`, `agentId=43`, `24` blocks; `ROD TRAVEL`, `agentId=44`, `19` blocks). Direct Pure-HTTP scraping bypasses SAER's middleman delay and quota completely (`E-111` `backup_standby`).
  2. **Live Dynamic Flights (Tier-1 Sabre GDS + Sabre NDC)**: **ONLY zero-2FA Sabre GDS + Sabre NDC engine** across all 13 portals — complementing `TravelsNetwork.pk` (6-provider Travelport+NDC, zero 2FA), `KPT` (Travelport, 2FA), and `TFC` (IATI 8 PCCs).

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Group Tickets (Umrah RT Economy)** | **YES (P0 — Cron Drip)** | **`43` Saudia (`SV`) blocks** (`772` avail / `1,972` total seats, `2027-01-02` → `2027-02-26`), `LHE-JED` (`20`), `MUX-JED` (`18`), `ISB-JED` (`5`), durations **`15d / 16d / 21d / 24d / 25d / 28d`**, **`PKR 185,000` (Jan, `23`) & `PKR 190,000` (Feb, `20`)** net B2B. **1 single Pure-HTTP GET (`/all-departure-umrah.php`, `747 KB`)!** |
| **Live Dynamic Flights (Sabre GDS + NDC)** | **YES (P0 — Admin Desk `D-03` ONLY!)** | **`/flights/*` (Gondal Viaggi, `PHP/8.5.14`, `Hold: ON`, ZERO 2FA)**: `OW / RT / Multi-City`, `Economy / Business / First-Class`. Sample `LHE→JED` returned **`50` itins (`25` EDIFACT GDS + `25` Sabre NDC) / `114` branded fares / `12` airlines** (incl. **`3` direct `SV` NDC flights** from `PKR 152,366`, `12` Qatar NDC / `39` brands, `10` Emirates NDC, `EY`, `GF`, `WY`, `OV`, `XY`, `PK`, `RJ`, `ET`) + **JSON 31-day `sabre_ad7_multi` calendar** (`PKR 95.5k–154.7k`) + **JSON `Sabre Live Fare Rules`** (penalties + itemized refundable `YQI`/`YRI` taxes!) + itemized Base+Tax checkout. *(8 direct LCC/NDC tabs disabled; Sabre does all heavy lifting.)* |
| **Umrah Packages / OW Groups / Hotels / Visas / Transport** | **EMPTY / `404` / `302`** | `0` Umrah packages (`/package2/*` empty), `0` OW groups, `0` hotel rates, `0` visas, `/transport-rates.php` `404`, `/umrah_calculator.php` **`302` auth-loop even while logged in**! |

### 3. Closed-Form Pricing & Commission Math
- **Umrah Group Tickets**: Clean 2-tier seasonal net B2B (**`PKR 185,000`** Jan, **`PKR 190,000`** Feb — `+5k` seasonal step). `data-adult_pkr === data-price` on `43/43` (`0` commission deduction, `priceBasis: "b2b_net"`).
  - Competitive check: KPT direct PSA (`182k`/`187k`) beats Al-Saboor by `-3k` on `6/7` overlapping `MUX` dates (`20d` vs `21d/28d`), while Al-Saboor beats TravelNetwork by `-5k` on `2027-01-22` (`185k` vs `190k`) and supplies unique `15d/16d/24d/25d/28d` `LHE/MUX/ISB` Saudia dates!
- **Sabre GDS + NDC**: Exact net B2B (`Base Fare + Taxes === Total`, e.g. `OV 522/285`: `73,960 + 41,959 = 115,919 PKR`), plus optional display-only Screen Markup (`%` or `PKR`) & session currency switcher.
- **Booking Limits**: Group modal caps `1–5` seats/booking (`ajax-book1.php`). Sabre `Hold: ON` works on `Debit ID` (`PKR 0` balance); `Cancel`/`Issue` require manual desk request (`request.php?req=iss`) or credit facility.

### 4. Auth, Pacing & Pure-HTTP Architecture (`D-12` Ideal Citizen!)
- **Lowest Friction of All 4 Live GDS Portals**: Plain 2-call Pure-HTTP login (`GET /agent-login.php` → `POST /agent-login.php` with `ag_code=3760`, `csemail`, `cspass`, `login_btn` → `302 index.php`). **ZERO 2FA, ZERO CAPTCHA, ZERO Cloudflare WAF, ZERO Chrome CDP!**
- **1 Shared `PHPSESSID` Cookie Jar** works across **both** the `PHP/5.6.40` group ticket board AND the `PHP/8.5.14` Live Sabre GDS+NDC engine (`~20 MB` RAM on the Droplet!).
- **Cron Footprint**: **1 single GET (`/all-departure-umrah.php`) every 45 min (`~1.3 req/hr`)** for all `43` blocks. Live Sabre endpoints (`/flights/*`) are **STRICTLY ON-DEMAND ONLY (`D-03`)** — never cron-synced (protects Sabre Look-to-Book ratio).
- **Critical Health-Check Rule**: **NEVER** hit `/umrah_calculator.php` as a session probe (returns `302` to login even when authenticated!); verify session health strictly against `/all-departure-umrah.php` or `/flights/index.php`.

### 5. Unique Operational Features Worth Adopting into Al Ramlah V2
1. **Live Sabre Fare Rules & Itemized Tax Refund Inspector (`ajax_fare_rules.php`)**: Showing structured **Before/After Cancellation & Date-Change Penalties + Itemized Refundable Taxes (`YQI`/`YRI`)** right inside our V2 Admin Live GDS Quote Drawer (`D-03`) protects staff from misquoting refundability!
2. **31-Day JSON Fare Heat Calendar (`ajax_calendar_fares.php` `sabre_ad7_multi`) + `±3d` Flex Strip**: Pre-tagged `low / mid / high` daily lowest fares across `7+` airlines — plugs directly into our V2 Admin Live GDS Calendar alongside `TravelsNetwork /calendarFares` & `KPT`!
3. **Branded Fare Family Selector (`114` options across `50` flights)**: Lets staff quote Light (`0 PC` checked baggage!) vs Standard (`1 PC`) vs Flex (`2 PC` / Refundable) side-by-side on the same flight so pilgrims never get surprised by `0 KG` Flynas/PIA Light fares!
4. **Client-Side Tesseract.js v5 Passport MRZ OCR Scanner (`booking_detail.php`)**: Confirms the same killer UX pattern we saw on `travelsnetwork.pk` — snap/upload passport photo → instant ICAO 9303 check-digit-validated autofill into Customer CRM Profiles (`D-06`)!

### 6. Critical Data Traps & New Platform Invariants (`P-11`..`P-13`)
- **`P-11` Sub-Adult `1 PKR` Sentinel Quarantine (`ASB-GAP-01`)**: **`43 / 43`** Al-Saboor blocks hardcode `data-pchild="1"` and `data-pinfant="1"` (`PKR 1`)! Both `alsaboor-mcp` AND `web/` Zod validation MUST enforce **`MIN_VALID_SUB_ADULT_FARE_PKR = 5_000`** — coercing `<= 100 PKR` / `< 5,000 PKR` strictly to `null` (`"On Request"`) so we NEVER publish `PKR 4,001` (`1 + 4,000` markup) child/infant tickets!
- **`P-12` Desktop-vs-Mobile DOM Schedule Divergence Gate (`ASB-GAP-02`)**: **`43 / 43`** mobile cards (`data-sector="UMRAH GROUP"`) truncate every flight time to `:00` (`01:35 → 0100`, `16:35 → 1600`). Always parse desktop DOM (`span.lap article.departure`, `data-sector !== "UMRAH GROUP"`)!
- **`P-13` Canonical Carrier & Live-Rules Authority Gate (`ASB-GAP-06`, `ASB-GAP-08`, `ASB-GAP-09`)**:
  - Prepend `SV` to `25 / 43` bare numeric group flight numbers (`739/734`, `801/800`, `727/722`, `723/726`) so `canonical_ticket_key` deduplicates 1:1 with SAER/KPT/UpSky/TN.
  - Preserve `13 / 43` Feb `ROD TRAVEL` **asymmetric `23-KG OB / 46-KG IB`** baggage (`P-10`).
  - On Live Sabre GDS, derive airline display name strictly from canonical IATA `validating_carrier` (fixes `"Qatar Ailine"` typo & `ET`/`EK` interlines mislabeled as `"PIA"`), and treat card refundability as indicative until confirmed by `ajax_fare_rules.php` (`OV 522/285` card said non-refundable while Live Fare Rules said Permitted No Fee!).
- **P0 Security Scrub (`SEC-02`, `CONST-SEC-03`)**: Discard `43/43` leaked live Saudia PNRs (`data-pnr_1`) and wholesaler names (`IDARA AL HARMAIN PVT LTD`, `ROD TRAVEL`) in parser RAM!

### 7. Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)
- **STRONG `KEEP + BUILD PURE-HTTP MCP` (`C:\dev\alsaboor-mcp` `:8797`, `~75%` code reuse from `kpttravels-mcp` / Pure-HTTP `upsky-mcp`)**:
  1. **Cron Drip Sync (`1 GET / 45 min`)**: Replaces SAER `portal_6a47f395` (`43` Saudia blocks) directly at zero 2FA friction (`E-111` `backup_standby`, `supplierTier: "direct"`, `priorityRank: 22`).
  2. **On-Demand Admin Live GDS Bridge (`D-03`) + Local Agent MCP Tools**: Gives Al Ramlah **Live Sabre GDS + Sabre NDC + 31-day JSON Calendar + Live Fare Rules** with **ZERO 2FA**!
