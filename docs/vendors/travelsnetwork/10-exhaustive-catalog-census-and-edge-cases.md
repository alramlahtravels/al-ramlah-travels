# 10 — Exhaustive Catalog Census, Field Data Dictionaries, SAER Cross-Match Proof, 82-Request Pacing Audit & 18 Sync Edge Cases

> **Datasets Mathematically Audited (100% Offline Python Verification Against `scratch/tn-audit/`)**:
> 1. **All 12 Live 6-Provider Search Captures (`LHE->JED 2026-12-25` & `ISB->DXB 2026-12-27`)**: **`74` itineraries** · **`157` branded fare options** · **`157 / 157` (`100%`)** exact `total === base + taxes + fees` identity (`0` mismatches) · `4` active returning providers (`travelport` GDS+NDC `69`, `airsial` `2`, `airblue` `2`, `pia` `1`) + `2` empty providers (`oneapi` `0`, `flydubai` `0`).
> 2. **Traveller Details Booking Forms (`7` Captures)**: `5× 200 OK` (`91.8–105.5 KB`) across Travelport GDS, Travelport NDC, AirBlue, AirSial, PIA + `2× 500` (`2.11 MB` Ignition `APP_DEBUG=true` dumps, scrubbed on disk).
> 3. **Offline SAER.PK Cross-Match Proof (`meta/saer-crossmatch-proof.json`)**: `74` TravelsNetwork live itineraries cross-matched 100% offline against SAER `flights-agency.json` (`689` tickets across `7` portals, incl. `254` in target `portal_6a64a79de34569f29b78f454`) and `flight-board.json` (`404` flights, `141` in target portal). **Zero live requests to `*.saer.pk`.**
> 4. **Live Pacing & Compliance Log (`request-log.jsonl` + `meta/pacing-audit.json`)**: **`82` serialized HTTP requests** across `3` hosts over `32.19 min` (`65` `travelsnetwork.pk` + `13` `travelnetwork.pk` + `4` `travel-network.docs.buildwithfern.com`; `0` bookings, `0` holds, `0` retries, `0` WAF/rate-limit hits).

---

## 1. Field-Level Data Dictionaries Across All 6 GDS/NDC Providers & `/traveller-details`

### 1.1 Provider Envelope & Itinerary Schema Comparison (`6` Providers)

| Schema Field / Dimension | `travelPortSearch` (`69` Itins: `36` GDS + `33` NDC) | `airBlueSearch` (`2` Itins) | `airSialSearch` (`2` Itins) | `piaSearch` (`1` Itin) | `oneapiSearch` (`0` Itins) | `flyDubaiSearch` (`0` Itins) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Top-Level Envelope Keys** | `success, source, token, tripType, totalLegs, totalResults, itineraries, search` | Same `8` keys (empty: `success, source, message, itineraries`) | Same `8` keys | Same `8` keys (empty: `4` keys) | `success, source, message, itineraries` (`86 B`) | `success, source, message, itineraries` (`102 B`) |
| **Itinerary Root Keys** | `itineraryId, legs, ContentSource, fares` | `itineraryId, totalLegs, ContentSource, source, legs, matchedFares` | `itineraryId, totalLegs, ContentSource, source, legs, matchedFares` | `itineraryId, ShoppingResponseRefID, totalLegs, source, legs, fares` | N/A | N/A |
| **Segment Array Location** | `legs[].segments[]` | **`legs[].flights[]`** (+ `flightRefs`, `fares`) | `legs[].segments[]` (+ `_flightMeta`, `_fares`) | `legs[].segments[]` | N/A | N/A |
| **Segment Timestamp Format** | `YYYY-MM-DDTHH:MM:SS` (naive local) | `YYYY-MM-DDTHH:MM:SS` (inside `rawAirItinerary`) | **`YYYY-MM-DDTHH:MM`** (no seconds!) | **`YYYY-MM-DDTHH:MM:SS+05:00`** (wrong `+05:00` on DXB!) | N/A | N/A |
| **Equipment Field Value** | IATA codes (`320`, `777`, `77W`, `321`, **`BUS`** on `XNB`!) | `A320NX` | **`"Aircraft"`** (literal stub!) | `32S` | N/A | N/A |
| **Fare Array Key** | `fares[]` | **`matchedFares[]`** | **`matchedFares[]`** | `fares[]` | Lazy: `/oneapiExpandFares/{id}` | N/A |
| **Fare Total / Split Location** | `fare.total` + `legFares[0].legPrice.{base,taxes,fees,total}` | **`fare.itineraryTotal`** (NO `fare.total`!) + `legFares[0].fare.legPrice` | `fare.{itineraryTotal,total,base,taxes,fees}` + `raw` (`26` keys) | `fare.total` + `legFares[0].legPrice.{base,taxes,fees,total}` | N/A | N/A |
| **Fare Selection Key (`{fareKey}`)** | **Integer `0..N`** (`j1`/`SV__CC01` throws HTTP 500!) | **Top-level `combinabilityCode`** (`ab_combo_ab_1_0`; `0` -> silent `0 RS`!) | **Top-level `combinabilityCode`** (`as_combo_as_0`; `as_0` -> silent `0 RS`!) | **Integer `0..N`** (`pia_62f5e47a` -> silent `0 RS`!) | Top-level `combinabilityCode` | Top-level `combinabilityCode` |
| **Brand / Baggage Metadata** | Top-level `brand, brandCode, meals, seat, wifi, checkedDisplay, carryOnDisplay, baggage{}` | Nested inside `legFares[0].fare.features.{brand,baggage,meals,seat,wifi,refund,change}` + raw OTA XML JSON | Top-level `brand, meals, seat, wifi, checkedDisplay, carryOnDisplay, refund, change` | Top-level `brand, fareBasis, offerId` (base64 Hitit), `meals, checkedDisplay, carryWeight, carryDisplay` | N/A | N/A |

### 1.2 `/traveller-details` & `POST /booking-confirmation-success` Form Data Dictionary

| Field Group | Exact HTML `name` Keys | Present On | Validation / Forensic Notes |
| :--- | :--- | :--- | :--- |
| **Session & Action Controls** | `_token`, `action_type` (`continue_hold`), `ticketType` (`SITO`) | All `5` `200 OK` forms | `TOKEN_TTL_SECONDS = 600`; `TOKEN_EXPIRES_AT` in `+05:00` PKT; single `"Continue & Hold"` button. |
| **Passenger Identity (`[]`)** | `adult_title[]`, `adult_first[]`, `adult_last[]`, `adult_dob[]`, `adult_pass_no[]`, `adult_nationality[]`, `adult_pass_iss_con[]`, `adult_expire[]` | All `5` forms | Enforces `adult_expire[] >= today + 6m` (`PASSPORT_EXPIRY_MIN`); 9-char passport (or 13-digit CNIC when `IS_LOCAL=true`); includes browser MRZ OCR (`44`-char MRZ, max `5 MB`). |
| **Agent & Client Contact** | `agent_phone`, `agent_sim_operator`, `booker_email`, `client_phone`, `client_sim_operator`, `client_email` | All `5` forms | `booker_email` pre-filled with logged-in agent email; PK SIM detector maps `310–319` (Zong) to **Jazz** due to key-order collision. |
| **Hidden Segment Arrays (`15` keys)** | `dep[]`, `dep_date[]`, `dep_time[]`, `dep_terminal[]`, `flight_duration[]`, `stopover[]`, `arr[]`, `arr_date[]`, `arr_time[]`, `arr_terminal[]`, `marketing_flight_no[]`, `marketing_carrier[]`, `operating_flight_no[]`, `operating_carrier[]`, `equipment[]` | **Travelport GDS & NDC ONLY** | Repeated once per segment (`1` seg = `15` inputs, `2` segs = `30` inputs); client-posted values risk voucher tampering if not server-verified. |
| **Hidden Fare/Policy Arrays (`11` keys)** | `fare_name[]`, `cabin_class[]`, `sub_cabin[]`, `adult_hand_baggage[]`, `adult_checked_baggage[]`, `adult_meal[]`, `adult_change_policy[]`, `adult_refund_policy[]`, `adult_seg_flight_no[]`, `adult_seg_from[]`, `adult_seg_to[]` | **Travelport GDS & NDC ONLY** | Exposes RBD `sub_cabin[]` (`V`, `L`) and `fare_name[]` (`AirlinePrivateFare` / `PublicFare`) not present in search JSON! |

---

## 2. Exact Fare, Tax & Fee Quartile Analysis (`74` Itineraries / `157` Fare Options, PKR)

> **Arithmetic Integrity Proof**: Across all **`157 / 157`** fare options, `total === base + taxes + fees` holds with **`0` mismatches** (`0.00 PKR` rounding error).
> **Fractional PKR Fingerprint**: **`13 / 157`** fare options (`8.3%`) across **`6 / 74`** itineraries carry fractional decimals (`.20`, `.40`, `.60`, `.70`, `.80`, `.90` — `SV` GDS/NDC + `PK` PIA Direct), and **`0 / 157` (`0.0%`)** are round `1,000 PKR` multiples!

### 2.1 Itinerary-Level Minimum Fare Quartiles (`74` Itineraries)

| Slice | Itins (`n`) | Min (PKR) | P25 (PKR) | Median P50 (PKR) | Mean (PKR) | P75 (PKR) | Max (PKR) | Cheapest Option |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **All Captured Itineraries** | **74** | `70,844.70` | `132,074.00` | `185,321.00` | `228,669.32` | `232,192.00` | `1,704,372.00` | `PK 233` PIA Direct (`ISB-DXB`) |
| **`LHE -> JED` (`2026-12-25`)** | **37** | `98,414.90` | `173,135.00` | `232,192.00` | `302,607.92` | `265,935.00` | `1,704,372.00` | `SV 737/1105` Travelport NDC |
| **`ISB -> DXB` (`2026-12-27`)** | **37** | `70,844.70` | `126,243.00` | `144,183.00` | `154,730.72` | `186,053.00` | `314,068.00` | `PK 233` PIA Direct (`70,844.70`) |

### 2.2 Component-Level Quartiles Across All `157` Fare Options (Total, Base, Taxes, Fees)

| Scope / Provider (`n` Fares) | Metric | Min (PKR) | P25 (PKR) | Median P50 (PKR) | Mean (PKR) | P75 (PKR) | Max (PKR) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **All Providers (`n = 157`)** | **Total** | `70,844.70` | `122,965.60` | `183,913.00` | `212,079.74` | `232,192.00` | `1,704,372.00` |
| | **Base** | `27,360.00` | `85,500.00` | `142,300.00` | `177,920.48` | `206,990.00` | `1,682,010.00` |
| | **Taxes** | `17,300.00` | `17,683.00` | `22,362.00` | `31,453.01` | `43,237.00` | `79,868.00` |
| | **Fees** | `0.00` | `0.00` | `0.00` | `2,706.25` | `0.00` | `29,260.00` |
| **`LHE -> JED` (`n = 70`)** | **Total** | `98,414.90` | `175,617.50` | `232,192.00` | `291,288.06` | `373,427.00` | `1,704,372.00` |
| | **Base / Tax / Fee (Mean)** | `55,760` / `17,300` / `0` | — | `210,080` / `22,362` / `0` | `257,007.82` / `32,803.67` / `1,476.57` | — | `1,682,010` / `79,868` / `25,840` |
| **`ISB -> DXB` (`n = 87`)** | **Total** | `70,844.70` | `94,201.50` | `140,303.00` | `148,348.91` | `186,053.00` | `314,068.00` |
| | **Base / Tax / Fee (Mean)** | `27,360` / `17,300` / `0` | — | `108,560` / `17,930` / `0` | `114,286.99` / `30,366.26` / `3,695.66` | — | `246,640` / `67,428` / `29,260` |
| **Travelport GDS (`36` itins / `87` fares)** | **Total** *(Fee = `0` on `87/87`)* | `71,967.00` | `120,685.50` | `153,183.00` | `194,506.77` | `220,069.50` | `420,332.00` |
| **Travelport NDC (`33` itins / `53` fares)** | **Total** *(Fee = `0` on `53/53`)* | `98,414.90` | `186,053.00` | `225,713.00` | `274,263.04` | `250,959.00` | `1,704,372.00` |
| **AirSial Direct (`2` itins / `8` fares)** | **Total** *(Tax `17,300`, Fee `23,835–25,840`)* | `70,885.00` | `74,610.00` | `138,237.50` | `138,237.50` | `201,240.00` | `206,490.00` |
| **AirBlue Direct (`2` itins / `6` fares)** | **Total** *(Tax `17,930`, Fee `Q1=29,260`)* | `74,550.00` | `76,640.00` | `85,266.00` | `85,722.00` | `94,348.00` | `98,110.00` |
| **PIA Direct (`1` itin / `3` fares)** | **Total** *(Tax `17,683`, Fee `16,874`)* | `70,844.70` | `71,800.15` | `72,755.60` | `72,752.37` | `73,706.20` | `74,656.80` |

---

## 3. SAER.PK vs. TravelsNetwork.pk Offline 1-for-1 Cross-Match Statistical Proof

> **Verdict (`meta/saer-crossmatch-proof.json`, `isTravelsNetworkPkTheSaerGroupPortal: false`)**: **PROVEN NEGATIVE** for `travelsnetwork.pk`. `travelsnetwork.pk` ("Travel-Network-Live", Hostinger/LiteSpeed, `b2_session`, built by TheCubixSolution) is strictly a 6-provider live GDS/NDC flight search engine with **0** group tickets. SAER's target upstream source **`portal_6a64a79de34569f29b78f454`** (`254` round-PKR fixed-departure group block tickets in `/api/flights/agency`; `141` in `/api/public-packages/flight-board`) mirrors Travel Network & Tours' **legacy Group Tickets portal/API (`travelnetwork.pk` ecosystem)**, NOT `travelsnetwork.pk`.

### 3.1 Statistical Identity, Pricing & Exclusivity Proofs

| Proof Dimension | SAER `portal_6a64a79de34569f29b78f454` (`254` Tickets) | All 7 SAER Portals (`689` Tickets) | `travelsnetwork.pk` Live Captures (`74` Itins) | Match / Overlap |
| :--- | :---: | :---: | :---: | :---: |
| **Exact `tour_id` Matches** (`10954`..`12872`) | `254` distinct | `689` distinct | `0` (`tour_id` absent from GDS JSON) | **`0 / 254` (`0.0%`)** · **`0 / 689` (`0.0%`)** |
| **Exact `group_price_detail_id` Matches** (`22314`..`28067`) | `254` integers | `254` integers (`435` `""`) | `0` (field absent from GDS JSON) | **`0 / 254` (`0.0%`)** · **`0 / 689` (`0.0%`)** |
| **Round `1,000 PKR` Multiple Pricing** | **`254 / 254` (`100.0%`)** | — | **`0 / 74` (`0.0%`)** (`6` fractional itins) | Disjoint pricing regimes |
| **Group Seat Pool Fields (`total_seats` / `available_seats`)** | Present (`5,149` total / `3,198` avail) | Present (`11,628` / `8,782`) | **Absent (`false`)** — live carrier fare quotes only | Incompatible inventory model |
| **`"PESHAWAR-DUBAI."` Trailing-Period Typo** | **`6` records** (`tour_id 12485–12490`) | `6` records (`100%` isolated here) | **`0`** (`travelsNetworkPkHasThoseTypos: false`) | `100%` SAER-target exclusive |
| **Lowercase `group_cat: "ksa"` Typo** | **`1` record** (`tour_id 12133`, `PESHAWAR-RIYADH`, `96,000 PKR`) | `1` record (`100%` isolated here) | **`0`** | `100%` SAER-target exclusive |
| **Exclusivity Diff** | `253` unmatched / `1` flight-sig match (`PK 233`) | `3` TN itins match across all 7 portals | `69` unmatched / `3` exact sig matches (`2.7%` vs target) | Orthogonal catalogs |

> **Forensic Reconciliation Note (`26` vs. `33` in `saer-crossmatch-proof.json`)**: In `saer-crossmatch-proof.json`, `totalCapturedItineraries` correctly equals **`74`**, while `byProviderAndRoute` reports `26` for `ISB-DXB-travelPortSearch.json` (`36 + 1 + 26 + 2 + 1 + 1 = 67`). Inspecting `saer-crossmatch.mjs` line 339 (`f.sectorIata === sf.route`) proves the exact cause: **`7` of the `33`** Travelport `ISB-DXB` itineraries (`it_2`..`it_8`, Etihad GDS) arrive at **`XNB` (Dubai Bus Station via `AUH` coach, `equip: "BUS"`)** rather than `DXB`, so `11 GDS DXB + 15 NDC DXB = 26` plus `7 GDS XNB = 33` -> **`74` total captured itineraries**!

### 3.2 Exact Live GDS/Direct vs. SAER Group Block Price Delta Proof

| Match Type | Flight Signature | TN Provider & `itineraryId` | TN Live Min (PKR) | SAER Record & Portal | SAER Group Block (PKR) | Delta (`SAER - TN`) |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: |
| **Exact Match (Target)** | `PK 233 \| 2026-12-27 \| ISB-DXB` | Travelport GDS (`it_1`, Base `37,410` + Tax `34,557` + Fee `0`) | `71,967.00` | `portal_6a64a79d_12386` (`gpd_id 26609`, `UAE`, `5/10` seats) | **`68,000.00`** | **`-3,967.00 PKR`** |
| **Exact Match (Target)** | `PK 233 \| 2026-12-27 \| ISB-DXB` | PIA Direct (`pia_it_1_26ef8`, Base `36,287.7` + Tax `17,683` + Fee `16,874`) | `70,844.70` | `portal_6a64a79d_12386` (`gpd_id 26609`, `UAE`, `5/10` seats) | **`68,000.00`** | **`-2,844.70 PKR`** |
| **Exact Match (Other SAER Portal)** | `PF 784 \| 2026-12-27 \| ISB-DXB` | AirSial Direct (`as_it_1`, Base `29,750` + Tax `17,300` + Fee `23,835`) | `70,885.00` | `portal_6a47f3cf_sky-599d9a7d6c64` (`GROUP`, One-way) | **`66,000.00`** | **`-4,885.00 PKR`** |
| **1st-Seg Match (`6×` Target)** | `SV 737 \| 2026-12-25 \| LHE-DMM` (in `LHE-JED` 1-stop) | Travelport NDC (`it_19`, `it_20`, `it_21`) & GDS (`it_1`, `it_5`) | `98,414.90` – `137,018.60` | `portal_6a64a79d_12053` (`KSA` direct `LHE-DMM`) | **`80,000.00`** | `-18,414.90` to `-57,018.60` |
| **1st-Seg Match (Target)** | `XY 884 \| 2026-12-25 \| LHE-DMM` (in `LHE-JED` 1-stop) | Travelport GDS (`it_2`) | `118,565.00` | `portal_6a64a79d_12024` (`KSA` direct `LHE-DMM`) | **`75,000.00`** | `-43,565.00 PKR` |

- **Target Exact-Match Delta Summary (`n = 2`)**: `min -3,967.00 PKR`, `median/mean -3,405.85 PKR`, `max -2,844.70 PKR`.
- **All-SAER Exact-Match Delta Summary (`n = 3`)**: `min -4,885.00 PKR`, `median -3,967.00 PKR`, `mean -3,898.90 PKR`, `max -2,844.70 PKR`.

### 3.3 SAER Target Portal (`portal_6a64a79de34569f29b78f454`) Category & Seat Breakdown (`254` Tickets)

| `group_cat` | Tickets | Min (PKR) | Median (PKR) | Mean (PKR) | Max (PKR) | Available Seats | Total Seats |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `UMRAH` | **138** | `160,000` | `184,000` | `182,086.96` | `190,000` | `2,805` | `3,919` |
| `KSA` | **78** | `60,000` | `94,000` | `94,461.54` | `125,000` | `251` | `850` |
| `UAE` | **37** | `65,000` | `75,000` | `72,918.92` | `78,000` | `137` | `370` |
| `ksa` *(typo)* | **1** | `96,000` | `96,000` | `96,000.00` | `96,000` | `5` | `10` |
| **Total** | **254** | **`60,000`** | — | — | **`190,000`** | **`3,198`** | **`5,149`** |

---

## 4. Complete 82-Request Pacing & Safety Audit (`request-log.jsonl`)

### 4.1 Per-Host Compliance & Pacing Summary (`2026-12-22T15:11:16Z` – `15:43:27Z`)

| Host | Reqs | Methods | Status Codes | Duration | Avg Rate | Peak/60s | Min Gap | Median Gap | WAF / 429 |
| :--- | ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| `travelsnetwork.pk` | **65** | `62` GET, `3` POST | `58`×200, `3`×302, `2`×404, `2`×500 | `31.82 m` | `2.04/m` | **`4/m`** (`<=5`) | `16.28 s` | `20.08 s` | **0** |
| `travelnetwork.pk` | **13** | `12` GET, `1` POST | `11`×200, `1`×302, `1`×404 | `22.52 m` | `0.58/m` | **`5/m`** (`<=5`) | `7.23 s` | `18.25 s` | **0** |
| `travel-network.docs.buildwithfern.com` | **4** | `4` GET | `4`×404 | `0.47 m` | `8.60/m` | `4/m` | `9.16 s` | `9.19 s` | **0** |
| **Overall (All 3 Hosts)** | **82** | **`78` GET, `4` POST** | **`69`×200, `4`×302, `7`×404, `2`×500** | **`32.19 m`** | **`2.55/m`** | `7/m`* | `0.42 s`* | `19.89 s` | **0** |

*\*Cross-host minimum gap (`0.42s` between req #80 on `travelsnetwork.pk` and req #81 on `travelnetwork.pk`) and cross-host peak (`7/m`) occurred across separate hosts; per-host concurrency remained strictly `1` with zero bursts, zero retries, and zero live requests to `*.saer.pk`.*

### 4.2 Verbatim 82-Request Execution Log (Tokens & Credentials Redacted)

| # | UTC Time | Host | Method | Path | Status | Latency (ms) | Host Gap (s) | Bytes | Audit Note |
| :-: | :--- | :--- | :---: | :--- | :---: | ---: | ---: | ---: | :--- |
| 1 | `15:11:16Z` | `travelsnetwork.pk` | `GET` | `/Agent/login` | `200` | 741 | — | 26,920 | unauth agent login page & CSRF/cookie check |
| 2 | `15:11:36Z` | `travelsnetwork.pk` | `GET` | `/` | `302` | 538 | 19.89 | 394 | unauth public homepage |
| 3 | `15:11:57Z` | `travelsnetwork.pk` | `GET` | `/robots.txt` | `404` | 534 | 20.97 | 2,848 | unauth robots.txt |
| 4 | `15:12:17Z` | `travelsnetwork.pk` | `GET` | `/sitemap.xml` | `404` | 538 | 20.76 | 2,848 | unauth sitemap.xml |
| 5 | `15:12:56Z` | `travelsnetwork.pk` | `POST` | `/Agent/login` | `302` | 1,112 | 38.15 | 370 | single authenticated login POST to /Agent/login |
| 6 | `15:13:18Z` | `travelsnetwork.pk` | `GET` | `/Agent` | `200` | 775 | 22.54 | 119,141 | follow login redirect -> /Agent |
| 7 | `15:14:16Z` | `travelsnetwork.pk` | `GET` | `/Agent/dashboard` | `200` | 782 | 57.93 | 53,730 | authenticated agent dashboard & sidebar sitemap |
| 8 | `15:14:36Z` | `travelsnetwork.pk` | `GET` | `/Agent/Flights/allFlight` | `200` | 696 | 20.01 | 51,441 | authenticated allFlight booked flights table |
| 9 | `15:14:55Z` | `travelsnetwork.pk` | `GET` | `/Agent/Announcements` | `200` | 563 | 19.25 | 41,530 | authenticated agent announcements |
| 10 | `15:15:12Z` | `travelsnetwork.pk` | `GET` | `/Agent/Banks/addPayment` | `200` | 632 | 16.39 | 63,981 | authenticated agent banks & addPayment view (read-only GET) |
| 11 | `15:15:29Z` | `travelsnetwork.pk` | `GET` | `/ajax/airports?q=` | `200` | 581 | 17.40 | 959 | master airports/sectors JSON via /ajax/airports |
| 12 | `15:16:46Z` | `travelsnetwork.pk` | `GET` | `/groups` | `200` | 772 | 76.70 | 22,091 | groups / group tickets placeholder page |
| 13 | `15:17:07Z` | `travelsnetwork.pk` | `GET` | `/flights` | `200` | 535 | 21.06 | 22,095 | public/agent flights placeholder page |
| 14 | `15:17:28Z` | `travelsnetwork.pk` | `GET` | `/hotels` | `200` | 550 | 20.94 | 22,084 | hotels placeholder page |
| 15 | `15:17:44Z` | `travelsnetwork.pk` | `GET` | `/visa` | `200` | 579 | 16.56 | 22,076 | visa services placeholder page |
| 16 | `15:18:04Z` | `travelsnetwork.pk` | `GET` | `/Agent/Flights/index` | `200` | 805 | 19.36 | 129,193 | hidden sidebar /Agent/Flights/index |
| 17 | `15:18:25Z` | `travelsnetwork.pk` | `GET` | `/Agent/Hotels/getHotelBookings` | `200` | 585 | 21.21 | 1 | hidden sidebar /Agent/Hotels/getHotelBookings |
| 18 | `15:18:42Z` | `travelsnetwork.pk` | `GET` | `/Agent/UmrahPackages/Bookings` | `200` | 544 | 16.88 | 34,921 | hidden sidebar /Agent/UmrahPackages/Bookings |
| 19 | `15:18:59Z` | `travelsnetwork.pk` | `GET` | `/Agent/Banks/allBanks` | `200` | 618 | 17.36 | 55,718 | sidebar /Agent/Banks/allBanks |
| 20 | `15:19:21Z` | `travelsnetwork.pk` | `GET` | `/Agent/Banks/viewPayment` | `200` | 640 | 21.77 | 33,913 | sidebar /Agent/Banks/viewPayment |
| 21 | `15:19:37Z` | `travelsnetwork.pk` | `GET` | `/Agent/Accounts/ledger` | `200` | 560 | 16.28 | 34,008 | sidebar /Agent/Accounts/ledger |
| 22 | `15:19:57Z` | `travelsnetwork.pk` | `GET` | `/Agent/Profile/profile` | `200` | 1,387 | 19.60 | 41,661 | sidebar /Agent/Profile/profile |
| 23 | `15:20:56Z` | `travelnetwork.pk` | `GET` | `/` | `200` | 419 | — | 18,822 | sister public site travelnetwork.pk homepage |
| 24 | `15:21:04Z` | `travelnetwork.pk` | `GET` | `/robots.txt` | `200` | 479 | 7.42 | 24 | sister site robots.txt |
| 25 | `15:21:12Z` | `travelnetwork.pk` | `GET` | `/sitemap.xml` | `404` | 409 | 8.40 | 8,259 | sister site sitemap.xml |
| 26 | `15:21:12Z` | `travel-network.docs.buildwithfern.com` | `GET` | `/` | `404` | 1,967 | — | 2,028 | Fern official API docs homepage |
| 27 | `15:21:22Z` | `travel-network.docs.buildwithfern.com` | `GET` | `/sitemap.xml` | `404` | 1,094 | 9.16 | 2,028 | Fern API docs sitemap.xml |
| 28 | `15:21:31Z` | `travel-network.docs.buildwithfern.com` | `GET` | `/llms.txt` | `404` | 1,071 | 9.19 | 2,028 | Fern API docs llms.txt |
| 29 | `15:21:40Z` | `travel-network.docs.buildwithfern.com` | `GET` | `/llms-full.txt` | `404` | 1,124 | 9.55 | 2,028 | Fern API docs llms-full.txt |
| 30 | `15:22:17Z` | `travelnetwork.pk` | `GET` | `/packages` | `200` | 1,114 | 64.92 | 21,591 | sister site /packages |
| 31 | `15:22:26Z` | `travelnetwork.pk` | `GET` | `/login` | `200` | 373 | 9.51 | 7,192 | sister site /login (GET only, read-only inspection) |
| 32 | `15:22:35Z` | `travelnetwork.pk` | `GET` | `/about` | `200` | 433 | 8.92 | 17,602 | sister site /about |
| 33 | `15:22:43Z` | `travelnetwork.pk` | `GET` | `/contact` | `200` | 657 | 7.23 | 15,438 | sister site /contact |
| 34 | `15:22:51Z` | `travelnetwork.pk` | `GET` | `/js/main.js` | `200` | 340 | 8.35 | 5,896 | sister site main.js |
| 35 | `15:24:49Z` | `travelsnetwork.pk` | `GET` | `/calendarFares?from=LHE&to=JED&start_date=2026-12-22&end_date=2027-01-31` | `200` | 1,299 | 291.99 | 2,101 | calendarFares LHE->JED Dec2026-Jan2027 |
| 36 | `15:25:08Z` | `travelsnetwork.pk` | `POST` | `/loading` | `200` | 723 | 19.30 | 322 | read-only flight search POST /loading (LHE->JED 2026-12-25) |
| 37 | `15:25:28Z` | `travelsnetwork.pk` | `GET` | `/flight_listing?token=<REDACTED>` | `200` | 914 | 19.54 | 140,670 | read-only GET /flight_listing (LHE->JED 2026-12-25) |
| 38 | `15:25:45Z` | `travelsnetwork.pk` | `GET` | `/Agent/Banks/getAgentPSIDs` | `200` | 699 | 17.25 | 27 | read-only GET /Agent/Banks/getAgentPSIDs |
| 39 | `15:26:06Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/custom.js` | `200` | 674 | 21.09 | 17,645 | first-party JS bundle custom.js |
| 40 | `15:26:23Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/main.js` | `200` | 788 | 16.82 | 10,787 | first-party JS bundle main.js |
| 41 | `15:26:40Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/crm-dashboard.js` | `200` | 690 | 17.49 | 17,227 | first-party JS bundle crm-dashboard.js |
| 42 | `15:28:11Z` | `travelsnetwork.pk` | `GET` | `/search/status?token=<REDACTED>` | `200` | 1,160 | 90.99 | 40 | read-only provider search search-status (LHE->JED 2026-12-25) |
| 43 | `15:28:31Z` | `travelsnetwork.pk` | `GET` | `/travelPortSearch?token=<REDACTED>` | `200` | 5,380 | 19.97 | 257,914 | read-only provider search travelPortSearch (LHE->JED 2026-12-25) |
| 44 | `15:28:54Z` | `travelsnetwork.pk` | `GET` | `/airBlueSearch?token=<REDACTED>` | `200` | 3,459 | 23.17 | 100 | read-only provider search airBlueSearch (LHE->JED 2026-12-25) |
| 45 | `15:29:19Z` | `travelsnetwork.pk` | `GET` | `/piaSearch?token=<REDACTED>` | `200` | 1,386 | 24.47 | 92 | read-only provider search piaSearch (LHE->JED 2026-12-25) |
| 46 | `15:29:39Z` | `travelsnetwork.pk` | `GET` | `/airSialSearch?token=<REDACTED>` | `200` | 1,901 | 20.01 | 31,983 | read-only provider search airSialSearch (LHE->JED 2026-12-25) |
| 47 | `15:29:59Z` | `travelsnetwork.pk` | `GET` | `/oneapiSearch?token=<REDACTED>` | `200` | 706 | 20.20 | 86 | read-only provider search oneapiSearch (LHE->JED 2026-12-25) |
| 48 | `15:30:15Z` | `travelsnetwork.pk` | `GET` | `/flyDubaiSearch?token=<REDACTED>` | `200` | 1,281 | 16.33 | 102 | read-only provider search flyDubaiSearch (LHE->JED 2026-12-25) |
| 49 | `15:30:57Z` | `travelnetwork.pk` | `GET` | `/login` | `200` | 1,030 | 485.95 | 7,192 | fresh GET travelnetwork.pk/login for CSRF token |
| 50 | `15:31:15Z` | `travelnetwork.pk` | `POST` | `/login` | `302` | 894 | 18.25 | 733 | single coordinator-approved login POST (0 retries) |
| 51 | `15:31:36Z` | `travelnetwork.pk` | `GET` | `/login` | `200` | 495 | 21.28 | 7,716 | follow travelnetwork.pk login bounce (verify rejection) |
| 52 | `15:32:49Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/1/it_1/travelport/j1?token=<REDACTED>` | `500` | 2,330 | 153.18 | 2,112,191 | traveller-details Travelport GDS (`j1` -> Ignition 500, scrubbed) |
| 53 | `15:33:12Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/1/it_19/travelport/SV__CC01?token=<REDACTED>` | `500` | 2,871 | 23.74 | 2,112,277 | traveller-details Travelport NDC (`SV__CC01` -> Ignition 500, scrubbed) |
| 54 | `15:33:31Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/1/as_it_1/airsial/as_0?token=<REDACTED>` | `200` | 949 | 19.06 | 91,852 | read-only traveller-details AirSial (`LHE-JED`) |
| 55 | `15:33:54Z` | `travelsnetwork.pk` | `POST` | `/loading` | `200` | 769 | 22.37 | 322 | read-only flight search POST /loading (ISB->DXB 2026-12-27) |
| 56 | `15:34:15Z` | `travelsnetwork.pk` | `GET` | `/airBlueSearch?token=<REDACTED>` | `200` | 2,845 | 20.80 | 75,251 | read-only provider search airBlueSearch (ISB->DXB 2026-12-27) |
| 57 | `15:34:37Z` | `travelsnetwork.pk` | `GET` | `/piaSearch?token=<REDACTED>` | `200` | 2,303 | 22.58 | 16,877 | read-only provider search piaSearch (ISB->DXB 2026-12-27) |
| 58 | `15:34:58Z` | `travelsnetwork.pk` | `GET` | `/flyDubaiSearch?token=<REDACTED>` | `200` | 1,133 | 20.72 | 102 | read-only provider search flyDubaiSearch (ISB->DXB 2026-12-27) |
| 59 | `15:35:15Z` | `travelsnetwork.pk` | `GET` | `/oneapiSearch?token=<REDACTED>` | `200` | 631 | 17.48 | 86 | read-only provider search oneapiSearch (ISB->DXB 2026-12-27) |
| 60 | `15:35:33Z` | `travelsnetwork.pk` | `GET` | `/airSialSearch?token=<REDACTED>` | `200` | 1,985 | 17.21 | 31,942 | read-only provider search airSialSearch (ISB->DXB 2026-12-27) |
| 61 | `15:35:53Z` | `travelsnetwork.pk` | `GET` | `/travelPortSearch?token=<REDACTED>` | `200` | 4,409 | 20.78 | 292,108 | read-only provider search travelPortSearch (ISB->DXB 2026-12-27) |
| 62 | `15:36:19Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/2/ab_it_1/airblue/0?token=<REDACTED>` | `200` | 1,024 | 25.52 | 91,846 | read-only traveller-details AirBlue (`ISB-DXB`) |
| 63 | `15:36:37Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/2/pia_it_1_26ef8/pia/pia_62f5e47a?token=<REDACTED>` | `200` | 931 | 18.52 | 91,874 | read-only traveller-details PIA (`ISB-DXB`) |
| 64 | `15:37:53Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/2/it_1/travelport/0?token=<REDACTED>` | `200` | 3,124 | 75.20 | 99,741 | read-only traveller-details Travelport GDS (`fareIdx=0`) |
| 65 | `15:38:14Z` | `travelsnetwork.pk` | `GET` | `/traveller-details/2/it_19/travelport/0?token=<REDACTED>` | `200` | 2,456 | 21.53 | 105,513 | read-only traveller-details Travelport NDC (`fareIdx=0`) |
| 66 | `15:38:33Z` | `travelsnetwork.pk` | `GET` | `/calendarFares?from=ISB&to=DXB&start_date=2026-12-22&end_date=2027-01-31` | `200` | 730 | 18.67 | 1,723 | calendarFares ISB->DXB Dec2026-Jan2027 |
| 67 | `15:38:51Z` | `travelsnetwork.pk` | `GET` | `/Agent/register` | `302` | 678 | 18.60 | 370 | agent onboarding / registration form |
| 68 | `15:39:10Z` | `travelsnetwork.pk` | `GET` | `/aboutUs` | `200` | 756 | 19.04 | 26,862 | public aboutUs page |
| 69 | `15:39:30Z` | `travelsnetwork.pk` | `GET` | `/ourTeam` | `200` | 761 | 20.08 | 22,098 | public ourTeam page |
| 70 | `15:39:52Z` | `travelsnetwork.pk` | `GET` | `/contactUs` | `200` | 744 | 22.01 | 23,936 | public contactUs page |
| 71 | `15:40:13Z` | `travelsnetwork.pk` | `GET` | `/public/newfront/app.css` | `200` | 693 | 20.36 | 85,591 | first-party asset newfront-app.css |
| 72 | `15:40:31Z` | `travelsnetwork.pk` | `GET` | `/public/newfront/footer.css?v=22` | `200` | 575 | 18.29 | 9,135 | first-party asset newfront-footer.css |
| 73 | `15:40:49Z` | `travelsnetwork.pk` | `GET` | `/public/newfront/result.css?v2.1` | `200` | 558 | 18.06 | 22,504 | first-party asset newfront-result.css |
| 74 | `15:41:07Z` | `travelsnetwork.pk` | `GET` | `/public/front/assets/css/style.css?v=2.21` | `200` | 955 | 17.93 | 1,038,170 | first-party asset front-style.css |
| 75 | `15:41:25Z` | `travelsnetwork.pk` | `GET` | `/public/assets/css/styles.min.css?v=32` | `200` | 877 | 17.50 | 685,394 | first-party asset portal-styles.min.css |
| 76 | `15:41:46Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/datatables.js` | `200` | 576 | 21.63 | 3,485 | first-party asset datatables.js |
| 77 | `15:42:08Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/defaultmenu.min.js` | `200` | 524 | 21.77 | 46,742 | first-party asset defaultmenu.min.js |
| 78 | `15:42:30Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/custom-switcher.min.js` | `200` | 676 | 22.03 | 47,650 | first-party asset custom-switcher.min.js |
| 79 | `15:42:49Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/select2.js` | `200` | 557 | 18.53 | 6,574 | first-party asset select2.js |
| 80 | `15:43:05Z` | `travelsnetwork.pk` | `GET` | `/public/assets/js/sticky.js` | `200` | 574 | 16.48 | 448 | first-party asset sticky.js |
| 81 | `15:43:06Z` | `travelnetwork.pk` | `GET` | `/gallery` | `200` | 558 | 689.23 | 16,040 | sister site /gallery |
| 82 | `15:43:27Z` | `travelnetwork.pk` | `GET` | `/register` | `200` | 307 | 21.61 | 9,426 | sister site /register (GET only, read-only inspection) |

---

## 5. Prioritized Sync, Architecture & Integration Edge Cases (`TN-EC-01` – `TN-EC-18`)

| ID | Severity | Anomaly / Edge Case | Exact Empirical Evidence | Mandatory Sync / Architectural Mitigation |
| :-: | :---: | :--- | :--- | :--- |
| **TN-EC-01** | **P0** | **Zero Group Tickets / Umrah / Hotel Inventory on `travelsnetwork.pk`** | `/groups`, `/flights`, `/hotels`, `/visa` are `22 KB` Lorem Ipsum stubs; `/Agent/Hotels/getHotelBookings` returns `1 B` (`"0"`); `/Agent/UmrahPackages/Bookings` is hidden (`d-none`) and empty; **`0/254`** match with SAER `portal_6a64a79d`. | **Do NOT build a Group Tickets or Umrah drip-sync adapter against `travelsnetwork.pk`.** Only consider it for on-demand live GDS/NDC flight quoting (and obtain separate credentials for `travelnetwork.pk` if legacy Group Tickets access is required). |
| **TN-EC-02** | **P0** | **`APP_DEBUG=true` Exposes `2.11 MB` Laravel Ignition Traces on HTTP 500** | Passing `j1` or `SV__CC01` to `/traveller-details/1/.../travelport/*` returned `2,112,191 B` & `2,112,277 B` full stack/env/session dumps (`ErrorException: Undefined array key 2`). | Never log or persist raw HTML bodies on HTTP 500 from `travelsnetwork.pk`; strictly validate provider-specific `{fareKey}` types before requesting `/traveller-details`. |
| **TN-EC-03** | **P0** | **Heterogeneous `{fareKey}` Polymorphism & Silent `200 OK / 0 RS` Fallback** | Per `flight-listing` L2288–2289, **Travelport & PIA** require zero-based integer fare indices (`0..N`), whereas **AirBlue (`ab_combo_*`), AirSial (`as_combo_*`), FlyDubai, and OneAPI** require top-level `fare.combinabilityCode`. Sending Travelport's `combinabilityCode` crashes with `HTTP 500` (`APP_DEBUG=true`), while sending mismatched keys to AirBlue (`0`), AirSial (`as_0`), or PIA (`pia_62f5e47a`) returns a **silent `HTTP 200 OK` booking form with empty legs and `Grand Total 0 RS`**! | Implement the exact per-provider mapper (`travelport`/`pia` -> `String(fareIndex)`; `airblue`/`airsial`/`flydubai`/`oneapi` -> top-level `fare.combinabilityCode`) and assert non-empty legs + `Grand Total > 0` on every `/traveller-details` response. |
| **TN-EC-04** | **P0** | **Etihad Dubai Bus Station (`XNB`, `equip: "BUS"`) Mixed Into `ISB->DXB` Air Results** | `7 / 33` Travelport GDS itineraries on `ISB -> DXB` (`it_2`..`it_8`) fly `ISB -> AUH` then transfer via Etihad Coach (`EY 5412–5422`, `equip: "BUS"`) to **`XNB`**! | Inspect `leg.arrival` and `segment.equip === "BUS"` on every Travelport itinerary; filter out or explicitly label ground-coach (`XNB`) transfers rather than presenting them as flights to `DXB`. |
| **TN-EC-05** | **P0** | **4 Completely Different JSON Schemas Across the 4 Active Providers** | Travelport (`fares[]`, `segments[]`, `total`), AirBlue (`matchedFares[]`, **`flights[]`**, **`itineraryTotal`** with NO top-level `total`, nested `features`), AirSial (`matchedFares[]`, `segments[]`, `raw`), PIA (`fares[]`, `ShoppingResponseRefID`, `offerId`). | Build dedicated per-provider Zod parsers; never assume `itinerary.fares` or `leg.segments` or `fare.total` exists universally. |
| **TN-EC-06** | **P0** | **Uncapped `1.70M PKR` Economy NDC Outliers (`EY` Interline)** | Travelport NDC `LHE->JED` returned `it_36` (`EY 285/3200`) at **`1,704,372 PKR`** and `it_35` (`EY 285/641/GF 183`) at **`1,601,528 PKR`** in Economy! | Enforce a sanity price ceiling / outlier guard (e.g. `<= 3×` route median) before surfacing live GDS/NDC fares to public customers. |
| **TN-EC-07** | **P1** | **PIA Arrival Timezone Stamp Bug (`+05:00` Applied to Dubai `DXB`)** | `ISB-DXB-piaSearch.json` emits `dep: "2026-12-27T03:25:00+05:00"` and `arr: "2026-12-27T06:15:00+05:00"` (`DXB` is `UTC+4`, making naive ISO duration `170m` instead of `230m`!). | Strip timezone offsets from PIA segment timestamps and interpret wall-clock times using IATA airport timezone databases (`Asia/Karachi` vs `Asia/Dubai`). |
| **TN-EC-08** | **P1** | **Ephemeral `600s` Search Token TTL + Stateful Session Cookie Coupling** | `POST /loading` tokens expire in `600s` (`window.TOKEN_TTL_SECONDS = 600`) and `b2_session` expires in `3,600s` (with `GET /refresh-csrf` every `900s`). | Any on-demand quote client must keep `b2_session` alive, verify `GET /search/status?token=` before review, and re-run `POST /loading` after 10 minutes. |
| **TN-EC-09** | **P1** | **Stale `/calendarFares` Cache Drift vs. Live Search (`27,545 PKR` Gap) + `7` Missing Dates** | On `2026-12-25` (`LHE->JED`), `/calendarFares` quotes `125,960 PKR` while live Travelport NDC returns `98,414.9 PKR`; `ISB->DXB` omits `7 / 41` dates completely. | Treat `/calendarFares` strictly as indicative UI hint data, never as bookable live pricing. |
| **TN-EC-10** | **P1** | **Empty `oneapiSearch` & `flyDubaiSearch` + Unclaimed Fern Docs (`404`)** | Both `oneapiSearch` (`Empty ONEAPI response`) and `flyDubaiSearch` (`No FlyDubai flights`) returned `0` itineraries on both routes; `travel-network.docs.buildwithfern.com` is `404` unclaimed. | Do not rely on OneAPI, FlyDubai, or public Fern API documentation for production connectivity. |
| **TN-EC-11** | **P1** | **Contradictory Refund Flags & Baggage Display Anomalies (`2 × 0 KG`, `1 × 0 KG`, `—`)** | AirSial sets `refundable: false` with `type: "Allowed with Applicable Fee"`; PIA sets `refundable: true, penaltyAmount: 0` on `ECO LIGHT`; Travelport GDS emits `"2 × 0 KG"` checked and `"1 × 0 KG"` carry-on! | Parse numeric weight + piece counts (`weight === 0` -> NIL baggage) and never display `"Free Refund"` solely from `penaltyAmount === 0`. |
| **TN-EC-12** | **P1** | **No Group Seat Pool Counts + Hold-Only (`SITO` / `continue_hold`) Booking** | `0 / 74` itineraries include `available_seats`; all `5` `/traveller-details` forms submit `action_type=continue_hold` + `ticketType=SITO`. | Label any TravelsNetwork GDS quote as *"Live Carrier Availability — Subject to Re-Quote on Hold"*, never as fixed-seat group stock. |
| **TN-EC-13** | **P1** | **Dangerous Auto-Firing `GET /getExpireTime` Bulk Poller (10-Minute Timeout)** | Loading `/Agent/Flights/allFlight` automatically fires `GET /getExpireTime` after `1.5s` with `timeout: 600000 ms`, explicitly warning of `429` and `504` timeouts. | Never execute headless browsers on `/Agent/Flights/allFlight` repeatedly without blocking `/getExpireTime`, or it will trigger upstream Travelport rate limits. |
| **TN-EC-14** | **P1** | **Client-Posted Hidden Fare/Baggage/Policy Arrays on Travelport Bookings** | Travelport `#travellerForm` submits `26` hidden segment/policy arrays (`fare_name[]`, `adult_checked_baggage[]`, `adult_refund_policy[]`, etc.) directly from the browser. | Preserve exact unmodified hidden fields if ever automating `/traveller-details` -> `/booking-confirmation-success` (server likely persists them directly to `booking_segments` / `passengers`). |
| **TN-EC-15** | **P2** | **Misleading `ContentSource: "GDS"` on Direct Carrier APIs + `"Aircraft"` Equipment Stub** | Both `airBlueSearch` and `airSialSearch` emit `ContentSource: "GDS"`; AirSial emits `equip: "Aircraft"` and omits seconds (`YYYY-MM-DDTHH:MM`). | Key provider channel on top-level `source` (`travelport` + `ContentSource` vs `airblue`/`airsial`/`pia`), and normalize `"Aircraft"` -> `null`. |
| **TN-EC-16** | **P2** | **AirBlue Bloated `37.6 KB/Itin` Payloads Embedding Full OTA XML-to-JSON Trees** | `ISB-DXB-airBlueSearch.json` (`75,251 B` for just `2` itins) embeds full `rawAirItinerary` and `rawAirItineraryPricingInfo` inside every fare object. | Strip `rawAirItinerary`, `rawAirItineraryPricingInfo`, AirSial `raw`, and PIA `offerId` cookies before storing normalized quotes in DB/cache. |
| **TN-EC-17** | **P2** | **Corrupted 4-Char Airport Code (`BBAA`) & `LIMIT 10` on `/ajax/airports`** | `GET /ajax/airports?q=` returns `BBAA` (Balmaceda, Chile — invalid 4-char IATA) as row #1 and caps output at `10` rows. | Validate all airport codes against `^[A-Z]{3}$` and use Al Ramlah's canonical IATA dictionary rather than `/ajax/airports`. |
| **TN-EC-18** | **P2** | **UI / Security Hygiene Defects (`Zong->Jazz` SIM Bug, Silent `showToast()`, Missing Headers, Dead Contact Form)** | `pakistanSimCodes.jazz` swallows Zong `310–319`; `showToast()` in `addPayment` is commented out; `travelsnetwork.pk` lacks HSTS/XFO/XCTO/Referrer-Policy & serves `404` for `robots.txt`/`sitemap.xml`; `/contactUs` posts to `live.themewild.com`; `travelnetwork.pk` omits `Secure` flag on session cookie. | Treat both domains as low-maturity third-party Laravel portals requiring strict isolation, zero credential reuse, and defensive parsing on every response. |
