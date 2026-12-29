# 06 — Live Inventory Catalog & Inclusions Matrix

> **Audit Snapshot Timestamp**: `2026-12-28T07:43Z–08:08Z` (100% offline analysis from `summary.json`, `umrah-group-tickets-43-clean.json`, `sabre-search-lhe-jed-parsed.json`, `39-flights-ajax-calendar-LHE-JED.json`, `53-flights-ajax-fare-rules.json`, `54-flights-booking-detail-sabre.html`, `master-airlines-flights.json`, and `master-airports-flights.json`).
> **Core Strategic Identity**: Al-Saboor is a **two-engine inventory source**: (1) **`43` live Saudia (`SV`) Umrah group ticket blocks** (`772/1,972` seats across `LHE`, `MUX`, `ISB`) aggregated from `IDARA AL HARMAIN PVT LTD` (`24`) and `ROD TRAVEL` (`19`), which directly supersede SAER `portal_6a47f395cb7e30814815e0c7` 1:1; and (2) an **enabled Live Sabre GDS + Sabre NDC dynamic flight engine** under `/flights/*` supporting One-Way, Round-Trip, and Multi-City across Economy, Business, and First-Class with `Hold: ON`. All other legacy verticals (OW groups, Umrah packages, hotels, visas, transport, ziarat) are currently **empty (`0` rows) or `404`/`302`**.

---

## 1. Executive Live Inventory Census

| Inventory Vertical | Portal Endpoint(s) | Live Count | Key Scope & Price Band | Sync Strategy |
| :--- | :--- | --: | :--- | :---: |
| **Umrah Group Tickets (RT)** | `/all-departure-umrah.php` *(desktop DOM ONLY!)*, `/compact_view.php` | **`43` unique blocks** (`86` DOM articles) | **`772` avail / `1,972` total seats**, `100%` Saudia (`SV`), `LHE`/`MUX`/`ISB`, `15d–28d`, `2027-01-02` → `2027-02-26`, **`PKR 185,000–190,000`** net B2B | **P0 — Cron Drip Sync** *(supersedes SAER `6a47f395`)* |
| **Live Dynamic Flights (Sabre GDS + NDC)** | `/flights/index.php` → `init-search.php` → `snrd.php` → `ajax_sabre_search.php` | **`50` itineraries / `114` branded fares** *(sample `LHE→JED`)* | **`12` airlines** (`25` EDIFACT GDS + `25` Sabre NDC, incl. `3` direct `SV` NDC!), `OW/RT/Multi-City`, `Economy/Business/First`, **`PKR 115,919–299,789`**, `Hold: ON`, 31-day calendar (`95.5k–154.7k`), live fare rules | **P0 — On-Demand Tool ONLY** *(NEVER cron-synced!)* |
| **Embedded Reference Catalogs (`/flights/`)** | `/flights/index.php` + `GET /flights/ajax_airlines.php` | **`169` airlines + `20` featured airports** | Plus live JSON airport search (`ajax_airlines.php?term=...`) | Static Reference |
| **One-Way Group Tickets** | `/all-departure.php` | **`0` rows** | Empty catalog (only `SAUDI ARABIAN AIRLINES` sidebar filter) | Skip |
| **Umrah Packages (v1, v2, Legacy)** | `/package2/index.php` (`comtype=0/1`), `/package2/index-v2.php`, `/package/index.php` | **`0` packages** | Empty across all `4` endpoints (`/umrah-packages.php` returns `404`) | Skip |
| **Makkah & Madinah Hotel Rates** | `/makkah-hotels-rates.php`, `/madina-hotels-rates.php` | **`0` rows** | Empty (`0` live tariffs, `0` dropdown hotels) | Skip |
| **Visas** | `/all-visas.php` | **`0` rows** | Empty legacy Agent1 template (contains redirect to `agent1.pk`) | Skip |
| **Ground Transport Rates** | `/transport-rates.php` | **`HTTP 404`** | Route does not exist | Skip |
| **Umrah Calculator** | `/umrah_calculator.php` | **`HTTP 302` loop** | Redirects to `/agent-login.php?red=1` even while authenticated | Skip |
| **Ziarat** | — | **`0` rows** | Not active | Skip |

---

## 2. 43 Live Saudia Umrah Group Blocks — Sector, Duration, Supplier & Baggage Dissection

All **`43`** active Umrah group blocks (`fixid` `806` through `1037`, `100%` `SAUDI ARABIAN AIRLINES` / `SV`, `2027-01-02` → `2027-02-26`) hold **`1,972` allocated seats**, of which **`772` (`39.1%`) remain available** (`1,200` sold; range `1` to `50` available per block).

### 2.1 Breakdown by Departure Sector

| Sector | Blocks | Share | Avail / Alloc Seats | Date Window (ISO) | Price Band (PKR) | Durations Offered | Upstream Supplier Split |
| :--- | --: | --: | :---: | :---: | :---: | :--- | :--- |
| **`LHE-JED-LHE`** | **`20`** | `46.5%` | `300` / `1,008` | `2027-01-02` → `2027-02-26` | `185,000–190,000` | `15d` (`7`), `16d` (`3`), `21d` (`10`) | `ROD TRAVEL` (`14`), `IDARA AL HARMAIN` (`6`) |
| **`MUX-JED-MUX`** | **`18`** | `41.9%` | `372` / `864` | `2027-01-04` → `2027-02-26` | `185,000–190,000` | `21d` (`6`), `24d` (`1`), `25d` (`1`), `28d` (`10`) | `IDARA AL HARMAIN` (`13`), `ROD TRAVEL` (`5`) |
| **`ISB-JED-ISB`** | **`5`** | `11.6%` | `100` / `100` | `2027-02-03` → `2027-02-11` | `190,000` (flat) | `21d` (`5`) | `IDARA AL HARMAIN` (`5`) |
| **TOTAL** | **`43`** | **`100%`** | **`772` / `1,972`** | **`2027-01-02` → `2027-02-26`** | **`185,000–190,000`** | **`15d`–`28d`** | **`IDARA` (`24`) · `ROD` (`19`)** |

### 2.2 Breakdown by Trip Duration (`15d` – `28d`)

| Duration | Blocks | Avail / Alloc Seats | Sector Distribution | Price Mix (`185k` / `190k`) | Strategic Differentiation |
| :---: | --: | :---: | :--- | :---: | :--- |
| **`15 Days`** | `7` | `164` / `351` | `100%` `LHE-JED-LHE` (`7`) | `2` × `185k` / `5` × `190k` | Short-stay `LHE` Saudia seats (unavailable on KPT's `20d–28d` catalog) |
| **`16 Days`** | `3` | `75` / `150` | `100%` `LHE-JED-LHE` (`3`) | `0` × `185k` / `3` × `190k` | Mid-Feb `LHE` Saudia blocks |
| **`21 Days`** | **`21`** | `253` / `875` | `LHE` (`10`), `MUX` (`6`), `ISB` (`5`) | `12` × `185k` / `9` × `190k` | Core Umrah 3-week volume across all 3 gateways |
| **`24 Days`** | `1` | `2` / `50` | `MUX-JED-MUX` (`1` — `fixid=1018`) | `1` × `185k` | Rare non-standard duration (`ROD TRAVEL`) |
| **`25 Days`** | `1` | `40` / `40` | `MUX-JED-MUX` (`1` — `fixid=1037`) | `1` × `190k` | Late-Feb `MUX` block (`IDARA AL HARMAIN`) |
| **`28 Days`** | `10` | `238` / `506` | `100%` `MUX-JED-MUX` (`10`) | `8` × `185k` / `2` × `190k` | Long-stay Multan Umrah blocks |

### 2.3 Supplier Baggage Split & Asymmetric February Allowance

A critical operational finding is the **strict month-and-supplier split in Saudia baggage allowances**:

| Departure Month | Supplier (`agentId`) | Outbound Baggage | Return Baggage | Block Count | Sync & Customer Disclosure Rule |
| :---: | :--- | :---: | :---: | --: | :--- |
| **Jan 2027** | `IDARA AL HARMAIN PVT LTD` (`43`) | `46-KG` | `46-KG` | `17` | Symmetric `46 kg` both ways (`2 × 23 kg`) |
| **Jan 2027** | `ROD TRAVEL` (`44`) | `46-KG` | `46-KG` | `5` | Symmetric `46 kg` both ways |
| **Feb 2027** | `IDARA AL HARMAIN PVT LTD` (`43`) | `46-KG` | `46-KG` | `7` | Symmetric `46 kg` both ways |
| **Feb 2027** | `ROD TRAVEL` (`44`) | `46-KG` | `46-KG` | `1` | Symmetric `46 kg` (`1` Feb block) |
| **Feb 2027** | **`ROD TRAVEL` (`44`)** | **`23-KG` (Outbound!)** | **`46-KG` (Return!)** | **`13`** | **ASYMMETRIC BAGGAGE**: Must preserve per-leg baggage (`23 kg OB / 46 kg IB`) — never overwrite outbound with `46 kg`! |

### 2.4 Flight Number Formatting Patterns & Data Quality Anomalies

Al-Saboor's `43` blocks span `13` raw flight-pair string formats, **`25 / 43` (`58.1%`) lacking an `SV` airline IATA prefix** (`24/24` on `IDARA AL HARMAIN` + `1/19` on `ROD TRAVEL` `fixid=1018`):

| Raw Pattern in DOM (`OB / IB`) | Normalized IATA (`OB / IB`) | Sector | Blocks | Upstream Supplier |
| :--- | :--- | :--- | --: | :--- |
| `801 / 800` *(bare numeric)* | `SV801 / SV800` | `MUX-JED-MUX` | `14` | `IDARA` (`13`), `ROD` (`1` — `fixid=1018`) |
| `739 / 734` *(bare numeric)* | `SV739 / SV734` | `LHE-JED-LHE` | `6` | `IDARA` (`6`) |
| `SV 801 / SV 800` *(spaced)* | `SV801 / SV800` | `MUX-JED-MUX` | `4` | `ROD` (`4`) |
| `723 / 726` *(bare numeric)* | `SV723 / SV726` | `ISB-JED-ISB` | `3` | `IDARA` (`3`) |
| `SV735 / SV738` *(no space)* & `SV 735 / SV 738` *(spaced)* | `SV735 / SV738` | `LHE-JED-LHE` | `6` (`3`+`3`) | `ROD` (`6`) |
| `SV733 / SV734` *(no space)* & `SV 733 / SV 734` *(spaced)* | `SV733 / SV734` | `LHE-JED-LHE` | `3` (`1`+`2`) | `ROD` (`3`) |
| `727 / 722` *(bare numeric)* | `SV727 / SV722` | `ISB-JED-ISB` | `2` | `IDARA` (`2`) |
| `SV 739 / SV 738`, `SV 735 / SV 734`, `SV 739 / SV 732`, `SV 733 / SV 732` | `SV739/738`, `SV735/734`, `SV739/732`, `SV733/732` | `LHE-JED-LHE` | `5` (`2`+`1`+`1`+`1`) | `ROD` (`5`) |

- **Four Mandatory Ingestion Guards on Group Tickets**:
  1. **Desktop DOM ONLY (`43 / 43` Mobile Rounding Bug)**: Every mobile card (`data-sector="UMRAH GROUP"`) truncates flight minutes to `:00` (`01:35` → `0100`, `05:15` → `0500`, `16:35` → `1600`, `19:55` → `1900`). Always parse desktop `<article>` cards (`data-sector` ∈ `{LHE, MUX, ISB}` / `.lap` wrapper).
  2. **`1 PKR` Child & Infant Placeholder (`43 / 43`)**: Guard against `p_child === 1` and `p_infants === 1` — convert to `null` (never publish `PKR 1`).
  3. **Prepend `SV` to Bare Flight Numbers (`25 / 43`)**: Normalize `/^\d{3,4}$/` → `SV<digits>` whenever `airline === "SAUDI ARABIAN AIRLINES"`.
  4. **Scrub Leaked PNRs (`43 / 43`)**: Discard `data-pnr_1` during ingestion; never persist upstream airline record locators in public or staging tables.

---

## 3. Live Sabre GDS + NDC Dynamic Flight Inventory (`/flights/`)

Enabled on our `Al Ramlah Travels` (`3760`) account with **`Sabre PNR Access: Hold: ON · Cancel: OFF · Issue: OFF`**, Al-Saboor's `/flights/*` Gondal Viaggi engine makes it Al Ramlah's **4th live GDS portal** (alongside TFC IATI, KPT Travelport, and TravelsNetwork Travelport+NDC) — and the **only one running Sabre GDS + Sabre NDC with zero 2FA**.

### 3.1 Active vs Disabled Provider Matrix (`snrd.php`)

- **Active**: `sabre_ajax_call = "not"` (pre-fired in `<head>` via `POST /flights/ajax_sabre_search.php` — returns **both** EDIFACT `gds` and Sabre-aggregated `ndc` offers!) + `sb_alt_ajax_call = "lazy"` (`POST /flights/ajax_sabre_alt_dates.php`) + `ajax_calendar_fares.php` (`sabre_ad7_multi`) + `ajax_fare_rules.php` (`Sabre Live Fare Rules`).
- **Explicitly `"disabled"` (`8` Direct Airline/NDC/LCC Adapters)**: `pia_ndc_ajax_call` (`PIA NDC`), `pia_ajax_call` (`PIA Hitit`), `blue_ajax_call` (`AirBlue`), `air_arabia_ajax_call` (`Air Arabia`), `al_jazeera_ajax_call` (`Al Jazeera`), `fly_ajax_call` (`FlyDubai`), `em_ajax_call` (`Emirates NDC`), and `tk_ajax_call` (`Turkish Airlines NDC`).

### 3.2 Sample Live Search Benchmark (`LHE → JED`, `2027-01-20`, 1 ADT Economy)

- **Total Output**: **`50` itineraries** (`25` `gds` + `25` `ndc`) · **`114` branded fare options** · **`12` carriers** · **`3` direct** (`SV 737`, `SV 739`, `SV 735`) / **`42` 1-stop** / **`5` 2-stop** · **`PKR 115,919 – 299,789`** (median `208,495`).
- **All `3` Non-Stop Direct Flights Returned (Sabre NDC — Saudia `SV`)**:
  1. **`SV 737`** (`LHE → JED`, `20:35 → 00:15+1`, `05h 40m`, `1 PC` baggage, `4` branded fare options): **`PKR 152,366`** (`source: "ndc"`, non-refundable)
  2. **`SV 739`** (`LHE → JED`, `01:35 → 05:15`, `05h 40m`, `2 PC` baggage, `2` branded fare options): **`PKR 221,792`** (`source: "ndc"`, non-refundable)
  3. **`SV 735`** (`LHE → JED`, `11:25 → 15:05`, `05h 40m`, `2 PC` baggage, `2` branded fare options): **`PKR 221,792`** (`source: "ndc"`, non-refundable)
- **Key Connecting Hubs & Carriers Returned**: `MCT` (`OV` `115.9k` `1 PC`, `WY` `122.7k` `30 kg`, `X1` `123.5k` `1 PC`), `DMM` (`XY` `119.3k–128.1k` **`0 PC` light fare!**), `KHI`/`DXB` (`PK` `120.8k–129.4k` `0 kg` / `30 kg` interline with `SV`/`XY`), `BAH` (`GF` `131.8k–181.6k` `25 kg`, `4` brands), `KHI+ADD` (`ET` `166.6k` `2 PC` — mislabeled `"PIA"`!), `DXB` (`EK` `178.9k–255.1k` `35 kg`, `10` NDC + `1` GDS mislabeled `"PIA"`), `DOH` (`QR` `179.8k–274.5k` `30–40 kg`, `12` NDC / `39` brands, misspelled `"Qatar Ailine"`), `DOH+AMM` (`RJ` `200.3k–232.6k` `1 PC`), and `AUH` (`EY` `241.0k–299.8k`, `16` brands).
- **January 2027 31-Day Fare Calendar (`sabre_ad7_multi`, `LHE → JED`)**: `PKR 95,478` (`PK`, Jan 21 & 28) to `PKR 154,692` (`XY`, Jan 12) across `7` carriers (`PK` `10` days, `OV` `8` days, `GF` `4` days, `XY` `3` days, `QR` `2` days, `EK` `2` days, `EY` `1` day — plus `OV` on Jan 20 matching the exact live `115,919 PKR` search result!).
- **Master Embedded Catalogs**: **`169` airlines** (`master-airlines-flights.json`) + **`20` featured airports** (`master-airports-flights.json`: `KHI`, `LHE`, `ISB`, `DXB`, `JED`, `MED`, `RUH`, `DMM`, `SHJ`, `AUH`, `DOH`, `MCT`, `KWI`, `LHR`, etc.) + live `GET /flights/ajax_airlines.php?term=...` full global database.

---

## 4. Explicit vs Hidden Inclusions Matrix

| Component | Umrah Group Tickets (`/all-departure-umrah.php`) | Live Sabre EDIFACT GDS (`/flights/*`) | Live Sabre NDC (`/flights/*`: `SV`, `EK`, `QR`) | Evidence Source |
| :--- | :---: | :---: | :---: | :--- |
| **Air Ticket Scope** | **Round-Trip Direct `SV` Economy ONLY** (`LHE`/`MUX`/`ISB` ↔ `JED`, `15d–28d`) | **One-Way / Round-Trip / Multi-City** (`Economy`, `Business`, `First-Class`) | **One-Way / Round-Trip / Multi-City** (`Economy`, `Business`, `First-Class`, incl. Direct `SV`!) | `umrah-group-tickets-43-clean.json`, `sabre-search-lhe-jed-parsed.json` |
| **Checked Baggage** | `30/43`: **Symmetric `46-KG`** OB & IB<br>`13/43` (Feb `ROD TRAVEL`): **Asymmetric `23-KG` OB / `46-KG` IB** | Varies strictly by fare brand: **`0 PC` / `0 kg`** (`XY`, `PK` Light), `1 PC` (`OV`, `RJ`), `25–30 kg` (`GF`, `WY`, `PK`), `2 PC` (`ET`) | Varies by brand: `1 PC` (`SV 737`), `2 PC` (`SV 739/735`), `30–40 kg` (`QR`), `35 kg` (`EK`) | `desktopLegs[].baggage`, `sabre-search-lhe-jed-parsed.json` |
| **Hand / Cabin Baggage** | Standard Saudia `7 KG` (not printed in card) | Explicit per checkout (`7 KG` verified on `OV 522/285`) | Explicit per checkout (`booking_detail.php`) | `54-flights-booking-detail-sabre.html` |
| **In-Flight Meal** | Standard Saudia Economy (not printed in card) | Explicit (`meal[] = "Yes"` on `OV 522/285`) | Explicit per carrier/brand | `54-flights-booking-detail-sabre.html` |
| **Saudi Umrah Visa** | **No** (Ticket-only block) | **No** | **No** | `/all-departure-umrah.php`, `/all-visas.php` (`0`) |
| **Makkah & Madinah Hotels / Transport / Ziarat** | **No** (`0` live packages, `0` hotels, `404` transport, `0` ziarat) | **No** | **No** | `/package2/index.php` (`0`), `/makkah-hotels-rates.php` (`0`) |
| **Child (`2–12 yrs`) & Infant (`< 2 yrs`) Pricing** | **CORRUPTED (`1 PKR` placeholder on `43/43`!)** — must fallback to adult / manual confirmation (`Child <= 4380d`, `Infant <= 730d`) | Live Sabre PTC (`ADT`/`CNN`/`INF`) calculation via `init-search.php` | Live Sabre NDC PTC calculation | `data-pchild="1"`, `data-pinfant="1"`, `init-search.php` |
| **Refundability & Penalties** | Non-refundable group block (standard airline group rules) | Live structured **`Sabre Live Fare Rules`** (`ajax_fare_rules.php`: refund/change fees + itemized `YQI`/`YRI` refundable taxes!) | Structured per NDC branded fare (`114` total options in sample search) | `53-flights-ajax-fare-rules.json` |
| **Online PNR Hold Capability** | Group modal hold (`1–5` seats, `ajax-book1.php`) | **YES — `Sabre PNR Access: Hold: ON`** (`Cancel: OFF · Issue: OFF` on Debit ID) | **YES — `Hold: ON`** (subject to NDC ticketing time limit) | `/newusers/credit-history.php` |
| **Wholesale Spread / Commission** | Net B2B (`data-adult_pkr === data-price`, `0` commission deduction) | Net Sabre B2B + optional client-side Screen Markup (`%` or `PKR`) | Net Sabre NDC B2B + optional client-side Screen Markup | `umrah-group-tickets-43-clean.json`, `36-flights-dashboard.html` |
