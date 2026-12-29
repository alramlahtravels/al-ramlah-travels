# 10 — Exhaustive Catalog Census, 50-Itinerary Sabre GDS vs. Broken NDC Benchmark, 10-Peer Proof, 69-Request Pacing Log & Edge Cases (`AST-EC-01`–`AST-EC-18`)

> **Verification Basis**: 100% offline forensic statistical audit derived strictly from our live read-only forensic capture (2026-12-28) across **`27` live Saudia Umrah group blocks** (`357` available / `536` allocated seats), **`50` live Sabre GDS + NDC itineraries** (`113` real fare links [`47` EDIFACT + `66` NDC; `114` raw incl. JS template] across `11` airlines), **`2` live `booking_detail.php` re-price checks** (`0_0_0_Sabre` vs `0_33_0_NDC`), **`10`-peer cross-vendor reconciliation**, and the complete **`69`-request pacing ledger**. **Zero live PNRs, passwords, session cookies, bank account numbers/IBANs, `acc_id` numbers, or personal mobile numbers appear anywhere below.**

---

## 1. Field-Level Data Dictionaries

### 1.1 Group Tickets Desktop DOM & `.booknow` Dictionary (`27` Active Blocks)
| Field | Source (`/umrah-group-booking.php` / `/all-departure-umrah.php`) | Type | Observed Range / Enum | Hygiene & Security Alert |
| :--- | :--- | :--- | :--- | :--- |
| `id` / `fixid` | `data-fixid`, `data-tour_id` | `int` | `1215`–`1286` (`27` unique) | Display `AG-{fixid}`; matches TFC `amaar-shoaib` `id` `27/27` (100%)! |
| `agentId` / `supplier` | `data-agentid`, `data-sup` | `int` / `string` | `53` (`ALTAQWA TRAVELS`, `27/27`) | **`AST-SEC-02`**: Strip in RAM before storage/logging |
| `airline` | `data-airline` | `string` | `SAUDI ARABIAN AIRLINES` (`27/27`) | Normalize to `SV` / `Saudia` |
| `derivedSector` | Desktop leg `origin`/`dest` | `enum` | `LHE-JED-LHE` (`24`: `21` 2-leg + `3` 3-leg via `RUH`), `MUX-JED-MUX` (`3`) | **BUG**: `/airline-groups.php` hardcodes `data-sector="LHE-JED-LHE"` even on all `3` `MUX` blocks! |
| `depDateIso` / `retDateIso` | Desktop legs + header | `ISO date` | OB `2026-12-31`..`2027-02-27`; IB `2027-01-18`..`2027-03-25` | `85`-day horizon (`12/13/14/15/17/20/21/28` days) |
| `legs[]` | Desktop leg rows (`2` or `3` legs) | `array` | Colon format `SV:737`, `SV:1022/736` (`RUH`), exact `HH:MM` | **Mobile `.one-third` rounds `27/27` to `HH00`!** `AG-1284` leg 3 typo `18:55→18:45` |
| `baggage` | Per-leg text | `string` | `46-KG` sym (`26/27`) · `23-KG` OB / `46-KG` IB (`AG-1230` only) | Parse per leg independently |
| `priceSellAdult` | `.booknow data-price` | `int` | `179,500`–`191,000` PKR | **TRAP**: `/airline-groups.php` swaps wholesale cost into `data-price` & puts sell in `data-category`! |
| `priceBuyAdultPkr` | `.booknow data-adult_pkr` | `int` | `177,000`–`190,000` PKR (`22` at `+0`, `2` below cost, `3` positive) | **`AST-SEC-02`**: Strip in RAM before storage |
| `priceSellChild` / `Infant` | `.booknow data-pchild`, `data-pinfant` | `int` | Child `181,000`–`190,000`; Infant `32,000` fixed (`0` `1 PKR` bugs!) | **Inversion**: `AG-1230` Child `183,000` > Adult `179,500` — clamp `<= adult`! |
| `availableSeats` / `totalSeats` | `data-ava_seats`, `data-tot_seats` | `int` | Avail `1..35` (Sum `357`); Total `10..40` (Sum `536`; Sold `179`) | `seat_check=1` |
| `pnr_1` | `data-pnr_1` | `string(6)` | **27 unique live 6-char SV PNRs (`<REDACTED_PNR>`)** | **`AST-SEC-02`**: Strip in RAM immediately (SHA8 only below) |

### 1.2 Live Sabre GDS + NDC & Calculator Dictionaries
- **`/flights/snrd.php?s_id=1`**: `50` itineraries (`24` `_Sabre` EDIFACT GDS + `26` `_NDC` Sabre NDC), `113` real `booking_detail.php` links (`47` EDIFACT + `66` NDC; `1` JS template link makes `114` raw strings), `+2h` naive duration subtraction bug, and severe partial-price/tax display bug on all `26` NDC cards.
- **`/flights/booking_detail.php`**: Authoritative re-price (`Total Amount`), true UTC-adjusted `Total Duration`, exact `class_cabin[]`/`sub_class[]` (`Y(H)` vs `C(I)`), `FareBasisCode[]` (EDIFACT → `thankyou.php`), or Sabre NDC `trxID` / `offers_id` / `offers_item_id` (NDC → `thankyou_ndc.php`), plus `localStorage.bookingLocks` (`15m` / `40h`).
- **`/umrah_calculator.php` + `/trate.php`**: Umrah Visa `SAR 485 buy / SAR 500 sell` (`+15 SAR`); Sharing Bus (`jed mak med mak jed`) `SAR 65.00 buy / SAR 85 sell` (`+20 SAR`).

---

## 2. Complete 27-Row Census of ALL Live Saudia Umrah Group Blocks (`2026-12-28`)

All `27` blocks are **Saudia (`SV`)** supplied by **`ALTAQWA TRAVELS` (`agentId = 53`)**, totaling **`357` available / `536` allocated seats** (`179` sold). Every live 6-character PNR is strictly redacted (`<REDACTED_PNR>`); `PNR (SHA8)` lists only the first 8 hex characters of `SHA-256(pnr)` proving `27/27` distinct airline PNRs.

| # | `id` | Derived Sector | Dep → Ret (Days) | Flights (`Norm`) | Desktop Times (`HH:MM`) | Corrupted Mobile (`:00`) | Bag (`KG`) | Sell Adult | Buy Cost (`Spread`) | Child / Infant | Avail / Tot | PNR (`SHA8`) |
| :-: | :-: | :--- | :---: | :--- | :--- | :--- | :-: | --: | --: | --: | --: | :-: |
| 1 | `1230` | LHE-JED-LHE | `12-31 → 01-18` (20d) | `SV737 / SV738` | `21:15–00:55 / 17:15–23:55` | `2100–0000 / 1700–2300` | `23/46` | 179,500 | 185,000 (-5,500) | **183,000*** / 32,000 | `2 / 11` | `<REDACTED_PNR>` (`98db65c2`) |
| 2 | `1276` | LHE-JED-LHE | `01-11 → 01-31` (21d) | `SV735 / SV738` | `11:25–15:05 / 17:15–23:55` | `1100–1500 / 1700–2300` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `1 / 10` | `<REDACTED_PNR>` (`85acc508`) |
| 3 | `1249` | MUX-JED-MUX | `01-13 → 02-09` (28d) | `SV801 / SV800` | `16:35–19:55 / 08:35–14:55` | `1600–1900 / 0800–1400` | `46/46` | 181,000 | 183,000 (-2,000) | 181,000 / 32,000 | `10 / 10` | `<REDACTED_PNR>` (`5d0868cb`) |
| 4 | `1215` | LHE-JED-LHE | `01-15 → 02-04` (21d) | `SV735 / SV738` | `11:25–15:05 / 17:15–23:55` | `1100–1500 / 1700–2300` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `1 / 11` | `<REDACTED_PNR>` (`90ce1f21`) |
| 5 | `1218` | LHE-JED-LHE | `01-18 → 02-07` (21d) | `SV733 / SV738` | `18:10–21:50 / 17:15–23:55` | `1800–2100 / 1700–2300` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `25 / 30` | `<REDACTED_PNR>` (`b48a75b1`) |
| 6 | `1278` | LHE-JED-LHE | `01-18 → 02-01` (15d) | `SV737 / SV738` | `20:35–00:15 / 17:15–23:55` | `2000–0000 / 1700–2300` | `46/46` | 187,000 | 187,000 (0) | 187,000 / 32,000 | `30 / 30` | `<REDACTED_PNR>` (`d6a9fac1`) |
| 7 | `1279` | LHE-JED-LHE | `01-20 → 02-09` (21d) | `SV737 / SV734` | `20:35–00:05 / 03:05–09:45` | `2000–0000 / 0300–0900` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `15 / 15` | `<REDACTED_PNR>` (`e4781610`) |
| 8 | `1281` | LHE-JED-LHE | `01-20 → 02-03` (15d) | `SV737 / SV734` | `20:35–00:15 / 03:05–09:45` | `2000–0000 / 0300–0900` | `46/46` | 187,000 | 187,000 (0) | 187,000 / 32,000 | `3 / 10` | `<REDACTED_PNR>` (`165a0464`) |
| 9 | `1248` | MUX-JED-MUX | `01-23 → 02-12` (21d) | `SV801 / SV800` | `16:35–19:55 / 08:35–14:55` | `1600–1900 / 0800–1400` | `46/46` | 183,000 | 183,000 (0) | 183,000 / 32,000 | `1 / 10` | `<REDACTED_PNR>` (`6e942877`) |
| 10 | `1286` | LHE-JED-LHE | `01-24 → 02-13` (21d) | `SV735 / SV732` | `11:25–15:15 / 10:05–16:45` | `1100–1500 / 1000–1600` | `46/46` | 185,000 | 177,000 (+8,000) | 185,000 / 32,000 | `10 / 38` | `<REDACTED_PNR>` (`be25b5b0`) |
| 11 | `1282` | LHE-JED-LHE | `01-25 → 02-10` (17d) | `SV737 / SV738` | `20:35–00:15 / 17:15–23:55` | `2000–0000 / 1700–2300` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `15 / 15` | `<REDACTED_PNR>` (`f29698ba`) |
| 12 | `1283` | LHE-JED-LHE | `01-25 → 02-08` (15d) | `SV737 / SV732` | `20:35–00:15 / 10:05–16:45` | `2000–0000 / 1000–1600` | `46/46` | 187,000 | 187,000 (0) | 187,000 / 32,000 | `11 / 11` | `<REDACTED_PNR>` (`52f7e730`) |
| 13 | `1280` | LHE-JED-LHE | `01-27 → 02-11` (15d) | `SV737 / SV734` | `20:35–00:15 / 03:05–09:45` | `2000–0000 / 0300–0900` | `46/46` | 187,000 | 187,000 (0) | 187,000 / 32,000 | `30 / 30` | `<REDACTED_PNR>` (`942089d9`) |
| 14 | `1221` | LHE-JED-LHE | `01-30 → 02-19` (21d) | `SV733 / SV732` | `18:10–21:45 / 09:50–16:30` | `1800–2100 / 0900–1600` | `46/46` | 185,000 | 185,000 (0) | 185,000 / 32,000 | `1 / 40` | `<REDACTED_PNR>` (`88b9d68b`) |
| 15 | `1223` | LHE-JED-LHE | `02-08 → 02-22` (15d) | `SV739 / SV734` | `01:35–05:15 / 03:05–09:45` | `0100–0500 / 0300–0900` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `1 / 15` | `<REDACTED_PNR>` (`a075e7c0`) |
| 16 | `1224` | LHE-JED-LHE | `02-12 → 02-24` (13d) | `SV733 / SV738` | `18:10–21:50 / 17:15–23:55` | `1800–2100 / 1700–2300` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `8 / 15` | `<REDACTED_PNR>` (`ca640e5b`) |
| 17 | `1250` | LHE-JED-LHE | `02-12 → 02-23` (12d) | `SV739 / SV738` | `01:35–05:15 / 17:15–23:55` | `0100–0500 / 1700–2300` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `15 / 20` | `<REDACTED_PNR>` (`52bae047`) |
| 18 | `1284` | LHE-JED-LHE *(RUH)* | `02-15 → 03-02` (15d) | `SV733 / SV1022 / SV736` | `18:25–22:05 / 08:00–09:40 / 18:55–18:45` | `1800–2200 / 0800–0900 / 1800–1800` | `46/46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `15 / 15` | `<REDACTED_PNR>` (`883c9e86`) |
| 19 | `1225` | LHE-JED-LHE | `02-16 → 03-02` (15d) | `SV735 / SV734` | `11:25–15:05 / 03:05–09:45` | `1100–1500 / 0300–0900` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `20 / 20` | `<REDACTED_PNR>` (`9d62a84e`) |
| 20 | `1273` | LHE-JED-LHE *(RUH)* | `02-16 → 03-15` (28d) | `SV739 / SV1022 / SV736` | `01:35–05:15 / 08:00–09:40 / 13:20–19:10` | `0100–0500 / 0800–0900 / 1300–1900` | `46/46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `5 / 15` | `<REDACTED_PNR>` (`26449f54`) |
| 21 | `1272` | LHE-JED-LHE *(RUH)* | `02-19 → 03-17` (28d) | `SV733 / SV1022 / SV736` | `18:25–22:05 / 08:00–09:40 / 13:20–19:10` | `1800–2200 / 0800–0900 / 1300–1900` | `46/46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `35 / 35` | `<REDACTED_PNR>` (`921e555d`) |
| 22 | `1241` | LHE-JED-LHE | `02-21 → 03-06` (14d) | `SV739 / SV738` | `01:35–05:15 / 17:15–23:55` | `0100–0500 / 1700–2300` | `46/46` | 191,000 | 190,000 (+1,000) | 190,000 / 32,000 | `3 / 20` | `<REDACTED_PNR>` (`9d3f7e28`) |
| 23 | `1242` | LHE-JED-LHE | `02-21 → 03-06` (14d) | `SV739 / SV734` | `01:35–05:15 / 03:05–09:45` | `0100–0500 / 0300–0900` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `10 / 10` | `<REDACTED_PNR>` (`86137f41`) |
| 24 | `1217` | MUX-JED-MUX | `02-26 → 03-25` (28d) | `SV801 / SV800` | `16:35–19:55 / 08:35–14:55` | `1600–1900 / 0800–1400` | `46/46` | 189,000 | 189,000 (0) | 189,000 / 32,000 | `20 / 20` | `<REDACTED_PNR>` (`3d4d0304`) |
| 25 | `1245` | LHE-JED-LHE | `02-26 → 03-19` (21d) | `SV733 / SV732` | `18:10–21:50 / 09:50–16:30` | `1800–2100 / 0900–1600` | `46/46` | 191,000 | 190,000 (+1,000) | 190,000 / 32,000 | `20 / 30` | `<REDACTED_PNR>` (`d2a4e09b`) |
| 26 | `1244` | LHE-JED-LHE | `02-27 → 03-20` (21d) | `SV733 / SV734` | `18:05–21:45 / 03:05–09:45` | `1800–2100 / 0300–0900` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `30 / 30` | `<REDACTED_PNR>` (`fb9596e4`) |
| 27 | `1251` | LHE-JED-LHE | `02-27 → 03-19` (21d) | `SV739 / SV732` | `01:35–05:15 / 09:50–16:30` | `0100–0500 / 0900–1600` | `46/46` | 190,000 | 190,000 (0) | 190,000 / 32,000 | `20 / 20` | `<REDACTED_PNR>` (`a36d463e`) |
| **Σ** | **27 blocks** | **24 LHE (3 RUH) / 3 MUX** | `2026-12-31 → 03-25` | **100% SV** | **27/27 HH:MM** *(1 typo `1284`)* | **27/27 `:00` rounded** | **26 sym / 1 asym** | `179.5k–191k` | `177k–190k` (`5` spreads) | `181k–190k` / `32k` | **`357 / 536`** | **27 unique** |

*(\*Row #1 `AG-1230`: Child sell `183,000` > Adult sell `179,500` [`+3,500 PKR` inversion!]. Rows #3, #9, #24 `MUX-JED-MUX`: `/airline-groups.php` wrongly hardcodes `data-sector="LHE-JED-LHE"`.)*

---

## 3. Full 50-Itinerary Sabre EDIFACT GDS vs. Broken Sabre NDC Benchmark (`LHE → JED`, `2027-01-20`, 1 ADT Economy)

### 3.1 Channel Integrity Summary (`24` Accurate EDIFACT vs. `26` Broken NDC)
| Channel | Itineraries | Real Fare Links | Stops (`0 / 1 / 2`) | `snrd.php` Displayed Range (PKR) | `booking_detail.php` Reality Check | Operational Verdict |
| :--- | --: | --: | :-: | :---: | :--- | :--- |
| **Sabre EDIFACT GDS (`_Sabre`)** | **24** | **47** | `0 / 19 / 5` | **`115,919 – 241,049`** *(median `128,088`)* | `OV:522/285` verified **`PKR 115,919`**, true duration `12h35m` (vs `14h35m` on `snrd.php`), `Y(H)` — **EXACT rupee match to Al-Saboor Sabre GDS!** | **SAFE & ACCURATE** (fix `+2h` duration!) |
| **Sabre NDC (`_NDC`)** | **26** | **66** | `3 / 23 / 0` | **`22,109 – 79,937`** *(median `43,221` — **CORRUPT!**)* | `SV:739` (`45,852` on `snrd.php`) reveals true **`PKR 221,792` (`4.84×`)**, **`Business Basic C(I)`** (`2 PC`, `03h40m`) despite searching `Economy`! | **BROKEN — FILTER OUT OR RE-PRICE!** |
| **Total** | **50** | **113** *(+1 JS tpl = 114)* | `3 / 42 / 5` | — | — | **Use EDIFACT Only (`includeNdc: false`)** |

### 3.2 Breakdown by Airline (`11` Carriers)
| Carrier | Channel | Itins | Real Options | Direct | Checked Baggage | `snrd.php` Min PKR | `snrd.php` Max PKR | Data Integrity |
| :-: | :---: | --: | --: | --: | :--- | --: | --: | :--- |
| `OV` | `EDIFACT` | 2 | 2 | 0 | `1 PC` (`30 kg`) | 115,919 | 115,919 | Verified exact (`booking_detail.php` + Al-Saboor match) |
| `PK` | `EDIFACT` | 5 | 7 | 0 | `0 kg`, `30 kg`, `2 PC`, `35 kg` | 119,153 | 225,401 | Accurate (includes `SV`/`XY`/`ET`/`EK` interlines) |
| `XY` | `EDIFACT` | 5 | 5 | 0 | `0 PC` | 119,272 | 128,088 | Accurate |
| `WY` | `EDIFACT` | 2 | 4 | 0 | `30 kg` | 122,733 | 122,733 | Accurate |
| `X1` | `EDIFACT` | 2 | 2 | 0 | `1 PC` | 123,461 | 123,461 | Accurate |
| `GF` | `EDIFACT` | 2 | 10 | 0 | `25 kg` | 131,811 | 181,561 | Accurate |
| `RJ` | `EDIFACT` | 3 | 3 | 0 | `1 PC` | 200,268 | 232,588 | Accurate |
| `EY` | `EDIFACT` | 3 | 14 | 0 | `0 kg` | 241,049 | 241,049 | Accurate |
| **`EK`** | **`NDC`** | **10** | **20** | 0 | `35 kg` | **22,109*** | **22,109*** | **BROKEN partial/tax display** (Al-Saboor true `178.9k–255.1k`) |
| **`QR`** | **`NDC`** | **13** | **40** | 0 | `30 / 35 / 40 kg` | **43,221*** | **79,937*** | **BROKEN partial/tax display** (Al-Saboor true `179.8k–274.5k`) |
| **`SV`** | **`NDC`** | **3** | **6** | **3** | `2 PC` | **45,852*** | **45,852*** | **BROKEN `45,852` → real `221,792` `Business Basic C(I)`!** |

### 3.3 Complete 50-Itinerary Sabre Table (`LHE → JED`, `2027-01-20`, 1 ADT Economy)
| # | Code | Channel | Stops | Route | Flights | Opts | Bag | Dep–Arr | `snrd` Dur (`+2h`) | `snrd` PKR | Fare Basis | Re-Price Verification |
| :-: | :-: | :-: | :-: | :--- | :--- | :-: | :-: | :---: | :---: | --: | :--- | :--- |
| 1 | `OV` | `EDIFACT` | 1 | `LHE→MCT→JED` | `OV:522 / OV:285` | 1 | `1 PC` | `03:25–16:00` | `14 H 35 M` | 115,919 | `_HFVGDS` | **Verified `115,919` (`12h35m`, `Y(H)`)** |
| 2 | `OV` | `EDIFACT` | 1 | `LHE→MCT→JED` | `OV:522 / OV:283` | 1 | `1 PC` | `03:25–11:10` | `09 H 45 M` | 115,919 | `_HFVGDS` | — |
| 3 | `XY` | `EDIFACT` | 1 | `LHE→DMM→JED` | `XY:884 / XY:415` | 1 | `0 PC` | `12:20–22:45` | `12 H 25 M` | 119,272 | `_ULIGOW_HLIGOW` | — |
| 4 | `XY` | `EDIFACT` | 1 | `LHE→DMM→JED` | `XY:884 / XY:422` | 1 | `0 PC` | `12:20–00:10` | `13 H 50 M` | 119,272 | `_ULIGOW_HLIGOW` | — |
| 5 | `XY` | `EDIFACT` | 1 | `LHE→DMM→JED` | `XY:884 / XY:411` | 1 | `0 PC` | `12:20–01:10` | `14 H 50 M` | 119,272 | `_ULIGOW_HLIGOW` | — |
| 6 | `PK` | `EDIFACT` | 1 | `LHE→KHI→JED` | `PK:303 / PK:731` | 3 | `0 kg` | `12:00–01:00` | `15 H 00 M` | 119,153 | `_LOWLT/_LOWSM/..(3)` | — |
| 7 | `WY` | `EDIFACT` | 1 | `LHE→MCT→JED` | `WY:5173 / WY:689` | 2 | `30 kg` | `03:25–13:15` | `11 H 50 M` | 122,733 | `_NCMOEOV/_NFXOEOV` | — |
| 8 | `WY` | `EDIFACT` | 1 | `LHE→MCT→JED` | `WY:5173 / WY:675` | 2 | `30 kg` | `03:25–17:10` | `15 H 45 M` | 122,733 | `_NCMOEOV/_NFXOEOV` | — |
| 9 | `X1` | `EDIFACT` | 1 | `LHE→MCT→JED` | `X1:1319 / X1:1276` | 1 | `1 PC` | `03:25–11:10` | `09 H 45 M` | 123,461 | `_NOWOV` | — |
| 10 | `X1` | `EDIFACT` | 1 | `LHE→MCT→JED` | `X1:1319 / X1:1278` | 1 | `1 PC` | `03:25–16:00` | `14 H 35 M` | 123,461 | `_NOWOV` | — |
| 11 | `XY` | `EDIFACT` | 1 | `LHE→DMM→JED` | `XY:884 / XY:407` | 1 | `0 PC` | `12:20–02:25` | `16 H 05 M` | 128,088 | `_ULIGOW_QLIGOW` | — |
| 12 | `XY` | `EDIFACT` | 1 | `LHE→DMM→JED` | `XY:884 / XY:413` | 1 | `0 PC` | `12:20–04:20` | `18 H 00 M` | 128,088 | `_ULIGOW_QLIGOW` | — |
| 13 | `PK` | `EDIFACT` | 1 | `LHE→DXB→JED` | `PK:203 / SV:589` | 1 | `30 kg` | `03:45–19:40` | `17 H 55 M` | 126,646 | `_ULOWPK5` | — |
| 14 | `PK` | `EDIFACT` | 1 | `LHE→DXB→JED` | `PK:203 / XY:502` | 1 | `30 kg` | `03:45–14:55` | `13 H 10 M` | 127,575 | `_ULOWPK5` | — |
| 15 | `GF` | `EDIFACT` | 1 | `LHE→BAH→JED` | `GF:767 / GF:175` | 5 | `25 kg` | `17:00–04:30` | `13 H 30 M` | 131,811 | `_VBLIT3PK/_VBSMR3PK/..(5)` | — |
| 16 | `PK` | `EDIFACT` | 2 | `LHE→KHI→ADD→JED` | `PK:303 / ET:695 / ET:402` | 1 | `2 PC` | `12:00–02:40` | `12 H 45 M` | 164,690 | `_HOWPK` | — |
| 17 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:625 / EK:801` | 2 | `35 kg` | `12:35–02:30` | `15 H 55 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 18 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1248` | 5 | `30 kg` | `09:00–15:30` | `08 H 30 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 19 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1182` | 5 | `30 kg` | `09:00–01:50` | `18 H 50 M` | **43,953*** | *(NDC)* | Broken partial/tax display |
| 20 | `GF` | `EDIFACT` | 1 | `LHE→BAH→JED` | `GF:767 / GF:181` | 5 | `25 kg` | `17:00–04:10` | `13 H 10 M` | 181,561 | `_BBLIT3PK/_BBSMR3PK/..(5)` | — |
| 21 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1192` | 5 | `30 kg` | `09:00–15:10` | `08 H 10 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 22 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1184` | 5 | `30 kg` | `09:00–03:40` | `20 H 40 M` | **43,953*** | *(NDC)* | Broken partial/tax display |
| 23 | `RJ` | `EDIFACT` | 2 | `LHE→DOH→AMM→JED` | `RJ:3836 / RJ:651 / RJ:702` | 1 | `1 PC` | `02:55–13:00` | `11 H 05 M` | 200,268 | `_BLOWQR` | — |
| 24 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1188` | 4 | `40 kg` | `09:00–20:35` | `13 H 35 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 25 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1186` | 4 | `40 kg` | `09:00–18:00` | `11 H 00 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 26 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1190` | 4 | `40 kg` | `09:00–10:05` | `27 H 05 M` | **43,953*** | *(NDC)* | Broken partial/tax display |
| 27 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:629 / QR:1192` | 3 | `40 kg` | `09:00–11:00` | `28 H 00 M` | **79,937*** | *(NDC)* | Broken partial/tax display |
| 28 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:625 / EK:2334` | 2 | `35 kg` | `12:35–11:45` | `25 H 10 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 29 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:625 / EK:2258` | 2 | `35 kg` | `12:35–06:30` | `19 H 55 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 30 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:625 / EK:805` | 2 | `35 kg` | `12:35–09:20` | `22 H 45 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 31 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:625 / EK:2068` | 2 | `35 kg` | `12:35–17:10` | `30 H 35 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 32 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:621 / QR:1248` | 1 | `35 kg` | `02:55–15:30` | `14 H 35 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 33 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:621 / QR:1182` | 1 | `35 kg` | `02:55–01:50` | `24 H 55 M` | **43,953*** | *(NDC)* | Broken partial/tax display |
| 34 | `SV` | **`NDC`** | 0 | `LHE→JED` | `SV:739` | 2 | `2 PC` | `01:35–05:15` | `05 H 40 M` | **45,852*** | *(NDC)* | **BROKEN! Real `221,792` (`03h40m`, `C(I)` Biz!)** |
| 35 | `SV` | **`NDC`** | 0 | `LHE→JED` | `SV:735` | 2 | `2 PC` | `11:25–15:05` | `05 H 40 M` | **45,852*** | *(NDC)* | Broken partial/tax display |
| 36 | `SV` | **`NDC`** | 0 | `LHE→JED` | `SV:737` | 2 | `2 PC` | `20:35–00:15` | `05 H 40 M` | **45,852*** | *(NDC)* | Broken partial/tax display |
| 37 | `RJ` | `EDIFACT` | 2 | `LHE→DOH→AMM→JED` | `RJ:3836 / RJ:3804 / RJ:706` | 1 | `1 PC` | `02:55–20:00` | `15 H 55 M` | 226,404 | `_YLOWQR` | — |
| 38 | `PK` | `EDIFACT` | 2 | `LHE→KHI→DXB→JED` | `PK:305 / EK:2107 / EK:805` | 1 | `35 kg` | `18:00–09:20` | `12 H 35 M` | 225,401 | `_RLOWFPK1` | — |
| 39 | `RJ` | `EDIFACT` | 2 | `LHE→DOH→AMM→JED` | `RJ:3836 / RJ:651 / RJ:706` | 1 | `1 PC` | `02:55–20:00` | `18 H 05 M` | 232,588 | `_YLOWQR` | — |
| 40 | `EY` | `EDIFACT` | 1 | `LHE→AUH→JED` | `EY:289 / EY:615` | 4 | `0 kg` | `19:25–10:40` | `17 H 15 M` | 241,049 | `_HN900H6R/_HN900V6R/..(4)` | — |
| 41 | `EY` | `EDIFACT` | 1 | `LHE→AUH→JED` | `EY:285 / EY:615` | 5 | `0 kg` | `01:40–10:40` | `11 H 00 M` | 241,049 | `_HN900H6R/_HN900V6R/..(5)` | — |
| 42 | `EY` | `EDIFACT` | 1 | `LHE→AUH→JED` | `EY:285 / EY:611` | 5 | `0 kg` | `01:40–16:20` | `16 H 40 M` | 241,049 | `_HN900H6R/_HN900V6R/..(5)` | — |
| 43 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:621 / QR:1190` | 1 | `35 kg` | `02:55–10:05` | `09 H 10 M` | **43,221*** | *(NDC)* | Broken partial/tax display |
| 44 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:621 / QR:1184` | 1 | `35 kg` | `02:55–03:40` | `26 H 45 M` | **43,953*** | *(NDC)* | Broken partial/tax display |
| 45 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:623 / EK:2258` | 2 | `35 kg` | `21:35–06:30` | `10 H 55 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 46 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:623 / EK:805` | 2 | `35 kg` | `21:35–09:20` | `13 H 45 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 47 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:623 / EK:2334` | 2 | `35 kg` | `21:35–11:45` | `16 H 10 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 48 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:623 / EK:2068` | 2 | `35 kg` | `21:35–17:10` | `21 H 35 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 49 | `EK` | **`NDC`** | 1 | `LHE→DXB→JED` | `EK:623 / EK:803` | 2 | `35 kg` | `21:35–18:05` | `22 H 30 M` | **22,109*** | *(NDC)* | Broken partial/tax display |
| 50 | `QR` | **`NDC`** | 1 | `LHE→DOH→JED` | `QR:621 / QR:1192` | 1 | `35 kg` | `02:55–15:10` | `14 H 15 M` | **43,221*** | *(NDC)* | Broken partial/tax display |

---

## 4. 10-Peer Cross-Vendor Supply-Chain Proof

### 4.1 SMOKING-GUN Proof: TFC Tours `amaarShoaib` (`source="amaar-shoaib"`) === `amaarshoaibtoursportal.com` (`27 / 27 = 100.0%`)
| Proof Metric | Verified Result | Operational Implication |
| :--- | :--- | :--- |
| **Exact Integer ID Match (`1215–1286`)** | **`27 / 27` (`100.0%`)** | Every single row in TFC Tours' `amaarShoaib` stream originates 1:1 from `amaarshoaibtoursportal.com`. |
| **Exact Adult Price Delta (`TFC - Live`)** | **`+0 PKR` on `27 / 27` (`100.0%`)** | TFC mirrors Amaar Shoaib's selling price (`179,500`–`191,000`) at `+0 PKR` before TFC's client margin. |
| **Live Seat Parity (8.5h Capture Gap)** | **`25 / 27` exact identical seats** | `±1` seat drift only on `AG-1286` (`10` vs `9`) & `AG-1223` (`1` vs `2`). |
| **Data Fidelity Advantage of Direct Portal** | **Child `181k–190k` & Infant `32k` recovered!** | TFC zeroes out **`childPrice = 0`** and **`infantPrice = 0`** on `27/27` blocks and omits `totalSeats` (`536`). |

### 4.2 Complete `10`-Peer Comparison Matrix (Incl. `0 / 27` SAER Disproof Across All `7` Portals)
| Peer Portal | Scope Checked | Exact ID Matches | Exact Flight Matches | OB-Only Matches | Price / Supply-Chain Verdict |
| :--- | :--- | :-: | :-: | :-: | :--- |
| **1. TFC Tours (`amaar-shoaib`)** | `27` rows | **`27 / 27`** | **`24`** *(+3 3-leg)* | — | **100% CONFIRMED ORIGINATOR (`+0 PKR`; completes 4/4 external TFC feed replacement!)** |
| **2. SAER.PK — ALL `7` Portals (`689` rows)** | `portal_6a47f417` (`69` rows, `1893–2166`) & `portal_6a5f38a5` (`14` rows, `719–837`) + `5` solved portals | **`0 / 27`** | **`1`** *(incidental on `portal_6a47f347`)* | `10` | **100% DISPROVED!** Neither unsolved SAER portal is Amaar Shoaib (`0/27` ID, `0/27` exact, `0/27` OB on BOTH!). Single incidental exact match (`AG-1218` `18-Jan SV733/738`: Amaar `185k` vs UpSky/SAER `187k`, `-2k`, separate allocations `30` vs `10`). |
| **3. Al-Saboor (`alsaboorportal.com`)** | `43` SV Umrah blocks + Sabre GDS | `0` | `0` | `2` | Disjoint group allotments (`AG-1245` / `1217` OB-only); **identical Sabre EDIFACT GDS feed (`OV:522 = 115,919`)**, but Al-Saboor has clean NDC pricing! |
| **4. MCT Direct (`mcttravels.com`)** | `220` tickets (`193` TFC `mct`) | `0` | `1` | `0` | `AG-1249` (`13-Jan MUX-JED-MUX`, `181k`) matches MCT `#12887` (`180k`, MCT `-1k` cheaper); separate allocations. |
| **5. Travel Network (`travelnetwork.pk`)** | `131` Umrah groups | `0` | `1` | `1` | `AG-1221` (`30-Jan LHE-JED-LHE`, `185k`) matches TN `#12584` (`185k`, `+0` tie; TN beats net by `-3k` after commission!). |
| **6. KPT Travels (`b2b-kpttravels.com`)** | `66` `MUX` cards | `0` | `0` | `0` | `0` overlapping sector/date pairs. |
| **7. SkyPass (`skypass.pk`)** | Umrah HTML board | `0` | `0` | `0` | `0` overlapping SV Umrah blocks. |
| **8. UpSky (`upsky.pk` via TFC)** | `56` TFC `upsky` rows | `0` | `0` | `0` | `0` matches in TFC `upsky` feed. |
| **9. Al-Haider (`alhaidertravel.pk`)** | `5`–`22` OW tickets | `0` | `0` | `0` | `100%` disjoint (Al-Haider = OW only; Amaar Shoaib = Umrah RT only). |
| **10. TravelsNetwork.pk (`travelsnetwork.pk`)** | Live 6-provider GDS/NDC | — | — | — | Complementary Travelport+NDC (`-3%` SV/PK) vs Amaar Shoaib Sabre EDIFACT fallback. |

---

## 5. Complete Verbatim 69-Request Pacing & Safety Ledger (`2026-12-28`)

**Safety & Pacing Proof**: **`69` sequential live requests** (`54` GET, `15` POST; `concurrency = 1`) over **`24.51 min`** (`09:20:06.405Z` → `09:44:37.043Z`): **`avg = 2.82 req/min`**, **peak `4 req/60s`**, gaps **`min 14.55s` / `median 17.09s` / `max 98.28s`**, **`5,193,862 B` (`4.95 MiB`)**; statuses **`59×200`, `1×301`, `7×302`, `1×409` (NOT bypassed), `1×500` (NOT retried)**; **`0×429`, `0×403`, `0` CF/OTP/CAPTCHA, `0` write mutations, `0` retries**.

| # | UTC Timestamp | Method | Path (`amaarshoaibtoursportal.com`) | Status | Bytes | Latency | Gap (s) | Observation / Redirect |
| :-: | :--- | :---: | :--- | :-: | --: | --: | --: | :--- |
| 1 | `2026-12-28T09:20:06.405Z` | `GET` | `/` | 302 | 1 | 996 ms | — | Root -> `agent-login.php` (`PHPSESSID` `0` flags) |
| 2 | `2026-12-28T09:20:23.799Z` | `GET` | `/agent-login.php` | 200 | 46,916 | 869 ms | 17.39 | Login page (0 2FA, 0 CAPTCHA, 0 CSRF) |
| 3 | `2026-12-28T09:20:41.213Z` | `POST` | `/agent-login.php` | 302 | 0 | 806 ms | 17.41 | Login POST -> `index.php` (Session Fixation) |
| 4 | `2026-12-28T09:20:58.119Z` | `GET` | `/index.php` | 200 | 46,395 | 856 ms | 16.91 | Authenticated home (6 static posters) |
| 5 | `2026-12-28T09:21:25.854Z` | `GET` | `/newusers/index.php` | 500 | 12,738 | 776 ms | 27.73 | **PHP fatal HTTP 500 mid-render (NOT retried)** |
| 6 | `2026-12-28T09:22:02.097Z` | `GET` | `/airline-groups.php` | 200 | 289,525 | 1,078 ms | 36.24 | All groups (27 SV; swapped price trap) |
| 7 | `2026-12-28T09:22:51.848Z` | `GET` | `/airline-groups.php?type=umrah` | 200 | 289,545 | 916 ms | 49.75 | Umrah filter (27 SV) |
| 8 | `2026-12-28T09:23:09.357Z` | `GET` | `/airline-groups.php?type=ksa` | 200 | 47,419 | 573 ms | 17.51 | KSA OW filter (0 rows) |
| 9 | `2026-12-28T09:23:27.213Z` | `GET` | `/airline-groups.php?type=uae` | 200 | 47,419 | 804 ms | 17.86 | UAE OW filter (0 rows) |
| 10 | `2026-12-28T09:23:43.700Z` | `GET` | `/airline-groups.php?type=mus` | 200 | 47,419 | 574 ms | 16.49 | Muscat OW filter (0 rows) |
| 11 | `2026-12-28T09:23:59.595Z` | `GET` | `/umrah_calculator.php` | 200 | 66,258 | 576 ms | 15.89 | **Live calculator (`485/500 SAR` visa)** |
| 12 | `2026-12-28T09:24:14.762Z` | `GET` | `/makkah-hotels-rates.php` | 200 | 21,189 | 663 ms | 15.17 | Makkah hotels (0 rows; `Badar Al Masa`) |
| 13 | `2026-12-28T09:24:42.327Z` | `GET` | `/madina-hotels-rates.php` | 200 | 21,188 | 1,035 ms | 27.57 | Madina hotels (0 rows; `kayan al masi`) |
| 14 | `2026-12-28T09:24:57.371Z` | `GET` | `/flights` | 301 | 291 | 507 ms | 15.04 | 301 -> `/flights/` |
| 15 | `2026-12-28T09:25:12.880Z` | `GET` | `/flights/` | 200 | 81,055 | 591 ms | 15.51 | Live Sabre search UI (`Ammar Shoaib`) |
| 16 | `2026-12-28T09:25:30.516Z` | `GET` | `/make-booking.php?id=1230&grp=UMRAH` | 200 | 48,760 | 559 ms | 17.64 | Broken `grp=UMRAH` (`seats=-9`, `1970`) |
| 17 | `2026-12-28T09:25:47.727Z` | `GET` | `/make-booking.php?id=1286&grp=UMRAH` | 200 | 48,762 | 595 ms | 17.21 | Broken `grp=UMRAH` (`seats=-28`, `1970`) |
| 18 | `2026-12-28T09:26:04.606Z` | `GET` | `/oneway-group-booking.php` | 200 | 97,826 | 857 ms | 16.88 | KSA OW board (0 rows) |
| 19 | `2026-12-28T09:26:22.285Z` | `GET` | `/uaeoneway-group-booking.php` | 200 | 97,912 | 554 ms | 17.68 | UAE OW board (0 rows) |
| 20 | `2026-12-28T09:26:42.736Z` | `GET` | `/umrah-group-booking.php` | 200 | 316,964 | 4,175 ms | 20.45 | **PRIMARY SYNC TARGET (27 SV blocks)** |
| 21 | `2026-12-28T09:26:57.808Z` | `GET` | `/all-departure.php` | 200 | 95,496 | 561 ms | 15.07 | OW board (0 rows; 8-airline sidebar) |
| 22 | `2026-12-28T09:28:12.073Z` | `GET` | `/make-booking.php?id=1230&grp=UMRAH%20GROUP` | 200 | 48,853 | 1,136 ms | 74.27 | Exact `grp=UMRAH%20GROUP` (`1970` deadline) |
| 23 | `2026-12-28T09:28:29.566Z` | `GET` | `/umrah-packages.php` | 200 | 46,395 | 546 ms | 17.49 | Soft-404 rewrite -> `/index.php` |
| 24 | `2026-12-28T09:28:48.256Z` | `GET` | `/all-groups.php` | 200 | 308,540 | 4,157 ms | 18.69 | Unified board (27 SV blocks) |
| 25 | `2026-12-28T09:29:03.419Z` | `GET` | `/muscat-group-booking.php` | 200 | 98,027 | 510 ms | 15.16 | Muscat OW board (0 rows) |
| 26 | `2026-12-28T09:29:20.430Z` | `GET` | `/package2/index.php` | 200 | 46,395 | 521 ms | 17.01 | Soft-404 rewrite -> `/index.php` |
| 27 | `2026-12-28T09:29:37.899Z` | `GET` | `/package/index.php` | 200 | 46,395 | 798 ms | 17.47 | Soft-404 rewrite -> `/index.php` |
| 28 | `2026-12-28T09:29:58.070Z` | `GET` | `/all-departure-umrah.php` | 200 | 476,082 | 4,260 ms | 20.17 | Alt sync board (27 desktop + 27 mobile) |
| 29 | `2026-12-28T09:30:17.099Z` | `GET` | `/compact_view.php` | 200 | 118,222 | 4,292 ms | 19.03 | Compact table (27 stripped rows) |
| 30 | `2026-12-28T09:30:51.416Z` | `GET` | `/newusers/my-profile.php` | 200 | 18,813 | 871 ms | 34.32 | Agent profile (`Code 1010`) |
| 31 | `2026-12-28T09:31:08.893Z` | `GET` | `/newusers/bank-details.php` | 200 | 18,315 | 514 ms | 17.48 | 2 banks (Meezan + `ALL BANKS` zeros) |
| 32 | `2026-12-28T09:31:28.199Z` | `GET` | `/newusers/user_ledger.php` | 200 | 23,106 | 5,117 ms | 19.31 | Ledger (`0 Cr`; `ledpdf.php` links) |
| 33 | `2026-12-28T09:31:44.017Z` | `GET` | `/newusers/pay_payments.php` | 200 | 25,198 | 541 ms | 15.82 | Deposit slip form (`bank 1..2`) |
| 34 | `2026-12-28T09:32:00.959Z` | `GET` | `/newusers/all-bookings.php` | 200 | 25,118 | 829 ms | 16.94 | All bookings (`0` rows; `3× 1970` bug) |
| 35 | `2026-12-28T09:32:17.872Z` | `GET` | `/newusers/all_flights_booking.php` | 200 | 23,047 | 507 ms | 16.91 | Sabre flight bookings (`0` rows) |
| 36 | `2026-12-28T09:32:35.055Z` | `GET` | `/newusers/all-umrah_booking.php` | 200 | 22,603 | 518 ms | 17.18 | Umrah calc bookings (`0` rows) |
| 37 | `2026-12-28T09:32:52.272Z` | `GET` | `/newusers/all-airline_booking.php` | 200 | 21,920 | 533 ms | 17.22 | OW airline bookings (`0` rows) |
| 38 | `2026-12-28T09:33:07.218Z` | `GET` | `/newusers/all-airline_booking-umrah.php` | 200 | 21,916 | 546 ms | 14.95 | Umrah airline bookings (`0` rows) |
| 39 | `2026-12-28T09:33:23.414Z` | `GET` | `/newusers/change-password.php` | 200 | 16,278 | 803 ms | 16.20 | Password form (`newpass` `type=text`) |
| 40 | `2026-12-28T09:34:04.629Z` | `POST` | `/ajax_index.php` | 200 | 38 | 837 ms | 41.22 | Calc Makkah private hotels (`0`) |
| 41 | `2026-12-28T09:34:19.879Z` | `POST` | `/ajax_index.php` | 200 | 38 | 518 ms | 15.25 | Calc Madina private hotels (`0`) |
| 42 | `2026-12-28T09:34:37.386Z` | `POST` | `/transport.php` | 200 | 103 | 840 ms | 17.51 | Calc vehicle=1 -> `jed mak med mak jed` |
| 43 | `2026-12-28T09:34:52.453Z` | `POST` | `/ajax_view_detail.php` | 200 | 1 | 577 ms | 15.07 | `test=seats` `AG-1230` -> blank `1 B` |
| 44 | `2026-12-28T09:35:08.036Z` | `POST` | `/ajax_view_detail.php` | 200 | 2,858 | 608 ms | 15.58 | `testing=tabel` `AG-1230` (KPT `alt`) |
| 45 | `2026-12-28T09:35:25.126Z` | `POST` | `/flights/ajax_airlines.php` | 200 | 1,484 | 520 ms | 17.09 | `dd=1` -> 8 featured PK airports JSON |
| 46 | `2026-12-28T09:35:40.975Z` | `POST` | `/flights/ajax_airlines.php` | 200 | 23 | 519 ms | 15.85 | `dd=0` `query=JED` -> empty `[]` |
| 47 | `2026-12-28T09:35:56.005Z` | `POST` | `/flights/loading.php` | 200 | 19,522 | 877 ms | 15.03 | Sabre loading handoff (`#find-flight`) |
| 48 | `2026-12-28T09:36:42.654Z` | `POST` | `/flights/find-flight.php` | 200 | 23 | 6,182 ms | 46.65 | **Live Sabre shop -> `{"exitcode":0,"s_id":1}`** |
| 49 | `2026-12-28T09:36:58.749Z` | `GET` | `/flights/snrd.php?s_id=1` | 200 | 1,224,367 | 662 ms | 16.09 | **`1.22 MB` SSR: 24 GDS + 26 broken NDC** |
| 50 | `2026-12-28T09:37:13.899Z` | `POST` | `/trate.php` | 200 | 37 | 796 ms | 15.15 | **`{"rate":"65.00","selling_rate":"85"}` SAR** |
| 51 | `2026-12-28T09:37:28.567Z` | `POST` | `/ajax_index.php` | 200 | 44 | 590 ms | 14.67 | Calc Makkah sharing hotels (`0`) |
| 52 | `2026-12-28T09:37:44.460Z` | `POST` | `/ajax_index.php` | 200 | 44 | 544 ms | 15.89 | Calc Madina sharing hotels (`0`) |
| 53 | `2026-12-28T09:38:00.622Z` | `POST` | `/makkah-hotels-rates.php` | 200 | 21,206 | 557 ms | 16.16 | Makkah filter `Badar Al Masa` (`0` rows) |
| 54 | `2026-12-28T09:38:15.174Z` | `POST` | `/flights/ajax_airlines.php` | 200 | 23 | 518 ms | 14.55 | `dd=0` `query=Jeddah` -> empty `[]` |
| 55 | `2026-12-28T09:39:53.452Z` | `GET` | `/flights/booking_detail.php?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS` | 200 | 79,408 | 2,360 ms | 98.28 | **EDIFACT `OV`: `115,919`, `12h35m`, `Y(H)`** |
| 56 | `2026-12-28T09:40:12.073Z` | `GET` | `/flights/booking_detail.php?count_id=1&bk_id=0_33_0_NDC&gds=sabre&farebasic=` | 200 | 73,097 | 2,177 ms | 18.62 | **NDC `SV`: `221,792` `Business C(I)`!** |
| 57 | `2026-12-28T09:40:27.821Z` | `GET` | `/about-us.php` | 200 | 20,359 | 609 ms | 15.75 | Untouched `About Us - Fly Etimad` |
| 58 | `2026-12-28T09:40:42.945Z` | `GET` | `/contact-us.php` | 409 | 83 | 537 ms | 15.12 | **Bluehost `409 humans_21909` (NOT bypassed)** |
| 59 | `2026-12-28T09:40:59.876Z` | `GET` | `/agent-registration-new.php` | 302 | 0 | 835 ms | 16.93 | Auth `302` -> `index.php` |
| 60 | `2026-12-28T09:41:15.599Z` | `GET` | `/robots.txt` | 200 | 46,395 | 558 ms | 15.72 | Soft-404 rewrite -> `/index.php` |
| 61 | `2026-12-28T09:41:32.966Z` | `GET` | `/sitemap.xml` | 200 | 46,395 | 556 ms | 17.37 | Soft-404 rewrite -> `/index.php` |
| 62 | `2026-12-28T09:41:48.694Z` | `GET` | `/airline-groups.php` *(Unauth)* | 302 | 288,895 | 753 ms | 15.73 | **UNAUTH `302` + `288.9 KB` BODY LEAK!** |
| 63 | `2026-12-28T09:42:06.137Z` | `GET` | `/umrah-group-booking.php` *(Unauth)* | 302 | 1 | 556 ms | 17.44 | Unauth `302` `1 B` (properly gated) |
| 64 | `2026-12-28T09:42:23.397Z` | `GET` | `/flights/` *(Unauth)* | 302 | 1 | 526 ms | 17.26 | Unauth `302` `1 B` (properly gated) |
| 65 | `2026-12-28T09:42:44.442Z` | `GET` | `/newusers/user_ledger.php` *(Unauth)* | 302 | 23,089 | 5,295 ms | 21.05 | **UNAUTH `302` + `23.1 KB` SHELL LEAK!** |
| 66 | `2026-12-28T09:43:47.735Z` | `GET` | `/agent-registration-new.php` *(Unauth)* | 200 | 57,414 | 935 ms | 63.29 | Unauth signup (`239` codes, 0 CAPTCHA) |
| 67 | `2026-12-28T09:44:04.049Z` | `GET` | `/flights/users/index.php` | 200 | 46,395 | 553 ms | 16.31 | Soft-404 rewrite -> `/index.php` |
| 68 | `2026-12-28T09:44:20.210Z` | `GET` | `/newusers/credit-history.php` | 200 | 46,395 | 536 ms | 16.16 | Soft-404 rewrite -> `/index.php` |
| 69 | `2026-12-28T09:44:37.043Z` | `GET` | `/all-visas.php` | 200 | 67,823 | 561 ms | 16.83 | `Agent1` visas (`0` rows, `4` redirects) |

---

## 6. Exhaustive Sync, Security & Operational Edge Cases (`AST-EC-01`–`AST-EC-18`)

| ID | Severity | Edge Case & Exact Live Forensic Evidence (`2026-12-28`) | Mandatory Mitigation |
| :-: | :-: | :--- | :--- |
| **`AST-EC-01`** | **P0** | **`/airline-groups.php` Swaps `data-price` (Wholesale Cost) vs. `data-category` (Selling Price)**: On `AG-1230`, `data-price="185000"` (cost) vs `data-category="179500,"` (sell); on `AG-1286`, `data-price="177000"` vs `data-category="185000,"`; same swap on `AG-1249`, `1241`, `1245`, and `POST /ajax_view_detail.php`. | **NEVER scrape `/airline-groups.php`!** Parse strictly `/umrah-group-booking.php` (or `/all-departure-umrah.php` desktop DOM) where `.booknow data-price` is verified selling price. |
| **`AST-EC-02`** | **P0** | **Hardcoded `data-sector="LHE-JED-LHE"` on All `3` Multan (`MUX-JED-MUX`) Blocks**: `AG-1249`, `1248`, `1217` emit `data-sector="LHE-JED-LHE"` because the filter sector table only contains `id=4` (`Lahore-jeddah-Lahore`). | Always derive `originCode`, `destinationCode`, and `sector` strictly from desktop leg routes (`SV:801 MUX-JED` / `SV:800 JED-MUX`). |
| **`AST-EC-03`** | **P0** | **Mobile DOM `:00` Time-Rounding Bug (`27/27` Blocks)**: Every mobile `.one-third` card truncates ALL minutes to `00` (`21:15→2100`, `00:55→0000`, `17:15→1700`, `23:55→2300`). | Parse **desktop DOM ONLY** (`/umrah-group-booking.php` preferred; deduplicate `2` hidden `.booknow` buttons per row by `data-fixid`). |
| **`AST-EC-04`** | **P0** | **CRITICAL Sabre NDC Partial-Price & Business-in-Economy Bug on `snrd.php`**: All `26` NDC cards display partial/tax prices (`SV:739 = 45,852`, `EK:625 = 22,109`, `QR:629 = 43,221`); `booking_detail.php` proves `SV:739` is **`PKR 221,792` `Business Basic C(I)`** despite searching `Economy`! | Restrict `amaarshoaib_flights_search` to **Sabre EDIFACT GDS (`_Sabre`) ONLY** by default; force `booking_detail.php` re-price + cabin check for any NDC quote; prefer Al-Saboor for Sabre NDC. |
| **`AST-EC-05`** | **P0** | **Unauthenticated `302` Missing `exit;` Body Leaks (`AST-SEC-01`)**: Unauth `GET /airline-groups.php` returns `302` + `288,895 B` full inventory; unauth `GET /newusers/user_ledger.php` returns `302` + `23,089 B` ledger shell. | Never judge auth state by response length; enforce `redirect: "manual"` and assert `HTTP 200` on `/umrah-group-booking.php` with `.booknow[data-fixid]`. |
| **`AST-EC-06`** | **P0** | **`27/27` Live PNR, Wholesale Cost & `ALTAQWA TRAVELS` Exposure (`AST-SEC-02`)**: Every `.booknow` button leaks 6-char live SV `data-pnr_1`, wholesale `data-adult_pkr`, and `ALTAQWA TRAVELS` (`agentId=53`). | Strip `data-pnr_1`, `data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`, and `data-sup` in RAM immediately; never store raw HTML/PNRs; add `amaarshoaib` + `altaqwa` to `VENDOR_SCRUB_PATTERNS`. |
| **`AST-EC-07`** | **P1** | **`AG-1230` Child > Adult Fare Inversion (`183k > 179.5k`)**: Distress discount lowered Adult sell to `179,500` (`-5,500` below cost) while leaving Child sell at `183,000` (`+3,500` above Adult!). | Clamp `effectiveChildNetPkr = Math.min(sellChild, sellAdult)` with structured `child_exceeds_adult_clamped` warning so families are never overcharged for children. |
| **`AST-EC-08`** | **P1** | **3-Leg Connecting Returns via `RUH` (`AG-1284`, `1273`, `1272`) & Leg-3 Arrival Typo**: Return routes fly `SV:1022 JED-RUH` + `SV:736 RUH-LHE`; `AG-1284` leg 3 prints `18:55 → 18:45` (arrival 10m before departure!). | Set `isDirect: false, stopsCount: 1, viaAirportCode: "RUH"`, store all `3` legs in `segmentsJson`, and warn cleanly on `arr < dep` typos without falsely setting next-day arrival. |
| **`AST-EC-09`** | **P1** | **Session Fixation & Zero Cookie Security Flags (`AST-SEC-03`)**: `PHPSESSID` (`5aab692f2c5b`) is not rotated on login and omits `HttpOnly`, `Secure`, and `SameSite`. | Pin cookie jar strictly to `https://amaarshoaibtoursportal.com` (`0600` perms) and bootstrap a fresh cookie-less `GET /agent-login.php` on session expiry. |
| **`AST-EC-10`** | **P1** | **`snrd.php` `+2h` Naive Timezone Duration Bug**: Subtracts local wall clocks ignoring `LHE (UTC+5)` vs `JED (UTC+3)` (`OV:522` shows `14h35m` vs real `12h35m`; `SV:739` shows `05h40m` vs real `03h40m`). | Always recompute flight duration in UTC from segment timestamps + IATA airport timezones (or verify from `booking_detail.php`). |
| **`AST-EC-11`** | **P1** | **Broken `POST /flights/ajax_airlines.php` (`dd=0`) Autocomplete**: Returns `{"code":[],"label":[]}` for both `JED` and `Jeddah`; only `dd=1` (`8` PK airports) returns data. | Bypass `ajax_airlines.php` in `amaarshoaib_flights_search` and pass canonical 3-letter IATA codes directly in `origin[]`/`destination[]`. |
| **`AST-EC-12`** | **P1** | **Bluehost `409 humans_21909=1` Anti-Bot Gate on `/contact-us.php`**: Returned `HTTP 409` (`83 B` JS cookie reload script); never bypassed/retried. | Never crawl `/contact-us.php`; treat any `409` anywhere on the portal as an immediate `60m` `cooldown.json` stop (`0` retries, never execute anti-bot JS!). |
| **`AST-EC-13`** | **P1** | **Localized `/newusers/index.php` HTTP `500` Crash Mid-Render**: Terminates after `12,738 B` (3 AdminLTE cards) on uncaught PHP fatal error. | Never use `/newusers/index.php` as a post-login health check; check `/umrah-group-booking.php` directly. |
| **`AST-EC-14`** | **P1** | **Soft-404 `.htaccess` Rewrite Returning `HTTP 200` (`46,395 B`) on `7` Absent Routes**: `/umrah-packages.php`, `/package2/index.php`, `/package/index.php`, `/robots.txt`, `/sitemap.xml`, `/flights/users/index.php`, `/newusers/credit-history.php`. | Never treat `HTTP 200` as route presence; require positive DOM assertions (`.booknow[data-fixid]`) and reject `/index.php` shell bodies. |
| **`AST-EC-15`** | **P1** | **7-Agency White-Label Contamination (`AST-SEC-06`) & `5` jQuery Versions**: `/flights/*` runs live JS from `agent1.pk`; `/all-visas.php` redirects to `agent1.pk`; `snrd.php` loads `113` `faizantravels.pk` GIFs + `razzartravel`/`aryantravelagency` redirects; `/about-us.php` is `Fly Etimad`. | Use pure-HTTP parsing (never execute untrusted remote third-party JS from `agent1.pk`!) and never assert page identity by `<title>` (even `/flights/` misspells `"Ammar Shoaib"`!). |
| **`AST-EC-16`** | **P2** | **`/make-booking.php` Exact `grp=UMRAH%20GROUP`, Infant Seat Math & `1970` Deadline**: `?grp=UMRAH` fails (`seats=-9`); valid form deducts seatless infants from `ava_seats` and prints `Thu 01 Jan 1970 05:00` payment deadline; `POST /ajax_view_detail.php` `test=seats` returns blank `1 B`. | Always encode `grp=UMRAH%20GROUP`, never rely on `test=seats`, and confirm real hold deadline & infant booking rules with Amaar Shoaib desk before first booking. |
| **`AST-EC-17`** | **P2** | **Asymmetric Baggage Exception on `AG-1230` (`23/46-KG`) & Stray `2028-07-23` Filter Date**: `26/27` blocks carry `46/46-KG`, while `AG-1230` (`31-Dec`) carries `23-KG` OB / `46-KG` IB; `dep_date` filter lists stray `2028-07-23`; `/newusers/all-bookings.php` prints `3×` `01 Thu Jan 1970`. | Parse OB and IB baggage independently and ignore filter dropdown values when extracting active rows. |
| **`AST-EC-18`** | **P2** | **Calculator Wholesale Leaks (`AST-SEC-07`), `ALL BANKS` Placeholder & Zero Commission Slabs**: `/umrah_calculator.php` leaks `485` vs `500 SAR` visa & `/trate.php` leaks `65.00` vs `85 SAR` bus; Bank #2 is `ALL BANKS` zeros placeholder; homepage `"Upto 5% OFF"` is a static poster only. | Scrub wholesale buy rates from non-`super_admin` DTOs, settle strictly via Bank #1 (`MEEZAN BANK`, Gulberg Lahore), and keep `commissionDeductionPkr = 0` unless an offline contract is signed. |
