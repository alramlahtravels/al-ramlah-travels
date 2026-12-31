# Phase 2.2 — Group B1: KPT Travels (`b2b-kpttravels.com` + `kpttravels.com` + `kpttravels-mcp` `:8793`)

**Verified Against**: `web/docs/vendors/kpttravels/*` (`16` files) and `C:\dev\kpttravels-mcp\src\*` (`20` files)  
**Corporate Owner**: **Kahror Pacca Travels Pvt Ltd** (`KPT Travels`), Blue Area, Islamabad (Southern Punjab / Multan hub specialist; 4 banks: HBL, Meezan, UBL, Alfalah)  
**Platform DNA**: **Journey Online PHP/MySQL (`hws`, Quartet #2)** overlaid with KPT custom UIs (`/agent-login.php` with **mandatory Google Authenticator TOTP 2FA**, `/package2/index.php`, `/flights/index.php` **Travelport GDS**) + static `136 KB` SPA at `kpttravels.com`.

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **100% Independent Tier-1 Direct Airline-Allotment Originator (`0 / 689` SAER mirror, `0` TFC overlap)**: Hidden accounting fields prove direct airline group accounts:
  - **`1081 SAUDI AIRLINE`** (`23` `SV` blocks, `284` seats)
  - **`2461 PIA PSA ADVANCE EMD 2025`** (`18` `PK` blocks, `251` seats)
  - **`1055 R/A AIR BLUE (GROUPS)`** (`25` `PA` blocks, `487` seats)
- **100% Multan (`MUX`) Hub Specialist**: Every single one of KPT's `66` Umrah departures flies out of **Multan (`MUX`)** — including **`18` unique direct PIA `MUX-MED-MUX` flights landing straight in Madinah (`MAD → MAK → MAD`, `30+7 KG`)** and long **`27d` / `28d`** stays unavailable on UpSky or TravelNetwork!
- **Direct Price Leadership**: On all **`9` overlapping Saudia `MUX-JED-MUX` (`SV801/SV800`) dates**, KPT Ticket-Only (`182k`/`187k`) **beats SAER by `-2,000` to `-3,000 PKR`** on `8/9` portal pairs and ties SkyPass on `1/9`.

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Fixed Umrah Packages (`with_flight`)** | **YES (P0)** | **`66` flights / `594` hotel combos (`66 × 9`) / `2,241` priced cells (`135` omitted) / `1,022` seats** — 100% `MUX`, `20d/21d/27d/28d`, 3-leg `MAK→MAD→MAK` (`JED`, `48`) & `MAD→MAK→MAD` (`MED`, `18`). Single `4.57 MB` GET (`/package2/index.php`)! |
| **Ticket + Visa + Transport (No Hotel)** | **YES (Unique!)** | **`66` departures** (`/quick-package/confirm-package-old.php`): `PKR 233,250–261,500` Adult (`s_price + 41,250`), Infant `PKR 66,000`. |
| **Group Tickets (Economy)** | **YES (P0)** | **`66` RT Umrah Ticket-Only** (`162k–190k` Adult, Child `-15k to -20k`, Infant `30k` — extracted from the **same** `/package2/index.php` GET!). `/all-departure-umrah.php` is empty; `/all-departure.php` has only `1` corrupt OW row (`AG-915` — **quarantine**!). |
| **Contracted SAR Hotel Rates** | **YES (P1 — Feeds `D-10`!)** | **`37` live SAR rows (`24` Makkah / `23` unique IDs + `13` Madinah)** at **`df_roe = 75.00 PKR/SAR`**: `Sharing` (`7–60 SAR` per bed) + `Double..Quint` (`35–592 SAR` per room) + hidden **`Hexa`** (`ajax_index.php`). *(Includes junk rows like `KPT SPECIAL`, `MAKKAH CASH HOTEL OUT SOURCE` that `D-10` Gate #4 filters!)* |
| **Transport Rates** | **YES (P2 — Feeds `D-10`!)** | **`6` live SAR routes** across `3` active vehicles (`Staria`, `Car`, `Economy Bus`, `200–920 SAR` sell; `trate.php` leaks buy `300→340`, `360→380`; extreme `2.42×` asymmetric `JED→MAK 380` vs `MAK→JED 920`!). |
| **Visa Rates** | **YES (P2 — Feeds `D-10`!)** | **`3` Calculator tiers** (`ONLY VISA 585/530 SAR`, `3 MONTH 600/550 SAR`, `WITH ACCOMMODATION 850 SAR`) + bundled package visa **`550 SAR` (`41,250 PKR`)** with sharing bus (`Infant 480 SAR = 36,000 PKR`). |
| **Live On-Demand GDS Flights** | **YES (Admin Desk `D-03`!)** | **`/flights/index.php`** (**Travelport GDS**, `one_way`, `round_trip`, `multi_city`, `Economy / Business / First-Class`, `refundable` flag, baggage, layovers) — ALREADY coded in `C:\dev\kpttravels-mcp\src\site\flights.ts`! |
| **Land-Only Umrah** | No | `0` land-only packages. |

### 3. Closed-Form Pricing & Commission Math (`0.00 PKR` Error)
- **Fixed Exchange Rate**: `df_roe = 75.00 PKR/SAR` across hotels, visas, and transport.
- **The Dual-Margin Split (Explains KPT's `25,000 PKR` Offline Commission!)**:
  - **Ticket-Only (`confirm-ticket-only.php`)**: Only `+3k–7k PKR` above airline buy (`SV 177k→182k`, `PK 172k→175k`, `PA 157k→164k`) → **`0` fixed commission deduction** (variable desk confirmation). Discounts Child `-15k to -20k` and Infant `30,000 PKR`.
  - **Full Hotel Packages (`/package2/index.php`)**: Switches internal airfare to `s_price` (`+30k–35k` above buy: `SV 212k`, `PK 202k`, `PA 192k`) + `visa_sell_pkr = 41,250` (`550 SAR` w/ sharing bus) + `Σ(room_sar × nights × 75) ÷ {5, 4, 3, 2}`. **Owner-Verified Offline Commission**: **`-25,000 PKR` deducted on complete Umrah packages** (`trueNet = portalPrice - 25,000`, `commissionDeductionPkr = 25000`).
- **Cheapest Infant Umrah Rate Across All Audited Vendors**: **`PKR 66,000`** (`36k` infant visa + `30k` infant ticket) — beats UpSky (`72k`), SAER (`72.2k`), TravelNetwork (`70k–90k`), and Jinnah (`75k–78k`)!
- **Hotel Room Rules**: `Full Package` children with bed pay `100%` adult price (`jsHasChild = false`; zero CWB rate). Double/Triple/Quad use whole-room `guestsPerCard` multiples (`2×`/`3×`/`4×`). Zero hotel meals (Room Only) and zero Ziyarat included.

### 4. Auth, 2FA, Pacing & Anti-Ban Profile
- **Pure HTTP (`usesCdp: false`)** on Hostinger `hws`, **`1` single GET (`/package2/index.php`) every 45m** covers ALL `66` packages + `66` Ticket-Only fares + **3 GETs every 12h** for SAR hotels & transport (`<= 3 req/hr` steady state!).
- **Mandatory Google Authenticator TOTP 2FA**: 2-step `/agent-login.php` → 6-digit `2fa_code` + `trust_device=1` (24-hour trusted-device cookie). Supports either **Mode A (automated base32 `KPT_TOTP_SECRET` in `site/totp.ts`)** or **Mode B (once-a-morning `npm run login` 24h cookie)**. **0 retries** on failed 2FA (`60m` cooldown).
- **Critical Login Bug (`KPT-BUG-01`)**: Post-login redirect lands on `/index.php` which throws **HTTP `500`** at `<!-- Payment Alert Modal -->`! MCP MUST disable auto-redirect and verify session directly against `/package2/index.php`.

### 5. Unique Features Worth Adopting into Al Ramlah V2
1. **3-Mode Flight Offer Model**: Showing **Ticket-Only**, **Ticket + Visa + Transport**, and **Full Hotel Packages** cleanly side-by-side on the same departure flight!
2. **Direct Madinah (`MAD → MAK → MAD`) Itinerary Badge**: Highlighting PIA's direct Multan→Madinah flights prominently (saves pilgrims a 5-hour Jeddah→Madinah bus ride!).
3. **Contracted Live SAR Hotel + Transport + Visa Feeds**: One of only 3 vendors (`KPT`, `SAER`, `TFC`) giving real live SAR hotel rates into our `D-10` Best-Price Quote Builder!
4. **Live Travelport GDS Backup (`flights.ts`)**: Provides a third independent Live GDS feed alongside `TravelsNetwork` (6-provider) and `Al-Saboor` (Sabre GDS+NDC) — including `First-Class` & `refundable` fare filtering!

### 6. Audit of Existing `C:\dev\kpttravels-mcp` (`:8793`)
- **Already Built**: Pure-HTTP `package2` + hotel/transport/visa parsers, TOTP 2FA (`site/totp.ts`), canary probe (`confirm-package-old.php`), **AND** `searchKptLiveFlights()` (`site/flights.ts` — Travelport `one_way`/`round_trip`/`multi_city`, `Economy/Business/First-Class`, `refundable` flag!).
- **V2 Upgrades Needed**:
  1. Wire `flightsSearch` (`:8793`) into V2's Droplet loopback **Admin Live GDS Bridge (`D-03`)** as a live Travelport source.
  2. Emit structured **tier-granular `D-10` hotel/visa/transport rate cards** (splitting `NAJMA KHALEEJ` clean per-tier, reading `Hexa` optionally, scrubbing `KPT SPECIAL` / `MAKKAH CASH HOTEL OUT SOURCE` / `8.00 Meters`, and NEVER ingesting leaked `buying` fields!).
  3. Thin-adapter cleanup (`D-11`): keep MCP tools working for local AI queries while centralizing markup/formatting in `web/`.

### 7. Critical Edge Cases & New Package Invariants (`P-04`..`P-06`)
- **`P-04` Seat Double-Field Trap**: Hidden `name="seats"` is total block size (`19/20/30`), whereas `.pk-card[data-seats]` is **remaining seats** (`1,022` total). Always read `.pk-card[data-seats]`!
- **`P-05` Carrier-vs-Flight-Prefix Gate**: `AG-915` on `/all-departure.php` labels AirSial `PF746` as `AIR ARABIA` (`G9`) with mismatched desktop (`13:54`) vs mobile (`1300`) times & empty baggage → **quarantine on prefix mismatch**!
- **`P-06` Stay-Night Span & Same-Airport Return Gate**:
  - `pkg 904 / entry 4993` has a **`68 Nights`** Makkah typo inside a `20d` trip (inflating Double to `PKR 876,500`) → quarantine when `|sum(stayNights) - durationDays| > 2`!
  - `pkg 953` (`2027-02-01` `PK715/716`) renders corrupted `MUX-MED-MED` (`MED→MED` return) → repair deterministically from `data-sector` + warn, or quarantine!
- **`135` Omitted Tier Cells (`7` packages)**: Keep omitted cells `null` (`CONST-DOM-03` `"On Request"` — never interpolate!).
- **P0 Security Scrub**: `101–137` hidden inputs leak live PNRs, buy costs, and supplier IDs — strip completely in parser RAM (`CONST-SEC-04`).
- **Sync Verdict**: **P0 SCHEDULED DRIP SYNC (`:8793`, Rank `18`, Pure HTTP w/ TOTP 2FA) + P1 ADMIN LIVE GDS BACKUP (Travelport) + P1 `D-10` HOTEL/VISA/TRANSPORT RATE FEED!**

---

## 8. KPT UI/UX Design Patterns to Adopt (and Surpass) in Al Ramlah V2 *(Owner Review — 2026-12-30)*

The Owner highlighted KPT's `/package2/index.php` layout (and its group-ticket / flight-search conventions) as a gold-standard operational UX for Umrah agents. Here is the exact anatomy of **why KPT's dashboard works so well** and **how Al Ramlah V2 will adopt its strengths while eliminating its flaws**:

| KPT UX Element | Why It Feels Effortless for Agents | How Al Ramlah V2 Adopts & Surpasses It |
| :--- | :--- | :--- |
| **1. Flight-Grouped Master Card + Expandable Hotel Matrix (`.pk-card` → `.pk-hlist`)** | Groups all `9` hotel combos (`Package 1..9`, Economy Shuttle → Near-Haram) **underneath ONE flight departure card** instead of repeating the same flight `9` times in a bloated flat table. Agents scan `66` flights in seconds, then expand the exact date they want. | Adopt **Flight-Grouped Accordion Cards** as the default view in both **Admin Inventory (`D-13` Workspace 3)** and the **Public Umrah Packages Matrix** — powered by fast server queries/pagination instead of KPT's sluggish `4.58 MB` / `29,332`-node HTML dump! |
| **2. Instant 3-Track Action Stack on Every Flight Card** | Right side of each flight card shows **Ticket Only**, **Ticket + Visa + Transport**, and **Full Hotel Packages (`Starts from...`)** on the exact same departure row — answering all 3 buyer intents without switching pages. | Render a unified **3-Track Offer Strip** per flight departure whenever a flight supports Ticket-Only, Ticket+Visa+Transport, and Full Hotel Packages — automatically stitching best-price legs across **all 8+ synced vendors** (not just one supplier!). |
| **3. Sticky Left Multi-Facet Filter Sidebar** | Duration, Airline, Sector, Max-Price Slider, Min-Seats, Search, and Top-Right Sort (`Date`, `Price Low/High`) stay permanently visible while scrolling cards. | Build a clean sticky Haramain Filter Rail in both Admin Inventory and Public Catalog (`Gateway City`, `Arrival JED/MED`, `Duration`, `Airline`, `Max Price`, `Min Seats`, `Vendor` [Admin-only], `Hotel Distance`). |
| **4. 9-Row Side-by-Side Hotel Tier Matrix** | Inside the expanded drawer, every combo row cleanly shows: Tier Badge (`Package 1..9`), Makkah Hotel + Nights + Distance/Shuttle, Madinah Hotel + Nights + Distance, and all **4 occupancy price pills (`Sharing / Quad / Triple / Double`)** side-by-side. | Upgrade rows to support **all 5 tiers (`Sharing / Quint / Quad / Triple / Double`)** + `Child Without Bed` / `Infant` tooltips, `Direct Madinah (MED)` arrival badge, and `super_admin`-only best-vendor net-cost hover pill (`T-061` redacted for staff/public). |
| **5. 1-Click Poster Button on Every Flight Card (`.pk-poster-btn`)** | Copies the expanded flight + hotel matrix straight to OS clipboard as a PNG (`html2canvas`) so an agent can `Ctrl+V` into WhatsApp in 2 seconds. | **Huge V2 Upgrade (`D-06` / `D-09`)**: KPT's poster leaks KPT branding and raw B2B rates with zero markup. Al Ramlah V2 puts a **1-click Poster / Quote button** on every flight card & hotel row that opens our **Branded Al Ramlah Poster & PDF Studio** (pre-loaded with retail markup, Haramain Gold/Teal `1080×1520` 4K or 3-page A4 PDF, selective combo picker, and 1-click Copy Image / Download). |
| **6. Color-Coded Monthly Fare Calendar (`/flights/fare_calendar.js`)** | Colors calendar dates into `cheap / average / expensive` tiers with compact fare labels (`68.3k`, `185k`) before submitting a live GDS search. | Adopt a **3-Tier Price Heat Calendar** inside our **Admin Live GDS Search (`D-03`)** (combining `TravelsNetwork /calendarFares` + `KPT` + `Al-Saboor`) AND on our **Group Tickets** departure calendar! |
| **7. Modular Split Voucher Modes (`add-umrah-booking-split.php`)** | Separates fulfillment cleanly into `Full Package`, `Hotel Only`, `Visa Only`, `Transport Only`, `Visa+Transport`, `Visa+Hotel`. | Maps cleanly onto our **`D-05` Multi-Vendor Fulfillment Legs** (each booking can mix Airline Ticket from Vendor A + Visa/Transport from Vendor B + Hotel from Vendor C with separate supplier payables & hold timers). |
| **8. Single Unified Shell (Fixing KPT's 4-Shell Fragmentation)** | KPT suffers from 4 mismatched themes (`package2` modern shell vs `500` crash on `/index.php` vs old blue `/all-departure.php` with `0` Umrah rows vs AdminLTE `/users/*`). | Al Ramlah V2 uses **ONE cohesive Haramain Light UI (`DESIGN.md`)** across Umrah Packages, Group Tickets (Return + One-Way), Land-Only, Custom Builder, Live GDS, and Customer Quotes — zero dead pages or shell whiplash. |

---

## 9. Sanctioned 2FA Automation Path (No Device Extraction Needed)

- **Why Microsoft Authenticator cannot & must not be extracted via ADB**: Android sandboxes `com.azure.authenticator` with `allowBackup="false"` and hardware-backed Android Keystore encryption, and bypassing app sandboxes/credential stores is strictly off-limits.
- **Clean Official Solution (Permanent Fix for 24-Hour Re-Login)**:
  1. Contact KPT 24/7 Support (**`+92 304 111 1326`** / WhatsApp **`+92 324 882 1111`** / **`Support@kpttravels.com`**) and request a one-time **2FA / Google Authenticator reset** on our authorized B2B agency account (also verify whether `/users/my-profile.php` exposes a self-service 2FA reset button).
  2. When KPT displays the fresh 2FA setup QR code + plaintext base32 setup key, **scan the QR into your phone** AND **store the same base32 key in our encrypted vault as `KPT_TOTP_SECRET`**.
  3. Because RFC 6238 TOTP is deterministic from the shared seed, both your phone and `kpttravels-mcp` (`src/site/totp.ts`) will generate identical 6-digit codes automatically forever — permanently eliminating the 24-hour manual code prompt via the 100% sanctioned KPT setup flow.
