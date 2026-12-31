# Phase 2.7 — Group C2: Jinnah Travels & Upstream FUP (`jinnahtravel.com` + `fullumrahpackage.com` + `C:\dev\jinnah-travels-mcp` `:8791`)

**Verified Against**: `web/docs/vendors/jinnah/*` (`15` files, incl. 100% 44-chunk Next.js disassembly & `fullumrahpackage.com` live forensics) and `C:\dev\jinnah-travels-mcp\src\*` (`20` files)  
**Corporate Owner**: **Jinnah Travel & Tours (Pvt) Ltd.**, founded 2015, Sargodha HQ + Bahria Town, Lahore  
**Platform DNA**: Built by **invoXol Private Limited** on **Al Ramlah's exact modern stack** — **Next.js App Router (React 19, Base UI, Tailwind CSS v4, `Manrope` + `Noto Nastaliq Urdu`)** on Hostinger HCDN backed by **Node.js/Express + PostgreSQL + Redis** on Railway (`api.jinnahtravel.com`), fed at **`0 PKR` delta** by upstream wholesaler **`fullumrahpackage.com` (`FUP`)** (an **Arch Tech eTravel CRM** tenant wrapped in an invoXol Next.js facade behind Cloudflare — **100% separate** from Rahimia!). **ZERO login required on public API, ZERO 2FA, ZERO Chrome CDP (`~25 MB` RAM)!**

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **Our Largest Umrah Package Volume Powerhouse (`3,443` Active Packages / `205` Departure Groups / `7,631` Live Seats!)**:
  - Single-handedly exceeds KPT (`594`) + UpSky (`299`) + Rahimia (`305`) combined by nearly `3×`!
  - **Strongest Karachi (`KHI`: `737` pkgs) & Multan (`MUX`: `287` pkgs) + Massive Lahore (`LHE`: `2,419` pkgs)** footprint across **Saudia (`SV`: `2,469`)**, **PIA (`PK`: `516`)**, and **Airblue (`PA`: `458`)** (`0` ISB).
- **Upstream `fullumrahpackage.com` (`FUP`) Proven 1:1 (And 100% Independent of Rahimia!)**:
  - Cross-joining all `3,443` packages proves **`0 PKR` markup** between FUP and Jinnah (`100%` byte-for-byte identical adult `.99` prices, child/infant bands, and `4` complimentary Ziyarat gifts).
  - 5-point forensic diff proves FUP and Rahimia merely share the same commercial software vendor (**Arch Tech eTravel CRM**) with **`0` overlapping `UG-*`/`UP-*` IDs**, disjoint gateways/airlines, and `0` shared hotel DB records.
- **Hidden Upstream Asset (`205` Standalone Group Tickets + `311` Hotel Photos)**:
  - `jinnahtravel.com` hides flight-only tickets, **YET upstream `fullumrahpackage.com/api/tickets` (`175 KB` single JSON GET!)** exposes **`205 / 205` (`100%` live-priced, `7,623` seats)** matching standalone tickets (`LHE SV 181.5k–193k`, `KHI PK 145k–161k`, `KHI PA 137k–142k`, `MUX PA/SV 165k–186k`, **Infant `PKR 28,500`**!) — AND exposes the exact Airfare vs Land-Package decomposition (`packagePrice - ticket.adultFare`) plus **`311` hotel photos** across `23` folders!

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Fixed Umrah Packages (`with_flight`)** | **YES (P0 — Largest!)** | **`3,443` active packages (`UP-*`) across `205` active flight groups (`UG-*`), `7,631` live seats** (`LHE 2,419`, `KHI 737`, `MUX 287`; `SV 2,469`, `PK 516`, `PA 458`; durations `14N/18N/19N/20N/21N/28N`; Sharing **`PKR 225,099–439,899`**). **100% include 4 explicit `COMPLIMENTARY` Ziyarat gifts** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`). |
| **Group Tickets (Umrah RT Economy)** | **HIDDEN ON FUP (`205` blocks!)** | Not exposed on `jinnahtravel.com`, **live on upstream `fullumrahpackage.com/api/tickets`**: **`205` blocks (`7,623` seats)**, Adult `137k–193k`, Child `130k–177k`, **Infant `28,500 PKR`**! *(Owner commercial check required: do we have B2B ticket-only booking/commission terms with Jinnah/FUP?)* |
| **Hotel Catalog & Media** | **Reference Only (`0` nightly SAR rates)** | `19` API hotels (`16` active; `0` stars/lat/lon/rates in API) + `25` UI hotel galleries + `311` hosted photos on FUP `/api/hotels` (incl. `NAZEEL AL MASHAER - LAND PREMIUM` & `ARJAWAN MADINA`!). |
| **Land-Only Umrah / Live GDS / Calculator** | **NO** | Zero Land-Only packages, zero Live GDS, zero custom calculator rates. |

### 3. Closed-Form Pricing, Commission & Inclusion Ground Truth
- **Public Retail `.99` Pricing (`-20,000 PKR` Owner-Verified Offline Commission, `2026-12-24`)**:
  - `100%` of all `13,772` adult tier prices (`3,443 × 4`) end in `...99` PKR (`Sharing / Quad / Triple / Double`; **no `Quint`**).
  - Real offline B2B settlement deducts **`20,000 PKR`** per adult passenger (`commissionDeductionPkr = 20000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 20,000`) via Jinnah's Sargodha/Lahore desks — dropping Jinnah's cheapest Karachi Sharing package (`PKR 225,099`) to **`PKR 205,099` true net WITH 4 Ziyarats**!
- **100% Populated Real Family Tiers (`3,443 / 3,443` Packages!)**:
  - `childNoBed`: **`PKR 180,000 – 210,000`** (invariant across all `15–19` hotel combos on the same flight!)
  - `infant`: **`PKR 75,000 – 78,000`**
  - Child With Bed = Adult rate; `seatsNeeded = adults + children` (Infants = `0` seats).
- **Inclusions & Asymmetric Baggage**:
  - **Explicit in API**: Return flights + Makkah/Madinah hotels (`100%` `orSimilar: true`, Room Only, zero hotel meals!) + **4 `COMPLIMENTARY` Ziyarat gifts** (`Taif Ziyarat`, `Umrah from Taif`, `Makkah Ziyarat`, `Madina Ziyarat`) + Shuttle flags + per-leg checked baggage: **Saudia `23 kg` OB / `2×23 = 46 kg` IB (`147/147` SV groups!)**, **PIA `30/30 kg`**, **Airblue `20/20 kg`** (`1` LHE group `20/30 kg`!).
  - **Site-Wide Marketing Only (Not in API JSON)**: Umrah Visa, KSA Ground Transfers, Travel Insurance. Zero hotel meals, zero physical gift kits, zero Zamzam promise.

### 4. Auth, API Pacing & Critical `/groups` Collision Bug (`P-21`)
- **Public Unauthenticated REST API (`api.jinnahtravel.com`)**: `300 req/window` rate limit (`ratelimit-limit: 300`, no `ratelimit-reset` header), `0` cookies/2FA/CAPTCHA on read endpoints, pure HTTP (`~25 MB` RAM).
- **THE MASSIVE `100 / 205` HIDDEN GROUPS BUG (100% Solved!)**:
  - `GET /api/v1/groups?soldOut=false` returns ONLY **`105` of `205` active groups (`1,798 / 3,443` packages = `52.2%`, `3,254 / 7,631` seats = `42.6%`)**!
  - **Exact Proven Root Cause**: FUP's `205` groups share **`105` unique `PackageTitle` strings** (`"SV|20N|29JAN-18FEB|LHE-JED-LHE"`), and Jinnah's `/groups` query runs `DISTINCT ON (group_title) ORDER BY group_title, seats_available ASC, group_code ASC` — silently hiding **`100` active groups (`1,645` packages, `4,377` seats = `57.4%` of all live seats!)**, including **`55` cheaper groups** (all 3 cheapest `PKR 225,099` blocks `UG-101982`/`101983`/`101985`!) and **`47` different-flight departures**!
  - **Plus Pagination Trap**: `GET /api/v1/groups` clamps `page > totalPages` back to `totalPages` (infinite loop if not terminating on `page >= totalPages`)!
  - **Exact Fix**: Always run the full paginated `/api/v1/packages?soldOut=false&pageSize=60` sweep (58 pages, already pioneered in `web/`'s Phase 2 drip sweep!), use `GET /api/v1/filters?soldOut=false` (`2.9 KB`) for exact macro counts, and route interactive MCP searches through `/packages` (plus `?code=UP-1,UP-2` batch lookups & `alternatives[]` expansion)!

---

## 5. Deep-Dive: Why Jinnah's App Engineering Is Best-in-Class (10 Patterns to Evaluate for Al Ramlah V2!)

Because Jinnah (`jinnahtravel.com`) was built on **our exact stack (Next.js App Router + React 19 + Base UI + Tailwind v4 + PostgreSQL)** specifically for Pakistani Umrah buyers and sub-agents, it solves almost every UX flaw we saw on KPT and UpSky. Here are the **10 standout engineering patterns** and how each fits Al Ramlah V2:

| # | Jinnah Engineering Pattern | How Jinnah Built It | Verdict for Al Ramlah V2 |
| :-: | :--- | :--- | :--- |
| **1** | **Dual-View Catalog (`/group-packages` Lazy-Expand Flight Cards + `/umrah-packages` Flat Explorer)** | Combines KPT's flight-grouped departure cards (**lazy-expanding** `16–19` hotel combos on click via `?group=UG-*` instead of KPT's `4.58 MB` DOM dump!) alongside a flat 18-filter explorer with `useOptimistic` URL state and a top **Room-Tier Switcher (`Sharing\|Quad\|Triple\|Double`)** that flips every card & slider simultaneously. | **ADOPT (Core V2 Public + Admin UX!)** — Best of both KPT & Jinnah with zero DOM bloat. |
| **2** | **Dynamic Airline Brand Color Coding on Departure Cards** | Injects `--al` carrier theme variables (`SV` Emerald, `PK` Deep Green, `PA` Navy, `9P` Crimson, `FZ` Orange, `QR` Burgundy) onto group card accents so staff & pilgrims identify airlines in 0.2 seconds. | **ADOPT (Subtle Haramain-Compatible Carrier Badges)** — Keeps our locked `#0A2433` / `#FAF9F6` luxury aesthetic while giving instant carrier scanability. |
| **3** | **Full Poster Studio + Async Bulk Poster Books (`/posters`)** | Single/combined PNG (`1–12` departures) **OR** async **Bulk Poster Book (`up to 40 departures` → `.zip` or `.pdf`!)**; per-group selective hotel rows (`items: [{ groupCode, packageCodes }]`); `4` formats (`A4`, `SQUARE`, `STORY`, `LANDSCAPE`); `3` languages (`EN`, `UR`, `BILINGUAL`); `rooms[]` toggle; `table` vs `from` mode; `validTill` expiry date; `hideCodes: true`; custom headline/ribbon/notes; **live HTML preview before render**; plus **QR `?ref=posterCode` scan tracking (`poster_scan` analytics)**! | **ADOPT INTO ADMIN POSTER & PDF STUDIO (`D-06` / `D-09`)!** — Directly powers our 3 branded templates (`1080×1520` Single, Multi-Card Sheet, 3-Page Quotation PDF) + adds **Bulk Multi-Option PDF Book**, **EN/UR/Bilingual toggle**, **`validTill` expiry**, and **QR lead attribution**! *(Admin-only for Al Ramlah's own brand; not public white-label unless ever desired.)* |
| **4** | **1-Click In-Browser `<canvas>` Card Copy (`SnapshotButton`)** | Every package card has a `"Copy"` button that renders a crisp PNG onto `<canvas>` and writes straight to OS clipboard for 1-second WhatsApp pasting — zero server roundtrip! | **ADOPT (Both Admin & Public!)** — Instant WhatsApp sharing of any package card with Al Ramlah's branding & phone number! |
| **5** | **Live Family Price Calculator + Sibling `alternatives[]` Table** | Package detail page computes `adults×unit + children×childNoBed + infants×infant` live with seat-cap warning (`adults + children <= seatsAvailable`), pre-fills WhatsApp/Lead Form, AND lists all **`15–18` sibling hotel combinations on the exact same flight** directly below! | **ADOPT (Core V2 Public Package Detail & Admin Quote Builder!)** — Huge conversion booster when a pilgrim likes the departure date but wants a closer/cheaper hotel! |
| **6** | **Optimistic Concurrency (`HTTP 409`) on Lead / Quote Submission** | Sends `expectedUnitPrice`; server re-checks live price & seats in a DB transaction and returns `409` (`PRICE_CHANGED`, `SEATS_LOW`, `SOLD_OUT`, `ROOM_UNAVAILABLE`) with refreshed quote & *"Confirm new price and send"* UX. | **ADOPT (`D-10` Law #9 Live Drift Check!)** — Zero awkward "sorry the website price was old" phone calls! |
| **7** | **Cross-Tab Shortlist (`50`) + Side-by-Side Compare (`3`)** | `useSyncExternalStore` syncs saved/compared packages across tabs; `/compare` highlights **"Lowest Price"** and **"Closest to Haram"** and batch-refreshes live availability (`?code=...`), flagging expired departures. | **ADOPT (Public `/compare` + Admin Customer Multi-Option Quote Picker `D-06`!)** — Same engine lets families compare 3 packages on the storefront AND lets staff assemble a 3-option Customer Quotation PDF in 3 clicks! |
| **8** | **Price & Seat Drop Alerts (Double-Opt-In Tokenized)** | Pilgrims set a `targetPrice` alert via WhatsApp/Email on a city/month/package, with 2-step `/alerts/confirm?token=...` click protection so email link pre-fetchers never falsely trigger it. | **OPTIONAL PHASE-2 GROWTH FEATURE** — Great lead-capture moat once core V2 launches! |
| **9** | **Bilingual English (`LTR`) + Urdu (`RTL`, `Noto Nastaliq Urdu`)** | Clean `jt_lang` cookie switch with `router.refresh()` and zero URL duplication, translating cities, room tiers, and Ziyarat names cleanly. | **EVALUATE WITH OWNER** — Massive trust & conversion advantage for Pakistani Umrah families & older pilgrims (can phase into V2 cleanly!). |
| **10** | **Network-Only PWA Service Worker (`sw.js`) + Zero Third-Party Tracking Bloat** | Explicitly caches ONLY `/offline.html` + `/logo.webp` so live prices/seats are NEVER served stale, while avoiding heavy third-party pixels on cold load. | **ADOPT (`CONST-SEO-04` CWV Win!)** — Keeps mobile Core Web Vitals blazing fast on Pakistani 4G! |

---

## 6. Audit of Existing `C:\dev\jinnah-travels-mcp` (`:8791`) & New Invariants (`P-21`..`P-23`)

- **Already Built Well**: Pure HTTP (`~25 MB` RAM, zero CDP, zero 2FA), strict GET-only allowlist, `pageSize=60` clamping, `rows: false`, `code` batch param, `/filters` schema, `alternatives[]` expansion, complimentary Ziyarat extraction, and `web/`'s 2-phase `/packages` sweep recovering all `100` hidden groups.
- **New Invariants & Fixes Needed in V2 (`P-21`..`P-23`)**:
  - **`P-21` Never Trust Upstream Grouped-View Dedup Blindly**: Jinnah's `/groups` hides **`48.8%` of groups (`57.4%` of seats)** via `PackageTitle` collision AND clamps `page > totalPages`. Always ingest from the atomic `/packages` sweep (terminating on `page >= totalPages`) and route interactive MCP searches through `/packages` + `/filters`!
  - **`P-22` Distance Unit Typo Tolerance (`MERTER` / `METRE` / `METER`) & Landmark Preservation**: FUP's `"850 MERTER IBRAHIM KHALIL ROAD"` breaks Jinnah's strict regex (`Zad Al Bait` loses its `850 m` distance!). V2 parsers must match `/m(?:e?t(?:er|re)|erter)s?/i` AND preserve street/gate landmarks (`Ibrahim Khalil Rd`, `Markazia`, `Gaza Side`) on canonical hotel records.
  - **`P-23` Commission Default Reconciliation (`20,000 PKR`)**: Ensure V2 `suppliers` seeds Jinnah's verified **`commissionDeductionPkr = 20,000`** (`trueNet = portalPrice - 20,000`, `priceBasis: "gross_commissionable"`), strip dead `quint` plumbing, and keep Room Only / `4` complimentary Ziyarat gifts explicitly modeled.

### 7. Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)
- **MUST-KEEP TIER-1 CORNERSTONE (`C:\dev\jinnah-travels-mcp` `:8791`, ALREADY Pure HTTP `~25 MB` RAM!)**:
  - Unrivaled **`3,443` Umrah packages / `205` flight groups / `7,631` seats**, #1 Karachi coverage, real 100%-populated `childNoBed` & `infant` tiers, and **4 Complimentary Ziyarat gifts** (`Taif + Umrah from Taif + Makkah + Madina`)!
  - **Bonus Upgrade Question for Owner**: Upstream `fullumrahpackage.com/api/tickets` exposes **`205` live standalone flight tickets (`PKR 137k–193k`, Infant `28,500`)** — worth confirming whether Al Ramlah can book standalone flight-only tickets through Jinnah Travels!
