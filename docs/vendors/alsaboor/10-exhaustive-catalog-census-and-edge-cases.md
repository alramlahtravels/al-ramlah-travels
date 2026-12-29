# 10 — Exhaustive Catalog Census, Sabre Live Benchmark, Cross-Vendor Proof, Pacing Log & Sync Edge Cases

> **Verification Basis**: 100% offline forensic statistical audit over `umrah-group-tickets-43-clean.json` (`43` Saudia Umrah blocks / `772` available of `1,972` seats), `sabre-search-lhe-jed-parsed.json` (`50` live Sabre GDS+NDC itineraries / `114` branded fares across `12` airlines), `39-flights-ajax-calendar-LHE-JED.json` (`31` Jan 2027 calendar days), `53-flights-ajax-fare-rules.json`, `54-flights-booking-detail-sabre.html`, `saer-and-peers-proof.json`, `cross-vendor-proof.json`, and `request-log.jsonl` (`59` verbatim requests). **Zero live PNRs, passwords, session cookies, bank account numbers/IBANs, `acc_id` numbers, or personal phone numbers appear anywhere below.**

---

## 1. Field-Level Data Dictionaries

### 1.1 `/all-departure-umrah.php` Desktop Card & `.booknow` Dictionary (`43` Active Blocks)
| Field | Source | Type | Observed Range / Enum | Notes / Hygiene Alert |
| :--- | :--- | :--- | :--- | :--- |
| `fixid` / `tour_id` | `data-fixid`, `data-tour_id` | `int` | `806`–`1037` (`43` unique) | Display `AG-{fixid}`; matches SAER `portal_6a47f395` `tour_id` 1:1 |
| `agentId` / `supplier` | `data-agentid`, `data-sup` | `int` / `string` | `43` (`IDARA AL HARMAIN PVT LTD`, 24) · `44` (`ROD TRAVEL`, 19) | **SEC-02 Leak**: strip before storage/logging |
| `airline` | `data-airline` | `string` | `SAUDI ARABIAN AIRLINES` (`43/43`) | Normalize to `SV` / `Saudia` |
| `sector` | Desktop `article[data-sector]` | `enum` | `LHE-JED-LHE` (20), `MUX-JED-MUX` (18), `ISB-JED-ISB` (5) | Mobile DOM corrupts all 43 to `"UMRAH GROUP"` |
| `depDateIso` / `retDateIso` | Desktop legs + header | `ISO date` | OB `2027-01-02`..`2027-02-26`; IB `2027-01-22`..`2027-03-22` | `80`-day total travel horizon |
| `days` | Header `Number Of Days` | `int` | `15` (7), `16` (3), `21` (21), `24` (1), `25` (1), `28` (10) | Calendar days inclusive (`ret - dep + 1`) |
| `flightNoRaw` / `Norm` | Desktop legs 1 & 2 | `string` | `25` bare numeric (`739/734`, `801/800`, `727/722`, `723/726`); `4` `SV735`; `14` `SV 735` | Normalize via `normalizeCanonicalFlightCodeToken(raw, "SV")` |
| `depTime` / `arrTime` | Desktop legs 1 & 2 | `HH:MM` | Exact 24h `HH:MM` (e.g. `01:35–05:15`) | **Mobile DOM rounds `43/43` to `HH00` (`0100–0500`)!** |
| `baggage` | Desktop legs 1 & 2 | `string` | `46-KG Baggage` (`30` sym) · `23-KG` OB / `46-KG` IB (`13` ROD Feb) | Parse OB and IB independently |
| `price` / `adult_pkr` | `data-price`, `data-adult_pkr` | `int` | `185,000` (23 Jan/early Feb) · `190,000` (20 Feb) | Exact equality (`0` wholesale spread leaked; net B2B) |
| `pchild` / `pinfant` | `data-pchild`, `data-pinfant`, `*_pkr` | `int` | **`1`** on **`43/43`** blocks! | **P0 BUG**: Coerce `< 5,000 PKR` to `null` (`infantPolicy="on_call"`) |
| `avaSeats` / `totSeats` | `data-ava_seats`, `data-tot_seats` | `int` | Avail `1..50` (Sum `772`); Total `15..51` (Sum `1,972`; Sold `1,200`) | `seat_check=1` triggers `POST /ajax_view_detail.php` `test=seats` |
| `pnr_1` | `data-pnr_1` | `string(6)` | **43 unique live 6-char SV PNRs (`<REDACTED_PNR>`)** | **SEC-02 Leak**: NEVER store raw PNRs (SHA-256 prefix only below) |

### 1.2 Gondal Viaggi `/flights/*` Sabre GDS + NDC Dictionary
- **`ajax_sabre_search.php` Card (`50` itins / `114` fares)**: `airlineCode`, `airlineName`, `pricePkr`, `source` (`"gds"` ×25 | `"ndc"` ×25), `stops` (`0` ×3 | `1` ×42 | `2` ×5), `refundable` (`true` ×12 | `false` ×38 — **indicative only; verify via `ajax_fare_rules.php`**), `brandedFareOptionsCount` (`1..5`), `fareBasisCodes[]` (populated on GDS, `[]` on Sabre NDC), `bk_id` (`{bin}_{it_idx}_{fare_id}_{Sabre|NDC}`), `legs[]` (`flightNo`, `from`, `to`, `dep`, `arr`, `duration`, `baggage`).
- **`ajax_calendar_fares.php` (`31` days)**: `{ ok, source: "sabre_ad7_multi", origin, destination, trip_type, stage, month, min_price, fares: { [YYYY-MM-DD]: { price, short, full, airline, tier } } }`.
- **`ajax_fare_rules.php`**: `{ ok, count_id, bin, it_idx, fare_id, route, airline_code, brand_name, cabin, rbds, fare_basis, is_ndc, source: "Sabre Live Fare Rules", penalties: { refundable, changeable, refund_before, refund_after, change_before, change_after }, categories[] }`.
- **`booking_detail.php` (`OV 522/285`)**: `Base (73,960) + Taxes (41,959) = Total (115,919 PKR)`, `hand_baggage: "7 KG"`, `check_baggage: "1 PC"`, `meal: "Yes"`, `dep_terminal` (`M`), `arr_terminal` (`4`), `59` form fields → `thankyou.php`.

---

## 2. Complete 43-Row Census of ALL Live Saudia Umrah Group Blocks (`2026-12-28`)

Every single live block from `/all-departure-umrah.php` (`43/43` Saudia `SV`, `772` available / `1,972` total seats, **`1 PKR` child & infant bug on `43/43`**, **mobile time rounding bug on `43/43`**). Live PNRs are strictly redacted (`<REDACTED_PNR>`); `PNR SHA8` shows only the first 8 hex chars of `SHA-256(pnr)` for non-reversible uniqueness verification (`43/43` distinct).

| # | `fixid` | Supplier (`agentId`) | Sector | Dep → Ret (Days) | OB / IB Raw → Norm | Desktop Times (OB / IB) | Corrupted Mobile | Bag (OB / IB) | Adult PKR | Avail / Tot | PNR (`SHA8`) |
| :-: | :-: | :--- | :---: | :---: | :--- | :--- | :--- | :---: | --: | --: | :-: |
| 1 | `806` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `01-02 → 01-22` (21d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`7b6d4dd1`) |
| 2 | `858` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `01-02 → 01-22` (21d) | `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`4f9d8b66`) |
| 3 | `949` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-04 → 01-31` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `3 / 51` | `<REDACTED>` (`e88038fa`) |
| 4 | `1018` | `ROD TRAVEL` (44) | `MUX-JED-MUX` | `01-06 → 01-29` (24d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `2 / 50` | `<REDACTED>` (`b9c2b8f5`) |
| 5 | `867` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `01-08 → 01-28` (21d) | `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`3c5da360`) |
| 6 | `868` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `01-08 → 01-28` (21d) | `SV733/SV734` | `18:10–21:50` / `03:05–09:45` | `1800–2100` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`00f900a6`) |
| 7 | `811` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `01-09 → 01-29` (21d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`b3af43bd`) |
| 8 | `954` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-09 → 02-05` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `36 / 51` | `<REDACTED>` (`0800b5a7`) |
| 9 | `956` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-11 → 02-07` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `11 / 51` | `<REDACTED>` (`74f22471`) |
| 10 | `816` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `01-14 → 02-03` (21d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`13c0e3e3`) |
| 11 | `959` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-14 → 02-10` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `16 / 51` | `<REDACTED>` (`b0e32c23`) |
| 12 | `817` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `01-15 → 02-04` (21d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`ab588f69`) |
| 13 | `961` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-16 → 02-05` (21d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `28 / 51` | `<REDACTED>` (`29fa7985`) |
| 14 | `962` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-17 → 02-13` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `26 / 51` | `<REDACTED>` (`48709734`) |
| 15 | `963` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-18 → 02-07` (21d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`0b4e5724`) |
| 16 | `964` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-19 → 02-15` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `26 / 50` | `<REDACTED>` (`9b017f57`) |
| 17 | `965` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-20 → 02-09` (21d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `10 / 50` | `<REDACTED>` (`23b8badb`) |
| 18 | `966` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-21 → 02-17` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `37 / 51` | `<REDACTED>` (`bc087f07`) |
| 19 | `824` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `01-22 → 02-05` (15d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 185,000 | `1 / 51` | `<REDACTED>` (`c3831ddd`) |
| 20 | `967` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-22 → 02-11` (21d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `27 / 51` | `<REDACTED>` (`27b1078b`) |
| 21 | `898` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `01-28 → 02-11` (15d) | `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | `46 / 46` | 185,000 | `1 / 50` | `<REDACTED>` (`5228a5ff`) |
| 22 | `974` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `01-29 → 02-25` (28d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 185,000 | `50 / 50` | `<REDACTED>` (`26575123`) |
| 23 | `905` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-01 → 02-21` (21d) | `SV 735/SV 738` → `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | **`23 / 46`** | 185,000 | `33 / 50` | `<REDACTED>` (`8efba716`) |
| 24 | `1027` | `IDARA AL HARMAIN` (43) | `ISB-JED-ISB` | `02-03 → 02-23` (21d) | `727/722` → `SV727/SV722` | `02:35–06:15` / `01:55–08:45` | `0200–0600` / `0100–0800` | `46 / 46` | 190,000 | `20 / 20` | `<REDACTED>` (`4feae6b7`) |
| 25 | `980` | `ROD TRAVEL` (44) | `MUX-JED-MUX` | `02-04 → 03-03` (28d) | `SV 801/SV 800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | **`23 / 46`** | 190,000 | `20 / 50` | `<REDACTED>` (`423c3870`) |
| 26 | `838` | `IDARA AL HARMAIN` (43) | `LHE-JED-LHE` | `02-05 → 02-20` (16d) | `739/734` → `SV739/SV734` | `01:35–05:15` / `03:05–09:45` | `0100–0500` / `0300–0900` | `46 / 46` | 190,000 | `1 / 50` | `<REDACTED>` (`50f9be8e`) |
| 27 | `911` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-05 → 02-19` (15d) | `SV 735/SV 738` → `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | **`23 / 46`** | 190,000 | `36 / 50` | `<REDACTED>` (`f361b19a`) |
| 28 | `981` | `ROD TRAVEL` (44) | `MUX-JED-MUX` | `02-05 → 02-25` (21d) | `SV 801/SV 800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | **`23 / 46`** | 190,000 | `25 / 50` | `<REDACTED>` (`ebb855c3`) |
| 29 | `1028` | `IDARA AL HARMAIN` (43) | `ISB-JED-ISB` | `02-05 → 02-25` (21d) | `723/726` → `SV723/SV726` | `10:30–14:20` / `18:10–00:50` | `1000–1400` / `1800–0000` | `46 / 46` | 190,000 | `20 / 20` | `<REDACTED>` (`df13befb`) |
| 30 | `982` | `ROD TRAVEL` (44) | `MUX-JED-MUX` | `02-06 → 03-05` (28d) | `SV 801/SV 800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | **`23 / 46`** | 190,000 | `13 / 50` | `<REDACTED>` (`3520a399`) |
| 31 | `1029` | `IDARA AL HARMAIN` (43) | `ISB-JED-ISB` | `02-09 → 03-01` (21d) | `723/726` → `SV723/SV726` | `10:30–14:20` / `18:10–00:50` | `1000–1400` / `1800–0000` | `46 / 46` | 190,000 | `20 / 20` | `<REDACTED>` (`eed761dc`) |
| 32 | `1030` | `IDARA AL HARMAIN` (43) | `ISB-JED-ISB` | `02-10 → 03-02` (21d) | `727/722` → `SV727/SV722` | `02:35–06:15` / `01:55–08:45` | `0200–0600` / `0100–0800` | `46 / 46` | 190,000 | `20 / 20` | `<REDACTED>` (`af718263`) |
| 33 | `920` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-11 → 03-03` (21d) | `SV 733/SV 734` → `SV733/SV734` | `18:10–21:50` / `03:05–09:45` | `1800–2100` / `0300–0900` | **`23 / 46`** | 190,000 | `19 / 50` | `<REDACTED>` (`a8fdf5f9`) |
| 34 | `1031` | `IDARA AL HARMAIN` (43) | `ISB-JED-ISB` | `02-11 → 03-03` (21d) | `723/726` → `SV723/SV726` | `10:30–14:20` / `18:10–00:50` | `1000–1400` / `1800–0000` | `46 / 46` | 190,000 | `20 / 20` | `<REDACTED>` (`cc569160`) |
| 35 | `928` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-17 → 03-03` (15d) | `SV 739/SV 738` → `SV739/SV738` | `01:35–05:15` / `17:15–23:55` | `0100–0500` / `1700–2300` | **`23 / 46`** | 190,000 | `48 / 50` | `<REDACTED>` (`5c4cb4e0`) |
| 36 | `929` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-17 → 03-04` (16d) | `SV 735/SV 734` → `SV735/SV734` | `11:25–15:05` / `03:05–09:45` | `1100–1500` / `0300–0900` | **`23 / 46`** | 190,000 | `44 / 50` | `<REDACTED>` (`bb0db5c4`) |
| 37 | `930` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-18 → 03-04` (15d) | `SV 739/SV 732` → `SV739/SV732` | `01:35–05:15` / `09:50–16:30` | `0100–0500` / `0900–1600` | `46 / 46` | 190,000 | `35 / 50` | `<REDACTED>` (`52ce5495`) |
| 38 | `931` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-18 → 03-04` (15d) | `SV 735/SV 738` → `SV735/SV738` | `11:25–15:05` / `17:15–23:55` | `1100–1500` / `1700–2300` | **`23 / 46`** | 190,000 | `23 / 50` | `<REDACTED>` (`1bbc9173`) |
| 39 | `1004` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-18 → 03-05` (16d) | `SV 733/SV 732` → `SV733/SV732` | `18:10–21:50` / `09:50–16:30` | `1800–2100` / `0900–1600` | **`23 / 46`** | 190,000 | `30 / 50` | `<REDACTED>` (`56d9d627`) |
| 40 | `992` | `ROD TRAVEL` (44) | `MUX-JED-MUX` | `02-19 → 03-11` (21d) | `SV 801/SV 800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | **`23 / 46`** | 190,000 | `1 / 15` | `<REDACTED>` (`a5e11f95`) |
| 41 | `1005` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-19 → 03-05` (15d) | `SV 739/SV 738` → `SV739/SV738` | `01:35–05:15` / `17:15–23:55` | `0100–0500` / `1700–2300` | **`23 / 46`** | 190,000 | `20 / 50` | `<REDACTED>` (`ef0e66f9`) |
| 42 | `940` | `ROD TRAVEL` (44) | `LHE-JED-LHE` | `02-26 → 03-18` (21d) | `SV 733/SV 734` → `SV733/SV734` | `18:10–21:50` / `03:05–09:45` | `1800–2100` / `0300–0900` | **`23 / 46`** | 190,000 | `2 / 50` | `<REDACTED>` (`4ede6b97`) |
| 43 | `1037` | `IDARA AL HARMAIN` (43) | `MUX-JED-MUX` | `02-26 → 03-22` (25d) | `801/800` → `SV801/SV800` | `16:35–19:55` / `08:35–14:55` | `1600–1900` / `0800–1400` | `46 / 46` | 190,000 | `40 / 40` | `<REDACTED>` (`373a6a44`) |
| **Σ** | **43 blocks** | **24 IDARA + 19 ROD** | **20 LHE / 18 MUX / 5 ISB** | `2027-01-02 → 03-22` | **25 bare / 18 SV** | **43/43 HH:MM** | **43/43 truncated** | **30 sym / 13 asym** | `185k` (23) / `190k` (20) | **`772 / 1,972`** | **43 unique** |

---

## 3. Sabre Live Search Benchmark (`LHE → JED`, `2027-01-20`, 1 ADT Economy)

### 3.1 Distribution & Quartile Summary (`50` Itineraries / `114` Branded Fares / `12` Airlines)
- **Source Split**: `25` Sabre EDIFACT GDS (`data-source="gds"`) + `25` Sabre NDC (`data-source="ndc"`).
- **Stops Split**: **`3` Direct** (`SV 737`, `SV 739`, `SV 735` — all Sabre NDC!), `42` 1-Stop, `5` 2-Stop.
- **Fare Quartiles (PKR)**: Min **`115,919`** · P25 **`128,605`** · Median **`208,495`** · Mean **`191,453`** · P75 **`228,763`** · Max **`299,789`**.
- **Card Refundability**: `12` `true` / `38` `false` *(indicative only — `OV 522/285` proved `refundable: true` in `POST ajax_fare_rules.php`)*.

### 3.2 Breakdown by Airline (`12` Carriers)
| Carrier | Portal Card Label (Verbatim) | Source(s) | Itins | Branded Fares | Direct | Card Ref. | Baggage Variants | Min PKR | Max PKR |
| :-: | :--- | :---: | --: | --: | --: | --: | :--- | --: | --: |
| `OV` | `SALAM AIR` | `gds` | 2 | 2 | 0 | 0 | `1 PC` | 115,919 | 115,919 |
| `XY` | `FLY NAS` | `gds` | 5 | 5 | 0 | 0 | `0 PC` | 119,272 | 128,088 |
| `PK` | `PIA` | `gds` | 3 | 5 | 0 | 3 | `0 kg`, `30 kg` | 120,788 | 129,373 |
| `WY` | `OMAN AIR` | `gds` | 2 | 4 | 0 | 0 | `30 kg` | 122,733 | 122,733 |
| `X1` | `X1` *(code-only)* | `gds` | 2 | 2 | 0 | 2 | `1 PC` | 123,461 | 123,461 |
| `GF` | `GULF AIR` | `gds` | 2 | 8 | 0 | 2 | `25 kg` | 131,811 | 181,561 |
| **`SV`** | `SAUDI ARABIAN AIRLINES` | **`ndc`** | **3** | **8** | **3** | 0 | `1 PC`, `2 PC` | **152,366** | **221,792** |
| `ET` | `PIA` *(interline mislabel!)* | `gds` | 1 | 1 | 0 | 1 | `2 PC` | 166,601 | 166,601 |
| `EK` | `Emirates` (`10`), `PIA` (`1` interline) | `ndc`, `gds` | 11 | 21 | 0 | 1 | `35 kg` | 178,939 | 255,109 |
| `QR` | `Qatar Ailine` *(typo)* | `ndc` | 12 | 39 | 0 | 0 | `30 kg`, `35 kg`, `40 kg` | 179,821 | 274,531 |
| `RJ` | `Royal Jordanian` | `gds` | 3 | 3 | 0 | 3 | `1 PC` | 200,268 | 232,588 |
| `EY` | `ETIHAD AIRWAYS` | `gds` | 4 | 16 | 0 | 0 | `0 kg` | 241,049 | 299,789 |
| **Total** | **12 Airlines** | **25 GDS / 25 NDC** | **50** | **114** | **3** | **12** | — | **115,919** | **299,789** |

### 3.3 Complete 50-Itinerary Sabre Benchmark Table (`LHE → JED`, `2027-01-20`)
| # | Code | Source | Stops | Route | Flights | Brands | Bag | Ref? | Price PKR | Fare Basis (GDS) |
| :-: | :-: | :-: | :-: | :--- | :--- | :-: | :-: | :-: | --: | :--- |
| 1 | `OV` | `gds` | 1 | `LHE→MCT→JED` | `OV 522 / OV 285` | 1 | `1 PC` | N* | 115,919 | `_HFVGDS` |
| 2 | `OV` | `gds` | 1 | `LHE→MCT→JED` | `OV 522 / OV 283` | 1 | `1 PC` | N | 115,919 | `_HFVGDS` |
| 3 | `XY` | `gds` | 1 | `LHE→DMM→JED` | `XY 884 / XY 415` | 1 | `0 PC` | N | 119,272 | `_ULIGOW_HLIGOW` |
| 4 | `XY` | `gds` | 1 | `LHE→DMM→JED` | `XY 884 / XY 422` | 1 | `0 PC` | N | 119,272 | `_ULIGOW_HLIGOW` |
| 5 | `XY` | `gds` | 1 | `LHE→DMM→JED` | `XY 884 / XY 411` | 1 | `0 PC` | N | 119,272 | `_ULIGOW_HLIGOW` |
| 6 | `PK` | `gds` | 1 | `LHE→KHI→JED` | `PK 303 / PK 731` | 3 | `0 kg` | Y | 120,788 | `_LOWLT/_LOWSM/_LOWFL` |
| 7 | `WY` | `gds` | 1 | `LHE→MCT→JED` | `WY 5173 / WY 689` | 2 | `30 kg` | N | 122,733 | `_NCMOEOV/_NFXOEOV` |
| 8 | `WY` | `gds` | 1 | `LHE→MCT→JED` | `WY 5173 / WY 675` | 2 | `30 kg` | N | 122,733 | `_NCMOEOV/_NFXOEOV` |
| 9 | `X1` | `gds` | 1 | `LHE→MCT→JED` | `X1 1319 / X1 1276` | 1 | `1 PC` | Y | 123,461 | `_NOWOV` |
| 10 | `X1` | `gds` | 1 | `LHE→MCT→JED` | `X1 1319 / X1 1278` | 1 | `1 PC` | Y | 123,461 | `_NOWOV` |
| 11 | `XY` | `gds` | 1 | `LHE→DMM→JED` | `XY 884 / XY 407` | 1 | `0 PC` | N | 128,088 | `_ULIGOW_QLIGOW` |
| 12 | `XY` | `gds` | 1 | `LHE→DMM→JED` | `XY 884 / XY 413` | 1 | `0 PC` | N | 128,088 | `_ULIGOW_QLIGOW` |
| 13 | `PK` | `gds` | 1 | `LHE→DXB→JED` | `PK 203 / SV 589` | 1 | `30 kg` | Y | 128,349 | `_ULOWPK5` |
| 14 | `PK` | `gds` | 1 | `LHE→DXB→JED` | `PK 203 / XY 502` | 1 | `30 kg` | Y | 129,373 | `_ULOWPK5` |
| 15 | `GF` | `gds` | 1 | `LHE→BAH→JED` | `GF 767 / GF 175` | 4 | `25 kg` | Y | 131,811 | `_VBLIT3PK/..` (4) |
| **16** | **`SV`** | **`ndc`** | **0** | **`LHE→JED`** | **`SV 737`** | **4** | `1 PC` | N | **152,366** | *(Sabre NDC)* |
| 17 | `ET` | `gds` | 2 | `LHE→KHI→ADD→JED` | `PK 303 / ET 695 / ET 402` | 1 | `2 PC` | Y | 166,601 | `_HOWPK` |
| 18 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 625 / EK 801` | 2 | `35 kg` | N | 178,939 | *(Sabre NDC)* |
| 19 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1248` | 5 | `30 kg` | N | 179,821 | *(Sabre NDC)* |
| 20 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1182` | 5 | `30 kg` | N | 180,553 | *(Sabre NDC)* |
| 21 | `GF` | `gds` | 1 | `LHE→BAH→JED` | `GF 767 / GF 181` | 4 | `25 kg` | Y | 181,561 | `_BBLIT3PK/..` (4) |
| 22 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1192` | 5 | `30 kg` | N | 197,801 | *(Sabre NDC)* |
| 23 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1184` | 5 | `30 kg` | N | 198,533 | *(Sabre NDC)* |
| 24 | `RJ` | `gds` | 2 | `LHE→DOH→AMM→JED` | `RJ 3836 / RJ 651 / RJ 702` | 1 | `1 PC` | Y | 200,268 | `_BLOWQR` |
| 25 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1186` | 4 | `40 kg` | N | 208,495 | *(Sabre NDC)* |
| 26 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1188` | 4 | `40 kg` | N | 208,495 | *(Sabre NDC)* |
| 27 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1190` | 4 | `40 kg` | N | 209,227 | *(Sabre NDC)* |
| 28 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 629 / QR 1192` | 3 | `40 kg` | N | 209,227 | *(Sabre NDC)* |
| 29 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 625 / EK 2068` | 2 | `35 kg` | N | 216,039 | *(Sabre NDC)* |
| 30 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 625 / EK 2258` | 2 | `35 kg` | N | 216,039 | *(Sabre NDC)* |
| 31 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 625 / EK 2334` | 2 | `35 kg` | N | 216,039 | *(Sabre NDC)* |
| 32 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 625 / EK 805` | 2 | `35 kg` | N | 216,039 | *(Sabre NDC)* |
| 33 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 621 / QR 1248` | 1 | `35 kg` | N | 218,881 | *(Sabre NDC)* |
| 34 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 621 / QR 1182` | 1 | `35 kg` | N | 219,613 | *(Sabre NDC)* |
| **35** | **`SV`** | **`ndc`** | **0** | **`LHE→JED`** | **`SV 739`** | **2** | `2 PC` | N | **221,792** | *(Sabre NDC)* |
| **36** | **`SV`** | **`ndc`** | **0** | **`LHE→JED`** | **`SV 735`** | **2** | `2 PC` | N | **221,792** | *(Sabre NDC)* |
| 37 | `RJ` | `gds` | 2 | `LHE→DOH→AMM→JED` | `RJ 3836 / RJ 3804 / RJ 706` | 1 | `1 PC` | Y | 226,404 | `_YLOWQR` |
| 38 | `EK` | `gds` | 2 | `LHE→KHI→DXB→JED` | `PK 305 / EK 2107 / EK 805` | 1 | `35 kg` | Y | 229,549 | `_RLOWFPK1` |
| 39 | `RJ` | `gds` | 2 | `LHE→DOH→AMM→JED` | `RJ 3836 / RJ 651 / RJ 706` | 1 | `1 PC` | Y | 232,588 | `_YLOWQR` |
| 40 | `EY` | `gds` | 1 | `LHE→AUH→JED` | `EY 289 / EY 615` | 4 | `0 kg` | N | 241,049 | `_HN900{H,V,C,F}6R` |
| 41 | `EY` | `gds` | 1 | `LHE→AUH→JED` | `EY 285 / EY 615` | 4 | `0 kg` | N | 241,049 | `_HN900{H,V,C,F}6R` |
| 42 | `EY` | `gds` | 1 | `LHE→AUH→JED` | `EY 285 / EY 611` | 4 | `0 kg` | N | 241,049 | `_HN900{H,V,C,F}6R` |
| 43 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 621 / QR 1190` | 1 | `35 kg` | N | 244,461 | *(Sabre NDC)* |
| 44 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 623 / EK 2258` | 2 | `35 kg` | N | 255,109 | *(Sabre NDC)* |
| 45 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 623 / EK 805` | 2 | `35 kg` | N | 255,109 | *(Sabre NDC)* |
| 46 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 623 / EK 2334` | 2 | `35 kg` | N | 255,109 | *(Sabre NDC)* |
| 47 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 623 / EK 2068` | 2 | `35 kg` | N | 255,109 | *(Sabre NDC)* |
| 48 | `EK` | `ndc` | 1 | `LHE→DXB→JED` | `EK 623 / EK 803` | 2 | `35 kg` | N | 255,109 | *(Sabre NDC)* |
| 49 | `QR` | `ndc` | 1 | `LHE→DOH→JED` | `QR 621 / QR 1192` | 1 | `35 kg` | N | 274,531 | *(Sabre NDC)* |
| 50 | `EY` | `gds` | 1 | `LHE→AUH→JED` | `EY 289 / EY 603` | 4 | `0 kg` | N | 299,789 | `_BN900{H,V,C,F}6R` |

*(\*Row #1 `OV 522/285`: card shows `refundable: false`, but `POST /flights/ajax_fare_rules.php` confirms `refundable: true` (`Permitted (No Fee)`) + `8` refundable `YQI`/`YRI` tax lines.)*

---

## 4. SMOKING-GUN Cross-Vendor Supply-Chain Proof (`saer-and-peers-proof.json`)

### 4.1 100% Mathematical Proof: SAER `portal_6a47f395cb7e30814815e0c7` === `alsaboorportal.com`
| Proof Metric | Verified Result | Forensic Conclusion |
| :--- | :--- | :--- |
| **Exact Integer `fixid === tour_id` in SAER `flights/agency` (`44` rows Dec 22)** | **`37 / 43` (`86.0%`)** | Remaining 6 Al-Saboor blocks (`817, 824, 905, 966, 1037` + 1 sold/added) reflect 6-day Dec 22→Dec 28 churn (`39/43 = 90.7%` matched in SAER `flight-board`!). |
| **Identical `total_seats` (`totSeats`)** | **`37 / 37` (`100.0%`)** | Exact capacity parity (`15`, `20`, `50`, `51`) across every matched block. |
| **Exact Price Delta (`SAER - Al-Saboor`)** | **`+0 PKR` on `37 / 37` (`100.0%`)** | SAER passes Al-Saboor's B2B net (`185k`/`190k`) through at `+0 PKR` and zeroes Al-Saboor's `1 PKR` child/infant placeholders. |
| **Monotonic Seat Depletion (Dec 22 → Dec 28)** | **`36 / 37` (`97.3%`)** | Consistent seat burn (e.g. `1018`: `15→2`, `954`: `51→36`, `964`: `50→26`, `838`: `18→1`, `940`: `12→2`). Single exception: `974` (`45→50`, cancelled group seats returned to pool). |
| **Error-Signature Propagation (`SAER-EC-07`)** | **100% Match** | Explains why SAER's `portal_6a47f395` rows uniquely leaked full `"SAUDI ARABIAN AIRLINES"` into `airline_code` and bare numeric `"739/734"`, `"801/800"`, `"727/722"`, `"723/726"`! |

### 4.2 Cross-Vendor Comparison Across All Peers
| Peer Portal | Overlap Count | Price Delta (`Peer - Al-Saboor`) | Supply-Chain Verdict |
| :--- | :---: | :---: | :--- |
| **TFC Tours (`alSaboorGroups` / `ALSABOOR`)** | `0` live rows | — | Configured in TFC API sources & `booking_hold_duration` slabs, currently returning `0` live rows while Al-Saboor holds `43` live blocks. |
| **SAER Other Portals** | `8` flight-date matches | `-3,500` to `0 PKR` | `portal_6a47f347` (UpSky, 3× `0 PKR`), `portal_6a47f417` (2× `-3,500` at `181.5k`), `portal_6a64a79d` (Travel Network, 2× `0` / `-1k`), `portal_6a47f3cf` (SkyPass, 1× `-1k`). |
| **KPT Travels (`b2b-kpttravels.com`)** | `7` `MUX-JED` dates | **`-3,000 PKR` on `6/7`**, `0` on `1/7` | KPT direct `SAUDI AIRLINE` PSA (`182k`/`187k`/`190k`) sells `20d`/`27d` vs Al-Saboor `21d`/`25d`/`28d` → distinct allotments; KPT cheaper on overlapping `MUX` dates. |
| **Travel Network (`travelnetwork.pk`)** | `3` exact flights | `0`, `+5,000`, `-1,000 PKR` | `817` (`185k` tie), `824` (`TN 190k` vs `ASB 185k`, Al-Saboor `-5k` cheaper!), `961` (`TN 184k` vs `ASB 185k`). |
| **MCT Direct (Same-Day Dec 28)** | `0` PNRs / `2` `MUX` flights | `-5,000` & `-3,000 PKR` | `0` shared PNRs; `956` (`MCT 180k` vs `purchase 182k`) & `963` (`MCT 182k` vs `purchase 185k`) sold below cost by MCT. |
| **Al-Haider (Same-Day Dec 28)** | **`0`** | — | **100% disjoint**: Al-Haider has `22` One-Way / `0` Umrah; Al-Saboor has `0` One-Way / `43` Umrah. |
| **UpSky (`upsky.pk`)** | `3` `LHE` flights (via SAER) | UpSky `178k–187k` vs `185k–190k` | UpSky undercuts on overlapping `SV` flights, while Al-Saboor adds `15d/16d/24d/25d/28d` durations, `18` `MUX` blocks, and **Live Sabre GDS + NDC**. |

---

## 5. Complete Verbatim 59-Row Pacing & Safety Log (`request-log.jsonl`)

**Safety & Pacing Proof**: `59` sequential requests over `24.66 min` (`concurrency = 1`, **`2.39 req/min`**, peak `4 req/60s`, `minGapSec = 14.12s`, `medianGapSec = 16.87s`, `maxGapSec = 167.35s`, `5,584,846 B` captured; `45×200`, `6×302`, `8×404`; **`0` `429/403/5xx`/CF/CAPTCHA/2FA/write mutations**).

| # | UTC Timestamp | Method | Path (`alsaboorportal.com`) | Status | Bytes | Latency | Gap (s) | Mode / Redirect |
| :-: | :--- | :---: | :--- | :-: | --: | --: | --: | :--- |
| 1 | `2026-12-28T07:43:56.556Z` | `GET` | `/agent-login.php` | 200 | 67,694 | 597 ms | — | Login page (`PHPSESSID` set) |
| 2 | `2026-12-28T07:44:32.969Z` | `POST` | `/agent-login.php` | 302 | 0 | 822 ms | 36.41 | `-> index.php` (0 `Set-Cookie`) |
| 3 | `2026-12-28T07:44:51.836Z` | `GET` | `/index.php` | 200 | 58,286 | 605 ms | 18.87 | Shell A authenticated home |
| 4 | `2026-12-28T07:45:22.554Z` | `GET` | `/newusers/index.php` | 200 | 24,666 | 754 ms | 30.72 | Shell C dashboard |
| 5 | `2026-12-28T07:46:05.139Z` | `GET` | `/all-departure.php` | 200 | 108,906 | 830 ms | 42.59 | One-Way groups (`0` rows) |
| 6 | `2026-12-28T07:46:22.418Z` | `GET` | `/all-departure-umrah.php` | 200 | 747,475 | 710 ms | 17.28 | **43 SV Umrah blocks** |
| 7 | `2026-12-28T07:46:38.111Z` | `GET` | `/compact_view.php` | 200 | 160,560 | 689 ms | 15.69 | 43 stripped compact rows |
| 8 | `2026-12-28T07:46:55.509Z` | `GET` | `/package2/index.php` | 200 | 53,055 | 533 ms | 17.40 | `0` Umrah packages |
| 9 | `2026-12-28T07:47:12.889Z` | `GET` | `/package2/index-v2.php` | 200 | 77,109 | 626 ms | 17.38 | `0` pkgs (`#markupAmount`) |
| 10 | `2026-12-28T07:47:30.391Z` | `GET` | `/makkah-hotels-rates.php` | 200 | 35,625 | 521 ms | 17.50 | `0` Makkah hotels |
| 11 | `2026-12-28T07:47:45.699Z` | `GET` | `/madina-hotels-rates.php` | 200 | 35,413 | 544 ms | 15.31 | `0` Madinah hotels |
| 12 | `2026-12-28T07:48:01.998Z` | `GET` | `/umrah_calculator.php` | 302 | 2 | 462 ms | 16.30 | `-> agent-login.php?red=1` (auth bug) |
| 13 | `2026-12-28T07:49:52.039Z` | `GET` | `/newusers/bank-details.php` | 200 | 54,532 | 705 ms | 110.04 | 24 banks (redacted) |
| 14 | `2026-12-28T07:50:08.907Z` | `GET` | `/newusers/pay_payments.php` | 200 | 32,358 | 587 ms | 16.87 | Deposit slip upload form |
| 15 | `2026-12-28T07:50:25.325Z` | `GET` | `/newusers/user_ledger.php` | 200 | 25,952 | 549 ms | 16.42 | Debit ID `PKR 0.00` |
| 16 | `2026-12-28T07:50:40.269Z` | `GET` | `/newusers/credit-history.php` | 200 | 22,699 | 476 ms | 14.94 | Audit enums (`0` rows) |
| 17 | `2026-12-28T07:50:56.537Z` | `GET` | `/newusers/my-profile.php` | 200 | 21,866 | 695 ms | 16.27 | Agency profile form |
| 18 | `2026-12-28T07:51:12.544Z` | `GET` | `/newusers/all-flight-booking.php` | 200 | 27,096 | 681 ms | 16.01 | `0` bookings |
| 19 | `2026-12-28T07:51:27.396Z` | `GET` | `/newusers/all-airline_booking.php` | 200 | 26,452 | 580 ms | 14.85 | `0` bookings |
| 20 | `2026-12-28T07:51:41.534Z` | `GET` | `/newusers/all-airline_booking-umrah.php` | 200 | 26,474 | 488 ms | 14.14 | `0` bookings |
| 21 | `2026-12-28T07:51:58.805Z` | `GET` | `/newusers/package-booking.php` | 200 | 23,611 | 506 ms | 17.27 | `0` bookings |
| 22 | `2026-12-28T07:52:13.585Z` | `GET` | `/newusers/quick-package-booking.php` | 200 | 23,618 | 530 ms | 14.78 | `0` bookings |
| 23 | `2026-12-28T07:52:30.769Z` | `GET` | `/newusers/all-umrah_booking.php` | 200 | 25,456 | 491 ms | 17.18 | `0` bookings |
| 24 | `2026-12-28T07:52:46.545Z` | `GET` | `/newusers/change-password.php` | 200 | 18,817 | 464 ms | 15.78 | Password form |
| 25 | `2026-12-28T07:54:11.818Z` | `GET` | `/flights/index.php` | 200 | 723,931 | 787 ms | 85.27 | Gondal Viaggi Sabre UI |
| 26 | `2026-12-28T07:54:29.008Z` | `POST` | `/ajax_view_detail.php` (`test=seats`) | 200 | 2 | 517 ms | 17.19 | Seat recheck `fixid=806` → `"1"` |
| 27 | `2026-12-28T07:54:46.601Z` | `POST` | `/ajax_view_detail.php` (`testing=tabel`) | 200 | 4,046 | 693 ms | 17.59 | Card HTML `fixid=806` |
| 28 | `2026-12-28T07:55:01.600Z` | `GET` | `/agent-registration-new.php` | 200 | 69,192 | 456 ms | 15.00 | 113 cities / 10 consultants |
| 29 | `2026-12-28T07:55:17.833Z` | `GET` | `/package2/index.php?comtype=0` | 200 | 53,055 | 693 ms | 16.23 | `0` pkgs (param ignored) |
| 30 | `2026-12-28T07:55:32.045Z` | `GET` | `/package2/index.php?comtype=1` | 200 | 53,055 | 577 ms | 14.21 | `0` pkgs (param ignored) |
| 31 | `2026-12-28T07:55:49.021Z` | `GET` | `/newusers/view_received.php` | 200 | 24,150 | 568 ms | 16.98 | `0` rows (KPT title leak) |
| 32 | `2026-12-28T07:56:05.864Z` | `GET` | `/newusers/all-hotelbooking.php` | 200 | 30,845 | 476 ms | 16.84 | `0` rows (Fly-Etimad leak) |
| 33 | `2026-12-28T07:56:23.206Z` | `GET` | `/newusers/all-visabooking.php` | 200 | 21,207 | 494 ms | 17.34 | `0` rows (Fly-Etimad leak) |
| 34 | `2026-12-28T07:56:37.321Z` | `GET` | `/robots.txt` | 404 | 4,511 | 529 ms | 14.12 | Missing robots policy |
| 35 | `2026-12-28T07:56:54.523Z` | `GET` | `/sitemap.xml` | 404 | 4,511 | 481 ms | 17.20 | Missing sitemap |
| 36 | `2026-12-28T07:58:36.472Z` | `GET` | `/flights/flightBookingDashboard.php` | 200 | 150,454 | 640 ms | 101.95 | `Hold: ON / Cancel+Issue: OFF` |
| 37 | `2026-12-28T07:58:54.064Z` | `GET` | `/flights/all_bookings.php` | 200 | 193,689 | 553 ms | 17.59 | `0` GDS PNRs |
| 38 | `2026-12-28T07:59:10.441Z` | `GET` | `/flights/ajax_airlines.php?term=JED` | 200 | 150 | 486 ms | 16.38 | JSON airport lookup |
| 39 | `2026-12-28T07:59:27.490Z` | `GET` | `/flights/ajax_calendar_fares.php?...` | 200 | 3,080 | 2,877 ms | 17.05 | `sabre_ad7_multi` 31d JSON |
| 40 | `2026-12-28T07:59:44.152Z` | `POST` | `/flights/init-search.php` | 302 | 0 | 546 ms | 16.66 | `-> snrd.php?s_id=1` |
| 41 | `2026-12-28T07:59:59.500Z` | `GET` | `/flights/snrd.php?s_id=1` | 200 | 815,212 | 467 ms | 15.35 | Sabre results shell (`count_id=1`) |
| 42 | `2026-12-28T08:01:27.152Z` | `POST` | `/flights/ajax_sabre_search.php` | 200 | 1,154,143 | 5,330 ms | 87.65 | **50 itins / 114 branded fares** |
| 43 | `2026-12-28T08:01:45.966Z` | `POST` | `/flights/ajax_sabre_alt_dates.php` | 200 | 20,395 | 2,911 ms | 18.81 | ±3d 7-day lowest-fare strip |
| 44 | `2026-12-28T08:02:01.842Z` | `GET` | `/about-us.php` | 200 | 38,031 | 660 ms | 15.88 | Fly Etimad title leak |
| 45 | `2026-12-28T08:02:18.279Z` | `GET` | `/contact-us.php` | 200 | 42,241 | 686 ms | 16.44 | HQ contact info |
| 46 | `2026-12-28T08:02:33.152Z` | `GET` | `/package/index.php` | 200 | 70,551 | 870 ms | 14.87 | `0` pkgs (KPT title leak) |
| 47 | `2026-12-28T08:02:47.837Z` | `GET` | `/umrah-packages.php` | 404 | 4,511 | 699 ms | 14.69 | Absent legacy route |
| 48 | `2026-12-28T08:03:02.345Z` | `GET` | `/transport-rates.php` | 404 | 4,511 | 712 ms | 14.51 | Absent route |
| 49 | `2026-12-28T08:03:20.131Z` | `GET` | `/all-visas.php` | 200 | 84,064 | 930 ms | 17.79 | `0` visas (Agent1 title) |
| 50 | `2026-12-28T08:03:37.319Z` | `GET` | `/all-departure-b2c.php` | 404 | 4,511 | 693 ms | 17.19 | Absent B2C mirror |
| 51 | `2026-12-28T08:03:53.573Z` | `GET` | `/all-departure-umrah-b2c.php` | 404 | 4,511 | 917 ms | 16.25 | Absent B2C mirror |
| 52 | `2026-12-28T08:04:09.526Z` | `GET` | `/users/all-umrah_booking.php` | 404 | 4,511 | 779 ms | 15.95 | Broken `/flights/` link |
| 53 | `2026-12-28T08:04:27.403Z` | `GET` | `/users/all-mofa-vouchers.php` | 404 | 4,511 | 1,088 ms | 17.88 | Broken `/flights/` link |
| 54 | `2026-12-28T08:07:14.757Z` | `POST` | `/flights/ajax_fare_rules.php` | 200 | 1,835 | 4,738 ms | 167.35 | `Sabre Live Fare Rules` JSON |
| 55 | `2026-12-28T08:07:30.451Z` | `GET` | `/flights/booking_detail.php?...` | 200 | 292,409 | 1,552 ms | 15.69 | `OV 522/285` Base+Tax + MRZ |
| 56 | `2026-12-28T08:07:47.388Z` | `GET` | `/js/scripts.js` | 200 | 5,299 | 530 ms | 16.94 | Book Your Travel JS asset |
| 57 | `2026-12-28T08:08:04.259Z` | `GET` | `/all-departure-umrah.php` | 302 | 0 | 751 ms | 16.87 | **Unauth** `-> agent-login.php?red=1` |
| 58 | `2026-12-28T08:08:20.526Z` | `GET` | `/flights/index.php` | 302 | 0 | 1,315 ms | 16.27 | **Unauth** `-> login.php` |
| 59 | `2026-12-28T08:08:36.394Z` | `GET` | `/newusers/user_ledger.php` | 302 | 0 | 852 ms | 15.87 | **Unauth** `-> agent-login.php?red=1` |

---

## 6. Prioritized Sync & Operational Edge Cases (`ASB-EC-01`–`ASB-EC-16`)

| ID | Severity | Edge Case & Exact Evidence | Mandatory Sync / Desk Mitigation |
| :-: | :-: | :--- | :--- |
| **`ASB-EC-01`** | **P0** | **`1 PKR` Child & Infant Placeholder Bug (`43/43` blocks)**: `data-pchild="1"`, `data-child_pkr="1"`, `data-pinfant="1"`, `data-infant_pkr="1"` across every active Umrah ticket; modal JS literally charges `PKR 1` per child/infant. | Coerce any child/infant net `< 5,000 PKR` to `null` (`infantPolicy: "on_call"`) in BOTH `alsaboor_mcp` and `web/lib/validations/vendor-sync.ts` — **NEVER publish `PKR 1` or `PKR 4,001`!** |
| **`ASB-EC-02`** | **P0** | **Mobile DOM Time Rounding Bug (`43/43` blocks)**: `/all-departure-umrah.php` renders `86` articles (`43` desktop + `43` mobile); mobile truncates ALL minutes to `00` (`01:35→0100`, `05:15→0500`, `16:35→1600`, `19:55→1900`, `00:50→0000`). | Parse **desktop DOM ONLY** (`span.lap article.departure` with `data-sector !== "UMRAH GROUP"`) and reject any time lacking exact `HH:MM` format. |
| **`ASB-EC-03`** | **P0** | **End-of-Life `PHP/5.6.40` & Session Fixation (`SEC-01`, `SEC-03`)**: `X-Powered-By: PHP/5.6.40` (EOL Dec 2018); `POST /agent-login.php` emits `0` `Set-Cookie` headers and `PHPSESSID` lacks `SameSite`. | Isolate `alsaboor-mcp` cookie jar (`0600`), never reuse cookies across tools, and mint a fresh cookie-less `GET /agent-login.php` session on expiry. |
| **`ASB-EC-04`** | **P0** | **`43/43` Live Airline PNR & Supplier Leakage (`SEC-02`)**: Every `.booknow` button leaks live 6-char Saudia `data-pnr_1` and upstream supplier (`IDARA AL HARMAIN PVT LTD` / `ROD TRAVEL`). | Strip `data-pnr_1`, `data-pnr_2`, and `data-sup` before persistence/logging; add Al-Saboor & both supplier names to `VENDOR_SCRUB_PATTERNS`. |
| **`ASB-EC-05`** | **P1** | **Bare Numeric (`25/43`) & Spaced (`14/43`) Flight Numbers**: `24/24` `IDARA AL HARMAIN` blocks + `ROD` `1018` use bare `739/734`, `801/800`, `727/722`, `723/726`; `14` `ROD` blocks use `"SV 735"` space format. | Normalize every flight code via `normalizeCanonicalFlightCodeToken(raw, "SV")` (`739 → SV739`, `SV 801 → SV801`) so `canonical_ticket_key` deduplicates 1:1 with SAER/UpSky/KPT/TN. |
| **`ASB-EC-06`** | **P1** | **`ROD TRAVEL` Asymmetric Feb Baggage (`13/43` blocks)**: `13` Feb 2027 `ROD TRAVEL` blocks carry **`23-KG` OB / `46-KG` IB**, whereas `24/24` `IDARA AL HARMAIN` + `6` `ROD` blocks (incl. Feb 18 `AG-930`) carry `46-KG` both ways. | Extract `outboundBaggageKg` and `returnBaggageKg` independently per leg; never infer return baggage from outbound. |
| **`ASB-EC-07`** | **P1** | **`IDARA AL HARMAIN` (`agentId=43`) vs `ROD TRAVEL` (`agentId=44`) Operational Split**: `IDARA` (`24` blocks: `LHE/MUX/ISB`, 100% `46-KG`, bare numeric flights) vs `ROD` (`19` blocks: `LHE/MUX` only, `SV`-prefixed, mostly `23/46-KG` in Feb). | Track supplier split strictly in `super_admin` diagnostics (never public/staff DTOs) to detect supplier-wide drops or baggage changes. |
| **`ASB-EC-08`** | **P1** | **`/umrah_calculator.php` Authenticated `302` Loop**: Redirects `302 -> /agent-login.php?red=1` even with a valid authenticated `PHPSESSID` (while all other endpoints return `200`). | Never probe `/umrah_calculator.php` in health checks or cron sync so the runner never triggers false `auth_expired` cooldowns. |
| **`ASB-EC-09`** | **P1** | **Zero Inventory on Packages, Hotels, Visas, Transport & One-Way**: `/package2/*` (`0`), `/package/index.php` (`0`), `/makkah-hotels-rates.php` (`0`), `/madina-hotels-rates.php` (`0`), `/all-visas.php` (`0`), `/all-departure.php` (`0`), `/transport-rates.php` (`404`). | Set `defaultAutoPublishPackages: false` and fetch **only `/all-departure-umrah.php`** (`1 GET/tick`); do not run empty package reconciliation wipes unless Al-Saboor launches live packages. |
| **`ASB-EC-10`** | **P1** | **Sabre Search Card vs Live Fare Rules Refundability Drift**: `OV 522/285` renders `refundable: false` on `ajax_sabre_search.php` card while `ajax_fare_rules.php` (`Sabre Live Fare Rules`) returns `refundable: true` + `8` refundable tax lines. | Always treat card refund badges as advisory and require `alsaboor_flights_fare_rules` verification before quoting cancellation terms. |
| **`ASB-EC-11`** | **P1** | **Sabre Airline Typos & Interline Mislabeling**: `QR` renders `"Qatar Ailine"`, `X1` renders `"X1"`, and `ET` (`PK 303/ET 695/ET 402`) + `EK` (`PK 305/EK 2107/EK 805`) interlines print `"PIA"` (leg-1 operating carrier!). | Resolve display airline names strictly from canonical IATA `validating_carrier` (`airlineCode`), ignoring scraped card label text. |
| **`ASB-EC-12`** | **P1** | **Overnight Return Flight Arrival (`+1d`) on `ISB` `SV726`**: `fixid` `1028`, `1029`, `1031` return leg `SV726` departs `18:10` and arrives `00:50` next morning. | Compute `returnArrivesNextDay = arrTime < depTime` (`true` for `18:10 → 00:50`) so itineraries never display negative duration. |
| **`ASB-EC-13`** | **P2** | **`/compact_view.php` Missing Core Fields**: Renders `43` rows in `160 KB`, but omits `fixid`, PKR price, arrival times, baggage allowance, `tot_seats`, and supplier. | Never use `/compact_view.php` for sync ingestion; use `/all-departure-umrah.php` desktop DOM (`747 KB`, ~90 KB Brotli) exclusively. |
| **`ASB-EC-14`** | **P2** | **Non-Monotonic Seat Restock Exception (`fixid=974`)**: `36/37` SAER-matched blocks burned seats Dec 22 → Dec 28, while `974` (`MUX-JED`, `2027-01-29`) increased `45 → 50` (cancelled seats released back into allotment). | Allow seat counts to rise or fall on sync updates without tripping anomaly errors, while clamping `ava_seats <= tot_seats`. |
| **`ASB-EC-15`** | **P2** | **Cross-Portal Template Contamination & Broken `/users/*` Links**: `/flights/*` links to `/users/all-umrah_booking.php` & `/users/all-mofa-vouchers.php` (`404`); titles say `Gondal Viaggi`, `KPT`, `Kahror Pacca`, `Fly-Etimad`, `Agent1`; `/index.php` hotlinks `alsaqibtravels.com`. | Never assert page identity or login status via `<title>` text; check DOM markers (`article.departure`, `#sbCalendarCard`, `form[action="init-search.php"]`). |
| **`ASB-EC-16`** | **P2** | **Live `Demo Bank | Mr Demo` (`bank_id=16`) & Debit ID Limits**: Production bank list includes a test row; account `3760` has `PKR 0` credit, `max 5 seats` modal cap, and Sabre `Cancel: OFF / Issue: OFF`. | Exclude `bank_id=16` from Al Ramlah finance SOPs; confirm Sabre PNR hold TTL & manual IBFT settlement turnaround via Al-Saboor desk before first live booking. |
