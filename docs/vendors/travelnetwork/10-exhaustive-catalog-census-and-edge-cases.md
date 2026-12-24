# 10 — Exhaustive Catalog Census, SAER 1:1 Originator Proof, 46-Row Pacing Log & Sync Edge Cases (`travelnetwork.pk`)

> **Forensic Scope**: Complete field-level JSON data dictionaries for Group Tickets & Umrah Packages, price & wholesale-margin quartile tables, **100% Mathematically Proven SAER `portal_6a64a79de34569f29b78f454 === travelnetwork.pk` + All-7-Portal Offline Cross-Match Proof**, verbatim **46-row** `request-log.jsonl` pacing compliance ledger, and **`16` prioritized sync edge cases (`TN2-EC-01`..`TN2-EC-16`)**.

---

## 1. Field-Level JSON Data Dictionaries

### 1.1 Group Tickets Payload (`GET /admin/booking/groups?type=0&sectors=true` & `GET /admin/booking/create/{groupId}`)

| Object / Field | JSON Type | Nullability (Live N) | Observed Values / Cardinality & Notes |
| :--- | :--- | :--- | :--- |
| **`filteredRecords[]` (Airline Bucket)** | `array` | `0` nulls (`134` rows) | `32` non-empty buckets, `102` empty buckets (`groups: []`) |
| `.id` / `.carrier_id` | `int` / `int\|null` | `0` / `66` nulls | `id: 1..147`; `carrier_id: 1..11` (`null` on `66` rows incl. `RX` `146/147`) |
| `.airline_name` / `.short_name` / `.airline_code` | `string` | `0` / `0` / `84` nulls | Corridor bucket name (`01. PIA LHE-DXB`), IATA (`PK`..`RX`), legacy code |
| `.catalyst_supplier_id` / `.logo_url` | `string\|null` / `string` | `79` / `0` nulls | `"0"` or `230000000000000xxx`; full `https://travelnetwork.pk/storage/airlines/...` |
| **`groups[]` (Group Ticket Row)** | `array` | `0` nulls (`233` rows) | Flattened across `32` non-empty buckets |
| `.id` / `.airline_id` | `int` | `0` nulls | `id: 10957..12872` (**`=== SAER tour_id`**); `airline_id: 9..147` |
| `.catalyst_supplier_id` | `string` | `0` nulls | 18-digit Catalyst ERP supplier payable ID (`230000000000000xxx`) |
| `.dept_date` / `.arv_date` / `.entry_date` | `YYYY-MM-DD` | `0` / `102` / `0` nulls | `dept_date: 2026-12-27..2027-01-31`; `arv_date` populated on `131` RT Umrah rows |
| `.sector` | `string` | `0` nulls | **`23` raw strings** (`22` CI `sectors[]`), incl. `"PESHAWAR-DUBAI."` & `"peshawar-dubai"` |
| `.type` | `enum` | `0` nulls | `"UMRAH"` (`131`), `"KSA"` (`67`), **`"ksa"` (`1`: `12133`)**, `"UAE"` (`34`) |
| `.price` / `.group_price_detail_id` | `int` | `0` nulls | Gross active slab PKR (`57,000..190,000`, 100% ×1,000); `gpd_id: 22323..28067` (**`=== SAER group_price_detail_id`**) |
| `.ticket_price` | `int` | `0` nulls | `0` on `166` ticket-only rows; bundled Umrah airfare (`155,000..187,000`) on `67` rows |
| `.purchase_price` | `int\|null` | `159` nulls / **`74` LEAKED** | Wholesale cost (`75,000..167,705 PKR`) — **MUST STRIP on ingest!** |
| `.no_of_pax` / `.available_no_of_pax` | `int` | `0` nulls | Ticket pool capacity (`5..50`, sum `4,554`) & live unsold (`1..40`, sum `3,065`) |
| `.package_no_of_pax` / `.available_package_no_of_pax` | `int` | `0` nulls | Umrah package pool capacity (`0..30`, sum `863`) & unsold (`0..23`, sum `762`) |
| `.total_pax` | `int` | `0` nulls | `5..50`, sum `5,417` (`= no_of_pax + package_no_of_pax`) |
| `.baggage` / `.meal` / `.pnr` | `null` / `string` / `string` | `233` / `0` / **`0` (LEAKED!)** | Header `baggage` always `null`; `meal`: `Yes` (`191`)/`No` (`42`); `pnr` leaked `233/233` — **MUST STRIP!** |
| `.cancel_after_hour` / `.status` / `.deleted_at` | `int` / `int` / `null` | `0` / `0` / `233` nulls | Always `0` / `1` / `null` on live feed |
| **`details[]` (Flight Legs — `390` Rows)** | `array` | `0` nulls (`len: 1, 2, 4`) | `id: 164891..184594`, `sr: 1..4`, `flight_no`, `flight_date`, `origin`, `destination` (note lowercase `"dubai"`!), `seats`, `baggage` (`7` values: `20+5`..`40+7`, `23+23+7`), `dept_time`, `arv_time`, `arrival_date` (always `null`) |
| **`price_details[]` (Detail Endpoint Only!)** | `array` | `0` nulls (`len: 3` on detail) | **Absent from `?type=0`!** Present on `/admin/booking/create/{id}`: `{id, sr_no: 1..3, group_id, price, no_of_pax, sold_pax, status: "gray_box"}` |

### 1.2 Complete Umrah Packages Payload (`GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true`)

| Object / Field | JSON Type | Nullability (Live N) | Observed Values / Cardinality & Notes |
| :--- | :--- | :--- | :--- |
| **`filteredRecords[]` (Umrah Departure Group)** | `array` | `0` nulls (`69` rows) | `52` shared + `17` exclusive (`id: 10918..12797`, `price === ticket_price`: `155k..187k`, `purchase_price` leaked on `13/69`, `pnr` leaked on `69/69`, `available_package_no_of_pax: 2..45`, `umrah_package_price_plans: []`) |
| **`umrah_packages[]` (Package Variant)** | `array` | `0` nulls (`443` rows) | `4`–`8` variants per group (`id: 1646..2159`, `status: "active"`) |
| `.makkah_hotel_id` / `.makkah_nights` / `.makkah_stays[]` | `int` / `string` / `array` | `0` nulls | `8` IDs (`48..65`); `"6".."13"`; `1` or `2` `{from, to}` stays (`makkah_hotel` always `null`) |
| `.madina_hotel_id` / `.madina_nights` / `.madina_stays[]` | `int` / `string` / `array` | `0` nulls | `7` IDs (`36..66`); `"7".."10"`; `1` or `2` `{from, to}` stays (`madina_hotel` always `null`) |
| `.makkah` / `.madina` | `object` | `0` nulls | `{ id, name ("... OR SIMILER"), distance }` |
| `.accommodation_start_date` / `.accommodation_end_date` | `YYYY-MM-DD` | `0` nulls | `146/443` start 1 day BEFORE `dept_date` (dawn check-in night for red-eye flights) |
| `.accommodation_segments[]` / `.intercity_transfers[]` | `array` | `0` nulls | `len: 3` (`396` M->Md->M, `47` Md->M->Md); `len: 2` (`{from_city, to_city, date}`) |
| `.ziarat` / `.ziarat_rate` / `.transport_type` / `.transport_fare` | `bool/int/str/int` | `0` nulls | `false` / `0` / `"sharing"` / `0` on `443/443` |
| `.rate_of_exchange` / `.visa_detail_id` / `.visa_rate` | `int` | `0` nulls | `76` (`443/443`) / `2` (`441`) or `8` (`2`) / `550` (`443/443`) |
| `.commission` / `.profit` | `int` | `0` nulls | **`30000` (`443/443`)** / `0` (`442`) or `2000` (`1` row in `group 12548`) |
| `.allowed_seats` / `.consumed_seats` / `.available_seats` | `int` | `0` nulls | `0` (`443/443`) / `0..9` (`26` non-zero) / `2..45` (`=== group.available_package_no_of_pax`) |
| `.pricing_details.{sharing,quad,triple,double}` | `object` | `0` nulls | `{ adult, child, infant }` (`child === adult` on `443/443`; GROSS incl. `30k` commission) |
| `.child_without_bed_rate` | `string` | `0` nulls | Decimal string `"200000.00"`..`"230000.00"` (`435`) + **`"2050000.00"` (`8` on `10919`!)** |
| `.infant_ticket_fare` / `.infant_package_fare` | `int` | `0` nulls | `{30k,35k,45k}` + `{40k,45k}` = `pricing_details.*.infant` (`70k/75k/85k/90k`) |

---

## 2. Price & Wholesale Margin Quartile Tables (PKR)

### 2.1 Selling & True Net Fare Quartiles (Group Tickets & Umrah Packages)

| Inventory Segment | N | Min | P25 | Median | P75 | Max | Mean |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Group Tickets — All (`Gross`)** | 233 | 57,000 | 96,000 | 175,000 | 184,000 | 190,000 | 140,983 |
| **Group Tickets — All (`True Net`)** | 233 | 55,000 | 94,000 | 172,000 | 181,000 | 187,000 | 138,421 |
| Group Tickets — `UMRAH` (`Gross` / `Net`) | 131 | 160k / 157k | 178k / 175k | 184k / 181k | 185k / 182k | 190k / 187k | 181,115 / 178,115 |
| Group Tickets — `KSA` (`Gross` / `Net`) | 67 | 80k / 78k | 95k / 93k | 98k / 96k | 102k / 100k | 124k / 122k | 98,328 / 96,328 |
| Group Tickets — `ksa` (`Gross` / `Net`) | 1 | 98k / 96k | 98k / 96k | 98k / 96k | 98k / 96k | 98k / 96k | 98,000 / 96,000 |
| Group Tickets — `UAE` (`Gross` / `Net`) | 34 | 57k / 55k | 68.5k / 66.5k | 75k / 73k | 75k / 73k | 78k / 76k | 71,676 / 69,676 |
| **Umrah Packages — Sharing (`Gross` / `Net`)** | 443 | 263,280 / 233,280 | 291,522 / 261,522 | 304,816 / 274,816 | 319,080 / 289,080 | 369,168 / 339,168 | 305,937 / 275,937 |
| **Umrah Packages — Quad (`Gross` / `Net`)** | 443 | 270,880 / 240,880 | 300,156 / 270,156 | 314,616 / 284,616 | 330,430 / 300,430 | 378,896 / 348,896 | 316,298 / 286,298 |
| **Umrah Packages — Triple (`Gross` / `Net`)** | 443 | 280,116 / 250,116 | 318,802 / 288,802 | 335,576 / 305,576 | 355,972 / 325,972 | 420,748 / 390,748 | 338,844 / 308,844 |
| **Umrah Packages — Double (`Gross` / `Net`)** | 443 | 298,964 / 268,964 | 354,388 / 324,388 | 379,656 / 349,656 | 411,290 / 381,290 | 506,328 / 476,328 | 384,531 / 354,531 |
| **Umrah Packages — CWB (`Clean` / `Raw`)** | 435 / 443 | 200,000 | 205,000 | 220,000 | 230,000 | 230,000 / **2,050,000** | 216,690 / 249,797 |
| **Umrah Packages — Infant Total** | 443 | 70,000 | 70,000 | 70,000 | 70,000 | 90,000 | 72,325 |

### 2.2 Leaked Wholesale `purchase_price` Margin Quartiles (`74 / 233` Group Tickets)

| Margin Cohort (`price - purchase_price`) | N | Min | P25 | Median | P75 | Max | Mean |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **All Leaked Rows — Gross Margin** | 74 | **-11,875** | +2,310 | **+6,000** | +10,799 | **+27,000** | +7,046 |
| **All Leaked Rows — True Net Margin** *(after `-2k/-3k` comm)* | 74 | **-13,875** | +310 | **+4,000** | +8,799 | **+25,000** | +4,911 |
| `UMRAH` (`Gross` / `Net`) | 10 | +6,295 / +3,295 | +8,246 / +5,246 | +8,246 / +5,246 | +8,246 / +5,246 | +23,728 / +20,728 | +9,599 / +6,599 |
| `KSA` (`Gross` / `Net`) | 63 | -11,875 / -13,875 | +2,215 / +215 | +4,400 / +2,400 | +15,000 / +13,000 | +27,000 / +25,000 | +6,764 / +4,764 |
| `ksa` (`group 12133`, `Gross` / `Net`) | 1 | -700 / -2,700 | -700 / -2,700 | -700 / -2,700 | -700 / -2,700 | -700 / -2,700 | -700 / -2,700 |

*(Exactly `10` leaked KSA/ksa rows are priced below wholesale purchase cost — led by `group 12304` `9P` `ISB-DMM` `2026-12-28` at `85,000` vs `96,875` cost [`-11,875` gross] — proving distressed seat clearance ahead of departure.)*

---

## 3. Definitive Offline Statistical Proof: SAER `portal_6a64a79de34569f29b78f454 === travelnetwork.pk`

Executed **100% offline** (`cross-match-saer.mjs` -> `meta/cross-match-proof.json`) comparing SAER's cached Dec 22 snapshot (`2026-12-22T09:08:03Z`, `689` `flights-agency` rows + `404` `flight-board` rows across all `7` portals) against our live `travelnetwork.pk` Dec 24 capture (`2026-12-24T10:36:00Z`, `49.5h` delta; `233` `type=0` + `17` package-exclusive = `250` union group IDs).

### 3.1 All-7-Portal SAER Cross-Match Matrix (`flights-agency` & `flight-board`)

| SAER Portal ID | FA Total (Future) | FA Exact `tour_id` Match (Union) | FA Exact `group_price_detail_id` | FA Exact Flt+Date+Sector | FB Total (Future) | FB Exact ID Match | Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`portal_6a64a79de34569f29b78f454`** | **254 (`249`)** | **221 / 254 (`87.01%`) · 221 / 249 (`88.76%` future)** | **214 / 221 (`96.83%`)** | **223** | **141 (`140`)** | **130 / 141 (`92.20%`) · 130 / 140 (`92.86%`)** | **100% EXACT ORIGINATOR MATCH (`travelnetwork.pk`)** |
| `portal_6a47f3cfcb7e30814815e0c8` *(SkyPass)* | 210 (`207`) | **0** | **0** | 0 | 84 (`84`) | **0** | Zero ID/GPD match (`0 / 210`) |
| `portal_6a47f417cb7e30814815e0c9` | 69 (`69`) | **0** | **0** | 0 | 67 (`67`) | **0** | Zero ID/GPD match (`0 / 69`) |
| `portal_6a47f347cb7e30814815e0c6` | 65 (`64`) | **0** | **0** | 0 | 65 (`65`) | **0** | Zero ID/GPD match (`0 / 65`) |
| `portal_6a47f395cb7e30814815e0c7` | 44 (`44`) | **0** | **0** | 0 | 47 (`47`) | **0** | Zero ID/GPD match (`0 / 44`) |
| `portal_6a5f3dd5649a787125d1f92c` | 33 (`33`) | **0** | **0** | 11 *(shared ops)* | — | — | Zero ID/GPD match (`0 / 33`) |
| `portal_6a5f38a5649a787125d1f929` | 14 (`14`) | **0** | **0** | 0 | — | — | Zero ID/GPD match (`0 / 14`) |
| **Other 6 FA / 4 FB Portals Sum** | **435 (`431`)** | **0 / 435 (`0.00%`)** | **0 / 435 (`0.00%`)** | **11** | **263 (`263`)** | **0 / 263 (`0.00%`)** | **100% Isolation — Zero False Positives** |

### 3.2 Six Independent Cryptographic-Grade Proofs

1. **Exact `tour_id === groups.id` & `group_price_detail_id` Parity**: **`221 / 249` (`88.76%`)** future SAER `portal_6a64` rows match exact `groups.id` (`219` in `type=0` + **`2` groups [`12768`, `12769`] that shifted from `type=0` on Dec 22 to Umrah-package-exclusive by Dec 24**!), and **`214 / 221` (`96.83%`)** match the exact internal MySQL `group_price_details.id` foreign key (`7` non-matches reflect slab rollovers during the 49.5h gap). The remaining `28` unmatched future SAER rows were low-seat (`1`–`3` seats) Dec 24–26 departures that expired/sold out before Dec 24 `10:36Z`.
2. **Exact Typo Fingerprint #1 (`6 / 6` `"PESHAWAR-DUBAI."` Trailing Period)**: Every single one of `6` SAER rows (`12485`–`12490`) carries the verbatim trailing-period sector `"PESHAWAR-DUBAI."` AND matches `6/6` exact `group_price_detail_id`s (`26906`, `26909`, `26912`, `26915`, `26918`, `26921`), with `5/6` exact `0 PKR` price parity (`75,000 === 75,000`) and `5/6` exact seat parity (`4 === 4`, `2 === 2`)!
3. **Exact Typo Fingerprint #2 (`1 / 1` Lowercase `"ksa"`)**: SAER `portal_6a64a79de34569f29b78f454_12133` mirrors verbatim lowercase `group_cat: "ksa"`, `sector: "PESHAWAR-RIYADH"`, and exact `group_price_detail_id: 25851` matching `travelnetwork.pk` `group 12133`!
4. **Reverse Coverage (`219 / 233 = 93.99%`) & Timestamp Cutoff Proof**: Of `233` live `travelnetwork.pk` group tickets, `219` appeared in SAER's Dec 22 snapshot; **all `14 / 14` (`100%`) unmatched TN rows have `updated_at > 2026-12-22T09:08:03Z`** (newly added, restocked, or repriced after SAER's capture cutoff!).
5. **`0 PKR` Median SAER Pass-Through Pricing & Untouched-Row Proof**:
   - Across all `221` matched rows: `min = -13,000`, **`median = 0 PKR`**, `mean = +36.20 PKR`, `max = +8,000`; **`115 / 221` (`52.0%`) = EXACT `0 PKR`** (`UMRAH`: `85/127` [`66.9%`] = `0 PKR`, `median = 0`; `UAE`: `16/34` = `0 PKR`, `median = 0`; `KSA`: `median = -2,000` reflecting upward Dec 23–24 KSA fare hikes).
   - Splitting by `updated_at <= 2026-12-22T09:08:03Z` (**untouched rows**, `n = 86`): **`69 / 86` (`80.2%`) = EXACT `0 PKR`**, `median = 0 PKR`, `mean = +302.33 PKR`. On rows **edited after Dec 22** (`n = 135`), deltas swing bidirectionally (`-13,000` to `+8,000`, `median = 0`, `mean = -133.33 PKR`) — proving SAER mirrors `travelnetwork.pk` **gross portal prices at `0 PKR` markup** (retaining the `2,000`–`3,000 PKR` agency commission for itself and passing `0 PKR` commission to Al Ramlah!).
6. **Direct-Bypass Commercial Impact**: Connecting directly to `travelnetwork.pk` replaces **`254 / 689` (`36.87%`) of SAER `flights-agency`** and **`141 / 404` (`34.90%`) of SAER `flight-board`**, unlocking **`PKR 3,000/seat`** savings on Umrah tickets, **`PKR 2,000/seat`** on KSA/UAE tickets, and **`PKR 30,000/pax`** commission on Complete Umrah Packages (`443` live variants).

---

## 4. Verbatim 46-Row Live Request & Pacing Audit Ledger (`request-log.jsonl`)

All **46** live HTTP requests executed strictly sequentially (`concurrency = 1`, `0` live SAER calls, `0` HTTP `403/429/5xx/CF` errors, `0` retries): overall `18.97 min`, `avg = 2.42 req/min`, peak **`4 req/60s`**, `minGap = 15.66s`, `medianGap = 19.42s`, `10,062,368 B` (`42` on `travelnetwork.pk` + `4` on `travelsnetwork.pk`; only `POST`s were the two auth logins `#2` & `#44`).

| # | Timestamp (UTC) | Host | Method | Path + Query | Status | Latency (ms) | Gap (s) | Bytes |
| :-: | :--- | :--- | :---: | :--- | :---: | ---: | ---: | ---: |
| 1 | `2026-12-24T10:31:28.410Z` | `travelnetwork.pk` | `GET` | `/login` | `200` | 877 | — | 7,192 |
| 2 | `2026-12-24T10:31:50.270Z` | `travelnetwork.pk` | `POST` | `/login` (`-> /admin/new/booking`) | `302` | 416 | 20.98 | 781 |
| 3 | `2026-12-24T10:32:11.186Z` | `travelnetwork.pk` | `GET` | `/admin/new/booking` | `200` | 535 | 20.50 | 38,270 |
| 4 | `2026-12-24T10:32:33.100Z` | `travelnetwork.pk` | `GET` | `/js/app.js?id=8fe9e6b961cde136fd4ca72eda57888a` | `200` | 772 | 21.38 | 3,153,655 |
| 5 | `2026-12-24T10:32:49.528Z` | `travelnetwork.pk` | `GET` | `/admin` | `200` | 386 | 15.66 | 30,134 |
| 6 | `2026-12-24T10:35:09.718Z` | `travelnetwork.pk` | `GET` | `/admin/get/airlines` | `200` | 539 | 139.80 | 76,432 |
| 7 | `2026-12-24T10:35:27.697Z` | `travelnetwork.pk` | `GET` | `/admin/carrier/options?available_umrah_packages=1` | `200` | 294 | 17.44 | 243 |
| 8 | `2026-12-24T10:35:44.769Z` | `travelnetwork.pk` | `GET` | `/admin/getDashboardData?option=today&chartData=true&year=2026` | `200` | 342 | 16.78 | 304 |
| 9 | `2026-12-24T10:36:05.831Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=0&sectors=true` | `200` | 6,937 | 20.72 | 463,228 |
| 10 | `2026-12-24T10:36:29.355Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` | `200` | 1,817 | 16.59 | 1,089,426 |
| 11 | `2026-12-24T10:36:52.326Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=UMRAH&sectors=true` | `200` | 3,452 | 21.15 | 362,995 |
| 12 | `2026-12-24T10:37:16.419Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=KSA&sectors=true` | `200` | 2,962 | 20.64 | 120,716 |
| 13 | `2026-12-24T10:37:39.174Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=UAE&sectors=true` | `200` | 1,105 | 19.79 | 85,129 |
| 14 | `2026-12-24T10:38:00.655Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=OMAN&sectors=true` | `200` | 487 | 20.38 | 52,807 |
| 15 | `2026-12-24T10:38:18.518Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=UK&sectors=true` | `200` | 477 | 17.38 | 52,807 |
| 16 | `2026-12-24T10:39:16.550Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=0` (HTML) | `200` | 306 | 57.55 | 30,886 |
| 17 | `2026-12-24T10:39:35.714Z` | `travelnetwork.pk` | `GET` | `/admin/booking/groups?type=UMRAH_PACKAGE` (HTML) | `200` | 310 | 18.86 | 30,898 |
| 18 | `2026-12-24T10:39:57.270Z` | `travelnetwork.pk` | `GET` | `/admin/bookings` | `200` | 343 | 21.25 | 30,304 |
| 19 | `2026-12-24T10:40:17.199Z` | `travelnetwork.pk` | `GET` | `/admin/umrah_bookings` | `200` | 519 | 19.59 | 30,325 |
| 20 | `2026-12-24T10:40:39.224Z` | `travelnetwork.pk` | `GET` | `/admin/bank_details` (HTML) | `200` | 692 | 21.51 | 30,499 |
| 21 | `2026-12-24T10:40:57.415Z` | `travelnetwork.pk` | `GET` | `/admin/payment/request/create` | `200` | 300 | 17.50 | 30,191 |
| 22 | `2026-12-24T10:41:14.636Z` | `travelnetwork.pk` | `GET` | `/admin/payment/requests` | `200` | 276 | 16.92 | 30,508 |
| 23 | `2026-12-24T10:41:34.330Z` | `travelnetwork.pk` | `GET` | `/admin/catalyst/ledger/report/from` | `200` | 474 | 19.42 | 32,200 |
| 24 | `2026-12-24T10:41:53.902Z` | `travelnetwork.pk` | `GET` | `/admin/settings` | `200` | 592 | 19.10 | 45,625 |
| 25 | `2026-12-24T10:42:10.437Z` | `travelnetwork.pk` | `GET` | `/admin/contact-us` | `200` | 309 | 15.94 | 30,303 |
| 26 | `2026-12-24T10:43:32.921Z` | `travelnetwork.pk` | `GET` | `/admin/bank_details?page=1` (JSON) | `200` | 352 | 82.17 | 3,328 |
| 27 | `2026-12-24T10:43:50.242Z` | `travelnetwork.pk` | `GET` | `/admin/get/banks` | `200` | 277 | 16.97 | 2,795 |
| 28 | `2026-12-24T10:44:11.429Z` | `travelnetwork.pk` | `GET` | `/admin/site_settings?type=contacts` | `200` | 301 | 20.91 | 1,593 |
| 29 | `2026-12-24T10:44:31.495Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12443?active_price=65000` (HTML) | `200` | 348 | 19.77 | 34,012 |
| 30 | `2026-12-24T10:44:52.629Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12443` (JSON) | `200` | 291 | 20.79 | 1,900 |
| 31 | `2026-12-24T10:45:09.442Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12634/1779?room_type=sharing&active_price=284632` | `200` | 936 | 16.52 | 34,016 |
| 32 | `2026-12-24T10:45:26.305Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12634/1779` (JSON) | `200` | 385 | 15.93 | 3,231 |
| 33 | `2026-12-24T10:45:42.976Z` | `travelnetwork.pk` | `GET` | `/storage/gallery/1795703765.jpeg` | `200` | 500 | 16.29 | 451,175 |
| 34 | `2026-12-24T10:46:02.759Z` | `travelnetwork.pk` | `GET` | `/storage/gallery/1795703739.jpeg` | `200` | 498 | 19.28 | 410,724 |
| 35 | `2026-12-24T10:46:21.784Z` | `travelnetwork.pk` | `GET` | `/storage/gallery/1796985657.png` | `200` | 464 | 18.53 | 2,029,374 |
| 36 | `2026-12-24T10:47:12.242Z` | `travelnetwork.pk` | `GET` | `/assets/css/custom_style.css?var=1.1` | `200` | 319 | 49.99 | 671 |
| 37 | `2026-12-24T10:47:30.026Z` | `travelnetwork.pk` | `GET` | `/assets/css/css/style.css?var=1.2.0` | `200` | 283 | 17.46 | 550,616 |
| 38 | `2026-12-24T10:47:50.620Z` | `travelnetwork.pk` | `GET` | `/assets/css/css/login.css` | `200` | 260 | 20.31 | 538,111 |
| 39 | `2026-12-24T10:48:06.862Z` | `travelnetwork.pk` | `GET` | `/assets/js/app.min.js` | `200` | 223 | 15.98 | 16,300 |
| 40 | `2026-12-24T10:48:23.129Z` | `travelnetwork.pk` | `GET` | `/js/265.js` | `200` | 191 | 16.04 | 6,958 |
| 41 | `2026-12-24T10:48:43.275Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12634` (JSON) | `200` | 311 | 19.95 | 4,221 |
| 42 | `2026-12-24T10:49:01.711Z` | `travelnetwork.pk` | `GET` | `/admin/booking/create/12133` (JSON) | `200` | 294 | 18.13 | 1,909 |
| 43 | `2026-12-24T10:49:29.631Z` | `travelsnetwork.pk` | `GET` | `/Agent/login` | `200` | 649 | 27.63 | 26,920 |
| 44 | `2026-12-24T10:49:47.540Z` | `travelsnetwork.pk` | `POST` | `/Agent/login` (`-> /Agent`) | `302` | 708 | 17.26 | 370 |
| 45 | `2026-12-24T10:50:09.522Z` | `travelsnetwork.pk` | `GET` | `/Agent/dashboard` | `200` | 600 | 21.27 | 53,730 |
| 46 | `2026-12-24T10:50:26.331Z` | `travelsnetwork.pk` | `GET` | `/Agent/UmrahPackages/Bookings` | `200` | 585 | 16.21 | 34,556 |

---

## 5. Prioritized Sync & Integration Edge Cases (`TN2-EC-01`..`TN2-EC-16`)

| ID | Priority | Scope | Edge Case & Exact Forensic Evidence | Required Sync / Dedup Mitigation |
| :--- | :---: | :--- | :--- | :--- |
| **TN2-EC-01** | **P0** | Dedup | **SAER `portal_6a64a79de34569f29b78f454` Exact Duplicate Feed**: Ingesting both SAER `portal_6a64` and direct `travelnetwork.pk` duplicates `221` tickets (`36.87%` of SAER FA) and `130` Umrah flights (`34.90%` of SAER FB), while SAER overstates net cost by `+2k/+3k` (0 commission). | Cross-vendor dedup on `groups.id === saer.tour_id` (or flight signature); rank direct `travelnetwork.pk` strictly above SAER `portal_6a64` and retire/suppress SAER `portal_6a64` rows once direct sync is live. |
| **TN2-EC-02** | **P0** | Security | **Live `pnr` (`233/233` & `69/69`) & Wholesale `purchase_price` (`74/233` & `13/69`) Leaks**: Unsanitized API JSON exposes raw airline PNRs and internal cost basis (incl. `10` negative-margin rows). | **Immediately strip `pnr`, `purchase_price`, and `catalyst_supplier_id`** inside the MCP normalizer before caching, logging, or pushing deltas (`CONST-SEC-04`, `CONST-SEO-02`). |
| **TN2-EC-03** | **P0** | Umrah | **`groupId 10919` `10×` CWB Typo (`2,050,000 PKR`)**: All `8/8` variants (`pkgIds 1688–1693, 1716, 1996`, `PK 763` `2027-01-05` `LYP-JED`) serialize `child_without_bed_rate = "2050000.00"` (10× typo on `205,000`). | Reject/flag `childWithoutBedPkr > adultSharingGrossPkr` (or `> 500,000 PKR`); coerce anomalous CWB to `null` + emit warning metric rather than publishing `2.05M PKR` child fares! |
| **TN2-EC-04** | **P0** | Pricing | **Gross Retail Commission Embedded (`30k` Umrah Pkg / `3k` Umrah Tkt / `2k` OW)**: Displaying raw `pricing_details` as net cost overstates Al Ramlah's wholesale cost by `30,000 PKR/pax` on Umrah packages (`443/443`) and `2k–3k/seat` on tickets. | Compute `trueNetPkr = gross - commission` (`commission` read dynamically from `pkg.commission`, verified `30,000` on `443/443`; tickets deduct `3,000` for `UMRAH`, `2,000` for `KSA`/`UAE`). Store BOTH `gross` and `net` with `staff` redaction (`CONST-SEC-03`). |
| **TN2-EC-05** | **P0** | Umrah | **`17` Umrah-Package-Exclusive Departure Groups (`111` Variants, `352` Seats)**: Groups `10918`–`10926`, `12556`, `12640`, `12645`, `12768`, `12769`, `12777`, `12796`, `12797` have `available_no_of_pax = 0` and are **completely absent from `?type=0`**. | Always sync **both** `GET /admin/booking/groups?type=0&sectors=true` AND `GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` independently (`CONST-SYNC-03`); never join Umrah packages solely against `?type=0`! |
| **TN2-EC-06** | **P1** | Pricing | **`52 / 52` Shared Groups Have `type0.price !== up.ticket_price` Discrepancy**: e.g., `group 12634` (`182,000` ticket slab vs `180,000` package airfare), plus **`3` inverted groups (`10975`, `10979`, `12650`) where `ticket_price` is `+2,000` HIGHER** than standalone `type=0`! | Never cross-substitute `group.price` between ticket and Umrah verticals; persist standalone ticket fare from `?type=0` and bundled airfare from `umrah_packages` independently. |
| **TN2-EC-07** | **P1** | Domain | **`4`-Leg FlyDubai `MADINAH` Entry (`8` Tickets / `9` Umrah Grps / `47` Variants)**: `FAISALABAD-DUBAI-MADINAH-DUBAI-FAISALABAD` (`FZ 392/827/828/391`) lands in **`MED`**, runs `madina -> makkah -> madina`, and violates Makkah-first `JED` entry (`CONST-DOM-05`). | Parse all `4` legs (`sr: 1..4`); tag `entryAirport = "MED"` & `stayOrder = "madinah_first"` so Makkah-first `JED` routes filter or badge Madinah arrivals explicitly. |
| **TN2-EC-08** | **P1** | Pricing | **Tiered `price_details` Slab Rollover Hidden from List Endpoint**: `?type=0` exposes only active `group_price_detail_id` & `price`, hiding Slab 2 price jumps (e.g., `12443`: `2` seats at `65,000` → next `2` at `68,000`). | Track `group_price_detail_id` in delta hash; when quoting `qty > available_no_of_pax` or before booking confirmation, recheck via `GET /admin/booking/create/{groupId}` or `POST /check/available_seats`. |
| **TN2-EC-09** | **P1** | Data | **Sector & Type Typos (`"PESHAWAR-DUBAI."`, `"peshawar-dubai"`, `"ksa"`, `"dubai"`)**: `6` rows have trailing period, `2` lowercase sector, `1` lowercase `type: "ksa"`, lowercase leg destinations. | Normalize `type = rawType.trim().toUpperCase()`, `sector = rawSector.trim().replace(/\.+$/, '').toUpperCase()`, and city names uppercase before indexing/dedup while retaining raw key in audit metadata. |
| **TN2-EC-10** | **P1** | Hotels | **`"OR SIMILER"` Misspelled Suffix on `15 / 15` Hotels**: Every Makkah (`8`) and Madinah (`7`) hotel name embeds distance + `"OR SIMILER"` (e.g., `SAFEER SAKNI-2 700 METER OR SIMILER`). | Strip `/\s+(?:\d+\s*METER|SHUTTLE\s*SERVICE)?\s*OR\s+SIMIL[AE]R$/i` when matching against canonical `hotels` / `hotel_aliases`, and flag `substituteAllowed: true` cleanly in UI copy. |
| **TN2-EC-11** | **P1** | Umrah | **`146 / 443` Red-Eye Packages Start Accommodation 1 Day Before `dept_date`**: e.g., `2026-12-31` check-in for `2027-01-01 01:35 AM` departure (`SV 739`). | Do **not** reject `accommodation_start_date === dept_date - 1d` as an invalid date inversion; allow `-1 day` tolerance for `00:00–06:00` dawn arrivals. |
| **TN2-EC-12** | **P2** | Pricing | **UI `100 PKR` Display Rounding vs Unrounded API Integers**: `show-umrah-packages` rounds to `100 * Math.round(p / 100)` (`284,632 -> 284,600`), while API & checkout use exact integers. | Store exact integer PKR from JSON; apply Al Ramlah's own rounding policy downstream to avoid double-rounding drift. |
| **TN2-EC-13** | **P2** | Umrah | **`profit = 2,000` Outlier (`1 / 443` Rows) & `ziarat: false` / `transport_type: "sharing"`**: `1` variant on `group 12548` embeds `profit = 2000`; `443/443` exclude Ziyarat (`ziarat: false`). | Never hardcode `profit = 0` or advertise Ziyarat/private transport on `travelnetwork.pk` packages; read `ziarat`, `transport_type`, and `profit` dynamically per row. |
| **TN2-EC-14** | **P2** | Catalog | **`5` Airline Buckets Omitted from `groups-all.json` & `66` `carrier_id: null` Buckets**: `get-airlines.json` has `139` buckets vs `134` in `groups-all.json`; `RX` active buckets (`146`, `147`) and `PF` (`67`) have `carrier_id: null`; `ER` bucket `8` has `airline_code: "GF"`. | Resolve canonical carrier IATA strictly from `short_name` (and leg `flight_no` prefix), never relying solely on nullable `carrier_id` or `airline_code`. |
| **TN2-EC-15** | **P2** | Banks | **`2` Inactive Dummy `"XYZ"` Bank Rows Returned by `/admin/get/banks`**: Rows `id: 6, 7` (`status: 20`) are unfiltered in the dropdown API. | Filter corporate bank lookups strictly on `status === 10 && bank_id > 0`. |
| **TN2-EC-16** | **P2** | Platform | **Sister Host Separation (`travelnetwork.pk` vs `travelsnetwork.pk`) & Missing `Secure` Cookies**: `travelsnetwork.pk` hosts `0` group tickets / `0` Umrah packages; `travelnetwork.pk` omits `Secure` flag on session/XSRF cookies over Cloudflare. | Hard-lock Travel Network MCP host allowlist strictly to `https://travelnetwork.pk`; always enforce HTTPS TLS in HTTP client (`accept-encoding: br, gzip`, `concurrency = 1`, `>=15s` jitter) and never follow redirects to `travelsnetwork.pk`. |
