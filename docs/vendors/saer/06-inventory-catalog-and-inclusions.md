# 06 — Live Inventory Catalog Census & Explicit vs. Hidden Inclusions Matrix

> **Evidence Basis**: Deterministic offline census of SAER.PK's live authenticated captures from `2026-12-22 UTC` (`09:10Z`–`10:55Z`):
> - **`GET /api/public-packages/flight-board`**: **`404 / 404`** Umrah flights (`2.64 MB`, `7,940` seats, `40` contracted hotels, **`71,850`** total `row_count` hotel combinations, `1,212` inline summary rows).
> - **`GET /api/public-packages/flight-board?flight=:id`**: **`239 / 404` (`59.16%`)** flights deeply expanded (`238` HTTP `200` + `1` HTTP `404` churn = **`48,065`** full hotel-combo rows across all `5` upstream portals, `21.82 MB`).
> - **`GET /api/flights/agency`**: **`689`** bootstrap tickets (`1.69 MB`, `11,628` total / `8,782` available seats across `7` upstream portals) & **`691`** Phase B1 tickets (`+5` added / `-3` removed in 21 min).
> - **`GET /api/flights/umrah-seats/summary`**: **`405`** flights (`404` board + `1` expired `2026-12-18` `PA-470`), `58` dates, `7,937` seats.
> - **`POST /api/public-packages/search` (`with_flight: false` & `true`)**: **`207`** Land-Only combinations & **`207`** With-Flight combinations (`100%` match `207`-row flight expansions).
> - **`POST /api/public-packages/hotel-stays`**: **`40 / 40`** standalone Hotels-Only properties (`19` Makkah + `21` Madinah, `100%` exact integer SAR × `75.50 PKR/SAR`).

---

## 1. Portfolio-Wide Quantitative Census (`4` Product Lines)

### 1.1 Dynamic Umrah With-Flight Board (`404` Flights / `71,850` Total Combos / `48,065` Deeply Expanded)

| Dimension | Full Board Summary (`404` Flights) | Deeply Expanded Sample (`238` HTTP `200` Flights) | Forensic Notes |
| :--- | ---: | ---: | :--- |
| **Total Flight Departure Cards** | **404** (`5` upstream portals) | **238** (`+1` `404` churn = `239` probed, `59.16%`) | `0` native SAER flight blocks; `37` cross-portal duplicate flight signatures (`77` cards = `40` redundant copies)! |
| **Total Hotel-Combo Package Rows** | **`71,850`** (`row_count` sum; `1,212` inline) | **`48,065`** (`0` `row_count` mismatches) | `215` flights × `207` rows + `22` flights × `143` rows + `1` flight (`3797`) × `414` rows = `48,065`. |
| **Aggregate Available Seats** | **7,940** (`min 1`, `max 51`) | — | Matches `umrah-seats/summary` (`7,937` across `405` flights after 10-min live churn). |
| **Departure Date Window** | `2026-12-23` -> `2027-02-26` (`57` dates) | `2026-12-23` -> `2027-01-24` | Peak winter + Sha'ban + early Ramadan 1448 AH. |
| **Airlines (`7` Carriers / `8` Raw Codes)** | `SV` **`239`** (`192` `"SV"` + **`47` `"SAUDI ARABIAN AIRLINES"`**), `PK` **`83`**, `9P` **`39`**, `PA` **`23`**, `PF` **`9`**, `FZ` **`7`** (`1-Stop`), `XY` **`4`** | `SV` `26,970` rows (`24,121` + `2,849` raw), `PK` `10,651`, `9P` `4,012`, `PA` `2,770`, `PF` `1,863`, `FZ` `1,449`, `XY` `350` | `portal_6a47f395cb7e30814815e0c7` (`47` flights) leaks full string `"SAUDI ARABIAN AIRLINES"` in `airline_code` and `null` on `return_trip.airline_code`! |
| **Pakistani Gateways (`5` Cities)** | Lahore `LHE` **`250`** (61.9%), Islamabad `ISB` **`83`** (20.5%), Multan `MUX` **`55`** (13.6%), Faisalabad `LYP` **`12`** (3.0%), Sialkot `SKT` **`4`** (1.0%) | `LHE` `30,139`, `ISB` `9,537`, `MUX` `5,969`, `LYP` `2,006`, `SKT` `414` | **Zero Karachi (`KHI`) or Peshawar (`PEW`) flights** in Umrah board! |
| **KSA Arrival Airports (`2` Cities)** | Jeddah `JED` **`392`** (97.0%), Madinah `MED` **`12`** (3.0%: `7` `FZ` 1-Stop + `5` `PK` Non-Stop) | `JED` `45,916` rows (`95.5%`), `MED` `2,149` rows (`4.5%`) | `JED` flights generate 3-leg `Makkah -> Madinah -> Makkah` stays; `MED` flights generate 2-leg `Madinah -> Makkah` stays! |
| **Flight Stops (`flight_type`)** | `Non-Stop`: **`397`** (`98.3%`), `1-Stop`: **`7`** (`1.7%`, all Flydubai `FZ 392/827` via DXB) | All `7/7` `1-Stop` `FZ` flights expanded (`1,449` rows) | Clean in `flight-board` (unlike `/api/flights/agency`'s false `"1-Stop"` bug!). |
| **Duration Buckets (`package_days` vs `num_days`)** | `package_days`: `21d` (`325`), `14d` (`59`), `28d` (`20`) · `by_days` (`14` distinct nights `13..36`: `20N`=`257`, `14N`=`43`, `21N`=`34`, `19N`=`32`, `27N`=`16`, `15N`=`12`, `13N`=`3`, `26N`=`2`, `16/17/22/23/28/36N`=`1` each) | `20N` (`31,445`), `14N` (`4,968`), `21N` (`4,298`), `19N` (`3,056`), `27N` (`1,671`), `15N` (`1,035`), `13N` (`414`), `26N` (`350`), `16/17/22/23N` (`207` each) | `403` flights have `1` `by_days` key; `1` corrupted flight (`3797`, `-11d` return date) has **`2`** keys (`14` & `21`). |
| **Room Tiers Populated** | `double`, `triple`, `quad` (**`100%`**); `sharing` (**`80.6%`**, omitted on 3 Makkah hotels!); `quint` & `single` (**`0%`**) | `double`/`triple`/`quad`: `48,065/48,065`; `sharing`: `38,744/48,065` (**`9,321` omitted!**) | `FUNDAQ BILAL`, `AL KISWAH TOWER`, and `AKABIR HIJRAH/...` (`3 × 3,107 = 9,321` rows) NEVER offer `sharing`! |
| **Sharing / Double Price Range (PKR)** | Summary `from_price`: `252,789` – `335,035` | `sharing`: **`252,789` – `420,560`** (`P50: 299,835`) · `double`: **`289,590` – `719,049`** (`P50: 370,938`) | Authenticated B2B net (already reflects `PKR 16,000` `NEW AGENCIES DISCOUNT`). |

### 1.2 Aggregated Group Airline Tickets (`GET /api/flights/agency` — `689` Bootstrap / `691` Phase B1)

| Metric | Live Bootstrap (`689` Tickets) | Breakdown & Forensic Notes |
| :--- | ---: | :--- |
| **Total Active Tickets** | **689** *(drifted to **691** in 21m: `+5` added, `-3` removed)* | `is_active: true` on `689/689` (`100%`), across **`7` upstream `portal_<24hex>` sources**. |
| **Umrah vs Non-Umrah Split** | `umrah_seat: true`: **398** (`57.8%`) · `false`: **291** (`42.2%`) | `397` of `398` `umrah_seat: true` tickets overlap `flight-board.json`; the `1` omitted ticket is UpSky's expired `2026-12-18` `fixid=3769`! |
| **Round-Trip vs One-Way** | `Round-trip`: **411** (`59.7%`) · `One-way`: **278** (`40.3%`) | `return_trip` is **`null` on `689/689` (`100%`)** — return legs live strictly inside `legs[1]`, `all_flights[1]`, `times[1]`, `baggage[1]`, and `ret_raw`. |
| **Group Categories (`8` Raw Values)** | `GROUP` (`279`), `UMRAH` (`138`), `UMRAH GROUP` (`109`), `KSA` (`78`), `UAE` (`40`), `KSA ONEWAY` (`30`), `ONE WAY GROUP` (`14`), `ksa` (`1`, lowercase typo!) | Mixes inconsistent upstream category taxonomies without normalization. |
| **Seat Pool Capacity** | **`11,628` total seats** / **`8,782` available seats** | `69` rows have `total_seats: 0` while `available_seats > 0`; `63` rows (`portal_6a47f417`) set `seats_plus: true`. |
| **Adult / Child / Infant Fares (PKR)** | Adult: **`38,000` – `190,000`** (`689/689` `>0`) · Child `>0`: **`79/689`** · Infant `>0`: **`79/689`** | Only UpSky (`65` rows: `175k` child / `35k` infant) and `portal_6a5f38a5` (`14` rows) populate `child_selling` & `infant_selling`; remaining **`610/689`** send `0`! |
| **Departure Date Window** | `2026-12-18` -> `2027-02-26` | Includes **`1` expired departure** (`2026-12-18`, UpSky `fixid=3769`)! |
| **Distinct Sectors (`52` Raw Strings)** | Top Umrah: `LHE-JED-LHE` (`167`), `LAHORE-JEDDAH-LAHORE` (`72`), `ISB-JED-ISB` (`47`), `ISLAMABAD-JEDDAH-ISLAMABAD` (`36`), `MUX-JED-MUX` (`32`), `MULTAN-JEDDAH-MULTAN` (`23`) · Top Gulf One-Way: `LAHORE-RIYADH` (`29`), `ISLAMABAD-RIYADH` (`22`), `LAHORE-DAMMAM` (`21`), `LHE-DMM` (`17`), `ISB-DMM` (`14`), `ISLAMABAD-DUBAI` (`12`) | Mixes 3-letter IATA (`LHE-JED-LHE`) and full city names (`LAHORE-JEDDAH-LAHORE`) across upstream portals. |

### 1.3 Land-Only (`Without Flight`) & Standalone Hotels-Only Catalogs
- **Land-Only Umrah Packages (`POST /api/public-packages/search`, `with_flight: false`)**: Synthesizes **`207` curated Makkah × Madinah combinations** (`19` Makkah × `21` Madinah filtered pairs) for any valid `departure_date`, `return_date`, `arrival_airport` (`JED`\|`MED`), `exit_airport`, and `custom_nights[]`. Fixed land base = **`69,025 PKR`** (Adult/Child/CWB) and **`42,230 PKR`** (Infant) + seasonal hotel share (`Hotel_SAR × Nights × 75.50 / Div`).
- **Standalone Hotels-Only (`POST /api/public-packages/hotel-stays`)**: Exposes all **`40` contracted hotels** (`19` Makkah: `50–375 SAR/night`; `21` Madinah: `125–555 SAR/night`; full verbatim table in [09-master-reference-catalogs.md](./09-master-reference-catalogs.md)), supporting up to `20` stays and `90` nights in any order (`0` visa/transport/flight; infants & CWB free).

---

## 2. Stay Architecture & Hotel Roster Quality Summary

- **Universal Split-Stay Structure (`48,065` Expanded Rows)**:
  - **Jeddah-Arrival (`JED`) Flights (`392/404` flights; `45,916` expanded rows = `95.5%`)**: 100% 3-leg **`Makkah -> Madinah -> Makkah`** (e.g., `6N+8N+6N = 20N`, `4N+7N+3N = 14N`, `8N+11N+8N = 27N`), **always using the exact same Makkah hotel on legs 1 & 3 (`0 / 45,916` mismatches)**.
  - **Madinah-Arrival (`MED`) Flights (`12/404` flights; `2,149` expanded rows = `4.5%`)**: 100% 2-leg **`Madinah -> Makkah`** (e.g., `8N Madinah + 12N Makkah = 20N`).
- **Contracted Hotel Metadata Audit (`40` Hotels: `19` Makkah + `21` Madinah)**:
  - **Codes**: `39 / 40` carry `MAK-####` / `MED-####`; `1 / 40` (`SAWAD & AFKAR (OLD NAME# FAWAD NASSA)`) has empty `code: ""`, `distance_meters: 0`, `road: ""`, `hotel_type: ""`.
  - **Photos, GPS & Maps**: **`0 / 40` (`0%`)** have `photos[]`, `latitude`, `longitude`, `google_location_link`, or `contact_number`! (Even though `HotelMap-D93jzGGt.js` bundles Leaflet 150 KB, zero live hotels supply coordinates!)
  - **Shuttle Boolean Ambiguity**: `shuttle: true` (`7` hotels: `3` Makkah + `4` Madinah), `shuttle: false` (`4` hotels: `AL KISWAH TOWER`, `AJIYAL TAIBA`, `MARINA ZAHBI`, `WAQAR INTERNATIONAL`), and `shuttle: null` (**`29 / 40` hotels**). Note that `AL KISWAH TOWER` (`900m`) is flagged `shuttle: false` on SAER (contrasting with UpSky/TFC shuttle labeling), and `WAQAR ROTANA` sets `shuttle: true` with `distance_meters: 0`!
  - **Slash-Compound & `"Or Similar"` Hotel Strings (`10 / 40` Hotels)**: `8` hotels bundle multiple interchangeable properties with `/` (e.g., `AKABIR HIJRAH/AREEJ WAFA/MATHER/ELITE`, `QASEED AL KHAIR/SHAZA WASAM-3/4 WAHDAT AL KHAIR`, `BADAR AL MASA/YASMIN AL MAJD`, `NAZEEL AL MASHAER / LAND PREMIUM`, `MATHER AL JEWAR / BADAR MASA OR SIMILAR`, `WAQAR SALMIYA/JOOD MARJAN`, `RITAJ AL MADINA / SHAMS AL MADINAH`, `RUA KHAIR/BURJ MUKTARA`), `1` is a generic placeholder (`ANY HOTEL IN MARKAZIA`), and `2` explicitly carry `OR SIMILAR` (`ABRAJ TAIBAH SILVER OR SIMILAR`, `MATHER AL JEWAR / BADAR MASA OR SIMILAR`).

---

## 3. Exhaustive Explicit vs. Hidden Inclusions Matrix

| Inclusion Item | With-Flight Umrah (`flight-board` / `/search`) | Land-Only Umrah (`with_flight: false`) | Hotels-Only (`/hotel-stays`) | Group Tickets (`/flights/agency`) | Forensic Ground-Truth Rule for Al Ramlah Sync |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Return Air Ticket** | **YES (`inclusions.ticket: true`)** — aggregated from `5` upstream portals (`397` Non-Stop, `7` `FZ` 1-Stop). | **NO (`inclusions.ticket: false`)** — requires passenger own-flight PNR/legs via `PUT /own-flight`. | **NO** | **YES** (`411` Round-Trip, `278` One-Way). | `packageMode: "with_flight"` vs `"land_only"`. Flag `7` `FZ` flights as `stops: 1`. |
| **Umrah e-Visa + Medical Insurance** | **YES (`inclusions.visa: true`)** — baked into `69,025` (adult/CWB) & `42,230` (infant) land base. | **YES (`inclusions.visa: true`)** — identical `69,025` / `42,230` land base. | **NO** (*"No visa, transport or flight"*). | **NO** | Map `includesVisa: true` on With-Flight & Land-Only; `false` on Hotels-Only & Group Tickets. |
| **KSA Ground Transport (Shared Bus)** | **YES (`inclusions.transport: true`)** — explicit route string `"Jeddah-Makkah \| Makkah-Madinah \| Madinah-Makkah \| Makkah-Jeddah"`. | **YES (`inclusions.transport: true`)** — same route string. | **NO** | **NO** | Map `includesTransport: true` on With-Flight & Land-Only (`false` on Hotels-Only). |
| **Makkah & Madinah Hotels** | **YES (`inclusions.hotel: true`)** — `3`-leg (`JED`) or `2`-leg (`MED`). | **YES (`inclusions.hotel: true`)** — custom city/night split. | **YES** (up to `20` stays / `90` nights). | **NO** | Preserve exact `code`, `distance_meters`, `road`, `shuttle`, and parse `/` + `OR SIMILAR` -> `orSimilar: true`. |
| **Ziyarat (Makkah / Madinah Tours)** | **NOT INCLUDED (`ziyarats: []` on `207/207`)** — modeled as optional paid per-traveller checkbox add-on in `/umrah-orders/quote` (`ziyarat_selections`), currently empty across all live packages! | **NOT INCLUDED (`ziyarats: []` on `207/207`)**. | **NO** | **NO** | **MUST set `includesZiyarat: false`** — never claim complimentary Ziyarat on SAER packages! |
| **Hotel Meals (Breakfast / HB / FB)** | **NO (Room Only)** — zero meal-plan field on any of the `40` hotels or `48,065` rows. | **NO (Room Only)** | **NO (Room Only)** | N/A | Always treat hotel stays as **Room Only (RO)**. |
| **In-Flight Meals** | Not explicitly exposed in `flight-board` (`meal` field omitted on `flight_details`); present on `/flights/agency` (`meal: true` on `477/689` [69.2%], `false` on `212/689`). | N/A | N/A | **Explicit boolean**: `true` (`477`) / `false` (`212`). | Read `meal` from `/flights/agency` for Group Tickets; do not fabricate on Umrah board unless joined by `flight_id`. |
| **Checked & Hand Baggage** | **Explicit on `404/404` (`100%`)** across `24` outbound / `20` return string formats (e.g., `46 KG`, `23+23+7`, `30+7`, `OB 20/IB 30+07 KG HAND CARRY`, including typo `10 IKG` on `8` rows!). `baggage_piece` is `null` on `404/404`. | N/A | N/A | **Explicit on `689/689` (`100%`)** + structured `baggage_split[]` (`checked_kg`, `hand_kg`, `parsed`). | Parse both outbound & return legs (watch asymmetric `OB 20/IB 30` and `23 KG` -> `46 KG` SV legs + `"IKG"` typo!). |
| **Zamzam Water (5L)** | **NOT DECLARED (`0` mentions)** across all API responses & `7` agency guides. | **NOT DECLARED** | **NO** | **NOT DECLARED** | Never claim in `giftedInclusions`. |
| **Child Without Bed (CWB) & Infant Pricing** | **Absent from `flight-board`**, **EXPLICIT in `/search` & `/quote`**: CWB = **`GroupTicket.adult_selling + 68,025`** (`248,025` on `180k` ticket); Infant = **`72,230`** (`42,230` visa + `30,000` ticket) when `infant_fare_pending: false`. | **EXPLICIT in `/search` & `/quote`**: CWB = **`69,025 PKR`**; Infant = **`42,230 PKR`**. | **FREE (`0 PKR`)** for both infants & CWB! | **Sparse**: Only `79/689` populate `child_selling`/`infant_selling > 0`; `610/689` return `0` (*"desk tells you infant fare after booking"*). | Compute exact SAER CWB (`ticket + 68,025`) and Infant (`72,230`) or pull from `/search`, rather than hardcoding `null`! |
