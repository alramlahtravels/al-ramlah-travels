# 06 — Complete Live Inventory Census & Inclusions Matrix (`skypass.pk`)

> **Capture Timestamp**: `2026-12-22T18:07Z–18:22Z` UTC (`23:07–23:22` PKT) · **Data Sources**: `meta/skypass-inventory-parsed.json`, all `7` `captures/api/filter-groups-*.json` responses, `captures/auth/book-group-tickets.html` (`900.7 KB`), `captures/auth/book-umrah-packages-api.html` (`20.95 MB`), `captures/auth/{makkah,madinah}-hotels.html`, `captures/details/*`, and offline comparison against `web/docs/vendors/{rahimia,jinnah}/`.
> **Headline Totals**: **Engine A (Group Tickets)** = **`236` unique live flights** (`238` raw category rows / `237` initial `All` rows) across **`10` airlines** and **`27` sectors** · **Engine B (Umrah Group Packages API)** = **`195` departure group cards × `15` hotel tiers = `2,925` package rows** (`6,776` total seats) across **`6` airlines**, **`7` sectors**, **`5` live Makkah hotels**, and **`4` live Madinah hotels**.

---

## 1. Engine A — Group Tickets Live Inventory Census (`236` Unique Flights)

### 1.1 Category & Trip-Type Distribution (`POST /agents/filter-groups`)

| Category (`top_filters`) | Raw Category Rows | Unique Flights | Share | Trip Structure | Min PKR | Median PKR | Max PKR | Mean PKR |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: |
| `Umrah` | 96 | **95** | 40.3% | 100% Round-trip (`2` legs, Pakistan <-> `JED`) | 172,000 | 180,000 | 188,000 | 180,669 |
| `KSA-One-Way` | 83 | **82** | 34.7% | `68` Direct (`1` leg) + `14` 1-Stop (`2` legs via `MCT`/`DXB`) | 62,000 | 96,000 | 120,000 | 93,841 |
| `UAE-One-Way` | 36 | **36** | 15.3% | 100% Direct One-way (`1` leg to `DXB`/`SHJ`/`RKT`) | 44,000 | 66,000 | 78,000 | 63,667 |
| `OM-One-Way` | 18 | **18** | 7.6% | 100% Direct One-way (`1` leg to `MCT`) | 70,000 | 76,000 | 82,000 | 76,556 |
| `BAH-One-Way` | 5 | **5** | 2.1% | 100% Direct One-way (`1` leg `ISB-BAH`) | 78,000 | 95,000 | 98,000 | 92,800 |
| `QATAR-One-Way` | 0 | **0** | 0.0% | Inactive / 0 live blocks | — | — | — | — |
| `UK-One-Way` | 0 | **0** | 0.0% | Inactive / 0 live blocks | — | — | — | — |
| **Total** | **238** | **236** | **100.0%** | **141 One-way (`127` 1-leg + `14` 2-leg) · 95 Round-trip (`2`-leg)** | **44,000** | **96,000** | **188,000** | **122,850** |

- **Reconciliation of `237` (Initial `All`) vs `238` (Category Sum) vs `236` (Unique)**:
  - `1` additional `Umrah` flight (`2026-12-27` `PF 718 / PF 719` `ISB-JED-ISB`, `PKR 180,000`) appeared during the ~2.5-minute gap between `GET /agents/book-group-tickets` (`237` rows) and `POST /agents/filter-groups` (`Umrah`: `96` rows, total `238`).
  - `2` exact within-category duplicate rows collapse `238 -> 236` unique flights: (1) `KSA-One-Way` `30 Dec 2026` `9P 710` `ISB-DMM` `19:55-21:50` `PKR 86,000` (appears twice: `"20+10 kg KG"` vs `"20+10 KG"`), and (2) `Umrah` `11 Jan 2027 / 26 Jan 2027` `PK 859 / PK 860` `LHE-JED-LHE` `PKR 180,000` (two distinct PNR blocks on identical schedule).
- **Departure Window**: `2026-12-24` through `2027-01-31` (`39`-day winter/peak Umrah & Gulf corridor horizon).

### 1.2 Airline Breakdown (`10` Active Carriers)

| Airline (`airlineSlug`) | IATA (`order`) | DB `id` | Unique Flights | Share | Min PKR | Median PKR | Max PKR | Mean PKR |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Air Sial (`air-sial`) | `PF` | `8` | **63** | 26.7% | 60,000 | 82,000 | 182,000 | 111,104 |
| Fly Jinnah (`fly-jinnah`) | `9P` | `10` | **43** | 18.2% | 48,000 | 95,000 | 180,000 | 111,349 |
| Pakistan International Airlines (`pakistan-international-airlines`) | `PK` | `24` | **35** | 14.8% | 68,000 | 180,000 | 180,000 | 173,771 |
| Saudi Airline (`saudi-airline`) | `SV` | `1` | **29** | 12.3% | 115,000 | 184,000 | 188,000 | 180,724 |
| Flynas (`flynas`) | `XY` | `22` | **15** | 6.4% | 74,000 | 94,000 | 96,000 | 90,800 |
| Riyadh Air (`riyadh-air`) | `RX` | `28` | **13** | 5.5% | 94,000 | 96,000 | 96,000 | 95,846 |
| Salam Air (`salam-air`) | `OV` | `26` | **12** | 5.1% | 70,000 | 108,000 | 110,000 | 97,500 |
| FLYADEAL (`flyadeal`) | `F3` | `27` | **11** | 4.7% | 90,000 | 98,000 | 100,000 | 97,091 |
| Air Arabia (`air-arabia`) | `G9` | `7` | **10** | 4.2% | 44,000 | 58,000 | 68,000 | 58,000 |
| Flydubai (`flydubai`) | `FZ` | `12` | **5** | 2.1% | 90,000 | 90,000 | 94,000 | 91,200 |
| **Total (`10` Airlines)** | — | — | **236** | **100.0%** | **44,000** | **96,000** | **188,000** | **122,850** |

### 1.3 Baggage, Meal & Pax Pricing Distributions (Group Tickets)

- **Meal Distribution**: **`Yes` = `144` (`61.0%`)** · **`No` = `92` (`39.0%`)** (`0` null/unknown).
- **Baggage Allowance Patterns (`13` Distinct Strings — Note `12` Rows with Double `"kg KG"` Suffix Bug!)**:

| Baggage Pattern (Outbound / Return or Connecting) | Flights | Share | Carrier / Route Context |
| :--- | ---: | ---: | :--- |
| `20+07 KG` | 68 | 28.8% | One-way LCC/Air Sial/Flynas/Air Arabia standard |
| `30+07 KG / 30+07 KG` | 38 | 16.1% | Round-trip PIA (`PK`) & Air Sial Umrah |
| `23+07 KG / 23+23+07 KG` | 27 | 11.4% | Round-trip Saudia (`SV`) Umrah (1pc out, 2pc return incl. Zamzam) |
| `20+07 KG / 30+07 KG` | 21 | 8.9% | Round-trip Air Sial (`PF`) Umrah |
| `20+10 KG` | 18 | 7.6% | One-way Fly Jinnah (`9P`) |
| `20+10 KG / 30+10 KG` | 14 | 5.9% | Round-trip Fly Jinnah (`9P`) Umrah |
| `40+07 KG` | 13 | 5.5% | One-way Riyadh Air (`RX`) `ISB`/`LHE-RUH` |
| `25+07 KG` | 11 | 4.7% | One-way flyadeal (`F3`) `ISB`/`LHE`/`PEW-RUH` |
| **`20+07 kg KG`** *(double-unit Blade bug!)* | **11** | 4.7% | One-way KSA/UAE rows where DB value already had `" kg"` |
| `20+05 KG / 20+05 KG` | 9 | 3.8% | 1-stop 2-leg SalamAir (`OV`) via `MCT` |
| `20+05 KG` | 3 | 1.3% | Direct SalamAir (`OV`) `ISB-MCT` |
| `23+07 KG` | 2 | 0.8% | One-way Saudia (`SV`) `ISB-JED` |
| **`20+10 kg KG`** *(double-unit Blade bug!)* | **1** | 0.4% | Duplicate `9P 710` `ISB-DMM` `30 Dec 2026` row |

- **Adult / Child / Infant Pricing Policy**:
  - **Public / Portal Online Pricing**: **Adult-only** (`PKR 44,000–188,000`). The detail page explicitly renders **`Child: N/A`** and **`Infant: Price On Call`** (`max_child = Number(0)`, `#children` set readonly when `seats_policy` blocks).
  - **Hidden Commented-Out DB Values**: All `5` sampled `booking-details/<encryptedId>` pages leak commented-out database prices (`childPriceInput`: `44,000`, `78,000`, `84,000`, `180,000`, `184,000`; `infantsPriceInput`: `34,000` on OW, `35,000` on Umrah RT), confirming offline settlement still prices infants manually around `34,000–35,000 PKR`.

---

## 2. Engine B — Umrah Group Packages API Census (`195 × 15 = 2,925` Rows)

### 2.1 Scale, Seat Capacity, Airlines & Sectors

- **Scale**: **`195` departure group cards** (`191` unique `departureDate + flightNo` keys), each containing **exactly `15` hotel tier rows** (`195 × 15 = 2,925` unique `package_oid` rows).
- **Aggregate Seat Inventory**: **`6,776` total seats** across the `195` groups (extracted from trailing URL integer `/<total_seats>`: `min = 1`, `p25 = 25`, `median = 38`, `p75 = 41`, `max = 51`, `mean = 34.75 (~35)` seats/group across `44` distinct values).
- **Departure Date Window**: `2026-12-28` through `2027-02-28` (`63`-day winter + early Ramadan 1448 AH window — a full month deeper than Group Tickets' `2027-01-31` cap!).
- **Duration (`Days`) Distribution**: `21 Days` (`99` cards, `50.8%`), `15 Days` (`34`, `17.4%`), `22 Days` (`33`, `16.9%`), `20 Days` (`18`, `9.2%`), `19 Days` (`4`), `29 Days` (`4`), `16 Days` (`1`), `17 Days` (`1`), `28 Days` (`1`). Top night splits across the `2,925` rows: `12M + 8Md` (`1,320` rows = `45.1%`), `6M + 8Md` (`510`), `13M + 8Md` (`330`), `11M + 8Md` (`255`), `12M + 9Md` (`150`), `8M + 12Md` (`135`), `10M + 8Md` (`60`), `14M + 14Md` (`60`).
- **Baggage Allowance Patterns**: `Departure 20 KG / Arrival 30 KG` (`91` cards = `9P`/`PF`/`XY`/`FZ`), `Departure 23 KG / Arrival 46 KG` (`80` cards = `SV`), `Departure 30 KG / Arrival 30 KG` (`24` cards = `PK`).

| Airline (`data-airline`) | Group Cards | Package Rows | Share | Sectors Served |
| :--- | ---: | ---: | ---: | :--- |
| `sv-saudi arabian airlines` | **80** | 1,200 | 41.0% | `ISB-JED-ISB`, `LHE-JED-LHE`, `MUX-JED-MUX`, `PEW-JED-PEW` |
| `9p-fly-jinnah` | **72** | 1,080 | 36.9% | `ISB-JED-ISB`, `LHE-JED-LHE`, `SKT-JED-SKT`, `LYP-JED-LYP` |
| `pk-pakistan international` | **24** | 360 | 12.3% | `LHE-JED-LHE`, `ISB-JED-ISB`, `LYP-JED-LYP`, `SKT-JED-SKT`, `PEW-JED-PEW` |
| `pf-air sial` | **9** | 135 | 4.6% | `ISB-JED-ISB`, `LHE-JED-LHE` |
| `xy-flynas` | **8** | 120 | 4.1% | `ISB-JED-ISB`, `LHE-JED-LHE` |
| `fz-flydubai` | **2** | 30 | 1.0% | **`LYP-DXB-MED-DXB-LYP`** *(Madinah `MED` entry!)* |
| **Total (`6` Airlines)** | **195** | **2,925** | **100.0%** | **7 Sectors**: `ISB-JED-ISB` (`81`), `LHE-JED-LHE` (`59`), `SKT-JED-SKT` (`16`), `MUX-JED-MUX` (`14`), `PEW-JED-PEW` (`12`), `LYP-JED-LYP` (`11`), `LYP-DXB-MED-DXB-LYP` (`2`) |

### 2.2 Price Quartiles Across All 2,925 Umrah Package Rows (PKR)

| Pricing Tier | Populated Count | Zero / Missing | Min PKR | P25 PKR | Median PKR | P75 PKR | Max PKR | Mean PKR |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Card Lead Price (`.starting-price`)** | 195 | 0 | 247,000 | 270,000 | 277,500 | 296,000 | 349,000 | 283,323 |
| **Sharing** | **2,535** | **390** *(Markazia `0` bug!)* | 247,000 | 286,500 | 306,000 | 331,000 | 473,000 | 311,739 |
| **Quad** | 2,925 | 0 | 254,000 | 297,000 | 321,500 | 359,500 | 585,000 | 333,404 |
| **Triple** | 2,925 | 0 | 264,000 | 313,000 | 345,500 | 394,500 | 692,000 | 360,059 |
| **Double** | 2,925 | 0 | 284,000 | 343,500 | 391,000 | 462,000 | 905,500 | 413,341 |
| **Child Without Bed (CWB)** | 195 cards | 0 | 206,000 | 220,000 | 220,000 | 220,000 | 220,000 | 219,497 |
| **Infant** | 195 cards | 0 | 75,000 | 75,000 | 75,000 | 75,000 | 75,000 | 75,000 |

- **Exact Rounding Signature**: Every single one of the `11,310` non-zero adult room prices (`2,535 + 2,925 × 3`) ends in **`000`** (`5,807` cells) or **`500`** (`5,503` cells) — **100.0% multiples of `500 PKR`**.
- **CWB Distribution**: `PKR 220,000` on `188 / 195` cards (`96.4%`) and `PKR 206,000` on `7 / 195` cards (`3.6%`). **Infant**: flat `PKR 75,000` on `195 / 195` cards (`100.0%`).
- **`Sharing = 0` Anomaly (`390` Rows)**: On the `2` `Madinah Markazia / Similar` tiers (`MASARAT KHALIL + Madinah Markazia` and `MASARAT GOLDEN + Madinah Markazia`), `Sharing` is **`0`** on all `195` cards (`390` rows) yet still renders an active `"0 Book Now"` anchor! Sync adapters MUST treat `Sharing == 0` as `null` (unavailable) and never ingest `0 PKR` fares.

### 2.3 Live Umrah API Hotels (`5` Makkah + `4` Madinah) vs Gallery Pages (`6` + `3`)

| City | Raw Live Umrah API Hotel Name | Live Rows | Access / Distance Meta | Gallery Page Match & Data Quality Finding |
| :--- | :--- | ---: | :--- | :--- |
| **Makkah** | `WEDAM SIX` | 585 | `Shuttle` | Listed on `/agents/makkah-hotels` (`No image`) |
| **Makkah** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` | 585 | `1200 M` | Partially matched by `WHITE LION` on `/agents/makkah-hotels` (`No image`) |
| **Makkah** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` | 585 | `1100` (m) | **MISSING from `/agents/makkah-hotels`**! |
| **Makkah** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` | 585 | `750 M` | Matched by `MASARAT KHALIL / NADA` on `/agents/makkah-hotels` (`No image`) |
| **Makkah** | `MASARAT GOLDEN / SIMILAR` | 585 | `600 M` | Matched by `MASARAT GOLDEN` on `/agents/makkah-hotels` (`No image`) |
| **Madinah** | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` | 585 | `Shuttle` | Matched by `AFFAQ AL MASI / QADAT` on `/agents/madinah-hotels` (`No image`) |
| **Madinah** | `HAMOUDA AL MASI / SIMILAR` | 975 | `650 M` | **MISFILED under `/agents/makkah-hotels`** (`Hamouda al masi` — the ONLY gallery hotel with a photo!) |
| **Madinah** | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` | 975 | `450` (m) | Matched by `HAMOUDA NEBRAS 182` *(OCR typo `182` for `1&2`)* on `/agents/madinah-hotels` (`No image`) |
| **Madinah** | `Madinah Markazia / Similar` | 390 | `Markazia` (`Sharing = 0`) | **MISSING from `/agents/madinah-hotels`**! |

*(Orphaned gallery entries with `0` live packages: `TARA MAJD` on `/agents/makkah-hotels` and `MUKHTARA DIAMOND` on `/agents/madinah-hotels`.)*

---

## 3. Overlap Analysis & Arch Tech eTravel CRM Lineage Proof

### 3.1 Internal Overlap (Engine B Umrah API vs Engine A Group Tickets)
- Across `191` unique `departureDate + outboundFlightNo` keys in `/agents/book-umrah-packages-api`, **only `19 / 191` (`9.9%`) overlap** with SkyPass's own Group Tickets (`236` flights).
- Against all `7` SAER portals, SkyPass Umrah API overlaps only `19` flights with `portal_6a47f3cfcb7e30814815e0c8` (SkyPass itself), `19` with `portal_6a64a79de34569f29b78f454`, `12` with `portal_6a47f417cb7e30814815e0c9`, `8` with `portal_6a47f347cb7e30814815e0c6`, and `0` with the remaining `3` portals — plus only `5` incidental scheduled `SV 801` overlaps with KPT Travels (`66` packages).
- **Conclusion**: Engine B is supplied by a **completely separate wholesale inventory pool**, not bundled from SkyPass's own Group Ticket blocks.

### 3.2 Offline Comparison vs Rahimia (`305` Pkgs) & Jinnah / FUP (`3,443` Pkgs)

| Forensic Dimension | SkyPass Umrah API | Rahimia (`rahimiagroup.pk`) | Jinnah / FUP (`fullumrahpackage.com`) |
| :--- | :--- | :--- | :--- |
| **Active Package Rows / Groups** | `2,925` rows / `195` groups (`15` tiers each) | `305` rows / `108` groups | `3,443` rows / `205` groups (`15–19` tiers each) |
| **Shared Active Hotels** | Baseline (`5` Makkah + `4` Madinah) | **`0 / 9` overlap** | **`0 / 9` DB record overlap** (`Land Premium / Lolo Toheed` vs `Lolo Tauheed` only) |
| **Karachi (`KHI`) Departures** | **`0`** (`0.0%`) | `4` (`1.3%`) | `44` (`21.5%`) |
| **Islamabad (`ISB`) Departures** | **`81` (`41.5%`)** | `35` (`11.5%`) | **`0`** (`0.0%`) |
| **Airlines** | `SV`, `9P`, `PK`, `PF`, `XY`, `FZ` (`6`) | `SV`, `9P` (`2`) | `SV`, `PK`, `PA` (`3`) |
| **`UP-*` Code Series** | **`UP-110183`** (`110xxx`) | `UP-101xxx` | `UP-118xxx` |
| **Price Ending Pattern** | **100% `...000` / `...500` PKR** | `...000` / `...500` PKR | **100% `...99` PKR** |
| **Complimentary Ziyarat Gifts** | **Not mentioned** on cards or PDF | Not mentioned | `4` explicit complimentary Ziyarat gifts |
| **Verdict** | **100% INDEPENDENT THIRD ARCH TECH eTRAVEL CRM TENANT** | Independent Tenant #1 | Independent Tenant #2 |

---

## 4. Explicit vs Hidden / Unverified Inclusions Matrix (Both Engines)

| Component | Engine A — Group Tickets (`/agents/book-group-tickets`) | Engine B — Umrah Group Packages API (`/agents/book-umrah-packages-api`) |
| :--- | :--- | :--- |
| **Airfare (Return / One-Way)** | **Explicitly Included** (Exact flight numbers, dates, times, 1-leg or 2-leg itinerary) | **Explicitly Included** (Round-trip flights; `193` via `JED`, `2` via `DXB-MED`) |
| **Checked & Cabin Baggage** | **Explicitly Included** (Exact string per leg, e.g., `30+07 KG`, `23+07 / 23+23+07 KG`) | **Explicitly Included** (Summary per card: `20/30 KG`, `23/46 KG`, or `30/30 KG`) |
| **In-Flight Meal** | **Explicitly Flagged** (`Yes`: `144` flights / `No`: `92` flights) | **Hidden / Unspecified** (Not printed on cards or PDF flyer) |
| **Umrah e-Visa & Insurance** | **NOT Included** (Flight seat only) | **Explicitly Included** (`"Includes Visa, Ticket, Accommodation & Transport"`) |
| **Makkah & Madinah Hotels** | **NOT Included** | **Explicitly Included** (`5` Makkah + `4` Madinah properties, `"OR SIMILAR"` on `4/5` Makkah & `3/4` Madinah; explicit night splits & distance/shuttle meta) |
| **Ground Transport (KSA)** | **NOT Included** | **Explicitly Included** (`"Transport"` in header/PDF; vehicle class / shared bus vs private car **unspecified**) |
| **Makkah / Madinah Ziyarat** | **NOT Included** | **Hidden / Unverified** (Zero mention of Ziyarat on cards, booking details, or `UP-110183` PDF) |
| **Hotel Meals (Breakfast/HB/FB)** | **NOT Included** | **Hidden / Unverified** (Presumed Room-Only; no meal plan stated) |
| **Zamzam 5L Bottle** | **Hidden / Carrier-Dependent** (`SV` `23+23+07 KG` implies Zamzam allowance; not stated explicitly) | **Hidden / Unverified** |
| **Child & Infant Pricing** | **Hidden / Offline** (`Child: N/A`, `Infant: Price On Call` in UI; commented DB values `34k–35k` infant) | **Explicitly Priced** (`CWB: 206,000–220,000 PKR`, `Infant: 75,000 PKR` on `195/195` cards) |
| **Seat Availability Count** | **Hidden on List / Exposed on Detail** (`var av = Number(N)` in inline JS) | **Hidden in Card Text / Exposed in URL** (trailing `/<total_seats>` integer on `Book Now` links) |
| **Cancellation / Refund Policy** | **Hidden / Unspecified** (SweetAlert warns *"Once canceled, you won't be able to undo"*; no penalty schedule) | **Hidden / Unspecified** |
