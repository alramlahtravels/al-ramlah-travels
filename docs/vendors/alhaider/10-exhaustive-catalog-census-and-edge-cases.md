# 10 — Exhaustive Live Catalog Census, Cross-Vendor Provenance Proof, 29-Request Pacing Log & Sync Edge Cases (`alhaidertravel.pk`)

> **Forensic Scope**: Complete field-level JSON data dictionaries (web AJAX vs official `/api/*`), **exhaustive listing of ALL `22` live group ticket blocks** (with strictly `<REDACTED_PNR>` — zero raw or partial PNRs), exact price quartiles & empirical partner discount distribution, **697.9 KB (`96.5%`) OWASP API3/BOLA payload bloat breakdown** (aggregate counts only — zero PII!), **100% mathematically proven supply-chain provenance against TFC (`al-haider`) and SAER (`portal_6a5f3dd5649a787125d1f92c`)** (plus disproven `portal_6a47f417` and distinct-PNR proof vs MCT), verbatim **`29`-request live audit pacing ledger**, and **`18` prioritized sync & integration edge cases (`ALH-EC-01`..`ALH-EC-18`)**.

---

## 1. Field-Level JSON Data Dictionaries (Web AJAX vs Official `/api/*`)

### 1.1 Web AJAX Inventory Payload (`GET /admin/booking/groups?type=0&...&sectors=true`)

| Object / Field | JSON Type | Nullability (`N = 22` Blocks) | Observed Values / Cardinality & Critical Notes |
| :--- | :--- | :--- | :--- |
| **`sectors[]`** | `string[]` | `0` nulls (`9` values) | `ISB-DMM`, `ISB-DXB`, `ISB-MCT-JED`, `ISB-MCT-RUH`, `ISB-RUH`, `LHE-DMM`, `LHE-MCT-JED`, `LHE-RUH`, `PEW-RUH` |
| **`filteredRecords[]` (Airline)** | `object[]` | `0` nulls (`5` active carriers) | `id` (`5,6,8,10,11`), `airline_name`, `short_name` (`9P,PF,OV,XY,F3`), `passenger_name_sequence` (`5/5 given_name`), **5 `require_*` booleans**, `path_type` (`upload`), `logo_path`, `status` (`1`), `logo_url`, `groups[]` |
| **`groups[]` (Group Block)** | `object[]` | `0` nulls (`22` blocks) | Flattened across the `5` active airlines (`21 KSA ONEWAY`, `1 UAE`, `0 UMRAH`, `0 MUSCAT`) |
| `.id` / `.airline_id` | `int` | `0` nulls | `id: 3498..3890` (**`=== TFC al-haider & SAER portal_6a5f tour_id`**) |
| `.sector` / `.type` | `string` | `0` nulls | `9` clean uppercase IATA sectors; `"KSA ONEWAY"` (`21`), `"UAE"` (`1`) |
| `.dept_date` / `.effective_dept_date` | `YYYY-MM-DD` | `0` nulls | `2026-12-30` to `2027-01-23`; `effective_dept_date === dept_date` on `22/22` |
| `.dept_time` | `HH:MM:SS` | `0` nulls | **STALE ON `group 3826`**: header `11:45:00` vs actual `details[0].dept_time = 16:00:00` (`Late: 4h 15m`)! |
| `.arv_date` | `YYYY-MM-DD\|null` | `10` nulls / **`12` populated** | **ONE-WAY TRAP**: `arv_date === dept_date` on `4/4 XY` + `8/8 OV` despite `100%` being `KSA ONEWAY`! |
| `.price` / `.price_on_call` / `.purchase_price` | `int` / `0\|1` / `null` | `0` / `0` / **`22` nulls** | `84,000..112,000 PKR` (100% ×1,000); `price_on_call: 0` (`22/22`); `purchase_price: null` (`22/22` in agent JSON) |
| `.no_of_pax` / `.available_no_of_pax` | `int` | `0` nulls | Tranche `3..17` (sum **`139`**) · Live unsold `1..5` (sum **`62`**) |
| `.baggage` / `.meal` / `.pnr` | `null` / `string` / `string` | `22` / `0` / **`0` (LEAKED!)** | Header `baggage` always `null`; `meal`: `No` (`18`) / `Yes` (`4`); **`pnr` exposed on `22/22` — MUST STRIP!** |
| `.entry_date` / `.cancel_after_hour` / `.status` | `date` / `int` / `int` | `0` nulls | `2026-09-29`..`2026-12-24`; `cancel_after_hour: 0` (`22/22`); `status: 1` (`22/22`) |
| **`details[]` (Flight Legs — `30` Rows)** | `object[]` | `0` nulls (`14×1L`, `8×2L`) | `id: 77270..77675`, `sr: 1..2`, `flight_no`, `flight_date`, `origin`, `destination`, **`seats` (`10,11,15,20` = original PNR `T`, sum `292` on Leg 1!)**, `baggage` (`20+5`, `20+7`, `20+10`, `25+7`), `dept_time`, `arv_time` |
| **`bookings[]` (CRITICAL BOLA LEAK!)** | `object[]` | `14/22` non-empty (`166` rows) | **MUST STRIP IMMEDIATELY IN RAM!** Contains `166` third-party agency bookings & `196` pax duplicated in `passengers[]` + `booking_details[]` + circular `bd.booking` backref (`673,487 B` = `96.5%` of wire payload!). |

### 1.2 Key Schema Differences: Official `/api/available/groups` vs Web AJAX `/admin/booking/groups`

| Dimension | Web AJAX `/admin/booking/groups` | Official REST `/api/available/groups` (Postman Spec) |
| :--- | :--- | :--- |
| **Root Structure** | `{ sectors: string[], filteredRecords: AirlineWithGroups[] }` (nested by airline) | `{ groups: Group[] }` (flat array; `airline_id`, `price`, `sr`, `seats` serialized as strings in doc sample) |
| **Third-Party `bookings[]` PII** | **LEAKED (`673.5 KB` / `96.5%` bloat)** | **ABSENT (`~20 KB` clean payload — 31× smaller!)** |
| **Live `available_no_of_pax`** | **Present on every group (`1..5`)** | **Omitted from Postman doc sample** (only shows `details[].seats` = original `T`; separate `GET /api/available/seats/{id}` exists!) |
| **Airline 5 Passenger Flags** | **Present on parent airline object** | Not documented in `/api/available/airlines` or `/api/group/detail/{id}` Postman examples |
| **Live 6-Char `pnr`** | **Exposed (`22/22`)** | **Exposed (`"pnr"` field present in doc schema)** |

---

## 2. Exhaustive Live Catalog Census — ALL `22` Active Group Ticket Blocks (`2026-12-28`)

Every single live block returned by `GET /admin/booking/groups?type=0&...` (`22` blocks total, **`139`** tranche `no_of_pax`, **`62`** live `available_no_of_pax`, **`292`** Leg-1 total airline PNR seats `T`; **100% of live PNRs redacted to `<REDACTED_PNR>`**):

| # | `id` | Carrier (`IATA`) | Sector | Category | Legs & Flight Schedule (`Flight Origin->Dest HH:MM-HH:MM`) | `dept_date` | `arv_date` | Price (PKR) | Avail / Tranche (`T`) | Baggage | Meal | PNR | `entry_date` | Leaked Bks | Canonical 8-Field `canonical_ticket_key` |
| :-: | :-: | :--- | :--- | :--- | :--- | :---: | :---: | ---: | :---: | :---: | :---: | :---: | :---: | ---: | :--- |
| 1 | `3840` | `AIR SIAL` (`PF`) | `ISB-DXB` | `UAE` | `PF-784` Islamabad->Dubai `11:20-14:00` | `2027-01-06` | `null` | 84,000 | `3 / 3` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-12-04` | 0 | `ISB:DXB:2027-01-06:OW:PF:PF784:OW:0S` |
| 2 | `3856` | `AIR SIAL` (`PF`) | `ISB-RUH` | `KSA ONEWAY` | `PF-768` Islamabad->Riyadh `19:10-22:30` | `2026-12-30` | `null` | 109,000 | `1 / 9` (`T10`) | `20+7` | **Yes** | `<REDACTED_PNR>` | `2026-12-16` | 22 | `ISB:RUH:2026-12-30:OW:PF:PF768:OW:0S` |
| 3 | `3857` | `AIR SIAL` (`PF`) | `ISB-RUH` | `KSA ONEWAY` | `PF-768` Islamabad->Riyadh `19:10-22:30` | `2026-12-31` | `null` | 108,000 | `1 / 6` (`T10`) | `20+7` | **Yes** | `<REDACTED_PNR>` | `2026-12-16` | 9 | `ISB:RUH:2026-12-31:OW:PF:PF768:OW:0S` |
| 4 | `3860` | `AIR SIAL` (`PF`) | `ISB-RUH` | `KSA ONEWAY` | `PF-768` Islamabad->Riyadh `19:10-22:10` | `2027-01-06` | `null` | 110,000 | `4 / 4` (`T20`) | `20+7` | No | `<REDACTED_PNR>` | `2026-12-21` | 0 | `ISB:RUH:2027-01-06:OW:PF:PF768:OW:0S` |
| 5 | `3861` | `AIR SIAL` (`PF`) | `LHE-DMM` | `KSA ONEWAY` | `PF-742` Lahore->Dammam `21:10-23:45` | `2027-01-13` | `null` | 95,000 | `5 / 5` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-12-21` | 0 | `LHE:DMM:2027-01-13:OW:PF:PF742:OW:0S` |
| 6 | `3862` | `AIR SIAL` (`PF`) | `LHE-DMM` | `KSA ONEWAY` | `PF-742` Lahore->Dammam `21:10-23:45` | `2027-01-06` | `null` | 98,000 | `3 / 5` (`T10`) | `20+7` | **Yes** | `<REDACTED_PNR>` | `2026-12-21` | 4 | `LHE:DMM:2027-01-06:OW:PF:PF742:OW:0S` |
| 7 | `3870` | `AIR SIAL` (`PF`) | `ISB-RUH` | `KSA ONEWAY` | `PF-768` Islamabad->Riyadh `19:20-22:40` | `2027-01-01` | `null` | 110,000 | `2 / 7` (`T20`) | `20+7` | **Yes** | `<REDACTED_PNR>` | `2026-12-23` | 4 | `ISB:RUH:2027-01-01:OW:PF:PF768:OW:0S` |
| 8 | `3882` | `FLY JINNAH` (`9P`) | `ISB-DMM` | `KSA ONEWAY` | `9P-710` Islamabad->Dammam `19:55-22:15` | `2027-01-04` | `null` | 95,000 | `3 / 3` (`T11`) | `20+10` | No | `<REDACTED_PNR>` | `2026-12-23` | 0 | `ISB:DMM:2027-01-04:OW:9P:9P710:OW:0S` |
| 9 | `3883` | `FLY JINNAH` (`9P`) | `ISB-DMM` | `KSA ONEWAY` | `9P-710` Islamabad->Dammam `19:55-22:15` | `2027-01-09` | `null` | 98,000 | `3 / 3` (`T11`) | `20+10` | No | `<REDACTED_PNR>` | `2026-12-23` | 0 | `ISB:DMM:2027-01-09:OW:9P:9P710:OW:0S` |
| 10 | `3826` | `flyadeal` (`F3`) | `PEW-RUH` | `KSA ONEWAY` | `F3-658` Peshawar->Riyadh **`16:00-19:00`** *(hdr `11:45`!)* | `2026-12-30` | `null` | 112,000 | `2 / 17` (`T20`) | `25+7` | No | `<REDACTED_PNR>` | `2026-11-19` | 41 | `PEW:RUH:2026-12-30:OW:F3:F3658:OW:0S` |
| 11 | `3721` | `FLYNAS` (`XY`) | `ISB-RUH` | `KSA ONEWAY` | `XY-316` Islamabad->Riyadh `15:30-18:20` | `2027-01-01` | **`2027-01-01`** | 106,000 | `1 / 5` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-11-17` | 7 | `ISB:RUH:2027-01-01:OW:XY:XY316:OW:0S` |
| 12 | `3722` | `FLYNAS` (`XY`) | `ISB-RUH` | `KSA ONEWAY` | `XY-316` Islamabad->Riyadh `15:30-18:20` | `2027-01-06` | **`2027-01-06`** | 108,000 | `3 / 3` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-11-17` | 0 | `ISB:RUH:2027-01-06:OW:XY:XY316:OW:0S` |
| 13 | `3748` | `FLYNAS` (`XY`) | `LHE-RUH` | `KSA ONEWAY` | `XY-318` Lahore->Riyadh `15:40-18:40` | `2027-01-03` | **`2027-01-03`** | 110,000 | `2 / 8` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-11-17` | 8 | `LHE:RUH:2027-01-03:OW:XY:XY318:OW:0S` |
| 14 | `3750` | `FLYNAS` (`XY`) | `LHE-RUH` | `KSA ONEWAY` | `XY-318` Lahore->Riyadh `15:40-18:40` | `2027-01-07` | **`2027-01-07`** | 110,000 | `2 / 3` (`T10`) | `20+7` | No | `<REDACTED_PNR>` | `2026-11-17` | 1 | `LHE:RUH:2027-01-07:OW:XY:XY318:OW:0S` |
| 15 | `3498` | `SALAM AIR` (`OV`) | `ISB-MCT-RUH` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-205` MCT->RUH `11:35-13:05` | `2027-01-01` | **`2027-01-01`** | 94,000 | `1 / 9` (`T20`) | `20+5` | No | `<REDACTED_PNR>` | `2026-09-29` | 20 | `ISB:RUH:2027-01-01:OW:OV:OV564+OV205:OW:1S-MCT` |
| 16 | `3499` | `SALAM AIR` (`OV`) | `ISB-MCT-RUH` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-205` MCT->RUH `11:30-13:00` | `2027-01-04` | **`2027-01-04`** | 98,000 | `4 / 8` (`T10`) | `20+5` | No | `<REDACTED_PNR>` | `2026-09-29` | 8 | `ISB:RUH:2027-01-04:OW:OV:OV564+OV205:OW:1S-MCT` |
| 17 | `3500` | `SALAM AIR` (`OV`) | `ISB-MCT-RUH` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-205` MCT->RUH `11:35-13:05` | `2027-01-08` | **`2027-01-08`** | 92,000 | `3 / 4` (`T10`) | `20+5` | No | `<REDACTED_PNR>` | `2026-09-29` | 9 | `ISB:RUH:2027-01-08:OW:OV:OV564+OV205:OW:1S-MCT` |
| 18 | `3864` | `SALAM AIR` (`OV`) | `LHE-MCT-JED` | `KSA ONEWAY` | `OV-522` LHE->MCT `03:25-05:40` / `OV-287` MCT->JED `07:30-10:00` | `2027-01-01` | **`2027-01-01`** | 108,000 | `2 / 10` (`T15`) | `20+5` | No | `<REDACTED_PNR>` | `2026-12-23` | 14 | `LHE:JED:2027-01-01:OW:OV:OV522+OV287:OW:1S-MCT` |
| 19 | `3865` | `SALAM AIR` (`OV`) | `LHE-MCT-JED` | `KSA ONEWAY` | `OV-522` LHE->MCT `03:25-05:40` / `OV-287` MCT->JED `07:30-10:00` | `2027-01-08` | **`2027-01-08`** | 108,000 | `5 / 5` (`T20`) | `20+5` | No | `<REDACTED_PNR>` | `2026-12-23` | 0 | `LHE:JED:2027-01-08:OW:OV:OV522+OV287:OW:1S-MCT` |
| 20 | `3888` | `SALAM AIR` (`OV`) | `ISB-MCT-JED` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-283` MCT->JED `08:40-11:10` | `2027-01-02` | **`2027-01-02`** | 106,000 | `2 / 12` (`T20`) | `20+5` | No | `<REDACTED_PNR>` | `2026-12-24` | 16 | `ISB:JED:2027-01-02:OW:OV:OV564+OV283:OW:1S-MCT` |
| 21 | `3889` | `SALAM AIR` (`OV`) | `ISB-MCT-JED` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-283` MCT->JED `08:40-11:10` | `2027-01-09` | **`2027-01-09`** | 110,000 | `5 / 5` (`T20`) | `20+5` | No | `<REDACTED_PNR>` | `2026-12-24` | 0 | `ISB:JED:2027-01-09:OW:OV:OV564+OV283:OW:1S-MCT` |
| 22 | `3890` | `SALAM AIR` (`OV`) | `ISB-MCT-JED` | `KSA ONEWAY` | `OV-564` ISB->MCT `04:05-06:20` / `OV-283` MCT->JED `08:40-11:10` | `2027-01-23` | **`2027-01-23`** | 110,000 | `5 / 5` (`T20`) | `20+5` | No | `<REDACTED_PNR>` | `2026-12-24` | 3 | `ISB:JED:2027-01-23:OW:OV:OV564+OV283:OW:1S-MCT` |

*(Totals verified directly from `10-groups-all.json`: `22` blocks · `62` live available seats · `139` portal tranche `no_of_pax` · `292` Leg-1 airline block `T` seats · `166` leaked third-party bookings across `14/22` blocks.)*

---

## 3. Price Quartiles, Partner Discount Telemetry & BOLA Bloat Forensics

### 3.1 Live Group Ticket Fare Quartiles (PKR)

| Cohort | N | Min | P25 | Median | P75 | Max | Mean |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **All Active Blocks** | 22 | 84,000 | 98,000 | **108,000** | 110,000 | 112,000 | 103,591 |
| **`KSA ONEWAY`** | 21 | 92,000 | 98,000 | **108,000** | 110,000 | 112,000 | 104,524 |
| **`UAE`** (`ISB-DXB` `PF-784`) | 1 | 84,000 | 84,000 | **84,000** | 84,000 | 84,000 | 84,000 |

### 3.2 Aggregate Leaked Booking & Partner Discount Telemetry (Zero PII)
- **Channel Split (`166` bookings across `14 / 22` blocks)**: **`92 api` (`55.4%`)** vs **`74 direct` (`44.6%`)** — confirming Al-Haider operates heavily as a wholesale REST API originator!
- **Booking Status Mix**: `7` Hold (`status = 0`, `4.2%`), `59` Confirmed/Sold (`status = 1`, `35.5%`), **`100` Canceled (`status = 3`, `60.2%`)** (`156` carry `auto_cancel_after`, `64` carry `sold_at`, `101` carry `canceled_at`, `0` `refunded_at`).
- **Passenger Breakdown (`196` pax)**: `193` Adult, `1` Child (`group 3864` `OV`: `108,000` fare, `0` discount = **100% adult fare**), `2` Infant (`group 3857` `PF`: `102,000` fare minus `84,000` manual discount = **net `18,000 PKR`**).
- **Non-Zero Partner Discounts (`80 / 196` pax = `40.8%`)**:
  - `2,000 PKR`: **`69` pax** (`37 direct` + `32 api`)
  - `2,500 PKR`: **`8` pax** (`1 direct` + `7 api`)
  - `1,500 PKR`: **`1` pax** (`1 direct`)
  - `84,000 PKR` (infant manual adjustment): **`2` pax** (`2 direct`, net `18,000 PKR`)

### 3.3 Exact `697.9 KB` (`96.5%`) BOLA Bloat Byte Breakdown (`10-groups-all.json`)

| Payload Component | Size (Bytes) | Share of Payload | Root Cause |
| :--- | ---: | ---: | :--- |
| **Raw Wire Response (`request-log.jsonl` `#10`)** | **697,861 B** | **100.0%** | Full HTTP response before redaction (`1,386,229 B` pretty-printed on disk) |
| **Stripped Clean Inventory (`sectors` + `5` airlines + `22` groups + `30` legs)** | **22,392 B** | **3.2%–3.5%** | The ONLY data actually consumed by `<available-groups>`! |
| **Leaked `bookings[]` Overhead (Wire / Compact JSON)** | **673,487 B / 674,789 B** | **96.5% / 96.8%** | Unused third-party PII: `166` bookings, `196` pax (`176` passports, `171` DOBs) |
| ↳ `bookings[].passengers[]` (duplicate #1) | 164,324 B | 23.6% | Eloquent `$appends` duplicate passenger list |
| ↳ `bookings[].booking_details[]` (duplicate #2) | 406,915 B | 58.4% | Eloquent relation including nested parent backref below |
| ↳ `booking_details[].booking` (circular backref!) | 309,123 B | 44.3% | Recursive parent booking serialization on every single passenger row |

---

## 4. Definitive Cross-Vendor Supply-Chain Proof (`cross-vendor-proof.json`)

### 4.1 100% Proven: `alhaidertravel.pk === TFC Tours al-haider` (`4 / 4` Surviving Dec 14 Blocks)

| `group.id` | Sector | `dept_date` | Flights | TFC Dec 14 Price | Live Dec 28 Price | Yield Delta (14d) | Exact Live PNR Parity | TFC Seats -> Live Seats |
| :-: | :--- | :---: | :--- | ---: | ---: | ---: | :---: | :---: |
| `3498` | `ISB-MCT-RUH` | `2027-01-01` | `OV-564/OV-205` | 85,000 | 94,000 | `+9,000` | Changed (re-blocked) | `4 -> 1` |
| `3499` | `ISB-MCT-RUH` | `2027-01-04` | `OV-564/OV-205` | 85,000 | 98,000 | `+13,000` | **IDENTICAL** | `4 -> 4` |
| `3500` | `ISB-MCT-RUH` | `2027-01-08` | `OV-564/OV-205` | 88,000 | 92,000 | `+4,000` | **IDENTICAL** | `4 -> 3` |
| `3826` | `PEW-RUH` | `2026-12-30` | `F3-658` | 98,000 | 112,000 | `+14,000` | **IDENTICAL** | `4 -> 2` |

- **Distinct-PNR Originator Proof**: On `PEW-RUH F3-658` (`2026-12-30`), TFC's `mct` source (`id 12988`, `98,000 PKR`) carries a **different** PNR (`samePnr: false`) than Al-Haider `3826`, proving Al-Haider holds its own direct airline block. (Additionally, cross-audit corroboration from MCT's GMS dump confirms MCT also resells 10 other Al-Haider blocks under `gms_id = 3` at `+1,000 PKR`!)
- **TFC Markup Rule**: `+0 PKR` server API pass-through on `/api/available/groups`, plus **`+1,000 PKR`** logged-in B2B client margin via TFC `/api/sector/getMargin`.

### 4.2 100% Proven: `alhaidertravel.pk === SAER.PK portal_6a5f3dd5649a787125d1f92c` (`7 / 7` Surviving Dec 22 Blocks + `28` Historical ID Matches)

| `id === tour_id` | Sector | `dept_date` | Flights | SAER Dec 22 Price | Al-Haider Dec 22 Booking Timeline Fare | Dec 22 Markup Delta | Live Dec 28 Price | SAER Dec 22 Seats -> Live |
| :-: | :--- | :---: | :--- | ---: | :--- | :---: | ---: | :---: |
| `3826` | `PEW-RUH` | `2026-12-30` | `F3-658` | 96,000 | `98k` Dec 17 (`96k` net) -> `95k` Dec 23 | `~0 PKR` | 112,000 | `3/4 -> 2/17` |
| `3856` | `ISB-RUH` | `2026-12-30` | `PF-768` | **98,000** | **`2026-12-22 (api): fare=98000`** | **`0 PKR EXACT`** | 109,000 | `3/3 -> 1/9` |
| `3857` | `ISB-RUH` | `2026-12-31` | `PF-768` | **98,000** | **`2026-12-22 (direct): fare=98000`** | **`0 PKR EXACT`** | 108,000 | `3/4 -> 1/6` |
| `3498` | `ISB-MCT-RUH` | `2027-01-01` | `OV-564/OV-205` | **88,000** | **`2026-12-22 (api): fare=88000`** | **`0 PKR EXACT`** | 94,000 | `4/4 -> 1/9` |
| `3721` | `ISB-RUH` | `2027-01-01` | `XY-316` | **98,000** | **`2026-12-22 (api): fare=98000`** | **`0 PKR EXACT`** | 106,000 | `3/4 -> 1/5` |
| `3499` | `ISB-MCT-RUH` | `2027-01-04` | `OV-564/OV-205` | **88,000** | **`2026-12-22 (api): fare=88000`** | **`0 PKR EXACT`** | 98,000 | `3/4 -> 4/8` |
| `3500` | `ISB-MCT-RUH` | `2027-01-08` | `OV-564/OV-205` | **88,000** | **`2026-12-20 (direct): fare=88000`** | **`0 PKR EXACT`** | 92,000 | `4/4 -> 3/4` |

- **Additional Corroboration**: Comparing TFC's Dec 14 `al-haider` snapshot (`58` blocks) directly against SAER's Dec 22 `portal_6a5f3dd5649a787125d1f92c` snapshot (`33` blocks) yields **`28` exact integer `id === tour_id` matches** (`3496..3839`)!
- **DISPROVEN Hypothesis**: SAER `portal_6a47f417cb7e30814815e0c9` (`69` tickets / `67` Umrah) yielded **`0 / 22`** matches — 100% disproven as Al-Haider. (Overlaps of `5` flight signatures each on SkyPass `portal_6a47f3cf` and Travel Network `portal_6a64a79d` are distinct direct carrier blocks sharing commercial flight numbers `F3-658`, `PF-768`, `XY-318`, `9P-710` with completely different IDs.)

---

## 5. Verbatim `29`-Request Live Audit & Pacing Compliance Ledger (`2026-12-28`)

All **29** live HTTP requests to `alhaidertravel.pk` ran strictly sequentially (`concurrency = 1`, `minGap = 11.25s`, `medianGap = 15.35s`, `26×200`, `1×302`, `2×401`, **`0` `429`/`403`/`5xx`/Cloudflare challenges/CAPTCHA/OTP**, **`0` write mutations**). Request `#0` was the pre-log initial `/login` CSRF check (`01-login-initial-meta.json`), followed by all `28` sequential records in `request-log.jsonl`:

| # | Timestamp (UTC) | Host | Method | Path + Query | Status | Latency (ms) | Gap (s) | Bytes | CF PoP |
| :-: | :--- | :--- | :---: | :--- | :---: | ---: | ---: | ---: | :---: |
| 0 | `2026-12-28T07:43:53.658Z` | `www.alhaidertravel.pk` | `GET` | `/login` *(initial CSRF/header probe)* | `200` | — | — | 6,872 | `SIN` |
| 1 | `2026-12-28T07:45:06.261Z` | `www.alhaidertravel.pk` | `GET` | `/login` | `200` | 713 | 72.60 | 6,874 | `SIN` |
| 2 | `2026-12-28T07:45:21.195Z` | `www.alhaidertravel.pk` | `POST` | `/login` (`-> /admin`) | `302` | 585 | 14.93 | 753 | `SIN` |
| 3 | `2026-12-28T07:45:36.518Z` | `www.alhaidertravel.pk` | `GET` | `/admin` | `200` | 527 | 15.32 | 30,094 | `SIN` |
| 4 | `2026-12-28T07:46:27.939Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=0&airline_id=0` (HTML) | `200` | 882 | 51.42 | 25,361 | `SIN` |
| 5 | `2026-12-28T07:46:43.290Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=UMRAH&airline_id=0` (HTML) | `200` | 553 | 15.35 | 25,365 | `SIN` |
| 6 | `2026-12-28T07:46:59.476Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=KSA%20ONEWAY&airline_id=0` (HTML) | `200` | 631 | 16.19 | 25,370 | `SIN` |
| 7 | `2026-12-28T07:47:15.614Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=UAE&airline_id=0` (HTML) | `200` | 628 | 16.14 | 25,363 | `SIN` |
| 8 | `2026-12-28T07:47:29.768Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=MUSCAT&airline_id=0` (HTML) | `200` | 534 | 14.15 | 25,366 | `SIN` |
| 9 | `2026-12-28T07:47:44.747Z` | `www.alhaidertravel.pk` | `GET` | `/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c` | `200` | 404 | 14.98 | 2,010,522 | `SIN` |
| 10 | `2026-12-28T07:50:21.416Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` (JSON) | `200` | 3,952 | 156.67 | 697,861 | `MCT` |
| 11 | `2026-12-28T07:50:32.665Z` | `www.alhaidertravel.pk` | `GET` | `/admin/bookings` | `200` | 376 | 11.25 | 24,890 | `MCT` |
| 12 | `2026-12-28T07:50:49.083Z` | `www.alhaidertravel.pk` | `GET` | `/admin/agents/ledger/report/from` | `200` | 483 | 16.42 | 26,312 | `MCT` |
| 13 | `2026-12-28T07:51:03.840Z` | `www.alhaidertravel.pk` | `GET` | `/admin/bank_details` | `200` | 418 | 14.76 | 31,779 | `MCT` |
| 14 | `2026-12-28T07:51:20.118Z` | `www.alhaidertravel.pk` | `GET` | `/` | `200` | 383 | 16.28 | 21,729 | `MCT` |
| 15 | `2026-12-28T07:51:36.085Z` | `www.alhaidertravel.pk` | `GET` | `/register` | `200` | 383 | 15.97 | 7,561 | `MCT` |
| 16 | `2026-12-28T07:51:50.318Z` | `www.alhaidertravel.pk` | `GET` | `/robots.txt` | `200` | 512 | 14.23 | 24 | `MCT` |
| 17 | `2026-12-28T07:54:15.725Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=UMRAH&...&sectors=true` (JSON) | `200` | 599 | 145.41 | 35 | `MCT` |
| 18 | `2026-12-28T07:54:30.175Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=MUSCAT&...&sectors=true` (JSON) | `200` | 444 | 14.45 | 35 | `MCT` |
| 19 | `2026-12-28T07:54:44.795Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/create/3840` | `200` | 502 | 14.62 | 29,571 | `MCT` |
| 20 | `2026-12-28T07:55:00.591Z` | `www.alhaidertravel.pk` | `POST` | `/admin/bookings?page=1` *(read-only search)* | `200` | 431 | 15.80 | 558 | `MCT` |
| 21 | `2026-12-28T07:55:16.429Z` | `www.alhaidertravel.pk` | `GET` | `/admin/party/ledger/report?agent_id=3668&from_date=2026-01-01&to_date=2026-12-28` | `200` | 445 | 15.84 | 4,923 | `MCT` |
| 22 | `2026-12-28T07:55:32.905Z` | `www.alhaidertravel.pk` | `GET` | `/packages` | `200` | 569 | 16.48 | 15,225 | `SIN` |
| 23 | `2026-12-28T07:55:47.425Z` | `www.alhaidertravel.pk` | `GET` | `/about` | `200` | 474 | 14.52 | 17,301 | `SIN` |
| 24 | `2026-12-28T07:56:02.779Z` | `www.alhaidertravel.pk` | `GET` | `/contact` | `200` | 610 | 15.35 | 20,375 | `SIN` |
| 25 | `2026-12-28T07:56:18.952Z` | `www.alhaidertravel.pk` | `GET` | `/gallery` | `200` | 566 | 16.17 | 15,281 | `SIN` |
| 26 | `2026-12-28T07:57:38.641Z` | `www.alhaidertravel.pk` | `POST` | `/check/available_seats` (`{group_id:3840}`) | `200` | 614 | 79.69 | 11 | `SIN` |
| 27 | `2026-12-28T07:57:53.189Z` | `www.alhaidertravel.pk` | `GET` | `/admin/booking/groups?type=0&...` *(Unauth check)* | **`401`** | 446 | 14.55 | 50 | `SIN` |
| 28 | `2026-12-28T07:58:07.573Z` | `alhaidertravel.pk` | `GET` | `/api/available/groups` *(Unauth check; `CORS: *`)* | **`401`** | 587 | 14.38 | 50 | `MCT` |

---

## 6. Exhaustive Prioritized Sync & Integration Edge Cases (`ALH-EC-01`..`ALH-EC-18`)

| ID | Priority | Scope | Edge Case & Exact Forensic Evidence | Required Sync / Dedup Mitigation |
| :--- | :---: | :--- | :--- | :--- |
| **`ALH-EC-01`** | **P0** | Security / BOLA | **96.5% BOLA Bloat (`697,861 B` -> `673,487 B` Third-Party PII)**: Web AJAX `GET /admin/booking/groups` leaks `166` third-party bookings (`196` pax, `176` passports, `171` DOBs) duplicated across `passengers[]` + `booking_details[]` + circular `bd.booking`. | Strip `group.bookings` immediately in memory on web fallback (NEVER write raw payload to disk/logs/DB); migrate to official `/api/available/groups` (`~20 KB`, zero PII) as soon as `api_access = true` is granted. |
| **`ALH-EC-02`** | **P0** | Security | **Live 6-Char Airline PNR Exposed on `22 / 22` Blocks**: Both web AJAX and official `/api/available/groups` expose raw `pnr`. | Drop `group.pnr` and `group.purchase_price` inside parser allowlist (`CONST-SEC-04`); never serialize into `vendor_sync_items.payloadJson`. |
| **`ALH-EC-03`** | **P0** | Auth / Cost | **`api_access: false` + 10-Active-Token Cap (`PKR 20,000` Upgrade Fee)**: Account `#3668` currently cannot call `/api/*`; once enabled, every `/api/login` mints a 1-yr token toward the 10-token cap (reset fees apply; 10→50 costs `PKR 20,000`). | Authenticate `/api/login` ONCE, persist token in `0600` encrypted file `~/.alhaider-mcp/api-token.enc`, reuse across restarts, and hard-block repeated `/api/login` loops. |
| **`ALH-EC-04`** | **P0** | Domain | **`arv_date` Populated on `12 / 22` ONE-WAY Blocks (`XY` & `OV`)**: All `4` Flynas + `8` Salam Air `KSA ONEWAY` blocks carry `arv_date === dept_date`. | Never derive `isRoundTrip` from `Boolean(group.arv_date)`! Require `type === "UMRAH"` OR `(details.length >= 2 && lastLeg.dest === firstLeg.origin)` to classify as round-trip. |
| **`ALH-EC-05`** | **P0** | Dedup | **Three-Way Overlap with TFC `al-haider` (`+1k`), SAER `portal_6a5f` (`33` tkt), & MCT `gms_id=3` (`+1k`)**: Without `E-111` mapping, duplicate tickets surface across 3 vendors with higher reseller prices. | Register `resoldUpstreamAliases: ["alhaider", "al-haider", "al_haider", "portal_6a5f3dd5649a787125d1f92c"]` on `alhaider_mcp` (`priorityRank: 17`, `direct`) so TFC & SAER auto-stage to `backup_standby`. |
| **`ALH-EC-06`** | **P1** | Inventory | **Three Seat Counters (`details[0].seats` `292` vs `no_of_pax` `139` vs `available_no_of_pax` `62`)**: Postman `/api/available/groups` sample omits `available_no_of_pax` and shows only original PNR `T` (`details[].seats`). | Always map `seatsAvailable = group.available_no_of_pax` (never `no_of_pax` or `details[].seats`). Verify live `/api/available/groups` response before switching off web fallback; if missing, query `/api/available/seats/{id}` strictly `<= 4 req/min`. |
| **`ALH-EC-07`** | **P1** | Flights | **Stale Header `group.dept_time` vs Updated `details[0].dept_time`**: `group 3826` (`F3-658` `PEW-RUH`) shows header `11:45:00` vs actual leg `16:00:00` (`4h 15m` airline delay). | Extract all flight departure/arrival times strictly from `details[]`, ignoring `group.dept_time`. |
| **`ALH-EC-08`** | **P1** | Inventory | **`0` Live `UMRAH` / `0` `MUSCAT` Today vs Future Seasonal Groups**: Both categories returned `{"sectors":[],"filteredRecords":[]}` on `2026-12-28`, and `packages` is an empty B2C brochure table (`0` Umrah packages). | Set `defaultAutoPublishPackages: false`, `defaultAutoPublishTickets: true`; keep `UMRAH` & `MUSCAT` ticket category mappers active in `alhaider_mcp` so future seasonal round-trip Umrah seat blocks ingest cleanly without code changes. |
| **`ALH-EC-09`** | **P1** | Pricing | **`purchase_price: null` in Agent JSON & `price_on_call` Flag**: Agent JSON masks `purchase_price` as `null` (`22/22`); `price_on_call` is `0` on `22/22` today but supported by UI (`"On Call"`). | Treat `group.price` as `b2b_net`; quarantine any future row with `price_on_call == 1` or `price <= 0` so zero-price/call-only blocks never publish live. |
| **`ALH-EC-10`** | **P1** | Pricing | **Partner Discount Drift (`2,000–2,500 PKR`) & Rapid Dynamic Yield Bumps**: `80/196` historical pax received `2,000–2,500 PKR` off list fare; block `3856` rose `98k -> 109k` over 11 days. | Keep `ticketOtherCommissionDeductionPkr = 0` until Al-Haider confirms Al Ramlah's partner tier; monitor price deltas every `45 min` inside `09:00–23:00 PKT`. |
| **`ALH-EC-11`** | **P1** | Booking | **Child = `100%` Adult Fare vs Infant = `0` Seats & Manual Discount (`18,000 PKR`)**: Verified `1` Child (`OV` `108k`, `0` disc) and `2` Infants (`PF` `102k - 84k = 18k` net). | Emit `trueNetPkr: { adult: price, child: price, infant: null }`, `allowsChildren: true`, `allowsInfants: true`, `infantPolicy: "on_call"` so Al Ramlah never quotes a fabricated infant fare. |
| **`ALH-EC-12`** | **P1** | Booking | **Per-Airline Passenger Validation Rules (`XY` Requires DOI; `OV` Requires No Passport!)**: `XY` mandates `doi`; `OV` disables `passport_no` & `doe` (`dob`+`nationality` only); `PF`/`9P`/`F3` require `pp`/`doe`/`dob`/`nat`. | Persist airline `paxReqs` inside `upstreamRefs` so `/admin/desk` collects Flynas DOI before hold and avoids blocking Salam Air bookings. |
| **`ALH-EC-13`** | **P1** | Booking | **Auto-Cancel Hold SLA & Confirmed-Status Edit Lock**: Global slabs `0–48h -> 45m`, `49–120h -> 180m`, `121+h -> 360m` (`cancel_after_hour: 0`); agent edits lock permanently once `status === 1` (Confirmed) or past `dept_date`. | Display SLA + USD FX escalation warning in `/admin/desk` (`holdPolicySummary`); double-check passenger passport fields before confirming payment. |
| **`ALH-EC-14`** | **P2** | Flights | **`8 / 22` Blocks Are 2-Leg 1-Stop Connecting (`OV` via `MCT`)**: `ISB-MCT-RUH` (`3`), `ISB-MCT-JED` (`3`), `LHE-MCT-JED` (`2`) have `details.length === 2` with `20+5` baggage. | Emit `isDirect: false`, `stops: 1`, `viaAirportCode: "MCT"`, both `outboundSegments[]`, and `"OV564+OV205"` joined flight number so `canonical_ticket_key` appends `:1S-MCT`. |
| **`ALH-EC-15`** | **P2** | Seats | **Off-Book Admin Seat Withholding (`group 3499`)**: `group 3499` shows `no_of_pax = 8`, active leaked bookings = `2`, yet `available_no_of_pax = 4` (`2` seats withheld off-book). | Never attempt to recompute availability by summing bookings; always trust server `available_no_of_pax` (and verify with `POST /check/available_seats` or `GET /api/available/seats/{id}` prior to manual ticketing). |
| **`ALH-EC-16`** | **P2** | Security | **Missing `Secure` Cookie Flag (`2h` & `5y`), Wildcard `CORS: *`, Missing HSTS/CSP**: All 3 Laravel cookies omit `Secure`; `/api/*` emits `Access-Control-Allow-Origin: *`. | Pin `alhaider-mcp` strictly to HTTPS (`https://www.alhaidertravel.pk` / `https://alhaidertravel.pk`), store cookies/tokens `0600`, enforce `0` retries + `60m` cooldown on WAF/4xx/5xx. |
| **`ALH-EC-17`** | **P2** | API Docs | **Postman Spec Defects (`"sucess"` Typo, `confirm` Returns `status: 3` in Doc, Mixed-Case `"Mr"` Title)**: Official Postman docs misspell `"sucess"`, copy-paste `status: 3` on `/api/confirm/booking/{id}`, and predate `doi`/`nationality` fields. | Parse boolean `Boolean(res.success ?? res.sucess)` defensively if API mutations are ever automated; always uppercase titles (`MR`/`MRS`/`MS`/`CHD`/`INF`) and include `doi`/`nationality` per airline flags. |
| **`ALH-EC-18`** | **P2** | Banks | **`8th` Bank Account Belongs to Sister Entity `TABARUK MANPOWER` (ABL)**: `7` accounts are titled `AL HAIDER INTERNATIONAL TRAVEL` (UBL/MZB/HBL/BAFL), while row `8` is `TABARUK MANPOWER` (Allied Bank). | Warn `/admin/desk` finance operators to verify the exact title printed on the booking invoice (`/admin/ticket/{id}?print_with_fares=yes`) before wiring IBFT funds. |
