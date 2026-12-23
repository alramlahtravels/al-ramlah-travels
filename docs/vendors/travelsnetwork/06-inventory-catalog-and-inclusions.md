# 06 — Live Inventory Catalog Census, Inclusions Matrix & Empty Non-GDS Proof

> **Evidence Basis**: Deterministic 100% offline Python census across **all 74 captured live itineraries** and **all 157 branded fare options** returned by TravelsNetwork.pk's 6 search providers on `2026-12-22 UTC` across two benchmark one-way adult (`1 ADT, 0 CHD, 0 INF, Economy`) queries:
> 1. **`LHE -> JED` (`2026-12-25`, Umrah / KSA Corridor)**: **`37` itineraries** (`70` fare options) — Travelport GDS (`18`), Travelport NDC (`18`), AirSial (`1`), AirBlue (`0`), PIA (`0`), OneAPI (`0`), FlyDubai (`0`).
> 2. **`ISB -> DXB` (`2026-12-27`, UAE / Gulf Corridor)**: **`37` itineraries** (`87` fare options) — Travelport GDS (`18`, **including `7` Etihad `AUH->XNB` bus transfers!**), Travelport NDC (`15`), AirBlue (`2`), AirSial (`1`), PIA (`1`), OneAPI (`0`), FlyDubai (`0`).
> 3. **Non-GDS Catalog Audit**: Direct live captures of `/groups`, `/flights`, `/hotels`, `/visa`, `/Agent/Hotels/getHotelBookings`, `/Agent/UmrahPackages/Bookings`, and sister domain `https://travelnetwork.pk/packages`.

---

## 1. Live Multi-Provider GDS/NDC Inventory Census (`74` Itineraries / `157` Fare Options)

### 1.1 Provider & Route Coverage Matrix

| Provider Endpoint | `source` / `ContentSource` | `LHE -> JED` (`2026-12-25`) | `ISB -> DXB` (`2026-12-27`) | Total Itins | Total Fares | Price Range (PKR) | Live Latency |
| :--- | :--- | :---: | :---: | ---: | ---: | ---: | ---: |
| `GET /travelPortSearch` | `travelport` / **`GDS`** | `18` itins (`39` fares) | `18` itins (`48` fares; **`7` `XNB` bus**) | **36** | **87** | `71,967.00` – `420,332.00` | `4,409–5,380 ms` |
| `GET /travelPortSearch` | `travelport` / **`NDC`** | `18` itins (`27` fares) | `15` itins (`26` fares) | **33** | **53** | `98,414.90` – **`1,704,372.00`** | *(same payload)* |
| `GET /airSialSearch` | `airsial` / `"GDS"`* | `1` itin (`4` fares) | `1` itin (`4` fares) | **2** | **8** | `70,885.00` – `206,490.00` | `1,901–1,985 ms` |
| `GET /airBlueSearch` | `airblue` / `"GDS"`* | `0` itins (`100 B`) | `2` itins (`6` fares) | **2** | **6** | `74,550.00` – `98,110.00` | `2,845–3,459 ms` |
| `GET /piaSearch` | `pia` / `pia` | `0` itins (`92 B`) | `1` itin (`3` fares) | **1** | **3** | `70,844.70` – `74,656.80` | `1,386–2,303 ms` |
| `GET /oneapiSearch` | `oneapi` | `0` itins (`86 B`) | `0` itins (`86 B`) | **0** | **0** | N/A (`Empty ONEAPI response`) | `631–706 ms` |
| `GET /flyDubaiSearch` | `flydubai` | `0` itins (`102 B`) | `0` itins (`102 B`) | **0** | **0** | N/A (`No FlyDubai flights`) | `1,133–1,281 ms` |
| **Total Captured** | **6 Endpoints (`4` Active)** | **37 itins (`70` fares)** | **37 itins (`87` fares)** | **74** | **157** | **`70,844.70` – `1,704,372.00`** | **`631–5,380 ms`** |

*\*Both AirSial and AirBlue direct carrier APIs hardcode `ContentSource: "GDS"` in their JSON wrappers.*

### 1.2 Carrier & Stopover Breakdown (`11` Distinct Marketing Carriers)

| IATA | Carrier Name | `LHE->JED` (`37`) | `ISB->DXB` (`37`) | Total (`74`) | Source Provider(s) | Key Operational Findings |
| :---: | :--- | ---: | ---: | ---: | :--- | :--- |
| **`QR`** | Qatar Airways | `6` | `14` | **20** (27.0%) | Travelport **NDC only** (`20/20`) | 100% 1-stop or 2-stop via `DOH` (incl. `QR 615/4633/WY 611` interline at `314,068 PKR`). |
| **`EY`** | Etihad Airways | `8` | `7` | **15** (20.3%) | Travelport GDS (`11`) + NDC (`4`) | **All `7` `ISB->DXB` EY GDS itins (`it_2`..`it_8`) terminate at `XNB` Dubai Bus Station (`equip: "BUS"`)!** `LHE->JED` NDC includes `1.60M–1.70M PKR` Economy outliers. |
| **`PK`** | Pakistan International Airlines | `7` | `5` | **12** (16.2%) | Travelport GDS (`11`) + PIA Direct (`1`) | `PK 233` (`ISB->DXB`) appears on **both** PIA Direct (`70,844.7 PKR`) and Travelport GDS (`71,967 PKR` — `+1,122.3 PKR` GDS surcharge). |
| **`WY`** | Oman Air | `2` | `4` | **6** (8.1%) | Travelport GDS (`6/6`) | 1-stop via `MCT`. |
| **`EK`** | Emirates | `5` | `1` | **6** (8.1%) | Travelport **NDC only** (`6/6`) | `LHE->JED` 1-stop via `DXB`; `ISB->DXB` non-stop. |
| **`SV`** | Saudia | `5` | `0` | **5** (6.8%) | Travelport NDC (`3`) + GDS (`2`) | Cheapest `LHE->JED` option (`SV 737/1105` via `DMM`: **`98,414.9 PKR`** NDC vs `108,927.4 PKR` GDS — **`10,512.5 PKR` NDC advantage!**). |
| **`KU`** | Kuwait Airways | `0` | `3` | **3** (4.1%) | Travelport GDS (`3/3`) | 1-stop via `KWI` (`230,076 PKR`). |
| **`GF`** | Gulf Air | `2` | `0` | **2** (2.7%) | Travelport GDS (`2/2`) | 1-stop via `BAH`. |
| **`PF`** | AirSial | `1` | `1` | **2** (2.7%) | AirSial Direct (`2/2`) | **Only non-stop `LHE->JED` carrier captured** (`PF 716`, `198,990 PKR`); also non-stop `ISB->DXB` (`PF 784`, `70,885 PKR`). |
| **`PA`** | AirBlue | `0` | `2` | **2** (2.7%) | AirBlue Direct (`2/2`) | Non-stop `ISB->DXB` (`PA 210` `74,550–98,110 PKR` & `PA 212`). |
| **`XY`** | flynas | `1` | `0` | **1** (1.4%) | Travelport GDS (`1/1`) | 1-stop via `DMM` (`XY 884/415`, `118,565 PKR`). |

- **Stopover Distribution Across All 74 Itineraries**:
  - **Non-Stop (`0` stops)**: **`7 / 74` (`9.5%`)** — **`1`** on `LHE->JED` (`PF 716` AirSial) and **`6`** on `ISB->DXB` (`PK 233` ×2, `PF 784`, `PA 210`, `PA 212`, `EK` NDC).
  - **1-Stop (`1` stop)**: **`62 / 74` (`83.8%`)** — `33` on `LHE->JED` + `29` on `ISB->DXB` (including `7` `AUH->XNB` bus transfers).
  - **2-Stop (`2` stops)**: **`5 / 74` (`6.8%`)** — `3` on `LHE->JED` + `2` on `ISB->DXB`.

---

## 2. Explicit vs. Hidden Inclusions Matrix Across All 157 Branded Fares

| Inclusion / Fare Rule | Travelport GDS (`87` Fares) | Travelport NDC (`53` Fares) | AirSial Direct (`8` Fares) | AirBlue Direct (`6` Fares) | PIA Direct (`3` Fares) | Forensic Sync Rule |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Checked Baggage (`checkedDisplay`)** | `30 KG` (`35`), `25 KG` (`13`), `—` (`12`), `40 KG` (`11`), `35 KG` (`7`), `2×23 KG` (`5`), `1×23 KG` (`2`), `20 KG` (`1`), **`2×0 KG` (`1` anomaly!)** | `35 KG` (`26`), `30 KG` (`15`), `40 KG` (`4`), `2×23 KG` (`3`), `1×23 KG` (`3`), `25 KG` (`2`), `—` (`2`) | `0 KG` (`2`), `1×20 KG` (`2`), `1×30 KG` (`2`), `2×40 KG` (`2`) | `0 KG` (`2`), `20 KG` (`2`), `30 KG` (`2`) *(inside `features.baggage`)* | `0 KG` (`1`), `1 PC x 20 KG` (`1`), `1 PC x 30 KG` (`1`) | Normalize `15` distinct checked formats; treat `"—"` and `"2 × 0 KG"` as **`0 KG` / NIL baggage**, never `null` silent fallback! |
| **Hand Carry (`carryOnDisplay`)** | `1×7 KG` (`68`), `—` (`10`), `7 KG` (`3`), `1×9 KG` (`4`), **`1×0 KG` (`2`!)** | `1×7 KG` (`47`), `6 KG` (`6`) | `7 KG` (`8`) | `7 KG` (`6`) | `7 KG` (`3`) | `135/157` (`86.0%`) explicitly include `7 KG`; `10` GDS fares show `"—"` and `2` show `"1 × 0 KG"`. |
| **In-Flight Meals (`meals`)** | `true` (`77`), `false` (`10`) | `true` (`16`), `false` (`37`) | `true` (`6`), `false` (`2` NIL BAG) | `true` (`6/6`) | `true` (`3/3`) | Total across `157` fares: **`108` `true` (68.8%) / `49` `false` (31.2%)**. |
| **Seat Selection (`seat`)** | `true` (`34`), `false` (`53`) | `true` (`38`), `false` (`15`) | `false` (`8/8`) | `false` (`6/6`) | `false` (`3/3`) | Total: **`72` `true` (45.9%) / `85` `false` (54.1%)**. |
| **In-Flight Wi-Fi (`wifi`)** | `true` (`8`), `false` (`79`) | `true` (`6`), `false` (`47`) | `false` (`8/8`) | `false` (`6/6`) | `false` (`3/3`) | Total: **`14` `true` (8.9%) / `143` `false` (91.1%)**. |
| **Refundable (`refund.refundable`)** | `true` (`30`), `false` (`57`) | `true` (`30`), `false` (`21`), `null` (`2`) | `false` (`8/8`) *(contradicts `type: "Allowed with Applicable Fee"`!)* | `true` (`6/6`, penalty `35,000 PKR`) | `true` (`3/3`, penalty `0` reported!) | **Trap**: Many Travelport fares have `refundable: false` even while carrying a non-zero `penaltyAmount` (e.g. `SV` `38,090 PKR`), and PIA reports `penaltyAmount: 0` on `ECO LIGHT`! |
| **Changeable (`change.changeable`)** | `true` (`36`), `false` (`51`) | `true` (`35`), `false` (`16`), `null` (`2`) | `null` (`8/8`) | `true` (`6/6`, penalty `30,000 PKR`) | `null` (`3/3`) | Total: `77` `true` / `67` `false` / `13` `null`. |
| **Cabin Class** | `Economy` (`sub_cabin` RBD e.g. `V`, `L` only in `/traveller-details`) | `Economy` (`sub_cabin` only in `/traveller-details`) | `Economy` | `Y` (`CabinClass` in `rawAirItinerary`) | `Economy` (in base64 `offerId`) | `28` distinct brand names across `157` fares (`ECO CONF` `39`, `ECO Basic` `16`, `ECO Deluxe` `15`, `ECO Flex` `14`, `ECO Value` `13`, etc.). |
| **Hold Timer & Seat Count** | **10 min (`600s`) token TTL**; **NO group seat pool count** (`available_seats` absent!) | **10 min (`600s`) token TTL**; no seat count | **10 min (`600s`) token TTL**; no seat count | **10 min (`600s`) token TTL**; no seat count | **10 min (`600s`) token TTL**; no seat count | Hold-first (`action_type=continue_hold`, `ticketType=SITO`); Travelport PNR expiry synced post-hold via `GET /getExpireTime`. |

---

## 3. Definitive Proof of Empty Group Tickets, Hotels & Umrah Inventory on `travelsnetwork.pk`

| Product Vertical | Probed Route(s) on `travelsnetwork.pk` | Observed Live Proof | Live Inventory Count |
| :--- | :--- | :--- | :---: |
| **Group Airline Tickets** | `GET /groups` (`22,091 B`) + Sidebar inspection of `/Agent/dashboard` & `/Agent` | `/groups` is a **100% Latin Lorem Ipsum static placeholder** (*"Sed ac sollicitudin ipsum. Vivamus vulputate..."*). Zero `/Agent/Groups/*` routes exist anywhere in the portal HTML, forms, or JS bundles. | **0** |
| **Hotels** | `GET /hotels` (`22,084 B`) + `GET /Agent/Hotels/getHotelBookings` (`1 B`) | `/hotels` is an identical Lorem Ipsum placeholder; `/Agent/Hotels/getHotelBookings` is hidden via `class="slide d-none"` and returns a **single byte `"0"`**. | **0** |
| **Umrah Packages** | `GET /Agent/UmrahPackages/Bookings` (`34,921 B`) | Hidden via `class="slide d-none"` in sidebar; renders an empty bookings table (`"No Umrah Package bookings found"`, `Price (SAR)`). Zero Umrah package search, builder, or catalog routes exist. | **0** |
| **Visas** | `GET /visa` (`22,076 B`) | Identical Lorem Ipsum placeholder; zero visa application or rate routes exist. | **0** |

---

## 4. Sister Domain `travelnetwork.pk/packages` Public Catalog Extraction

On sister domain `https://travelnetwork.pk/packages` (`200 OK`, `21,591 B`, `1,114 ms`), **only 4 stale static showcase cards** exist (zero interactive booking/filtering, zero dates, zero seat counts, and multiple copy-paste/test-data defects confirming it is an unmaintained brochure):

| # | Verbatim Package Title | Duration String | Verbatim Description / Inclusions Text | Listed Price | Thumbnail Asset | Forensic Quality Notes |
| :-: | :--- | :--- | :--- | ---: | :--- | :--- |
| 1 | `UMRAH PACKAGE 1` | `21 DYAS` *(typo)* | `10 MAKKAH, 10 MADINA` | **`PKR. 110000`** | `thumb_1655816184.jpeg` | Outdated ~2022 price (`110k PKR` cannot cover even a 2026 ticket); `"DYAS"` typo. |
| 2 | `UMRAH 2022` | `21 DAYS` | `VISA, TICKET, INSURANCE, TRANSPORT, HOTEL, 10 NIGHTS IN MADINA, 10 NIGHTS IN MAKKAH, PUBLIC TRANSPORT.` | **`PKR. 210000`** | `thumb_1655816210.jpeg` | Explicitly titled **`UMRAH 2022`** (4+ years stale). |
| 3 | `Turkey` | `3 Days` | `VISA, TICKET, INSURANCE, TRANSPORT, HOTEL, 10 NIGHTS IN MADINA, 10 NIGHTS IN MAKKAH, PUBLIC TRANSPORT,` | **`PKR. 250000`** | `thumb_1655816253.jpeg` | **Copy-paste defect**: 3-day Turkey tour card displays `10 NIGHTS IN MADINA, 10 NIGHTS IN MAKKAH`! |
| 4 | `Austria` | `5 Days` | `asdasdasd` | **`PKR. 350000`** | `thumb_1655816314.jpeg` | **Keyboard-mash placeholder text (`asdasdasd`)** left live in production! |

> **Note on Authenticated Legacy `travelnetwork.pk` Group Portal**: Because `travelnetwork.pk/login` rejected `travelsnetwork.pk` credentials (`"These credentials do not match our records."`), any private B2B group-ticket catalog behind `travelnetwork.pk`'s authenticated dashboard could not be accessed with `travelsnetwork.pk` credentials. However, offline cross-match proof (Section 2 of [10-exhaustive-catalog-census-and-edge-cases.md](./10-exhaustive-catalog-census-and-edge-cases.md)) confirms that `travelsnetwork.pk` itself contains **0%** of SAER `portal_6a64a79de34569f29b78f454`'s 254 fixed-departure group block tickets.
