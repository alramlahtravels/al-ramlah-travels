# 01 — Business Model, Pricing Economics, Hold Rules & TFC/SAER Supply-Chain Proof

> **Primary Evidence**: All pricing distributions, empirical partner discounts, Child/Infant billing rules, live auto-cancel hold durations, bank accounts, and cross-vendor pass-through proofs below are derived 100% offline from the `2026-12-28 UTC` read-only capture of `https://www.alhaidertravel.pk` (`summary.json`, sanitized `10-groups-all.json`, `27-postman-api-docs.json`, `03-dashboard.html`, `13-bank-details.html`, `20-booking-create-3840.html`, `22-ledger-report.html`, `09-vue-components-source.txt`, and `cross-vendor-proof.json`). Every airline PNR (`<REDACTED_PNR>`), bank account number (`<REDACTED_ACCOUNT>`), third-party passenger record, and credential is redacted; booking statistics are strictly aggregate-only.

---

## 1. Corporate Identity, Market Positioning & Supply-Chain Role

- **Corporate Entity**: **AL-HAIDER INTERNATIONAL TRAVELS & TOURS** (branch label inside Trade Partner notice modal: **`AL-HAIDER TRAVELS LYP`**), headquartered in **Faisalabad (`LYP`), Punjab, Pakistan**:
  - **Public Header / Footer Address**: `7/8 New Civil Lines Regency Road Faisalabad.` (Note: the embedded Google Maps iframe on `/contact` queries `40/8 6-b ground floor new civil line, Regency Rd, Faisalabad, Punjab, Pakistan` — same Regency Road Civil Lines travel-trade hub as Faisalabad peers `travelnetwork.pk` and `upsky.pk`).
  - **Group Sales & Support Desk**: `0322 8665452` (primary mobile listed across header, footer, `/contact`, and trade modal) and `0300 7205751` (secondary mobile inside Trade Partner notice modal) · Corporate Email: `groupsalhaider@gmail.com`.
  - **Sister Manpower Entity**: Bank account row `#8` on `/admin/bank_details` is titled **`TABARUK MANPOWER`** (`Allied Bank Limited (ABL)`, `0665-15 Club Rd Faisalabad`), indicating an affiliated overseas employment / manpower recruitment business — which directly explains Al-Haider's **100% One-Way KSA & UAE worker/ex-pat group-seat specialization** (`21` KSA One-Way + `1` UAE One-Way; `0` Umrah round-trips).
- **Single-Portal Scope (Zero Sister GDS / Zero Umrah Packages)**:
  - Unlike Travel Network & Tours (which splits Group Tickets/Umrah on `travelnetwork.pk` from 6-provider Live GDS/NDC on `travelsnetwork.pk`) or TFC Tours (5 portals + IATI GDS), Al-Haider operates **a single Laravel portal** (`https://www.alhaidertravel.pk` & apex `https://alhaidertravel.pk` serving the exact same application).
  - **Zero** live Umrah packages (`0` on `/packages`; `packages` CRUD is a generic B2C brochure table), **zero** live GDS/NDC flight search, and **zero** Hotels, Visas, Transport, Ziarat, or SAR calculators exist anywhere on the portal or in its `2.01 MB` frontend bundle.
- **Tier-1 Direct Consolidator & API Wholesaler (`55.4%` API Distribution)**:
  - Al-Haider holds **hard-risk direct airline group seat blocks** under its own distinct airline PNRs (proven via `group 3826` `PEW-RUH F3-658` holding a completely different PNR from MCT's overlapping `tfcId 12988` block on the exact same flight/date).
  - Rather than relying solely on manual web portal bookings, Al-Haider distributes live group inventory wholesale via its **official public Laravel Bearer REST API** (`https://alhaidertravel.pk/api/*`, documented at `https://documenter.getpostman.com/view/7529188/2sAYdioVWw`, published `2025-03-03T18:43:42Z`).
  - **Empirical Channel Split (`n = 166` Historical Bookings Across `14` Active Blocks)**:
    - **`source: "api"`**: **`92 / 166` (`55.4%`)** of bookings (`106 / 196` passengers = `54.1%`) originate programmatically from downstream B2B API aggregators (specifically TFC Tours, SAER.PK, and partner portals).
    - **`source: "direct"`**: **`74 / 166` (`44.6%`)** of bookings (`90 / 196` passengers = `45.9%`) originate directly through Al-Haider's web portal (`www.alhaidertravel.pk/admin`).

---

## 2. Pricing Model, Dynamic Yield Escalation & Empirical Partner Discounts

### 2.1 Net Portal Pricing Structure & Price Distribution (`22` Live Blocks)

- **Displayed Price Basis**: `group.price` is an integer PKR fare per adult seat (`100%` exact **`PKR 1,000` multiples** across all `22 / 22` active blocks).
- **Hidden Wholesale Cost (`purchase_price`)**: While `groups-create` (`mod 1601`) and `groups-edit` (`mod 7817`) include an admin `purchase_price` field, **all `22 / 22` live agent API rows return `purchase_price: null`** (properly suppressed in agent output — unlike `travelnetwork.pk`, which leaks `purchase_price` on `74/233` rows!).
- **`price_on_call` Flag**: Supported (`0`/`1`), rendering `"On Call"` instead of PKR fare when enabled; **`0 / 22`** live blocks have `price_on_call: 1`.
- **No Tiered `price_details` Slabs**: Unlike `travelnetwork.pk`'s 3-slab `group_price_details` table, Al-Haider stores a **single flat `group.price` column** per block and manually raises `group.price` upward as seats sell out.

| Segment / Airline | Live Blocks | Min (PKR) | P25 (PKR) | **Median (PKR)** | Mean (PKR) | P75 (PKR) | Max (PKR) | Avail / Orig Seats |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **`KSA ONEWAY`** | **`21`** | `92,000` | `98,000` | **`108,000`** | `104,524` | `110,000` | `112,000` | `59 / 136` |
| **`UAE`** (`ISB-DXB` `PF-784`) | **`1`** | `84,000` | `84,000` | **`84,000`** | `84,000` | `84,000` | `84,000` | `3 / 3` |
| **`UMRAH` / `MUSCAT`** | `0` / `0` | — | — | — | — | — | — | `0 / 0` |
| **`OV` — Salam Air** *(2-leg via `MCT`)* | `8` | `92,000` | `98,000` | `107,000` | `103,250` | `110,000` | `110,000` | `27 / 58` |
| **`PF` — Air Sial** | `7` | `84,000` | `95,000` | `108,000` | `102,000` | `110,000` | `110,000` | `19 / 39` |
| **`XY` — Flynas** | `4` | `106,000` | `108,000` | `109,000` | `108,500` | `110,000` | `110,000` | `8 / 19` |
| **`9P` — Fly Jinnah** | `2` | `95,000` | `95,000` | `96,500` | `96,500` | `98,000` | `98,000` | `6 / 6` |
| **`F3` — flyadeal** | `1` | `112,000` | `112,000` | `112,000` | `112,000` | `112,000` | `112,000` | `2 / 17` |
| **All Active Blocks (`2026-12-30` → `2027-01-23`)** | **`22`** | **`84,000`** | **`98,000`** | **`108,000`** | **`103,591`** | **`110,000`** | **`112,000`** | **`62 / 139`** |

### 2.2 Dynamic Yield-Management Fare Escalation (`12 / 14` Active-Booking Blocks)

Aggregate analysis of timestamped booking fares across `10-groups-all.json` proves Al-Haider actively yield-manages seat prices upward by **`+6,000` to `+20,000 PKR`** as departure nears and inventory tightens:

| Group ID | Carrier & Sector | Dept Date | Observed Historical Booking Fare Ladder (PKR) | Live Price (`Dec 28`) | Total Span | Bookings (`direct` / `api`) |
| :-: | :--- | :---: | :--- | ---: | ---: | :---: |
| **`3498`** | `OV` `ISB-MCT-RUH` | `2027-01-01` | `78k` (`Oct 10`) → `82k` → `85k` → `88k` (`Dec 22`) → `94k` (`Dec 24`) → `98k` | `94,000` | **`+20,000`** | `20` (`6` / `14`) |
| **`3500`** | `OV` `ISB-MCT-RUH` | `2027-01-08` | `75k` (`Oct 09`) → `82k` → `85k` → `88k` (`Dec 18`) → `92k` (`Dec 25`) | `92,000` | **`+17,000`** | `9` (`3` / `6`) |
| **`3826`** | `F3` `PEW-RUH` | `2026-12-30` | `100k` (`Dec 06`) → `98k` → `95k` (`Dec 23`) → `98k` → `102k` → `105k` → `108k` → `110k` | `112,000` | **`+17,000`** | `41` (`29` / `12`) |
| **`3499`** | `OV` `ISB-MCT-RUH` | `2027-01-04` | `82k` (`Oct 12`) → `85k` → `88k` (`Dec 22`) → `92k` (`Dec 24`) → `95k` (`Dec 26`) | `98,000` | **`+16,000`** | `8` (`2` / `6`) |
| **`3856`** | `PF` `ISB-RUH` | `2026-12-30` | `98k` (`Dec 17–22`) → `100k` (`Dec 24`) → `102k` (`Dec 24–25`) → `105k` (`Dec 26`) → `107k` → `109k` | `109,000` | **`+11,000`** | `22` (`8` / `14`) |
| **`3857`** | `PF` `ISB-RUH` | `2026-12-31` | `98k` (`Dec 18–22`) → `102k` (`Dec 24–25`) → `108k` (`Dec 28`) | `108,000` | **`+10,000`** | `9` (`3` / `6`) |
| **`3748`** | `XY` `LHE-RUH` | `2027-01-03` | `98k` → `102k` → `108k` | `110,000` | **`+12,000`** | `8` (`3` / `5`) |
| **`3721`** | `XY` `ISB-RUH` | `2027-01-01` | `98k` (`Dec 22`) → `100k` (`Dec 22`) → `106k` (`Dec 28`) | `106,000` | **`+8,000`** | `7` (`3` / `4`) |

- **USD FX Escalation Warning (`#modalInfo`)**: The dashboard Trade Partners modal explicitly stipulates: **`"1) Make the payment on time if the USD Increase The fare will be Increase."`** — confirming fares are unhedged against PKR/USD depreciation until confirmed and paid.

### 2.3 Empirical Partner Discount Economics (`PKR 2,000` – `2,500` Off List Fare)

Although `bookings-create` displays zero automatic commission line-item and new agents like Al Ramlah (`#3668`) see list fare, aggregate forensics across all **`196` historical passenger rows** (`bookings-show` admin permission `can_discount_in_bookings`) prove Al-Haider routinely applies **back-office / preferred-partner discounts of `PKR 2,000` to `PKR 2,500` per adult ticket** on **`80 / 196` (`40.8%`)** passenger rows across **both `direct` and `api` channels**:

| Discount Tier (PKR) | Total Pax Rows | Share of Discounted Rows | `direct` Channel | `api` Channel | By Booking Status (`Confirmed` vs `Canceled`) | Commercial Interpretation |
| ---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`2,000 PKR`** | **`69`** | `86.3%` | `37` | `32` | `66` Confirmed (`1`) · `3` Canceled (`3`) | **Standard Preferred B2B Partner Discount** (matching Travel Network's `2,000 PKR` KSA/UAE ticket commission!). |
| **`2,500 PKR`** | **`8`** | `10.0%` | `1` | `7` | `3` Confirmed (`1`) · `5` Canceled (`3`) | **High-Volume / Strategic API Partner Discount** (heavily weighted to `api` channel — `7/8`). |
| **`1,500 PKR`** | **`1`** | `1.3%` | `1` | `0` | `1` Confirmed (`1`) | Isolated ad-hoc desk concession. |
| **`84,000 PKR`** | **`2`** | `2.5%` | `2` | `0` | `2` Confirmed (`1`) | **Infant Fare Override** (`102,000` adult list fare − `84,000` discount = **`PKR 18,000` net infant fare** on Air Sial `group 3857`). |
| **`0 PKR`** *(No Discount)* | `116` | — | `49` | `67` | Mixed (`Hold`/`Confirmed`/`Canceled`) | Standard portal list fare (note: most `Hold` and auto-canceled `api` bookings never reach admin confirmation where manual discounts are posted). |
| **Total Historical Pax** | **`196`** | **`80` discounted (`40.8%`)** | **`90` (`41` disc = `45.6%`)** | **`106` (`39` disc = `36.8%`)** | — | **Actionable Negotiation Lever**: Al Ramlah should negotiate **`PKR 2,000–2,500` direct partner discount** with Al-Haider's Faisalabad desk (`0322 8665452`). |

### 2.4 Child & Infant Seat Allocation & Fare Rules

| Passenger Class | Seat Consumption Rule (`bookings-create` `mod 3022`) | Billing & Fare Rule (Empirically Proven in `10-groups-all.json`) |
| :--- | :--- | :--- |
| **Adult** | Consumes **`1` seat** (`adults + child <= available_seats`). | Billed at `group.price` (`PKR 84,000`–`112,000`), eligible for manual `PKR 2,000–2,500` partner discount upon confirmation. |
| **Child** (`title: "CHD"`) | Consumes **`1` seat** (`r = adults + child`, verified against `POST /check/available_seats`). | **100% of Adult Fare (`discount = 0.00`)** — proven by empirical Child passenger record on `group 3864` (`OV` `LHE-MCT-JED`, `fare: 108000.00`, `discount: 0.00`). |
| **Infant** (`title: "INF"`) | Consumes **`0` seats** (excluded from `r = adults + child` check). | **Initially booked at full adult list fare**, then manually discounted by Al-Haider's desk on confirmation to **`PKR 18,000` net** — proven on `2 / 2` confirmed Air Sial infants (`group 3857`, `fare: 102000.00`, `discount: 84000.00`, net `18,000 PKR`). |

---

## 3. Cross-Vendor Supply-Chain Proof: TFC (`al-haider`) & SAER (`portal_6a5f3dd5649a787125d1f92c`)

100% offline mathematical reconciliation (`cross-vendor-proof.json`) against Al Ramlah's prior TFC (`2026-12-14`, `58` `al-haider` blocks) and SAER (`2026-12-22`, `33` `portal_6a5f3dd5649a787125d1f92c` blocks) captures proves **exact 1:1 upstream identity** across **both** aggregators:

### 3.1 Proof #1 — Al-Haider === TFC Tours `al-haider` Feed (`4 / 4` Surviving Exact IDs, `3 / 4` Identical PNRs)

| Group ID | Sector | Dept Date | Flight(s) | Live Dec 28 Price | TFC Dec 14 Price | Price Delta *(14d Yield Rise)* | Identical Live PNR? | Live / TFC Dec 14 Seats |
| :-: | :--- | :---: | :--- | ---: | ---: | ---: | :---: | :---: |
| **`3498`** | `ISB-MCT-RUH` | `2027-01-01` | `OV-564/OV-205` | `94,000` | `85,000` | `-9,000` | No *(re-issued PNR)* | `1` / `4` |
| **`3499`** | `ISB-MCT-RUH` | `2027-01-04` | `OV-564/OV-205` | `98,000` | `85,000` | `-13,000` | **YES (`100%` match)** | `4` / `4` |
| **`3500`** | `ISB-MCT-RUH` | `2027-01-08` | `OV-564/OV-205` | `92,000` | `88,000` | `-4,000` | **YES (`100%` match)** | `3` / `4` |
| **`3826`** | `PEW-RUH` | `2026-12-30` | `F3-658` | `112,000` | `98,000` | `-14,000` | **YES (`100%` match)** | `2` / `4` |

- **Pass-Through Pricing Proof**: Comparing TFC Dec 14 fares (`3498: 85k`, `3499: 85k`, `3500: 88k`, `3826: 98k`) against Al-Haider's own timestamped booking timeline proves **`+0 PKR` API pass-through** from `/api/available/groups` into TFC's stream — on top of which TFC adds **`+1,000 PKR` client margin** for logged-in agents via `/api/sector/getMargin` (while MCT's overlapping `PEW-RUH F3-658` `tfcId 12988` carries a **different PNR**, confirming Al-Haider is a direct principal consolidator, not an MCT reseller).

### 3.2 Proof #2 — Al-Haider === SAER `portal_6a5f3dd5649a787125d1f92c` (`7 / 7` Exact IDs + `6 / 6` Date-Matched `+0 PKR` Proof)

| Exact `id === tour_id` | Sector | Dept Date | Flight(s) | SAER Dec 22 Price | Al-Haider Dec 22 Actual Booking Fare *(Timeline Proof)* | **Dec 22 SAER Markup Delta** | Live Dec 28 Price | SAER Dec 22 / Live Seats |
| :-: | :--- | :---: | :--- | ---: | :--- | :---: | ---: | :---: |
| **`3856`** | `ISB-RUH` | `2026-12-30` | `PF-768` | **`98,000`** | `98,000` (`2026-12-22 api`, `2×`) | **`+0 PKR` EXACT** | `109,000` | `3` (`tot 3`) / `1` (`tot 9`) |
| **`3857`** | `ISB-RUH` | `2026-12-31` | `PF-768` | **`98,000`** | `98,000` (`2026-12-22 direct`) | **`+0 PKR` EXACT** | `108,000` | `3` (`tot 4`) / `1` (`tot 6`) |
| **`3721`** | `ISB-RUH` | `2027-01-01` | `XY-316` | **`98,000`** | `98,000` (`2026-12-22 direct & api`) | **`+0 PKR` EXACT** | `106,000` | `3` (`tot 4`) / `1` (`tot 5`) |
| **`3498`** | `ISB-MCT-RUH` | `2027-01-01` | `OV-564/OV-205` | **`88,000`** | `88,000` (`2026-12-22 api`, `4×`) | **`+0 PKR` EXACT** | `94,000` | `4` (`tot 4`) / `1` (`tot 9`) |
| **`3499`** | `ISB-MCT-RUH` | `2027-01-04` | `OV-564/OV-205` | **`88,000`** | `88,000` (`2026-12-22 api`) | **`+0 PKR` EXACT** | `98,000` | `3` (`tot 4`) / `4` (`tot 8`) |
| **`3500`** | `ISB-MCT-RUH` | `2027-01-08` | `OV-564/OV-205` | **`88,000`** | `88,000` (`2026-12-18 api` & `12-20 direct`) | **`+0 PKR` EXACT** | `92,000` | `4` (`tot 4`) / `3` (`tot 4`) |
| **`3826`** | `PEW-RUH` | `2026-12-30` | `F3-658` | **`96,000`** | `98k` (`Dec 17`) → `95k` (`Dec 23`) | *(`+0 PKR` on Dec 22 mid-step)* | `112,000` | `3` (`tot 4`) / `2` (`tot 17`) |

- **Triangulated TFC Dec 14 ↔ SAER Dec 22 Bridge**: **`28` exact integer ID matches** (`3496`–`3839`, spanning `2026-12-25` → `2027-01-08`) appear verbatim in BOTH TFC's `al-haider` Dec 14 dump AND SAER's `portal_6a5f3dd5649a787125d1f92c` Dec 22 dump (`4` of which survived to Dec 28 live: `3498`, `3499`, `3500`, `3826`). Notice SAER also caps displayed `saerTotalSeats` at `3–4` seats even when Al-Haider holds `6–17` block seats!
- **Disproven Hypothesis (`portal_6a47f417cb7e30814815e0c9`)**: Earlier ecosystem speculation hypothesized SAER's #3 portal (`portal_6a47f417cb7e30814815e0c9`, `69` tickets / `67` Umrah flights) might be Al-Haider. Live forensics **100% DISPROVES** this (`0 / 22` ID or flight matches; Al-Haider has `0` Umrah flights). Other SAER portals show only incidental flight-number overlaps on completely disjoint IDs (`5` on SkyPass `portal_6a47f3cf`, `5` on Travel Network `portal_6a64a79d`).
- **Direct Bypass Commercial Value for Al Ramlah**:
  1. Eliminates **TFC's `+1,000 PKR` logged-in client margin** on every `al-haider` KSA/UAE ticket (and avoids the **`+2,000 PKR` double-middleman penalty** on TFC's `mct` feed, where parallel MCT forensics independently proved MCT resells Al-Haider as **`gms_id = 3`** at `+1,000 PKR` flat markup across `9/9` exact `purchase_price === Al-Haider price` matches before TFC adds another `+1,000 PKR`!).
  2. Eliminates **SAER's `0`-commission pass-through** across `portal_6a5f3dd5649a787125d1f92c` (`33` tickets = `4.8%` of SAER's ticket feed), bringing proven SAER ticket provenance to **`562 / 689` (`81.6%`)**.
  3. Unlocks direct negotiation for Al-Haider's empirically proven **`PKR 2,000–2,500` preferred partner discount** (`+3,000` to `+4,500 PKR` total swing vs booking via TFC `al-haider` / TFC `mct`!).

---

## 4. Official API Token Monetization Policy & Auto-Cancel Hold Slabs

### 4.1 Official REST API Token Quota & PKR 20,000 Upgrade Fee (`27-postman-api-docs.json`)

Published verbatim in Al-Haider's official Postman documentation (`https://documenter.getpostman.com/view/7529188/2sAYdioVWw`):

| Policy Rule | Official Specification | Operational Impact for Al Ramlah (`alhaider_mcp`) |
| :--- | :--- | :--- |
| **Account Gate** | Requires admin toggle `users.api_access === true` | Our account `#3668` currently has **`api_access: false`** — must request enablement via `0322 8665452`. |
| **Token Validity** | **1 year** from creation unless manually revoked | Authenticate **once** (`POST /api/login`), encrypt & persist the Bearer token in vault (`web/lib/security/vault.ts`), and reuse across all scheduled syncs. |
| **Active Token Cap** | **Maximum `10` active Bearer tokens** per API account | **CRITICAL GUARD**: Calling `/api/login` on every cron run exhausts all `10` slots within 10 runs and locks out the account! |
| **Reset / Revocation** | Administrative resets after hitting cap *"may be subject to administrative charges"* | Never rotate tokens casually; call `POST /api/logout` only on intentional revocation. |
| **Cap Upgrade Fee** | **`PKR 20,000` one-time fee** to expand from **`10` → `50` active tokens** | Completely avoidable (`$0`) with single-token persistence in `alhaider_mcp`. |

### 4.2 Auto-Cancel Hold Policy: Vue Component Defaults vs Live Production Empirical Timers

Al-Haider enforces time-limited **`HOLD` (`status = 0`)** reservations with an `auto_cancel_after` timestamp (`Countdown` timer in `agent-bookings-index`). Forensic comparison reveals **both** the Upheld Solutions default slab template in `auto-cancel-policy` (`mod 8250`) **and** Al-Haider's actual live-configured database policy across `156` historical bookings (`10-groups-all.json`):

| Policy Source | Lead-Time / Window Tier | Auto-Cancel Hold Duration | Forensic Evidence |
| :--- | :--- | :---: | :--- |
| **Vue Default (`auto-cancel-policy`, `mod 8250`)** | **`0 – 48` hours** before departure | **`45 minutes`** | Hardcoded initial state `[{from_time:0, to_time:48, auto_cancel_time:45}, ...]` (identical to `travelnetwork.pk` Upheld Solutions template). |
| **Vue Default (`auto-cancel-policy`, `mod 8250`)** | **`49 – 120` hours** (`2 – 5` days out) | **`180 minutes` (`3 hours`)** | Hardcoded initial state `{from_time:49, to_time:120, auto_cancel_time:180}`. |
| **Vue Default (`auto-cancel-policy`, `mod 8250`)** | **`121+` hours** (`> 5` days out; `to_time: 0`) | **`360 minutes` (`6 hours`)** | Hardcoded initial state `{from_time:121, to_time:0, auto_cancel_time:360}` (plus unused 4th row `{1, 0, 0}`). |
| **Per-Group Override (`group.cancel_after_hour`)** | Group-specific override (`0` = use global policy) | `0` on **`22 / 22`** live blocks | Every active group defers to the global DB policy table. |
| **Live Production Empirical (`n = 156` Bookings)** | **Standard Live Hold (`132 / 156` = `84.6%`)** | **`120 minutes` (`2 hours`)** | Measured `auto_cancel_after (PKT) − created_at (UTC)` across `62` direct + `70` api bookings (`69–2,104h` lead time). |
| **Live Production Empirical (`n = 156` Bookings)** | **Short / Close-In Hold (`7 / 156` = `4.5%`)** | **`60 minutes` (`1 hour`)** | Measured across `5` direct + `2` api bookings (down to `49h` lead time). |
| **Live Production Empirical (`n = 156` Bookings)** | **Extended / Overnight Holds (`17 / 156` = `10.9%`)** | **`128 – 838 minutes` (`2.1–14.0h`)** | `15` after-hours bookings extended `601–838 min` (`10–14h`, expiring next morning during Faisalabad banking hours) + `2` (`128m`, `172m`). |

- **Passenger Edit & Cancellation Cutoffs**:
  - **Passenger Edit Cutoff (`agent-booking-show`, `mod 831`)**: `editable(status)` evaluates `moment(dept_date).format("YYYYMMDD") >= moment().format("YYYYMMDD") && status == 0`. Agents can edit passenger names/passports **only while in `HOLD` (`status = 0`) on or before `dept_date`**; once confirmed (`status = 1`), all passenger fields lock permanently.
  - **Booking Cancellation**: Web agents cancel holds via `PATCH /admin/booking/cancel/{id}`; REST API cancellation (`PATCH /api/cancel/booking/{id}`) and confirmation (`PATCH /api/confirm/booking/{id}`) are strictly **permission-based** (disabled by default for standard API partners).

---

## 5. Corporate Bank Accounts, Settlement & Merged-Ledger Accounting (`13-bank-details.html`)

- **Settlement Model**: Offline **IBFT / branch cash deposit** strictly into one of the **`8` listed corporate bank accounts** (Trade Partner modal rule #2: *"Make the payment to Company accounts only which is mentioned on ticket Invoice."*). Zero online card/1Link PSID gateway and zero automated credit limit field exist on the `Agent` role.
- **Merged Multi-User Ledger Feature (`users-create` / `users-edit`)**: Admins can optionally assign an external accounting `account_title` + masked `account_number` (`##-##-###`, e.g. `12-34-567`); sharing the exact same title + number across multiple user logins **merges their A4 Agent Ledger** (`/admin/party/ledger/report`). Our account `#3668` currently has `account_title: null`, `account_number: null`, `0` bookings, and `0.00 PKR` opening/closing balance.
- **Payment Request Module (`payment-create` / `payment-index`)**: Compiled into `09-app.js` (`POST /admin/payment/request/create`, `< 2 MB` receipt slip upload, statuses `0 = Not Approved`, `1 = Approved`, `2 = Declined`), but **hidden from our `Agent` (`id=4`) sidebar** because role `4` only grants `3` permissions (`create_bookings`, `manage_bookings`, `view_bank_detail`).

### Complete Corporate Bank Directory (`/admin/bank_details` — `8` Accounts, Account Numbers Redacted)

| Sr # | Bank Name | Account Title | Account Number | Branch Address (Verbatim) | Logo Asset Path |
| :-: | :--- | :--- | :---: | :--- | :--- |
| **1** | **United Bank Limited (UBL)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `0472- Railway Road Faisalabad` | `/images/banks/ubl.png` |
| **2** | **Meezan Bank Limited (MZB)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Faisalabad` | `/images/banks/mezan.png` *(typo)* |
| **3** | **Habib Bank Limited (HBL)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Lyallpurr Regency Branch 7/8 Civil Line Regency Road Faisalabad` *(typo `Lyallpurr`)* | `/images/banks/hbl.png` |
| **4** | **United Bank Limited (UBL)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `2902 - D Ground, Faisalabad.` | `/images/banks/ubl.png` |
| **5** | **Meezan Bank Limited (MZB)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `SERENA HOTEL BR-FSD` | `/images/banks/mezan.png` *(typo)* |
| **6** | **Bank Al-Falah Limited (BAFL)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Faisalabad` | `/images/banks/bank_alfalah.png` |
| **7** | **Habib Bank Limited (HBL)** | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Lyallpur Regency Branch 7/8 Civil Line Regency Road Faisalabad` | `/images/banks/hbl.png` |
| **8** | **Allied Bank Limited (ABL)** | **`TABARUK MANPOWER`** *(sister entity)* | `<REDACTED_ACCOUNT>` | `0665-15 Club Rd Faisalabad` | `/images/banks/allied_bank.png` |
