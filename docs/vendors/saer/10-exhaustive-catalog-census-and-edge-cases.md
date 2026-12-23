# 10 — Exhaustive Catalog Census, Field Data Dictionaries, Rate-Limit Proof & 20 Sync Edge Cases

> **Datasets Mathematically Audited (100% Offline Python Analysis)**:
> 1. **Umrah Flight-Board Summary (`GET /api/public-packages/flight-board`)**: `2,638,163 B` · **`404` flights** · **`40` hotels** · **`71,850`** `row_count` sum · `1,212` inline summary rows.
> 2. **Umrah Flight-Board Deep Expansions (`GET /api/public-packages/flight-board?flight=:id`)**: **`239 / 404` (`59.16%`)** probed (`238` HTTP `200` + `1` HTTP `404` churn) · **`48,065` full hotel-combo rows** · **`21,817,797 B`** across `238` HTTP `200` payloads (**`21,817,847 B`** incl. the `50 B` `404`; `~21.82 MB`; `p50: 94.4 KB`, `p95: 95.4 KB`, `max: 187.3 KB`; `0` payloads `> 2 MB`).
> 3. **Aggregated Group Tickets (`GET /api/flights/agency`)**: **`689`** bootstrap rows (`1,694,898 B`) + **`691`** Phase B1 rows (`landing=1` & `offset=1000`, `1,100,802 B` compact).
> 4. **Live Search, Quote & Hotel-Stays (`21/22/28/29/30/31/32`)**: `207` Land-Only packages, `207` With-Flight packages, `40` standalone hotel tariffs, `2` itemized `/umrah-orders/quote` responses.
> 5. **Live Pacing & Rate-Limit Log (`request-log.jsonl`)**: **`295`** serialized live requests over `104.83 min` (`2.81 req/min`, peak `5 req/60s`, `minGapMs: 13,019 ms`, `0` retries, `0` writes).

---

## 1. Field-by-Field Data Dictionaries

### 1.1 `flight-board` Flight Summary Object (`404` Flights, `14` Top-Level Keys + `flight_details`)

| # | Field Path | Observed Type(s) | `null` | `""` / Empty | `0` / `false` | Distinct | Sample / Range / Forensic Notes |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| 1 | `flight_id` | `str` | 0 | 0 | 0 | **404** | `portal_<24hex>_<upstreamId>` across `5` upstream portals |
| 2 | `airline` | `str` | 0 | 0 | 0 | **12** | Unnormalized display names (`Saudia`, `Saudi Airline`, `SAUDI ARABIAN AIRLINES`, etc.) |
| 3 | `airline_code` | `str` | 0 | 0 | 0 | **8** | `SV` (192), `PK` (83), **`SAUDI ARABIAN AIRLINES` (47!)**, `9P` (39), `PA` (23), `PF` (9), `FZ` (7), `XY` (4) |
| 4 | `seats` | `int` | 0 | 0 | 0 | **45** | Range `1..51`; sum = **`7,940`** seats |
| 5 | `package_days` | `int` | 0 | 0 | 0 | **3** | Snapped display bucket: `21` (325), `14` (59), `28` (20) |
| 6 | `infant_fare_pending` | `bool` | 0 | 0 | 404 (`false`) | **1** | `false` on `404/404` (infant ticket fare defaults to `30,000 PKR`!) |
| 7 | `from_price` | `int` (362) / `float` (42) | 0 | 0 | 0 | **199** | `252,789` – `335,035` PKR (cheapest adult tier, often fractional!) |
| 8 | `departure_date` | `str` (`YYYY-MM-DD`) | 0 | 0 | 0 | **57** | `2026-12-23` .. `2027-02-26` |
| 9 | `departure_city` | `str` | 0 | 0 | 0 | **5** | `Lahore` (250), `Islamabad` (83), `Multan` (55), `Faisalabad` (12), `Sialkot` (4) |
| 10 | `row_count` | `int` | 0 | 0 | 0 | **4** | `207`, `143`, `414`, etc.; sum across `404` flights = **`71,850`** |
| 11 | `by_days` | `dict` | 0 | 0 | 0 | **14** keys | Maps `num_days` (`13..36`) -> `{ count, from }`; `403` flights have `1` key, `1` (`3797`) has `2` (`14`,`21`) |
| 12 | `hotel_ids` | `list[int]` | 0 | 0 | 0 | — | Indices into top-level `hotel_keys[]` (`0..39`) |
| 13 | `rows` | `list[dict]` | 0 | 0 | 0 | — | Summary: `3` cheapest inline rows (`1,212` total); `?flight=`: all `row_count` rows |
| 14 | `flight_details` | `dict` | 0 | 0 | 0 | — | Contains outbound leg + `segments[]` (`1` leg: `397`; `2` legs: `7`) + `return_trip` (`airline_code: null` on **`47/404`**; `baggage_piece: null` on **`404/404`**; `flight_type`: `Non-Stop` `397` / `1-Stop` `7`) |

### 1.2 Expanded Hotel-Combo Row & Room-Tier Quartiles (`48,065` Deep Rows Across `238` Flights)

Every expanded row has exact 5 keys: `hotels[]` (`{ name, city, nights, distance_meters }`), `num_days`, `package_name`, `prices{}`, and `from_price`:

| Room Tier Key | Present Rows | Missing Rows | Fractional Rows (`!= int`) | Min (PKR) | P25 (PKR) | Median P50 (PKR) | Mean (PKR) | P75 (PKR) | Max (PKR) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `sharing` | **38,744** (80.6%) | **9,321** (19.4%) | **6,631** (17.1%) | `252,789.00` | `286,527.00` | `299,835.00` | `304,044.26` | `318,710.00` | `420,559.50` |
| `quad` | **48,065** (100%) | **0** | **36,584** (76.1%) | `258,980.00` | `294,984.50` | `311,009.00` | `318,064.38` | `337,209.37` | `486,036.88` |
| `triple` | **48,065** (100%) | **0** | **46,084** (95.9%) | `269,299.34` | `309,906.70` | `331,046.70` | `341,168.16` | `366,531.70` | `564,922.30` |
| `double` | **48,065** (100%) | **0** | **16,274** (33.9%) | `289,590.00` | `339,850.00` | `370,937.50` | `386,754.76` | `423,655.00` | `719,048.75` |
| `quint` / `single` | **0** (0%) | **48,065** | — | — | — | — | — | — | — |

- **Monthly Seasonal Curve (`48,065` Expanded Rows)**:
  - **`2026-12`** (`10,350` rows / `8,400` sharing): Sharing `261,051`–`414,690` (`P50: 298,023`) · Double `289,590`–`706,989` (`P50: 368,162`).
  - **`2027-01`** (`37,715` rows / `30,344` sharing): Sharing `252,789`–`420,560` (`P50: 300,546`) · Double `289,935`–`719,049` (`P50: 371,938`).
- **Exact Sharing-Omission Proof (`9,321 / 48,065` Rows)**: `100%` (`9,321 / 9,321`) of missing-`sharing` rows occur on **3 Makkah hotels** (`FUNDAQ BILAL`: `3,107`, `AL KISWAH TOWER`: `3,107`, `AKABIR HIJRAH/AREEJ WAFA/MATHER/ELITE`: `3,107` — across `39` distinct Makkah × Madinah pairs).

### 1.3 Group Tickets (`GET /api/flights/agency` — `689` Bootstrap Rows, `31` Top-Level Keys)

| # | Field | Type(s) | `null` | `""` / Empty | `0` / `false` | Distinct | Forensic Notes |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| 1 | `_id` | `str` | 0 | 0 | 0 | **689** | `portal_<24hex>_<upstreamId>` across `7` upstream portals |
| 2 | `trip_type` | `str` | 0 | 0 | 0 | **2** | `Round-trip` (`411`), `One-way` (`278`) |
| 3 | `departure_trip` | `dict` | 0 | 0 | 0 | — | **`flight_type`: `"1-Stop"` on `439` / `"Non-Stop"` on `250`** (false `"1-Stop"` bug on direct round-trips!); `baggage_weight` has `37` formats; `baggage_hand` empty on `200`; `baggage_{outbound,inbound}_checked` present on only `65` rows! |
| 4 | `return_trip` | `NoneType` | **689** | 0 | 0 | **0** | **ALWAYS `null` (`689/689`)** — return legs live in `legs[1]` & `ret_raw`! |
| 5 | `adult_selling` | `int` | 0 | 0 | 0 | **63** | `38,000` – `190,000` PKR (`100%` integer PKR) |
| 6 | `child_selling` | `int` | 0 | 0 | **610** | **12** | `>0` on only `79/689` (`65` UpSky + `14` `portal_6a5f38a5`) |
| 7 | `infant_selling` | `int` | 0 | 0 | **610** | **7** | `>0` on only `79/689` (`35,000` on UpSky) |
| 8 | `total_seats` / `available_seats` | `int` | 0 | 0 | `69` / `0` | `45` / `45` | Sums: `11,628` total / `8,782` available (`69` rows have `total_seats = 0`!) |
| 9 | `seats_plus` / `umrah_seat` / `is_active` / `meal` | `bool` | 0 | 0 | `626` / `291` / `0` / `212` | `2/2/1/2` | `is_active: true` (`689`), `umrah_seat: true` (`398`), `meal: true` (`477`), `seats_plus: true` (`63`) |
| 10 | `tour_id` / `group_id` / `group_price_detail_id` | `str` / `str` / `str\|int` | 0 | `0` / `410` / `435` | 0 | `689` / `280` / `255` | `group_price_detail_id` is **`int`** on `254` rows (`portal_6a64a79d`) and `""` on `435`! |
| 11 | `group_cat` / `group_name` / `sector` / `sector_name` | `str` | 0 | `0` / `287` / `0` / `0` | 0 | `8` / `62` / `52` / `57` | `group_cat` mixes `KSA` (`78`) & lowercase `ksa` (`1`) |
| 12 | `all_flights` / `times` / `baggage` / `baggage_split` / `legs` | `list` | 0 | 0 | 0 | — | `legs` length: `2` (`432` direct RT), `1` (`250` direct OW), `4` (`7` 1-Stop `FZ` RT) |
| 13 | `ret_raw` / `days` / `stay_city` / `stay_days` | `str` / `int` / `str` / `int` | 0 | `278` / `0` / `689` / `0` | `0` / `645` / `0` / `689` | `71` / `7` / `1` / `1` | `stay_city` always `""`, `stay_days` always `0`, `days` is `0` on `645/689`! |

---

## 2. Live Rate-Limit, Availability & Pacing Forensics (`295` Requests)

Mathematical proof from `request-log.jsonl` (`2026-12-22T09:10:11.319Z` – `10:55:00.870Z`, `104.83 min`):
- **Cumulative Rate**: **`2.81 req/min`** (`295` requests total: `285` GET, `10` read-only/login POST; `0` write requests; `0` retries).
- **Peak 60-Second Sliding Window**: **`5` requests** (`100%` compliant with `<= 5 req/min`), **`minGapMs: 13,019 ms`**, **`medianGapMs: 16,355 ms`**.
- **Exact HTTP Status Breakdown**: `200 OK` (**`290`**), `404 Not Found` (**`2`**), `403 Forbidden` (**`1`**), `502 Bad Gateway` (**`1`**), `429 Too Many Requests` (**`1`**).
- **Four Critical Production Infrastructure Discoveries**:
  1. **Application-Level Hourly Quota (`HTTP 429`, `10:54:59Z`)**: `GET /api/public-packages/flight-board?flight=portal_6a47f3cfcb7e30814815e0c8_sky-3935d5cd46a8` returned `HTTP 429` (`90 B`, `247 ms`, `server: uvicorn`, **`retry-after: 2103`** = **`35 min 03 sec`** lockout until `11:30:03Z`). Triggered on the **`181st`** `/flight-board` call since the `10:00:22Z` Uvicorn restart (`201st` in the rolling 60-minute window) — **proving SAER enforces an application-level `~180–200 req/hr` quota on `api.saer.pk` even at `<3 req/min`!** Zero `X-RateLimit-*` headers are emitted on `200 OK` responses, so clients receive zero advance warning until `429` trips!
  2. **Top-of-Hour Backend Restart Window (`HTTP 502`, `10:00:22Z` = `15:00 PKT`)**: `GET /api/public-packages/flight-board?flight=...` returned `HTTP 502` (`0 B`, `233 ms`, `server: Caddy`, **no `server: uvicorn` header**), cleanly recovering after cooldown — indicating a top-of-hour Uvicorn worker reload/deploy window.
  3. **Live Flight Churn (`HTTP 404`, `09:48:45Z`)**: `portal_6a64a79de34569f29b78f454_11314` returned `HTTP 404` (`50 B`, `{"detail":"This flight is no longer on the list."}`) within `40` minutes of `built_at`, confirming continuous upstream board rebuilds.
  4. **Unauthenticated Boundary (`HTTP 403` vs `200`)**: `GET /api/public-packages/flight-board` without Bearer returns `HTTP 403` (`30 B`, `{"detail":"Not authenticated"}`), whereas `GET /api/public-packages/search-result/:sid` returns `HTTP 200` (`1,468 B`) completely unauthenticated.

---

## 3. Exhaustive Catalog of 20 Verified Data Anomalies & Sync Edge Cases (`SAER-EC-01`–`SAER-EC-20`)

| ID | Severity | Anomaly / Edge Case | Exact Empirical Evidence | Mandatory Sync / Ingestion Mitigation |
| :-: | :---: | :--- | :--- | :--- |
| **SAER-EC-01** | **P0** | **`~180–200 req/hr` Hidden Application Quota (`HTTP 429` + `35m` Lockout)** | Tripped at `181st` post-restart / `201st` rolling-60m `/flight-board` call (`retry-after: 2103`) despite `2.81 req/min` (`13–19s` gap); zero `X-RateLimit-*` warning headers. | Cap SAER flight expansions to **`<= 15–25` per `42–45 min` tick** (`<= 35 req/hr`), or leverage SAER's exact closed-form `Ticket + 68,025 + HotelTariff` model + honor `Retry-After` strictly with `0` retries! |
| **SAER-EC-02** | **P0** | **100% Multi-Portal Aggregator Provenance (`0` Direct SAER Flights)** | `404/404` board flights (`5` portals) & `689/689` tickets (`7` portals) carry `portal_<24hex>_*` IDs, including confirmed **UpSky (`portal_6a47f347cb7e30814815e0c6`)** (`fixid=3769`, `3797`, `3817`). | Reclassify SAER in `VENDOR_REGISTRY` from `"direct"` to `"aggregator"`/`"hybrid"` for flight-bundled products so direct wholesalers (`upsky`, `rahimia`, `jinnah`) win cross-vendor dedup! |
| **SAER-EC-03** | **P0** | **Do NOT Double-Subtract `PKR 16,000` `NEW AGENCIES DISCOUNT`** | `02-discount-group.json` defines `package_discount: 16000` (adult/child/CWB, `0` infant), **already pre-subtracted** in authenticated `flight-board`, `/search`, and `/quote` (`base_total === total`). | Keep `commission_deduction_pkr = 0` (`priceBasis: "b2b_net"`). Never subtract `16,000 PKR` again! |
| **SAER-EC-04** | **P0** | **No Seat Hold Until Manual WhatsApp Desk Confirmation + `send-to-desk`** | `10-agency-guides-my.json` explicitly warns: *"Seats are not held before you send it"* and requires manual WhatsApp hotel confirmation first. | Flag SAER Umrah bookings in Admin Desk as `"Manual Desk Confirmation — Seats Unheld Until Paid"`! |
| **SAER-EC-05** | **P0** | **`GET /api/flights/agency` Completely Ignores `offset=` Parameter** | `offset=1000` (`17-flights-agency-offset1000.json`) returned the exact same `691` IDs in identical order as `offset=0` (`16-flights-agency-landing1.json`). | Fetch `/api/flights/agency?limit=1000&landing=0` in a **single request**; never paginate with `offset` loops! |
| **SAER-EC-06** | **P0** | **Inverted Return Date (`-11 Days`) & Dual `by_days` (`414` Rows) on `3797`** | `portal_6a47f347cb7e30814815e0c6_3797` (UpSky `fixid=3797`) has `departure_date: 2027-01-15`, `return_date: 2027-01-04` (`-11d`!), and `by_days: {"14": 207, "21": 207}` (`414` rows, `187.3 KB`). | Reject/quarantine any flight where `return_date <= departure_date` or `|span - num_days| > 2`. |
| **SAER-EC-07** | **P1** | **`47` Flights Leak `"SAUDI ARABIAN AIRLINES"` as `airline_code` + `null` Return Code** | `portal_6a47f395cb7e30814815e0c7` (`47/404` flights) sets `airline_code: "SAUDI ARABIAN AIRLINES"` (`22` chars — fails `max(3)` Zod `airlineIataCode`!), numeric-only `flight_number: "739"`, and `return_trip.airline_code: null`. | Normalize `airline_code` via `others/flight-iata` lookup (`"SAUDI ARABIAN AIRLINES"` -> `"SV"`) and prepend carrier code to numeric flight numbers! |
| **SAER-EC-08** | **P1** | **False `"1-Stop"` Bug + Universal `return_trip: null` in `/api/flights/agency`** | `departure_trip.flight_type` marks **`439 / 689`** tickets `"1-Stop"` (including `432` non-stop round-trips!) while `return_trip` is `null` on **`689 / 689`**. | Compute stops from `legs.length` (`>2` for Round-Trip or `>1` for One-Way) and always parse return leg from `legs[1]` / `ret_raw`! |
| **SAER-EC-09** | **P1** | **`37` Cross-Portal Duplicate Flights (`77` Cards) Inside SAER's Own Board** | Same physical flight (e.g., `SV 739/734` `2027-01-02` LHE) appears up to `3×` across portals at up to `PKR 3,500` spread (`274,289` vs `277,789`). | Deduplicate internally by `(airline_iata, origin_iata, dep_date, ret_date, ob_fno, ib_fno)` keeping lowest net cost before emitting to Al Ramlah! |
| **SAER-EC-10** | **P1** | **Missing `sharing` Tier on `9,321 / 48,065` Rows (`19.4%`)** | Exactly `3` Makkah hotels (`FUNDAQ BILAL`, `AL KISWAH TOWER`, `AKABIR HIJRAH/...`) omit `prices.sharing` completely (`3 × 3,107 = 9,321` rows). | Treat absent `sharing` as `null` (never `0` and never substitute `quad`!). |
| **SAER-EC-11** | **P1** | **Fractional PKR Prices Across `95.9%` of Triple & `76.1%` of Quad Rows** | `triple` (`46,084/48,065`), `quad` (`36,584/48,065`), `double` (`16,274/48,065`), `sharing` (`6,631/38,744`) carry `.34`/`.50`/`.68`/`.88` decimals from `SAR ÷ N × 75.50`. | Apply `Math.ceil` or `Math.round` (`Math.round` matches SAER's SPA display) consistently when storing integer PKR. |
| **SAER-EC-12** | **P1** | **Expired Past Departure (`2026-12-18`) Leaked in `/flights/agency` & `umrah-seats/summary`** | UpSky `fixid=3769` (`PA 470`, `2026-12-18`) remains `is_active: true` in both endpoints `4` days after departure (excluded only from `flight-board`). | Filter `departure_date >= todayPKT` in adapter before ingesting group tickets. |
| **SAER-EC-13** | **P1** | **`12` Madinah-Arrival (`MED`) Flights (`7` 1-Stop `FZ` via DXB + `5` Non-Stop `PK`)** | `2,149 / 48,065` rows use 2-leg `Madinah -> Makkah` stays; `7` `FZ` flights connect via `DXB` (`4` total segments) and `umrah-seats/summary` mislabels their `arrival_city: "DUBAI"`. | Preserve `arrival_airport: "MED"`, `stops: 1` on `FZ`, and 2-leg `Madinah -> Makkah` stay order (never force `JED` or Makkah-first on `MED` arrivals!). |
| **SAER-EC-14** | **P1** | **Zero Hotel Photos / GPS / Maps + Broken YouTube Placeholder (`v=YOUR_LINK`)** | `40/40` hotels have `photos: []`, `latitude: null`, `longitude: null`, `google_location_link: ""`; `MED-0014 AJIYAL TAIBA` has `watch?v=YOUR_LINK&utm_source`; `14` have YouTube search URLs! | Strip `youtube.com/results?` and `v=YOUR_LINK` URLs; rely on Al Ramlah canonical hotel registry for photos & Google Maps coordinates. |
| **SAER-EC-15** | **P1** | **Blank Hotel Code & `0m` Distance Anomalies (`SAWAD & AFKAR`, `WAQAR ROTANA`)** | `SAWAD & AFKAR (OLD NAME# FAWAD NASSA)` has `code: ""`, `distance_meters: 0`, `road: ""`; `WAQAR ROTANA` (`MED-0006`) has `distance_meters: 0` with `shuttle: true`! | Never key hotels solely on `code`; never treat `distance_meters === 0` as `0m` beachfront/Haram-front — convert `0` -> `null`! |
| **SAER-EC-16** | **P1** | **Child/Infant Omission on `flight-board` vs Exact Values in `/search` & `/quote`** | `flight-board` omits CWB & Infant; `/search` & `/quote` prove CWB = `ticket + 68,025` (`69,025` land) and Infant = `72,230` (`42,230` land) when `infant_fare_pending: false`. | Derive/sync SAER CWB & Infant rates using verified formula or sample `/search` calibration instead of leaving them `null`. |
| **SAER-EC-17** | **P2** | **Top-of-Hour `HTTP 502` Uvicorn Reload (`10:00:22Z` / `15:00 PKT`)** | `HTTP 502` (`0 B`, `server: Caddy`, missing `uvicorn`) observed right at `10:00:22Z`. | Avoid scheduling drip sync ticks right on `:00` top-of-the-hour marks; halt & cool down cleanly on `502`. |
| **SAER-EC-18** | **P2** | **Mid-Board Flight Churn (`HTTP 404`) & Next-Day Search Cutoff (`results: []`)** | `portal_6a64a79d_11314` returned `404` within `40m`; `flight[0]` (`2026-12-23`, tomorrow) returned `200 { results: [] }` on `/search` while still on `flight-board`. | Treat `?flight=` `404` as normal single-flight skip (not a fatal run failure) and exclude departures `< 2` days out from Umrah sync. |
| **SAER-EC-19** | **P2** | **Dual Bank-Account Status Trap (`status: "Inactive"` with `is_active: true`) & Baggage Typo (`"10 IKG"`)** | `2` inactive Faysal Bank accounts still return `is_active: true`; `8` board flights contain `"OB 20/ IB 30+10 IKG HAND CARRY"` (`IKG` typo for `KG`) across `24` raw baggage formats. | Filter banks on `status === "Active"`; normalize `IKG` -> `KG` and parse asymmetric `OB`/`IB` checked + hand-carry baggage cleanly. |
| **SAER-EC-20** | **P2** | **Mixed Timezone ISO Timestamps & `7` Board-Only Orphan Flights** | CRUD endpoints emit `+05:00` PKT while `flight-board` (`built_at`) / `search-result` (`expires_at`) emit naive UTC and flight legs emit naive local airport time; `7` board flights are absent from `flights/agency` (`689` & `691`). | Always interpret flight leg timestamps as airport wall-clock local time and `built_at`/`expires_at` as UTC; never require a hard join to `/flights/agency` to sync `flight-board` rows. |
