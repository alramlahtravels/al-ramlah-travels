# 10 — Exhaustive Catalog Census, Cross-Vendor Proofs, 35-Row Pacing Ledger & Sync Edge Cases (`mcttravels.com`)

> **Forensic Scope**: Complete field-level JSON data dictionaries for Group Tickets (`220` rows) & Umrah Packages (`175` groups / `2,625` packages), **full census table of ALL `20` direct MCT blocks (`gms_id === null`)**, GMS reseller breakdown & **all `29` HTML-dropped rows (`28` GMS duplicates + `1` timing delta)**, **TFC Live Double-Middleman Proof (`192/193`)**, **SAER Negative Proof**, **SkyPass `99.43%` (`174/175` groups, `2,610/2,625` packages) Exact UUIDv4 Umrah Tenant-C Proof**, complete Umrah duration/night-split/Madinah-arrival & price-quartile tables, verbatim **35-row** `request-log.jsonl` pacing audit ledger, and **`18` prioritized sync & security edge cases (`MCT-EC-01`..`MCT-EC-18`)**. Zero PII, live PNRs, credentials, or bank numbers appear in this document.

---

## 1. Field-Level JSON Data Dictionaries

### 1.1 Group Tickets JSON (`GET /admin/booking/groups?type=0&sectors=true` — `220` Rows)

| Object / Field | JSON Type | Nullability / Distribution | Forensic Notes |
| :--- | :--- | :--- | :--- |
| **`filteredRecords[]` (Airlines)** | `array` | `19` master rows (`9` active, `10` empty) | `15` keys: `id`, `airline_name`, `short_name`, `code`, `path_type`, `logo_path`, `logo_url`, `status`, `doi_required` (`true` on `XY` only), `gms_id`, `gms_airline_id`, `groups[]`, timestamps |
| **`groups[]` (Ticket Row)** | `array` | `220` raw rows (`40` keys) | `191` in HTML (`29` dropped); `193` on TFC Partner API |
| `.id` / `.airline_id` | `int` | `0` nulls | `11668..13861`; `airline_id ∈ {1,3,4,5,10,12,13,15,20}` |
| `.gms_id` / `.gms_group_id` / `.gms_airline_id` | `int\|null` | `20` nulls (`direct`), `200` non-null (`1:116`, `2:74`, `3:10`) | **Primary sync filter (`gms_id === null`)**; omitted on `/api/available/groups`! |
| `.type` / `.sector` | `string` | `0` nulls | `5` active categories (`KSA ONEWAY:111`, `UMRAH:65`, `UAE ONEWAY:29`, `OMAN ONEWAY:11`, `BAHRAIN ONEWAY:4`); `22` sectors incl. `PEW-DUBAI.` (`7`) |
| `.dept_date` / `.arv_date` / `.entry_date` | `YYYY-MM-DD\|null` | `0` / `155` / `74` nulls | `dept_date`: `2026-12-29..2027-02-27`; `arv_date` up to `2027-03-20` on `65` Umrah rows |
| `.purchase_price` / `.price` / `.sale_price` | `int` | **`0` nulls (LEAKED `220/220`!)** | `price`: `75k..189k`; `sale_price === price` on `219/220` (`id=13374`: `181k` vs `179k`, `commission_amount: 2000`); `id=13496` `purchase_price: 25` typo! |
| `.no_of_pax` / `.available_no_of_pax` | `int` | `0` nulls | Sums `2,011` / `1,664`; **`gms_id=2` (`74/74`) & `gms_id=3` (`10/10`) capped strictly at `1`!** |
| `.seats_policy` / `.cancel_after_hour` | `int` | `0` nulls | `seats_policy`: `0` (`116` SkyPass), `1` (`104`); `cancel_after_hour`: `0` (`200` GMS), `1` (`1`), `2` (`19` direct) |
| `.baggage` / `.meal` / `.pnr` | `string` | **`0` nulls (`pnr` LEAKED `220/220`!)** | Header `baggage: "1"` on `15` direct SV rows; `meal`: `Yes`/`No`/`YES` |
| **`.bookings[]` (`SEC-01` CRITICAL BOLA!)** | `array` | Non-empty on **`61 / 220`** groups | **LEAKS `145` third-party bookings (`39` keys: `agency_name`, `email`, `mobile`, `fares`, `source`, `gms_booking_id`, `supplier_reservation_no`) + `216` `passengers[]`/`booking_details[]` (`24` keys: `passport_no` [`108`], `dob`, `doi`, `doe`, `etkt_no`, `net_fare`) across `54` agencies! MUST STRIP IN MEMORY!** |
| **`.details[]` (Flight Legs)** | `array` | `151` 1-leg + `69` 2-leg (`15` keys) | `sr`, `flight_no`, `flight_date`, `origin` (incl. `MULTAN 9MUX)` on `12905`), `destination` (incl. `DUBAI.`), `seats`, `baggage` (authoritative!), `dept_time`, `arv_time`, `gms_group_detail_id` |

### 1.2 Complete Umrah Packages JSON (`GET /admin/booking/groups?type=UMRAH%20PACKAGE&sectors=true` — `175` Groups / `2,625` Packages)

| Object / Field | JSON Type | Nullability / Distribution | Forensic Notes |
| :--- | :--- | :--- | :--- |
| **`filteredRecords[]` (Umrah Group)** | `array` | `175` groups (`37` keys; **`0` BOLA `bookings[]`**) | `100%` `gms_id: 4`, `supplier: "ecrm"`, `status: 1`, `meal: "No"`, `2` legs (`350/350` bare numeric `flight_no` without IATA prefix!), `supplier_id` UUIDv4 (`99.43%` === SkyPass!) |
| `.available_no_of_pax` vs `.available_package_seats` | `int` | `0` nulls | **`available_no_of_pax`: `1..51` (sum `5,668`, real seats!)** vs **`available_package_seats: 0` on `175/175`**! |
| `.price` vs `.purchase_price` | `int` | `0` nulls (LEAKED `175/175`) | `.price` (`249k..357.5k`) `=== min(sharing)` on `175/175`; `.purchase_price` (`249k..518.5k`) tracks upstream base |
| **`umrah_packages[]` (Package Variant)** | `array` | **`2,625` rows** (`15`/group, `41` keys) | `package_code`: `UP-112628..UP-115747`; `currency: "PKR"`; `supplier_bookable: true`; `manually_disabled: false`; `supplier_removed: false` |
| `.makkah_nights` / `.madina_nights` | `int` | `0` nulls | `6..14` Makkah + `8..14` Madinah (`15d..29d` total duration); `makkah_stays`/`madina_stays` are `null` on eCRM |
| `.ziarat` / `.transport_type` | `bool` / `string` | `0` nulls | **`ziarat: true` on `2,625/2,625` (`100%`)**; **`transport_type: "sharing"` on `2,625/2,625`** |
| `.commission` / `.profit` / `.rate_of_exchange` / `.visa_rate` | `null` | `2,625` nulls (`100%`) | Baked upstream by Travel Store International eCRM |
| `.pricing_details` | `object` | `0` nulls (`100%` `500 PKR` multiples) | `{ sharing?, quad, triple, double }` -> `{ adult, child, infant }`. **`sharing` omitted on `350/2,625`** (2 Markazia combos/group); **`child` (CWB) = `206,000` (`105`) / `220,000` (`2,520`)**; **`infant` = `75,000` flat (`2,625/2,625`)** |
| `.makkah` / `.madina` | `object` | `0` nulls | `{ id: "supplier:<sha256>", name, distance }` (`5` Makkah × `4` Madinah) |

---

## 2. Complete Census of ALL `20` Direct MCT Group Ticket Blocks (`gms_id === null`)

Every single direct MCT block (`20 / 220 = 9.09%`) is `UMRAH` on **`MUX-JED-MUX`** (`5` AirBlue + `15` Saudia, `365` avail / `515` cap seats, `meal: "YES"`, `seats_policy: 1`):

| `id` | Carrier | Dept -> Return | Purchase PKR | Sale PKR | Margin PKR | Cap / Avail | Header Bag -> Leg Bag | Cancel (h) | Outbound / Return Flights | Anomalies |
| :---: | :---: | :--- | ---: | ---: | ---: | :---: | :--- | :---: | :--- | :--- |
| `12321` | `PA` | `2027-02-12 -> 03-11` | 176,000 | 182,000 | +6,000 | 20 / 17 | `20+7` -> `20+5 / 20+5` | **1h** | `PA870 22:30-02:15` / `PA871 03:30-10:30` | Header vs leg bag mismatch (`20+7` vs `20+5`); only `1h` hold |
| `12322` | `PA` | `2027-02-13 -> 03-12` | 176,575 | 185,000 | +8,425 | 20 / 20 | `20+7` -> `20+7 / 20+7` | 2h | `PA872 22:45-02:30` / `PA873 03:10-10:10` | Clean |
| `12323` | `PA` | `2027-02-14 -> 03-13` | 176,575 | 185,000 | +8,425 | 20 / 20 | `20+7` -> `20+7 / 20+7` | 2h | `PA870 22:00-01:45` / `PA871 03:30-10:30` | Clean |
| `12324` | `PA` | `2027-02-15 -> 03-14` | 176,000 | 185,000 | +9,000 | 20 / 20 | `20+7` -> `20+7 / 20+7` | 2h | `PA870 22:00-01:45` / `PA873 03:45-10:45` | Clean |
| `12325` | `PA` | `2027-02-16 -> 03-15` | 177,000 | 185,000 | +8,000 | 20 / 20 | `20+7` -> `20+7 / 20+7` | 2h | `PA872 22:30-02:15` / `PA871 03:30-10:30` | Clean |
| `12491` | `SV` | `2027-01-06 -> 02-03` | 182,000 | 180,000 | **-2,000** | 30 / 4 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `< 0` margin; header bag `"1"` |
| `12523` | `SV` | `2027-01-11 -> 02-07` | 182,000 | 180,000 | **-2,000** | 20 / 8 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `< 0` margin; header bag `"1"` |
| `12526` | `SV` | `2027-01-15 -> 02-10` | 182,000 | 180,000 | **-2,000** | 40 / 17 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `< 0` margin; header bag `"1"` |
| `12887` | `SV` | `2027-01-13 -> 02-09` | 185,000 | 180,000 | **-5,000** | 20 / 20 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-5k` dump; header bag `"1"` |
| `12889` | `SV` | `2027-01-17 -> 02-06` | 185,000 | 180,000 | **-5,000** | 30 / 30 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-5k` dump; header bag `"1"` |
| `12903` | `SV` | `2027-02-22 -> 03-20` | 185,000 | 185,000 | 0 | 40 / 6 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | At-cost break-even; header bag `"1"` |
| `12905` | `SV` | `2027-02-27 -> 03-20` | 185,000 | 185,000 | 0 | 40 / 11 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | **`MULTAN 9MUX)` origin typo!** |
| `12952` | `SV` | `2027-01-11 -> 02-01` | 185,000 | 180,000 | **-5,000** | 20 / 15 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-5k` dump (same dep as `12523`, shorter 21d) |
| `12953` | `SV` | `2027-01-16 -> 02-06` | 185,000 | 180,000 | **-5,000** | 20 / 17 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-5k` dump; header bag `"1"` |
| `12954` | `SV` | `2027-01-18 -> 02-07` | 185,000 | 182,000 | **-3,000** | 20 / 20 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-3k` dump; header bag `"1"` |
| `12955` | `SV` | `2027-01-19 -> 02-08` | 185,000 | 180,000 | **-5,000** | 20 / 20 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-5k` dump; header bag `"1"` |
| `12956` | `SV` | `2027-01-21 -> 02-16` | 185,000 | 182,000 | **-3,000** | 20 / 10 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-3k` dump (26d stay) |
| `13496` | `SV` | `2027-01-12 -> 02-01` | **`25`** | 180,000 | +179,975 | 25 / 25 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | **`purchase_price: 25` entry typo!** |
| `13497` | `SV` | `2027-01-21 -> 02-10` | 180,000 | 182,000 | +2,000 | 45 / 40 | **`1`** -> `1PC X 23 / 2PC X 23` | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Clean (`20d` stay vs `12956`) |
| `13706` | `SV` | `2027-02-01 -> 02-15` | 185,000 | 182,000 | **-3,000** | 25 / 25 | **`1`** -> **`2PC X 23 / 2PC X 23`** | 2h | `SV801 16:35-19:55` / `SV800 08:35-14:55` | Distress `-3k` dump; `46 KG` outbound bag! |

---

## 3. Cross-Vendor Supply-Chain Proofs (TFC, SAER, SkyPass, Travel Network & Al Haider)

### 3.1 TFC Live Same-Minute Double-Middleman Proof (`192 / 193` Exact Matches)
- **TFC `mct` stream**: `193` rows vs MCT JSON `220` rows -> **`192 / 193` exact `group.id` matches** (`1` only in TFC, **`28` exact GMS duplicates omitted by BOTH MCT HTML & `/api/available/groups`**).
- **Stacked Penalty Breakdown**:
  - `20 / 192` (`10.4%`) = `MCT_DIRECT` (`0 PKR` TFC server markup + `+1,000 PKR` TFC logged-in client margin).
  - **`172 / 192` (`89.6%`)** = MCT reselling **SkyPass (`102`)**, **Travel Network (`60`)**, and **Al Haider (`10`)** at `+1,000 PKR`, onto which TFC adds another `+1,000 PKR` B2B client margin (`/api/sector/getMargin`) = **`+2,000 PKR` double-middleman penalty** over SkyPass & Al Haider, and **`+4,000–5,000 PKR` penalty** over Travel Network direct (after losing TN's `2k–3k` ticket commission)!
  - TFC even displays **9 identical Al Haider tickets twice** (`al-haider` stream at `purchase_price` vs `mct` stream `+1,000 PKR` higher — e.g., `mctId 13774` / `gms_group_id 3862`: Al Haider `98,000`, MCT `99,000`, TFC-via-MCT B2B `100,000`!).

### 3.2 SAER Negative Proof (`0` Direct MCT ID Matches)
- MCT is **NOT** one of SAER's `7` upstream portals (`0` direct MCT `group.id` matches across all `691` SAER rows). Incidental signature overlap occurs solely because both MCT and SAER aggregate **SkyPass** (`portal_6a47f3cfcb7e30814815e0c8`, `62` sig matches with `gms_id=1`) and **Travel Network** (`portal_6a64a79de34569f29b78f454`, `49` exact `gms_group_id` matches with `gms_id=2`).

### 3.3 BREAKTHROUGH Offline Cryptographic Proof: MCT Umrah (`gms_id: 4` eCRM) `===` SkyPass Umrah API (`99.43%` UUIDv4 Match!)
- Comparing `15-groups-umrah-packages.json` (`2026-12-28`, `175` groups / `2,625` packages) against `skypass-audit/captures/auth/book-umrah-packages-api.html` (`2026-12-22`, `195` groups / `2,925` packages):
  - **Exact 128-bit `UUIDv4` Group Match (`group.supplier_id === SkyPass group_oid`)**: **`174 / 175` (`99.43%`)** (`130/131` created `<= Dec 22`; `44/44` created `> Dec 22` already existed in eCRM on Dec 22!).
  - **Exact 128-bit `UUIDv4` Package Match (`pkg.supplier_id === SkyPass package_oid`)**: **`2,610 / 2,625` (`99.43%`)**!
  - **Price Drift Over 6 Days (`MCT Dec 28 - SkyPass Dec 22`)**: Sharing `n=2,262` (`min -32,000`, `P25 0`, `med +4,000`, `P75 +5,500`, `max +15,500`, **`244` exact `0 PKR`**); Quad `n=2,610` (`min -34,000`, `med +4,000`, `max +17,500`, `216` exact `0 PKR`) — bidirectional seasonal drift (e.g., `UP-112628`: exact `0 PKR` on Sharing & Quad; `UP-112638`: `-32,000 PKR` lower on MCT Dec 28!).
  - **Conclusive Supply-Chain Identity**: Both MCT (`gms_id: 4`, co-branded **Travel Store International**) and SkyPass consume the **exact same 3rd Arch Tech eTravel CRM wholesaler tenant (Tenant C)** — 100% disjoint from Rahimia (`UP-101xxx`, Tenant B) and Jinnah/FUP (`UP-118xxx`, Tenant A)!

### 3.4 All `29` Rows Dropped by Blade HTML (`28` GMS Duplicates + `1` Timing Delta)
- **`1` Timing Delta (`id=12885`, `gms_id=1`, `PF ISB-DMM 2026-12-29`, `89k`, `1` seat)**: Absent in `07:46Z` HTML, present in `07:50Z` JSON & TFC stream.
- **`28` Cross-GMS Duplicate Drops (`14` `gms_id=1` SkyPass + `14` `gms_id=2` Travel Network)** — dropped identically by MCT Blade HTML (`191`) & `/api/available/groups` (`193`) in favor of a cheaper or equal-priced GMS peer on the same `(airline_id, sector, dept_date)`:
  - **Dropped `gms_id=1` (`14`)**: `13671` (`PF ISB-DMM 01-03`, `97k` vs `13691` `96k`), `13672` (`01-05`, `97k` vs `13692` `96k`), `13673` (`01-07`, `97k` vs `13693` `96k`), `12869` (`9P LHE-DMM 12-30`, `103k` vs `12778` `99k`), `13524` (`9P ISB-DMM 01-04`, `101k` vs `13856` `96k`), `13526` (`01-06`, `101k` vs `13598` `96k`), `13530` (`01-09`, `101k` vs `13857` `99k`), `13779` (`F3 SKT-RUH 01-02`, `115k` vs `13605` `111k`), `13781` (`01-07`, `115k` vs `13607` `111k`), `13722` (`PK SKT-DXB 01-07`, `85k` vs `13655` `83k`), `13678`/`13679`/`13681`/`13683` (`RX ISB-RUH 01-04/05/07/09`, `107k` tie lost to `13610`–`13613`).
  - **Dropped `gms_id=2` (`14`)**: `13602` (`PF LHE-DMM 01-04`, `103k` tie), `13834` (`PF ISB-DMM 01-10`, `99k` vs `13674` `97k`), `13851` (`PF LHE-DMM 01-11`, `103k` tie), `12751` (`9P ISB-DMM 12-30`, `96k` vs `13676` `95k`), `13574` (`F3 LHE-RUH 01-08`, `111k` vs `13545` `109k`), `13608` (`F3 SKT-RUH 01-09`, `111k` vs `13782` `105k`), `13615`/`13618`/`13620` (`XY LHE-RUH 01-03/07/10`, `111k` ties), `12605`/`13651`/`13652`/`13653` (`RX LHE-RUH 01-06/03/08/10`, `116k` vs `109k–113k`), `13241` (`SV ISB-JED-ISB 01-01`, `186k` vs `13226` `185k`).

---

## 4. Complete Umrah Package Distributions, Madinah-Arrival Detail & Price Quartiles (PKR)

### 4.1 Umrah Durations (`9`) & Night Splits (`14`) Across `2,625` Packages (`175` Groups)
- **Durations (`makkah_nights + madina_nights + 1`)**: `21d` (`1,305` = `87` grps), `15d` (`495` = `33`), `22d` (`435` = `29`), `20d` (`225` = `15`), `19d` (`60` = `4`), `29d` (`60` = `4`), `16d` (`15` = `1`), `17d` (`15` = `1`), `28d` (`15` = `1`).
- **Night Splits**: `12M+8Md` (`1,170`), `6M+8Md` (`495`), `13M+8Md` (`315`), `11M+8Md` (`210`), `12M+9Md` (`105`), `8M+12Md` (`105`), `10M+8Md` (`60`), `14M+14Md` (`60`), `10M+10Md` (`30`), and `15` (`1` grp) each of `7M+8Md`, `8M+8Md`, `14M+13Md`, `9M+10Md`, `11M+10Md`.

### 4.2 FlyDubai Madinah-Arrival Groups (`LYP-DXB-MED-DXB-LYP` — `2` Groups / `30` Packages / `39` Seats)

| Group `id` | `supplier_id` (UUIDv4) | Dates (`22d`: `13M+8Md`) | Outbound (`sr: 1`) | Return (`sr: 2`) | Baggage | Lead Sharing / Quad | Sample `UP-*` Codes |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `13229` | `875fc1fd-6939-4549-9bd9-19ce47c9eb5b` | `2027-01-09 -> 01-30` | `392/827` `LYP-DXB -> MED` `17:10-00:15` | `828/391` `MED -> DXB-LYP` `01:15-16:10` | `20 KG / 30 KG` | `249,000` / `256,000` | `UP-114850..855` |
| `13228` | `c471e2cc-b686-47e4-8c5e-03e51d5d3e55` | `2027-01-16 -> 02-06` | `392/827` `LYP-DXB -> MED` `17:10-00:15` | `828/391` `MED -> DXB-LYP` `01:15-16:10` | `20 KG / 30 KG` | `260,500` / `268,000` | `UP-114885..890` |

### 4.3 Price & Margin Quartiles Table (All Tickets + All Umrah Tiers — PKR)

| Segment | N | Min | P25 | Median | P75 | Max | Mean |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Group Tickets — All (`220`)** | 220 | 75,000 | 97,000 | 108,000 | 176,000 | 189,000 | 123,473 |
| Group Tickets — `MCT_DIRECT` (`gms_id: null`) | 20 | 180,000 | 180,000 | 182,000 | 185,000 | 185,000 | 182,000 |
| Group Tickets — `MCT_DIRECT` Margin *(excl. `13496` typo)* | 19 | **-5,000** | -4,000 | **-2,000** | +4,000 | +9,000 | +102 |
| Group Tickets — `GMS 1/2/3` Margin (`200/200`) | 200 | **+1,000** | +1,000 | **+1,000** | +1,000 | +1,000 | +1,000 |
| Group Tickets — `UMRAH` (`65`) | 65 | 171,000 | 177,000 | 180,000 | 182,000 | 189,000 | 180,123 |
| Group Tickets — `KSA ONEWAY` (`111`) | 111 | 89,000 | 101,000 | 107,000 | 111,000 | 131,000 | 106,396 |
| Group Tickets — `UAE ONEWAY` (`29`) | 29 | 75,000 | 77,000 | 79,000 | 83,000 | 85,000 | 80,034 |
| Group Tickets — `OMAN ONEWAY` (`11`) / `BAHRAIN` (`4`) | 11 / 4 | 83k / 91k | 85k / 94k | 87k / 95.5k | 87k / 96k | 89k / 96k | 86,091 / 94,500 |
| **Umrah Packages — Sharing (`2,275`, `350` omitted)** | 2,275 | 249,000 | 291,000 | 309,000 | 332,000 | 486,500 | 314,438 |
| **Umrah Packages — Quad (`2,625`)** | 2,625 | 256,000 | 300,500 | 323,500 | 360,500 | 592,500 | 335,573 |
| **Umrah Packages — Triple (`2,625`)** | 2,625 | 266,000 | 316,500 | 346,500 | 394,500 | 699,500 | 362,380 |
| **Umrah Packages — Double (`2,625`)** | 2,625 | 286,000 | 349,000 | 392,000 | 463,000 | 914,500 | 416,038 |
| **Umrah Packages — Child Without Bed (`2,625`)** | 2,625 | **206,000** | 220,000 | 220,000 | 220,000 | **220,000** | 219,440 |
| **Umrah Packages — Infant (`2,625`)** | 2,625 | **75,000** | 75,000 | 75,000 | 75,000 | **75,000** | 75,000 |

---

## 5. Verbatim 35-Row Live Request & Pacing Compliance Ledger (`request-log.jsonl`)

All **`35`** logged requests on `mcttravels.com` ran sequentially (`concurrency = 1`, `14.38 min`, `avg = 2.43 req/min`, `medianGap = 15.73s`, `minGap = 11.3s`, peak `5 req/60s`, `8,508,245 B`; `33×200`, `1×302`, `1×404`, **`0` `429/403/5xx`/WAF blocks, `0` write mutations**; preceded by `1` initial pre-log `GET /login` at `07:43:16Z`):

| # | Timestamp (UTC) | Method | Path + Query (`mcttravels.com`) | Status | Latency (ms) | Bytes | Content-Type |
| :-: | :--- | :---: | :--- | :---: | ---: | ---: | :--- |
| 1 | `2026-12-28T07:44:53.475Z` | `GET` | `/login` | `200` | 566 | 5,107 | `text/html` |
| 2 | `2026-12-28T07:45:08.423Z` | `POST` | `/login` (`302 -> /admin`) | `302` | 545 | 725 | `text/html` |
| 3 | `2026-12-28T07:45:24.602Z` | `GET` | `/admin` | `200` | 569 | 35,532 | `text/html` |
| 4 | `2026-12-28T07:46:12.455Z` | `GET` | `/js/app.js?id=c5cc968af62876e9cd92e0fe9d121b28` | `200` | 665 | 2,525,851 | `application/x-javascript` |
| 5 | `2026-12-28T07:46:28.168Z` | `GET` | `/admin/booking/groups?type=0&airline_id=0` | `200` | 714 | 636,816 | `text/html` |
| 6 | `2026-12-28T07:46:44.023Z` | `GET` | `/admin/booking/groups?type=UMRAH%20PACKAGE` | `200` | 451 | 24,606 | `text/html` |
| 7 | `2026-12-28T07:46:59.547Z` | `GET` | `/admin/bookings` | `200` | 522 | 24,563 | `text/html` |
| 8 | `2026-12-28T07:47:15.424Z` | `GET` | `/admin/umrah_bookings` | `200` | 568 | 24,570 | `text/html` |
| 9 | `2026-12-28T07:47:30.333Z` | `GET` | `/admin/agents/ledger/report/from` | `200` | 510 | 25,713 | `text/html` |
| 10 | `2026-12-28T07:47:45.143Z` | `GET` | `/admin/bank_details` | `200` | 581 | 32,329 | `text/html` |
| 11 | `2026-12-28T07:47:59.794Z` | `GET` | `/` | `200` | 500 | 25,181 | `text/html` |
| 12 | `2026-12-28T07:48:15.250Z` | `GET` | `/admin_assets/js/helpers.js` | `200` | 415 | 103,079 | `application/x-javascript` |
| 13 | `2026-12-28T07:48:30.925Z` | `GET` | `/admin_assets/js/dashboard-custom.js?var=12321` | `200` | 652 | 2,657 | `application/x-javascript` |
| 14 | `2026-12-28T07:50:59.950Z` | `GET` | `/admin/booking/groups?type=0&...&sectors=true` | `200` | 1,102 | 700,611 | `application/json` |
| 15 | `2026-12-28T07:51:17.196Z` | `GET` | `/admin/booking/groups?type=UMRAH%20PACKAGE&...&sectors=true` | `200` | 3,414 | 4,206,191 | `application/json` |
| 16 | `2026-12-28T07:51:28.494Z` | `GET` | `/admin/get/airlines` | `404` | 482 | 21 | `application/json` |
| 17 | `2026-12-28T07:51:45.425Z` | `GET` | `/admin/agents/ledger/report?agent_id=1450&from_date=2026-01-01&to_date=2026-12-31` | `200` | 918 | 3,021 | `text/html` |
| 18 | `2026-12-28T07:52:01.538Z` | `POST` | `/admin/bookings?page=1` | `200` | 904 | 530 | `application/json` |
| 19 | `2026-12-28T07:52:16.166Z` | `GET` | `/terms` | `200` | 606 | 15,323 | `text/html` |
| 20 | `2026-12-28T07:52:31.048Z` | `GET` | `/packages` | `200` | 501 | 14,942 | `text/html` |
| 21 | `2026-12-28T07:52:46.150Z` | `GET` | `/about` | `200` | 488 | 17,927 | `text/html` |
| 22 | `2026-12-28T07:53:01.248Z` | `GET` | `/contact` | `200` | 559 | 20,056 | `text/html` |
| 23 | `2026-12-28T07:53:17.114Z` | `GET` | `/js/webmcp.js` | `200` | 487 | 1,198 | `application/x-javascript` |
| 24 | `2026-12-28T07:53:33.165Z` | `GET` | `/index.md` | `200` | 551 | 1,346 | `text/markdown` |
| 25 | `2026-12-28T07:53:48.492Z` | `GET` | `/robots.txt` | `200` | 455 | 109 | `text/plain` |
| 26 | `2026-12-28T07:55:08.933Z` | `GET` | `/admin/booking/create/12321` | `200` | 778 | 26,522 | `text/html` |
| 27 | `2026-12-28T07:55:24.655Z` | `GET` | `/admin/booking/create/12321/` | `200` | 516 | 1,825 | `application/json` |
| 28 | `2026-12-28T07:55:40.615Z` | `GET` | `/admin/booking/create/12885/` | `200` | 1,008 | 1,456 | `application/json` |
| 29 | `2026-12-28T07:55:57.772Z` | `GET` | `/admin/booking/create/12773/` | `200` | 650 | 1,452 | `application/json` |
| 30 | `2026-12-28T07:56:15.830Z` | `GET` | `/admin/booking/create/13774/` | `200` | 1,900 | 1,447 | `application/json` |
| 31 | `2026-12-28T07:56:32.592Z` | `GET` | `/admin/booking/create/13013/714` | `200` | 501 | 3,381 | `application/json` |
| 32 | `2026-12-28T07:56:48.323Z` | `POST` | `/check/available_seats` | `200` | 648 | 12 | `application/json` |
| 33 | `2026-12-28T07:57:03.456Z` | `GET` | `/sitemap.xml` | `200` | 482 | 754 | `application/xml` |
| 34 | `2026-12-28T07:57:19.037Z` | `GET` | `/gallery` | `200` | 540 | 15,733 | `text/html` |
| 35 | `2026-12-28T07:59:16.205Z` | `GET` | `/register` | `200` | 482 | 7,659 | `text/html` |

---

## 6. Prioritized Sync, Data-Quality & Security Edge Cases (`MCT-EC-01`..`MCT-EC-18`)

| ID | Priority | Scope | Edge Case & Exact Forensic Evidence | Required Sync / Dedup Mitigation |
| :--- | :---: | :--- | :--- | :--- |
| **`MCT-EC-01`** | **P0** | Security | **CRITICAL `SEC-01` BOLA Leak**: `61/220` JSON ticket groups serialize `145` third-party bookings, `216` passengers, and `108` passport numbers across `54` agencies. | Immediately `delete g.bookings` in RAM before logging, caching, or pushing payloads (`CONST-SEC-04`). |
| **`MCT-EC-02`** | **P0** | Dedup | **`90.9%` (`200/220`) Resold GMS Tickets (+1k Markup)**: `gms_id 1` (`116` SkyPass), `2` (`74` TN), `3` (`10` Al Haider) all add flat `+1,000 PKR` over direct portals. | Whitelist **`gms_id === null` ONLY** (`20` direct `MUX-JED-MUX` blocks); never sync `gms_id ∈ {1, 2, 3}`! |
| **`MCT-EC-03`** | **P0** | Dedup | **`99.43%` SkyPass Umrah Tenant-C Overlap**: `174/175` groups & `2,610/2,625` packages match `skypass.pk` Umrah API on exact 128-bit `UUIDv4`. | Keep `skypass_mcp.defaultAutoPublishPackages = false` and publish Tenant C cleanly from `mct_mcp` JSON (or cross-dedup by `supplier_id` UUIDv4). |
| **`MCT-EC-04`** | **P0** | Security | **`SEC-02`/`SEC-03` Wholesale `purchase_price` & Live `pnr` Leaks**: Exposed on `220/220` tickets & `175/175` Umrah groups. | Strip `pnr`, `purchase_price`, and `gms_*` inside parser memory prior to storage (`CONST-SEO-03`). |
| **`MCT-EC-05`** | **P0** | Umrah | **`available_package_seats === 0` on `175/175` eCRM Groups**: Real `5,668` seats reside in `available_no_of_pax` / `pkg.available_seats` (opposite of `travelnetwork.pk`!). | Read eCRM seats strictly from `pkg.available_seats ?? group.available_no_of_pax`. |
| **`MCT-EC-06`** | **P0** | Pricing | **Hardcoded `0 PKR` Infant UI Bug (`bookings-create.js`)**: Discards `infant` in `estimatedBookingTotal` and displays `"Infant: 0 PKR"` on standalone tickets. | Map ticket `netInfantPkr = null` -> `infantPricePkr = 0` (`"On Request"` per `CONST-DOM-03`), never quoting `0 PKR` free infant tickets. |
| **`MCT-EC-07`** | **P1** | Domain | **Madinah Arrival (`LYP-DXB-MED-DXB-LYP`, `30` pkgs, `39` seats)**: `2` FlyDubai groups (`13228`/`13229`) land in **`MED`** with 2 compressed legs (`392/827`, `LYP-DXB -> MED`). | Set `arrivalAirportCode = "MED"`, `isDirect = false`, `stopsCount = 1`, `viaAirportCode = "DXB"`, split slash legs, tag `madinah_first` (`CONST-DOM-04`). |
| **`MCT-EC-08`** | **P1** | Umrah | **`350 / 2,625` Omitted Sharing Rows (`2` Markazia Combos/Group)**: `MASARAT KHALIL`/`MASARAT GOLDEN` + `Madinah Markazia` omit `pricing_details.sharing`. | Coerce missing `sharing` to `null` -> `sharingPricePkr = 0` (`"On Request"`), verifying zero markup added (`CONST-DOM-03`). |
| **`MCT-EC-09`** | **P1** | Tickets | **Header `baggage: "1"` on `15` Direct `SV` Blocks & `12321` Discrepancy**: `15` SV blocks have header `"1"` vs legs `1PC X 23 / 2PC X 23` (`13706`: `2PC X 23 / 2PC X 23`); `12321` has header `"20+7"` vs leg `"20+5"`. | Always parse `outboundBaggageKg` & `returnBaggageKg` from `details[].baggage` (ignoring header `group.baggage`). |
| **`MCT-EC-10`** | **P1** | Tickets | **Direct Block Negative Margin (`11/15` Jan `SV` Dumps) & `13496` `purchase_price: 25` Typo**: `11` SV blocks sell `-2k` to `-5k` under cost; `13496` lists `25 PKR` cost. | Ignore `purchase_price` entirely; publish legitimate `180k–182k` distressed sale fares normally. |
| **`MCT-EC-11`** | **P1** | Tickets | **`MULTAN 9MUX)` (`id=12905`) & `PEW-DUBAI.` (`7` TN Rows) Typos**: Origin typo on direct SV block `12905`; trailing period on `7` `gms_id=2` rows. | Normalize city/sector tokens (`replace(/\.+$/, "")`, `9MUX)` -> `MUX`) via canonical sector lookup. |
| **`MCT-EC-12`** | **P1** | Umrah | **Bare Numeric Flight Numbers on eCRM (`350/350` Legs)**: `"718"`, `"719"`, `"392/827"` omit IATA airline prefix. | Pass `(flight_no, airline.short_name)` through `normalizeCanonicalFlightCodeToken()` (`"718"` + `"PF"` -> `"PF718"`). |
| **`MCT-EC-13`** | **P1** | Tickets | **`28` HTML/Partner-API Dropped GMS Duplicates**: Blade HTML (`191`) & `/api/available/groups` (`193`) drop `28` higher-priced/duplicate GMS rows while JSON (`220`) keeps all. | Automatically avoided by `gms_id === null` whitelist (all `20` direct blocks survive both views). |
| **`MCT-EC-14`** | **P1** | Tickets | **`0h` GMS vs. `1–2h` Direct Auto-Cancel & `1`-Seat Caps on GMS `2`/`3`**: Direct blocks hold `1h` (`12321`) or `2h` (`19` rows); `gms_id=2` (`74`) & `gms_id=3` (`10`) cap `available_no_of_pax = 1`. | Display `1h–2h` hold SLA in `/admin/desk` for MCT direct blocks; bypass `gms_id=2/3` via direct `travelnetwork_mcp`. |
| **`MCT-EC-15`** | **P2** | Tickets | **`id=13374` Single `commission_amount: 2000` Outlier**: Only ticket row (`gms_id=1`) with `sale_price (181k) !== price (179k)` and non-null `commission_amount`. | Dropped automatically by `gms_id === null` filter; always use `group.price` for direct rows. |
| **`MCT-EC-16`** | **P2** | Umrah | **Trailing Spaces & Bare Distances on eCRM Hotels**: `"WEDAM SIX "`, `"QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN "`, bare `"1100"` / `"450"`, and `"Markazia"`. | `.trim()` names, coerce bare digits to meters, flag `orSimilar = true` on `/ SIMILAR` / slash compounds, map `supplier:<sha256>` in `hotel_aliases`. |
| **`MCT-EC-17`** | **P2** | Ops | **Mandatory `DOI`, `Family Head`, `Gender`, `Mobile` on eCRM & `XY` Flynas**: Enforced client-side in `bookings-create.js` (`doiRequired` true on `XY` & `umrahPackage.supplier`). | Capture passport DOI & Gender in ops booking workflow before manually ticketing any MCT eCRM Umrah booking. |
| **`MCT-EC-18`** | **P2** | API | **Dead `404 /admin/get/airlines` & `SEC-04` Scrubbed Postman Docs**: `/admin/get/airlines` returns `404`; Postman collection covers tickets only (`0` Umrah) & leaks demo creds. | Never call `/admin/get/airlines` or `/api/*`; sync strictly via the `2` authenticated `/admin/booking/groups` JSON GETs. |
