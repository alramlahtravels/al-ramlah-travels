# 10 — Exhaustive Catalog Census, Cross-Vendor Proof, Pacing Log & Sync Edge Cases

> **Verification Basis**: 100% offline statistical forensic audit over `meta/kpt-package2-parsed.json` (`66` flights / `594` combos / `2,241` priced cells), `meta/kpt-hotel-rates-parsed.json` (`37` live rows), `meta/detail-hidden-economics.json` (`8` checkout captures), `meta/cross-vendor-proof.json` (7-portal SAER & 6-vendor offline match), `meta/pacing-audit.json`, and `request-log.jsonl` (`76` verbatim requests). All PNRs, API keys, credentials, cookies, and personal IDs are strictly redacted.

---

## 1. Field-Level Data Dictionaries

### 1.1 `/package2/index.php` Parsed Card & Combo Dictionary
| Entity | Field | Type | Observed Range / Enum | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Flight Card** | `packageId` | `int` | `890`–`965` (`66` active) | Matches `group_id` and `fk_master_id[]` 1:1 |
| **Flight Card** | `airline` | `string` | `airblue` (25), `saudi arabian airlines` (23), `pia` (18) | Lowercased `data-airline` attribute |
| **Flight Card** | `sectorAttr` / `sectorDisplay` | `string` | `mux-jed`/`MUX-JED-MUX` (48), `mux-med`/`MUX-MED-MUX` (17), **`MUX-MED-MED` (1 typo: `953`)** | `100%` Multan (`MUX`) origin |
| **Flight Card** | `duration` | `int` | `20` (16), `21` (23), `27` (6), `28` (21) | Calendar days |
| **Flight Card** | `depDate` | `ISO date` | `2027-01-02` – `2027-02-27` | `57`-day departure horizon |
| **Flight Card** | `seats` | `int` | `1`–`30` (Sum = **`1,022`**) | Live remaining seats (`ava_seats`) |
| **Flight Card** | `ticketOnlyPkr` | `int` | `162,000`–`190,000` (Mean `174,879`) | Links to `confirm-ticket-only.php` |
| **Flight Card** | `ticketPlusVisaPkr` | `int` | `233,250`–`261,500` (Mean `244,814`) | Links to `../quick-package/confirm-package-old.php` |
| **Flight Card** | `visaTransportDeltaPkr` | `int` | `68,250`–`72,250` (Median `69,250`) | Equals `(s_price - adult_price) + 41,250` visa/transport |
| **Hotel Combo** | `entryNo` / `hotelComboId` | `string` | `9` combos/card (`594` total) | Unique per flight-hotel assignment (`entry_no`) |
| **Hotel Combo** | `badge` | `string` | `Package 1`..`Package 14` (`522`) or `""` (`72` PIA rows) | Empty on last `4` combos of all `18` PIA blocks |
| **Hotel Combo** | `tiers.{shared,quad,triple,double}` | `int\|null` | `253,500`–`876,500` (`2,241` priced, `135` omitted) | Per-person PKR; `shared` is `594/594` (100% populated) |

### 1.2 Checkout Forms Hidden-Input Dictionary (`confirm-package-old.php` `137` / `quick-package` `104` / `confirm-ticket-only.php` `101`)
| Group | Field Name(s) | Example Observed / Redacted Value | Disclosure / Economic Role |
| :--- | :--- | :--- | :--- |
| **URL & Totals** | `package_id`, `room_type`, `price`, `final_price`, `no_pax`, `infant_count`, `df_roe` | `890`, `shared`, `275750`, `275750`, `1`, `0`, `75` | **`?price=` client-controlled**; `df_roe=75` fixed |
| **Ticket-Only Only** | `adult_price`, `child_price`, `infant_price` (×2), `booking_type`, `is_ticket_only` | `182000`, `162000`, `["30000","66000"]`, `package`, `1` | Duplicate `infant_price` hidden field (`30k` vs `66k`) |
| **Airline Allotments** | `pnr`, `supplier_acc_id`, `supplier_acc_name`, `agent_id`, `contact_pac_phone` | **`<REDACTED_PNR>`**, `1081`/`2461`/`1055`, `SAUDI AIRLINE`, `165`/`44`, `<REDACTED_PHONE>` | **P0 Leak**: Live group PNR + direct airline ledger accounts |
| **Wholesale Ticket** | `group_price`, `price_child`, `price_infants`, `adult_pkr`, `child_pkr`, `infant_pkr` | SV `177k`/`157k`/`28k`; PK `172k`/`152k`/`28k`; PA `157k`/`142k`/`23,184` | Wholesale airline net cost (`PKR`) |
| **Internal Pkg Ticket** | `s_price`, `s_price_child`, `s_price_infants`, `s_adult_pkr`, `s_child_pkr`, `s_infant_pkr` | SV `212k`/`192k`/`30k`; PK `202k`/`182k`/`30k`; PA `192k`/`177k`/`30k` | Internal package sell base (`+30k–35k` above buy) |
| **3-Leg Hotel Stays** *(Full Pkg)* | `hotel_name[]`, `hotel_city[]`, `hotel_distance[]`, `hotel_checkin[]`, `hotel_checkout[]`, `hotel_nights[]`, `buying_per[]`, `selling_per[]`, `buying_price[]`, `selling_price[]`, `supplier_acc_id_h[]` | `3` legs (`6n+8n+6n` or `4n+20n+4n`), `40->45 SAR` & `115->120 SAR`, `1254` (`Test 1`) | Formula: `selling_price = selling_per × nights × 75 ÷ 5` (Sharing) |
| **Visa & Bundled Bus** | `visa_type`, `visa_route`, `visa_buy_price`, `visa_buy_pkr`, `visa_sell_price`, `visa_sell_pkr`, `inf_buying_price`, `inf_selling_price`, `inf_selling_pkr`, `infant_price` | `transport`, `JED-MAK-MED-MAK-JED` / `MED-MAK-MED`, `530` (`39,750`) -> `550` (`41,250`), Infant `460` -> `480` (`36,000`), `infant_price=66000` | Transport bundled inside visa (`transport_sell_pkr[] = 0`) |

### 1.3 Live Tariff & Group AJAX Dictionaries (`hotel_rates`, `trate.php`, `all-departure.php`)
- **`hotel_rates` (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`)**: `hotelRaw`, `stars` (`1..5`), `dateRange`, `distanceRaw` (`"8.00 Meters"`..`"1300.00 Meters"`), `sharing`, `double`, `triple`, `quad`, `quint` (SAR/night, `0` = omitted) + `ajax_index.php` `Hexa` (`825`).
- **`trate.php`**: Request `vehicle={1..5}&route={exact_option_string}` -> Response `\n{"rate":"300.00","selling_rate":"340"}` (wholesale buy vs sell SAR).
- **`all-departure.php` (`.booknow`)**: `data-tour_id`/`data-fixid` (`915`), `data-adult_pkr` (`70000` buy), `data-price` (`80000` sell), `data-pchild` (`80000`), `data-pinfant` (`40000`), `data-ava_seats` (`6`), `data-tot_seats` (`10`), `data-pnr_1` (`<REDACTED_PNR>`).

---

## 2. Room-Tier Quartile Analysis (All 2,241 Priced Cells / 594 Combos)

### 2.1 Overall Distribution Across All 66 Flight Cards (PKR per Person)

| Price Tier / Product | Priced Cells | Omitted Cells | Min | P25 | Median (P50) | P75 | Max | Mean |
| :--- | --: | --: | --: | --: | --: | --: | --: | --: |
| **Ticket-Only (Adult)** | 66 | 0 | 162,000 | 164,000 | 175,000 | 182,000 | 190,000 | 174,879 |
| **Ticket + Visa + Transport** | 66 | 0 | 233,250 | 233,250 | 243,250 | 253,250 | 261,500 | 244,814 |
| **Full Package — Shared (5-bed)** | **594** | **0** | 253,500 | 283,050 | 295,600 | 311,775 | 507,500 | 298,697 |
| **Full Package — Quad (4-bed)** | **531** | **63** | 258,563 | 292,938 | 309,000 | 329,500 | 569,000 | 312,992 |
| **Full Package — Triple (3-bed)** | **540** | **54** | 267,000 | 309,500 | 332,250 | 354,250 | 671,500 | 335,438 |
| **Full Package — Double (2-bed)** | **576** | **18** | 283,875 | 340,250 | 376,000 | 406,010 | 876,500 | 379,271 |
| **All Priced Full-Pkg Cells** | **2,241** | **135** | **253,500** | **296,850** | **321,375** | **354,625** | **876,500** | **331,647** |

### 2.2 Breakdown by Airline & Room Tier (PKR)

| Airline | Tier | Cells | Min | P25 | Median | P75 | Max | Mean |
| :--- | :--- | --: | --: | --: | --: | --: | --: | --: |
| **Airblue (`PA`, 25 cards)** | Shared | 225 | 253,500 | 271,350 | 284,850 | 293,850 | 328,350 | 283,785 |
| **Airblue (`PA`)** | Quad | 189 | 258,563 | 280,500 | 297,375 | 309,000 | 352,125 | 296,051 |
| **Airblue (`PA`)** | Triple | 189 | 267,000 | 296,250 | 318,750 | 334,250 | 391,750 | 316,985 |
| **Airblue (`PA`)** | Double | 225 | 283,875 | 328,500 | 362,250 | 384,750 | 471,000 | 359,543 |
| **PIA (`PK`, 18 cards)** | Shared | 162 | 266,425 | 286,900 | 300,250 | 311,115 | 360,384 | 300,267 |
| **PIA (`PK`)** | Quad | 135 | 272,219 | 297,813 | 313,530 | 329,125 | 388,960 | 314,398 |
| **PIA (`PK`)** | Triple | 144 | 281,875 | 316,000 | 337,132 | 357,000 | 436,587 | 337,783 |
| **PIA (`PK`)** | Double | 144 | 301,188 | 352,375 | 383,688 | 413,548 | 531,840 | 384,784 |
| **Saudia (`SV`, 23 cards)** | Shared | 207 | 275,750 | 293,825 | 310,250 | 331,100 | 507,500 | 313,676 |
| **Saudia (`SV`)** | Quad | 207 | 281,375 | 303,969 | 323,750 | 348,500 | 569,000 | 327,544 |
| **Saudia (`SV`)** | Triple | 207 | 290,750 | 320,875 | 345,250 | 377,500 | 671,500 | 350,656 |
| **Saudia (`SV`)** | Double | 207 | 309,500 | 353,188 | 388,250 | 435,500 | 876,500 | 396,880 |

*(Note: Saudia's extreme `max` values — `507,500` Shared up to `876,500` Double — are caused by `package_id=904` `entry_no=4993` having a **`68 Nights`** Makkah stay-leg typo inside a `20d` itinerary!)*

### 2.3 Breakdown by Duration & Room Tier (PKR)

| Duration | Shared Med (n) | Quad Med (n) | Triple Med (n) | Double Med (n) |
| :---: | --: | --: | --: | --: |
| **20d** (`16` cards) | 303,050 (`144`) | 315,500 (`144`) | 336,250 (`144`) | 377,750 (`144`) |
| **21d** (`23` cards) | 284,850 (`207`) | 295,500 (`189`) | 316,250 (`189`) | 352,375 (`198`) |
| **27d** (`6` cards) | 342,500 (`54`) | 363,688 (`45`) | 397,750 (`45`) | 464,000 (`54`) |
| **28d** (`21` cards) | 298,200 (`189`) | 316,000 (`153`) | 341,875 (`162`) | 392,250 (`180`) |

### 2.4 Exact 135-Cell Omission Matrix (`7` Affected Packages)

| `package_id` | Airline | Dep Date | Duration | Combos | Priced Cells | Omitted Cells | Present Tiers | Missing Tiers |
| :-: | :--- | :---: | :-: | :-: | --: | --: | :--- | :--- |
| **`916`** | PIA | `2027-01-02` | 28d | 9 | 9 | **27** | `shared` only | `quad`, `triple`, `double` |
| **`938`** | PIA | `2027-01-30` | 21d | 9 | 9 | **27** | `shared` only | `quad`, `triple`, `double` |
| **`920`** | PIA | `2027-01-04` | 28d | 9 | 27 | **9** | `shared`, `triple`, `double` | `quad` |
| **`919`** | Airblue | `2027-01-03` | 27d | 9 | 18 | **18** | `shared`, `double` | `quad`, `triple` |
| **`928`** | Airblue | `2027-01-05` | 28d | 9 | 18 | **18** | `shared`, `double` | `quad`, `triple` |
| **`933`** | Airblue | `2027-01-08` | 21d | 9 | 18 | **18** | `shared`, `double` | `quad`, `triple` |
| **`942`** | Airblue | `2027-01-13` | 28d | 9 | 18 | **18** | `shared`, `double` | `quad`, `triple` |
| **Total** | **3 PK + 4 PA** (`0` SV) | — | — | **63** | **117** | **135** | — | **`63` Quad + `54` Triple + `18` Double** |

---

## 3. Offline 7-Portal SAER & 6-Vendor Cross-Match Statistical Proof

> **Methodology**: 100% offline cross-join of KPT's `66` `package2` flights + `1` standalone row + `37` live hotel rows against saved local SAER captures (`689` `flights-agency.json` rows, `404` `flight-board.json` rows, `40` hotels across all `7` SAER portals) and saved TFC (`ecrm` / `upsky`), UpSky, Jinnah, Rahimia, and TravelsNetwork datasets (`meta/cross-vendor-proof.json`). **Zero live network calls to any other vendor.**
> **Formal Verdict**: **`INDEPENDENT_ORIGINATOR_NOT_A_SAER_PORTAL_MIRROR`**.

### 3.1 SAER 7-Portal Cross-Match Matrix

| SAER Portal ID | `flights-agency` Rows | `flight-board` Rows | Numeric ID Collisions | True `(ID + Flight + Date)` Matches | Physical `(Flight + Date)` Overlaps | Ticket Price Delta (`KPT - SAER`) | Seat Delta (`KPT - SAER`) |
| :--- | --: | --: | --: | --: | --: | :---: | :---: |
| `portal_6a47f347cb7e30814815e0c6` | 65 | 65 | 0 | **0** | 0 | — | — |
| `portal_6a47f3cfcb7e30814815e0c8` (SkyPass) | 210 | 84 | 0 | **0** | **1** | **`0 PKR`** (tie) | `-33` |
| `portal_6a64a79de34569f29b78f454` | 254 | 141 | 0 | **0** | **3** | **`-2,000 PKR`** | `-17` to `+5` |
| `portal_6a5f3dd5649a787125d1f92c` | 33 | 0 | 0 | **0** | 0 | — | — |
| `portal_6a5f38a5649a787125d1f929` | 14 | 0 | 0 | **0** | 0 | — | — |
| `portal_6a47f417cb7e30814815e0c9` | 69 | 67 | 0 | **0** | 0 | — | — |
| `portal_6a47f395cb7e30814815e0c7` | 44 | 47 | **14** *(14/14 disjoint!)* | **0** | **5** | **`-3,000 PKR`** | `-31` to `+7` |
| **ALL 7 SAER PORTALS** | **689** | **404** | **14 (0% true)** | **0 / 689** | **9** | **`-3,000` to `0 PKR`** | **`-33` to `+7`** |

### 3.2 Proof That All `14` Numeric ID Collisions (`898–965`) Are 100% Disjoint

Every single one of the `14` colliding integer IDs between KPT `package2` and SAER `portal_6a47f395cb7e30814815e0c7` refers to a completely different date, airline, or route — proving KPT is a separate MySQL auto-increment tenant:

| Numeric ID | KPT `package2` Flight | SAER `portal_6a47f395cb7e30814815e0c7_{id}` | Same Flight? |
| :-: | :--- | :--- | :-: |
| `898` | `2027-02-03 MUX-JED-MUX SV801/SV800` | `2027-01-28 LHE-JED-LHE 735/738` | **FALSE** |
| `906` | `2027-02-23 MUX-JED-MUX SV801/SV800` | `2027-02-01 LHE-JED-LHE 733/734` | **FALSE** |
| `911` | `2027-02-27 MUX-JED-MUX SV801/SV800` | `2027-02-05 LHE-JED-LHE 735/738` | **FALSE** |
| `920` | `2027-01-04 MUX-MED-MUX PK715/PK716` | `2027-02-11 LHE-JED-LHE 733/734` | **FALSE** |
| `928` | `2027-01-05 MUX-JED-MUX PA-872/PA-871` | `2027-02-17 LHE-JED-LHE 739/738` | **FALSE** |
| `929` | `2027-01-18 MUX-MED-MUX PK715/PK716` | `2027-02-17 LHE-JED-LHE 735/734` | **FALSE** |
| `949` | `2027-01-20 MUX-JED-MUX PA-870/PA-871` | `2027-01-04 MUX-JED-MUX 801/800` | **FALSE** |
| `954` | `2027-02-06 MUX-MED-MUX PK715/PK716` | `2027-01-09 MUX-JED-MUX 801/800` | **FALSE** |
| `956` | `2027-01-23 MUX-JED-MUX PA-872/PA-871` | `2027-01-11 MUX-JED-MUX 801/800` | **FALSE** |
| `959` | `2027-01-26 MUX-JED-MUX PA-872/PA-871` | `2027-01-14 MUX-JED-MUX 801/800` | **FALSE** |
| `961` | `2027-01-28 MUX-JED-MUX PA-872/PA-871` | `2027-01-16 MUX-JED-MUX 801/800` | **FALSE** |
| `962` | `2027-01-29 MUX-JED-MUX PA-870/PA-873` | `2027-01-17 MUX-JED-MUX 801/800` | **FALSE** |
| `964` | `2027-01-30 MUX-JED-MUX PA-872/PA-873` | `2027-01-19 MUX-JED-MUX 801/800` | **FALSE** |
| `965` | `2027-01-31 MUX-JED-MUX PA-870/PA-873` | `2027-01-20 MUX-JED-MUX 801/800` | **FALSE** |

### 3.3 Exact `9` Physical `SV801/SV800` `MUX-JED-MUX` Overlaps (KPT Beats SAER by `-2k to -3k PKR`)

| # | Dep Date | KPT `pkg_id` | SAER Composite ID | KPT Ticket-Only | SAER Ticket | Delta (`KPT - SAER`) | KPT Seats | SAER Seats | KPT Min Sharing Pkg |
| :-: | :---: | :-: | :--- | --: | --: | --: | --: | --: | --: |
| 1 | `2027-01-09` | `892` | `portal_6a47f395cb7e30814815e0c7_954` | `182,000` | `185,000` | **`-3,000`** | 20 | 51 | `275,750` |
| 2 | `2027-01-09` | `892` | `portal_6a64a79de34569f29b78f454_12596` | `182,000` | `184,000` | **`-2,000`** | 20 | 15 | `275,750` |
| 3 | `2027-01-11` | `912` | `portal_6a47f395cb7e30814815e0c7_956` | `182,000` | `185,000` | **`-3,000`** | 18 | 11 | `275,750` |
| 4 | `2027-01-11` | `912` | `portal_6a47f3cfcb7e30814815e0c8_sky-72d8ee5d2c93` | `182,000` | `182,000` | **`0` (Tie)** | 18 | 51 | `275,750` |
| 5 | `2027-01-11` | `912` | `portal_6a64a79de34569f29b78f454_12597` | `182,000` | `184,000` | **`-2,000`** | 18 | 35 | `275,750` |
| 6 | `2027-01-16` | `913` | `portal_6a47f395cb7e30814815e0c7_961` | `182,000` | `185,000` | **`-3,000`** | 19 | 28 | `275,750` |
| 7 | `2027-01-16` | `913` | `portal_6a64a79de34569f29b78f454_12837` | `182,000` | `184,000` | **`-2,000`** | 19 | 20 | `275,750` |
| 8 | `2027-02-04` | `899` | `portal_6a47f395cb7e30814815e0c7_980` | `187,000` | `190,000` | **`-3,000`** | 9 | 20 | `281,750` |
| 9 | `2027-02-05` | `900` | `portal_6a47f395cb7e30814815e0c7_981` | `187,000` | `190,000` | **`-3,000`** | 8 | 25 | `281,750` |

### 3.4 Hotel & Multi-Vendor Ecosystem Cross-Check
- **SAER `40`-Hotel Fuzzy Overlap (`3` matches, all Makkah)**:
  1. `jada khalil (anas)` (`25 SAR` Sharing / `85 SAR` Double) <-> SAER `JADA KHALIL` (`jada`, `khalil`)
  2. `Number one hotel` (`17 SAR` Sharing / `85 SAR` Double) <-> SAER `HOTEL NUMBER ONE 3` (`number`, `one`)
  3. `JUD AL MARJAN` (`0 SAR` Sharing / `100 SAR` Double) <-> SAER `WAQAR SALMIYA/JOOD MARJAN` (`marjan`)
- **TFC (`ecrm` / `upsky`) & UpSky Overlap**: Zero sub-supplier overlap with TFC `ecrm` (Rahimia) or TFC `upsky` (UpSky). KPT shares the **Journey Online PHP/MySQL software template** with `upsky.pk` (`ajax_index.php`, `trate.php`, `confirm-package-old.php`, `city_id=57/58`, `df_roe=75`), but operates an independent database, independent direct airline allotments (`1081`, `2461`, `1055`), and `100%` Multan (`MUX`) inventory.

---

## 4. Complete 76-Row Verbatim Pacing & Safety Log (`request-log.jsonl`)

**Compliance Summary (`meta/pacing-audit.json`)**: `76` total live requests (`73` on `b2b-kpttravels.com` over `40.52` min: `concurrency = 1`, `minGapSec = 15.88s`, `medianGapSec = 18.74s`, `avgReqPerMin = 1.80`, `peakReqPerMin = 4 <= 5`, `12,060,997 B` + `3` on `kpttravels.com`: `minGapSec = 7.56s`, `137,765 B`). All `7/7` safety invariants `true` (`0` forbidden vendor calls, `0` write/booking mutations, `0` `429/403/502/503/504`, `0` retries).

| # | UTC Timestamp | Host | Method | Path | Status | Bytes | Latency | Gap (s) | Note |
| :-: | :--- | :--- | :---: | :--- | :-: | --: | --: | --: | :--- |
| 1 | `2026-12-22T16:41:27.035Z` | `b2b-kpttravels.com` | `GET` | `/agent-login.php` | 200 | 63,238 | 1,567 ms | — | Phase 0 unauth GET agent-login.php |
| 2 | `2026-12-22T16:41:46.623Z` | `b2b-kpttravels.com` | `GET` | `/robots.txt` | 404 | 546 | 943 ms | 18.64 | Phase 0 unauth GET robots.txt |
| 3 | `2026-12-22T16:44:21.869Z` | `b2b-kpttravels.com` | `POST` | `/agent-login.php` | 200 | 63,576 | 1,848 ms | 153.36 | Phase 1 Step-1 login POST (inline response) |
| 4 | `2026-12-22T16:48:31.575Z` | `b2b-kpttravels.com` | `POST` | `/agent-login.php` | 200 | 63,775 | 2,389 ms | 247.24 | Phase 1 Step-2 2FA POST (inline response) |
| 5 | `2026-12-22T16:52:01.701Z` | `b2b-kpttravels.com` | `POST` | `/agent-login.php` | 302 | 0 | 1,432 ms | 208.66 | Phase 1 Step-2 2FA POST -> redirect index.php |
| 6 | `2026-12-22T16:52:21.170Z` | `b2b-kpttravels.com` | `GET` | `/index.php` | 500 | 16,782 | 1,033 ms | 18.44 | Phase 1 Post-2FA landing GET |
| 7 | `2026-12-22T16:53:59.096Z` | `b2b-kpttravels.com` | `GET` | `/users/index.php` | 200 | 32,698 | 1,123 ms | 96.78 | Stage 1: Agent Dashboard |
| 8 | `2026-12-22T16:54:20.830Z` | `b2b-kpttravels.com` | `GET` | `/all-departure.php` | 200 | 127,928 | 1,037 ms | 20.69 | Stage 1: One Way Groups |
| 9 | `2026-12-22T16:54:38.746Z` | `b2b-kpttravels.com` | `GET` | `/all-departure-umrah.php` | 200 | 99,942 | 1,292 ms | 16.57 | Stage 1: Umrah Groups |
| 10 | `2026-12-22T16:54:58.492Z` | `b2b-kpttravels.com` | `GET` | `/umrah_calculator.php` | 200 | 77,870 | 1,078 ms | 18.66 | Stage 1: Umrah Calculator |
| 11 | `2026-12-22T16:55:23.267Z` | `b2b-kpttravels.com` | `GET` | `/makkah-hotels-rates.php` | 200 | 65,154 | 5,577 ms | 19.19 | Stage 1: Makkah Hotels Rates |
| 12 | `2026-12-22T16:55:45.592Z` | `b2b-kpttravels.com` | `GET` | `/madina-hotels-rates.php` | 200 | 56,449 | 3,112 ms | 18.99 | Stage 1: Madina Hotels Rates |
| 13 | `2026-12-22T16:56:02.639Z` | `b2b-kpttravels.com` | `GET` | `/umrah-packages.php` | 200 | 75,495 | 1,029 ms | 16.01 | Stage 1: Economy Umrah Packages |
| 14 | `2026-12-22T16:56:24.706Z` | `b2b-kpttravels.com` | `GET` | `/package2/index.php` | 200 | 4,576,227 | 3,090 ms | 18.94 | Stage 1: Complete Umrah Packages (package2) |
| 15 | `2026-12-22T16:56:47.122Z` | `b2b-kpttravels.com` | `GET` | `/package/index.php` | 200 | 4,095,204 | 4,548 ms | 17.82 | Stage 1: Legacy Umrah Packages (package) |
| 16 | `2026-12-22T16:57:05.406Z` | `b2b-kpttravels.com` | `GET` | `/flights/index.php` | 200 | 537,133 | 1,512 ms | 16.70 | Stage 1: Flight Bookings / GDS Search |
| 17 | `2026-12-22T16:57:22.315Z` | `b2b-kpttravels.com` | `GET` | `/users/all-airline_booking.php` | 200 | 29,076 | 767 ms | 16.14 | Stage 1: Oneway Group Bookings |
| 18 | `2026-12-22T16:57:39.903Z` | `b2b-kpttravels.com` | `GET` | `/users/all-airline_booking-umrah.php` | 200 | 29,067 | 1,065 ms | 16.47 | Stage 1: Umrah Group Bookings |
| 19 | `2026-12-22T16:57:57.671Z` | `b2b-kpttravels.com` | `GET` | `/users/package-booking.php` | 200 | 28,052 | 990 ms | 16.76 | Stage 1: Package Bookings |
| 20 | `2026-12-22T16:58:17.295Z` | `b2b-kpttravels.com` | `GET` | `/users/all-umrah_booking.php` | 200 | 29,772 | 1,190 ms | 18.43 | Stage 1: Calculator Bookings |
| 21 | `2026-12-22T16:58:34.966Z` | `b2b-kpttravels.com` | `GET` | `/users/pay_payments.php` | 200 | 32,823 | 833 ms | 16.83 | Stage 1: Top Up / Banks / Payments |
| 22 | `2026-12-22T16:58:52.985Z` | `b2b-kpttravels.com` | `GET` | `/users/user_ledger.php` | 200 | 30,203 | 759 ms | 17.24 | Stage 1: View Ledger |
| 23 | `2026-12-22T16:59:14.928Z` | `b2b-kpttravels.com` | `GET` | `/users/change-password.php` | 200 | 23,061 | 869 ms | 21.07 | Stage 1: Change Password (GET read-only) |
| 24 | `2026-12-22T17:02:55.108Z` | `b2b-kpttravels.com` | `GET` | `/all-departure-b2c.php` | 200 | 129,403 | 2,023 ms | 218.05 | Stage 2: One Way Groups B2C |
| 25 | `2026-12-22T17:03:17.139Z` | `b2b-kpttravels.com` | `GET` | `/all-departure-umrah-b2c.php` | 200 | 104,837 | 1,115 ms | 20.88 | Stage 2: Umrah Groups B2C |
| 26 | `2026-12-22T17:03:38.439Z` | `b2b-kpttravels.com` | `GET` | `/all-packages-new.php` | 404 | 25 | 1,165 ms | 20.07 | Stage 2: All Packages New |
| 27 | `2026-12-22T17:03:57.518Z` | `b2b-kpttravels.com` | `GET` | `/transport-rates.php` | 200 | 54,143 | 974 ms | 18.03 | Stage 2: Transport Rates |
| 28 | `2026-12-22T17:04:18.114Z` | `b2b-kpttravels.com` | `GET` | `/all-visas.php` | 200 | 67,623 | 1,222 ms | 19.36 | Stage 2: All Visas |
| 29 | `2026-12-22T17:04:39.295Z` | `b2b-kpttravels.com` | `GET` | `/hotel-details.php` | 200 | 59,082 | 1,215 ms | 19.95 | Stage 2: Hotel Details |
| 30 | `2026-12-22T17:05:00.648Z` | `b2b-kpttravels.com` | `GET` | `/bank-details.php` | 404 | 25 | 915 ms | 20.42 | Stage 2: Bank Details |
| 31 | `2026-12-22T17:05:20.070Z` | `b2b-kpttravels.com` | `GET` | `/my-bookings.php` | 302 | 1 | 990 ms | 18.40 | Stage 2: My Bookings -> redirect agent-login.php |
| 32 | `2026-12-22T17:07:05.941Z` | `b2b-kpttravels.com` | `GET` | `/users/my-profile.php` | 200 | 26,122 | 1,694 ms | 104.14 | Stage 2b: Users My Profile |
| 33 | `2026-12-22T17:07:23.573Z` | `b2b-kpttravels.com` | `GET` | `/users/quick-package-booking.php` | 200 | 28,052 | 953 ms | 16.66 | Stage 2b: Quick Package Bookings |
| 34 | `2026-12-22T17:07:40.720Z` | `b2b-kpttravels.com` | `GET` | `/users/umrah-calculator/all-mofa-vouchers-new.php` | 200 | 25,276 | 1,104 ms | 16.01 | Stage 2b: MOFA Vouchers |
| 35 | `2026-12-22T17:07:58.806Z` | `b2b-kpttravels.com` | `GET` | `/users/umrah-calculator/list-orders.php` | 200 | 27,111 | 894 ms | 17.18 | Stage 2b: Manual Voucher Orders |
| 36 | `2026-12-22T17:08:17.278Z` | `b2b-kpttravels.com` | `GET` | `/users/umrah-calculator/add-umrah-booking-split.php?vtype=2` | 200 | 132,057 | 1,014 ms | 17.45 | Stage 2b: Manual Voucher Full Form (GET read-only) |
| 37 | `2026-12-22T17:08:37.492Z` | `b2b-kpttravels.com` | `GET` | `/users/umrah-calculator/add-umrah-booking-split.php?vtype=454` | 200 | 122,291 | 1,090 ms | 19.12 | Stage 2b: Manual Voucher Visa Form (GET read-only) |
| 38 | `2026-12-22T17:08:57.927Z` | `b2b-kpttravels.com` | `GET` | `/flights/flights_booking.php` | 200 | 138,540 | 1,024 ms | 19.41 | Stage 2b: Flights Bookings List |
| 39 | `2026-12-22T17:09:19.163Z` | `b2b-kpttravels.com` | `GET` | `/faqs.php` | 200 | 15,149 | 751 ms | 20.48 | Stage 2b: FAQs |
| 40 | `2026-12-22T17:09:40.413Z` | `b2b-kpttravels.com` | `GET` | `/newusers/index.php` | 404 | 25 | 730 ms | 20.52 | Stage 2b: Newusers Dashboard (speculative) |
| 41 | `2026-12-22T17:09:58.397Z` | `b2b-kpttravels.com` | `GET` | `/package2/confirm-ticket-only.php?package_id=890&room_type=ticket_only&price=182000` | 200 | 54,932 | 765 ms | 17.22 | Stage 2b Detail: SV 20d Ticket Only (890) |
| 42 | `2026-12-22T17:10:15.076Z` | `b2b-kpttravels.com` | `GET` | `/quick-package/confirm-package-old.php?package_id=890&room_type=package&price=253250.00` | 200 | 52,373 | 784 ms | 15.88 | Stage 2b Detail: SV 20d Ticket+Visa (890) |
| 43 | `2026-12-22T17:10:36.307Z` | `b2b-kpttravels.com` | `GET` | `/package2/confirm-package-old.php?package_id=890&hotel_id=11&room_type=shared&price=275750&entry_no=4864` | 200 | 51,846 | 952 ms | 20.28 | Stage 2b Detail: SV 20d Full Hotel Pkg Shared (890/11/4864) |
| 44 | `2026-12-22T17:10:55.757Z` | `b2b-kpttravels.com` | `GET` | `/package2/confirm-ticket-only.php?package_id=916&room_type=ticket_only&price=175000` | 200 | 54,894 | 767 ms | 18.68 | Stage 2b Detail: PK 28d MUX-MED Ticket Only (916) |
| 45 | `2026-12-22T17:11:13.100Z` | `b2b-kpttravels.com` | `GET` | `/quick-package/confirm-package-old.php?package_id=916&room_type=package&price=243250.00` | 200 | 52,347 | 776 ms | 16.56 | Stage 2b Detail: PK 28d MUX-MED Ticket+Visa (916) |
| 46 | `2026-12-22T17:11:34.506Z` | `b2b-kpttravels.com` | `GET` | `/package2/confirm-package-old.php?package_id=916&hotel_id=20&room_type=shared&price=271150&entry_no=5098` | 200 | 51,798 | 873 ms | 20.53 | Stage 2b Detail: PK 28d Full Hotel Pkg Shared (916/20/5098) |
| 47 | `2026-12-22T17:11:54.268Z` | `b2b-kpttravels.com` | `GET` | `/package2/confirm-ticket-only.php?package_id=933&room_type=ticket_only&price=164000` | 200 | 54,882 | 765 ms | 18.99 | Stage 2b Detail: PA 21d MUX-JED Ticket Only (933) |
| 48 | `2026-12-22T17:12:15.415Z` | `b2b-kpttravels.com` | `GET` | `/quick-package/confirm-package-old.php?package_id=933&room_type=package&price=233250.00` | 200 | 52,331 | 771 ms | 20.36 | Stage 2b Detail: PA 21d MUX-JED Ticket+Visa (933) |
| 49 | `2026-12-22T17:12:32.924Z` | `b2b-kpttravels.com` | `POST` | `/ajax_view_detail.php` | 200 | 3,554 | 737 ms | 16.77 | Stage 2b AJAX: ajax_view_detail fixid=915 |
| 50 | `2026-12-22T17:12:51.823Z` | `b2b-kpttravels.com` | `POST` | `/ajax_index.php` | 200 | 1,068 | 2,247 ms | 16.65 | Stage 2b AJAX: ajax_index Makkah hotels (city_id=57) |
| 51 | `2026-12-22T17:13:14.929Z` | `b2b-kpttravels.com` | `POST` | `/ajax_index.php` | 200 | 612 | 2,439 ms | 20.66 | Stage 2b AJAX: ajax_index Madina hotels (city_id=58) |
| 52 | `2026-12-22T17:13:35.408Z` | `b2b-kpttravels.com` | `POST` | `/transport.php` | 200 | 135 | 724 ms | 19.75 | Stage 2b AJAX: transport routes vehicle=1 (Staria) |
| 53 | `2026-12-22T17:13:53.326Z` | `b2b-kpttravels.com` | `POST` | `/transport.php` | 200 | 39 | 748 ms | 17.16 | Stage 2b AJAX: transport routes vehicle=2 (Sharing Bus) |
| 54 | `2026-12-22T17:14:12.756Z` | `b2b-kpttravels.com` | `POST` | `/transport.php` | 200 | 133 | 847 ms | 18.57 | Stage 2b AJAX: transport routes vehicle=5 (Economy Bus) |
| 55 | `2026-12-22T17:14:30.009Z` | `b2b-kpttravels.com` | `GET` | `/flights/ajax_airlines.php?term=JED` | 200 | 98 | 749 ms | 16.49 | Stage 2b AJAX: flights/ajax_airlines.php?term=JED |
| 56 | `2026-12-22T17:16:25.021Z` | `b2b-kpttravels.com` | `POST` | `/ajax_index.php` | 200 | 213 | 1,081 ms | 113.90 | Stage 3 AJAX: ajax_index hotel_id=86 rooms |
| 57 | `2026-12-22T17:16:46.513Z` | `b2b-kpttravels.com` | `POST` | `/trate.php` | 200 | 39 | 764 ms | 20.72 | Stage 3 AJAX: trate.php Staria JED-MAK |
| 58 | `2026-12-22T17:17:07.748Z` | `b2b-kpttravels.com` | `POST` | `/trate.php` | 200 | 39 | 757 ms | 20.47 | Stage 3 AJAX: trate.php Economy Bus JED TO MAK |
| 59 | `2026-12-22T17:17:29.235Z` | `b2b-kpttravels.com` | `GET` | `/js/scripts.js` | 200 | 5,299 | 729 ms | 20.75 | Stage 3 Bundle: js/scripts.js |
| 60 | `2026-12-22T17:17:47.208Z` | `b2b-kpttravels.com` | `GET` | `/js/search.js` | 200 | 824 | 707 ms | 17.25 | Stage 3 Bundle: js/search.js |
| 61 | `2026-12-22T17:18:08.245Z` | `b2b-kpttravels.com` | `GET` | `/jquery/calender.js?v=18` | 200 | 8,862 | 730 ms | 20.30 | Stage 3 Bundle: jquery/calender.js |
| 62 | `2026-12-22T17:18:24.958Z` | `b2b-kpttravels.com` | `GET` | `/homepage-inc/region_list_new_1.js?version=14` | 404 | 546 | 731 ms | 15.98 | Stage 3 Bundle: homepage-inc/region_list_new_1.js |
| 63 | `2026-12-22T17:18:43.171Z` | `b2b-kpttravels.com` | `GET` | `/flights/fare_calendar.js?v=1` | 200 | 12,623 | 721 ms | 17.49 | Stage 3 Bundle: flights/fare_calendar.js |
| 64 | `2026-12-22T17:19:02.508Z` | `b2b-kpttravels.com` | `GET` | `/flights/js/main.js?v=1.0.1` | 200 | 61,091 | 983 ms | 18.35 | Stage 3 Bundle: flights/js/main.js |
| 65 | `2026-12-22T17:19:23.555Z` | `b2b-kpttravels.com` | `GET` | `/css/style.css` | 200 | 78,564 | 954 ms | 20.09 | Stage 3 Bundle: css/style.css |
| 66 | `2026-12-22T17:19:42.562Z` | `b2b-kpttravels.com` | `GET` | `/css/custom.css` | 200 | 2,417 | 729 ms | 18.28 | Stage 3 Bundle: css/custom.css |
| 67 | `2026-12-22T17:20:01.744Z` | `b2b-kpttravels.com` | `GET` | `/css/theme-blue.css` | 200 | 3,022 | 710 ms | 18.47 | Stage 3 Bundle: css/theme-blue.css |
| 68 | `2026-12-22T17:20:21.461Z` | `b2b-kpttravels.com` | `GET` | `/assets/assets-new/css/style.css` | 200 | 34,915 | 704 ms | 19.01 | Stage 3 Bundle: assets/assets-new/css/style.css |
| 69 | `2026-12-22T17:20:42.901Z` | `b2b-kpttravels.com` | `GET` | `/flights/css/main.css?v=1.0.0` | 200 | 225,905 | 949 ms | 20.49 | Stage 3 Bundle: flights/css/main.css |
| 70 | `2026-12-22T17:21:02.600Z` | `b2b-kpttravels.com` | `GET` | `/` | 500 | 14,859 | 957 ms | 18.74 | Stage 3 Public: b2b-kpttravels.com/ |
| 71 | `2026-12-22T17:21:20.863Z` | `b2b-kpttravels.com` | `GET` | `/about-us.php` | 200 | 14,961 | 718 ms | 17.54 | Stage 3 Public: /about-us.php |
| 72 | `2026-12-22T17:21:40.917Z` | `b2b-kpttravels.com` | `GET` | `/contact-us.php` | 200 | 18,961 | 727 ms | 19.32 | Stage 3 Public: /contact-us.php |
| 73 | `2026-12-22T17:21:58.213Z` | `b2b-kpttravels.com` | `GET` | `/agent-registration-new.php` | 200 | 62,982 | 724 ms | 16.57 | Stage 3 Public: /agent-registration-new.php |
| 74 | `2026-12-22T17:21:59.349Z` | `kpttravels.com` | `GET` | `/` | 200 | 136,173 | 1,120 ms | — | Stage 3 Sister: kpttravels.com/ |
| 75 | `2026-12-22T17:22:08.295Z` | `kpttravels.com` | `GET` | `/robots.txt` | 404 | 796 | 472 ms | 8.46 | Stage 3 Sister: kpttravels.com/robots.txt |
| 76 | `2026-12-22T17:22:16.353Z` | `kpttravels.com` | `GET` | `/sitemap.xml` | 404 | 796 | 493 ms | 7.56 | Stage 3 Sister: kpttravels.com/sitemap.xml |

---

## 5. Prioritized Sync Edge Cases (`KPT-EC-01`..`KPT-EC-15`)

| ID | Severity | Edge Case & Exact Evidence | Mandatory Sync / Parser Mitigation |
| :---: | :---: | :--- | :--- |
| **`KPT-EC-01`** | **P0** | **Mandatory TOTP 2FA on Login**: Fresh login requires 6-digit Google Authenticator `2fa_code` (`trust_device=1` lasts 24h). | Provision Base32 TOTP seed in vault (`otplib`) + persist `PHPSESSID` & trusted-device cookie jar; fail closed with human alert if 2FA challenge loops. |
| **`KPT-EC-02`** | **P0** | **Post-2FA Landing HTTP `500` Crash**: `GET /index.php` and `GET /` crash mid-render at `<!-- Payment Alert Modal -->` (`14.8–16.8 KB`). | Never follow `Location: index.php` after Step 2 `302`; directly request `/package2/index.php` and validate session via `.pk-card` presence. |
| **`KPT-EC-03`** | **P0** | **`4.57 MB` Single-Page DOM Bloat + Duplicate `/package/`**: `/package2/index.php` is `4,576,227 B`; `/package/index.php` duplicates `4,095,204 B`. | Never fetch `/package/index.php`; stream/parse `/package2/index.php` with `cheerio`/streaming regex and enforce `>= 15s` request spacing. |
| **`KPT-EC-04`** | **P0** | **Standalone Group `AG-915` Multi-Field Corruption (`KPT-BUG-02`)**: `PF746` (AirSial) labeled `AIR ARABIA`, desktop `13:54–16:54` vs mobile `1300–1600`, empty `-KG Baggage`, `0` Umrah group rows. | **Hard Quarantine**: Reject any `/all-departure.php` row where IATA flight prefix (`PF`) conflicts with `data-airline` (`AIR ARABIA`) or baggage is null. |
| **`KPT-EC-05`** | **P0** | **Corrupted Stay-Leg Arithmetic (`4` Anomalous Combos)**: `pkg 904 / entry 4993` lists **`68 Nights`** Makkah (`74 Nights` summary -> `876,500 PKR` Double!) on a `20d` flight; `pkg 955 / 5450` & `pkg 898 / 4938` list two `MAKKAH` legs with zero `MADINAH`; `pkg 951 / 5413` has only `1` leg. | Quarantine any combo where `sum(stay_nights) > duration + 1`, `max_tier > 550,000 PKR` for economy hotel, or Makkah/Madinah leg is missing. |
| **`KPT-EC-06`** | **P1** | **Corrupted Return Sector `MUX-MED-MED` (`KPT-BUG-03`)**: `package_id=953` (`2027-02-01`, `28d`, `20` seats) sets `PK716` leg 2 as `MED -> MED`. | Detect `leg[1].from === leg[1].to` on round-trip Umrah blocks; normalize destination to `leg[0].from` (`MUX`) with audit warning or quarantine. |
| **`KPT-EC-07`** | **P1** | **`135 / 2,376` Omitted Room-Tier Cells (`KPT-BUG-04`)**: `7` packages (`916, 919, 920, 928, 933, 942, 938`) omit `63` Quad, `54` Triple, `18` Double cells. | Emit `null` for missing tiers — never backfill `0` or copy `shared` price into `quad`/`triple`/`double`. |
| **`KPT-EC-08`** | **P1** | **Dual Margin Split & Zero Commission Deduction**: Ticket-Only adds `+3k–7k` over `group_price`; Full Pkg / Quick Pkg uses `s_price` (`+30k–35k` over buy) + `41,250` visa; `commissionDeductionPkr = 0`. | Keep Ticket-Only (`confirm-ticket-only.php` -> `group_tickets`) and Full Package (`package2` -> `group_packages`) strictly separated; never subtract `-10,000 PKR` UpSky commission. |
| **`KPT-EC-09`** | **P1** | **Inverted `MAD -> MAK -> MAD` Sequence on `18` PIA `MUX-MED` Flights**: Arrival at `MED` reverses hotel order vs `MUX-JED`, and card `stayLegs` only prints 2 of 3 legs. | Derive entry airport from `leg[0].to` (`MED` vs `JED`) and compute 3rd leg nights as `duration - (leg1_nights + leg2_nights)` (verified on `pkg 890` & `916`). |
| **`KPT-EC-10`** | **P1** | **Numeric `package_id` Collision Trap (`898–965`)**: `14` KPT integer IDs collide with unrelated SAER `portal_6a47f395cb7e30814815e0c7` flights (`14/14` disjoint). | Prefix external IDs (`kpt_pkg_{id}`) and run cross-vendor dedup strictly on `(canonical_carrier, normalized_flight_no, dep_date, origin, dest)`. |
| **`KPT-EC-11`** | **P2** | **Hotel Tariff Hygiene & Junk Pollution (`KPT-BUG-05`)**: `HADAYA TOWER` `"8.00 Meters"`, `NAJMA KHALEEJ` split across `2` rows, `MAKKAH CASH HOTEL OUT SOURCE`, `KPT SPECIAL`, `TEST HOTEL NAME`, `TRANSPORT`, `ZIARAT`. | Enforce distance sanity (`>= 50m` -> flag `8.00m` for manual review), denylist synthetic/cash/test regexes, and merge duplicate `hotel_id=149` tiers by overlapping date window. |
| **`KPT-EC-12`** | **P2** | **Unlabeled `72` PIA Hotel Combos & Casing/Slash Drift**: `18 × 4 = 72` combos have empty `badge`, and hotel names vary (`qasar e saad (shuttle)` vs `QASAR E SAAD (SHUTTLE)`). | Key combos by `entry_no` / `hotel_id`, normalize hotel aliases via `hotel_aliases`, and strip `/Similar` suffixes during canonical resolution. |
| **`KPT-EC-13`** | **P2** | **Airblue AM/PM & Saudia Flight-No / Baggage Variations**: `2` Airblue cards have `10:45 AM–02:30 AM` / `10:00 PM–02:05 PM` typos; `1` Saudia card uses `"SV 801"`; `2` Saudia cards have `23+7 KG` outbound baggage. | Strip internal whitespace from flight numbers (`SV 801` -> `SV801`), store per-leg baggage verbatim, and flag negative/16h flight durations. |
| **`KPT-EC-14`** | **P2** | **`ajax_index` `Hexa` Room Tier & `0 SAR` Sentinels + Transport Whitespace**: `Hexa` (`825`) exists only in AJAX; `14` hotel rows use `0` for unavailable tiers; `transport.php` keys have `"  JED-MAK"` / `"JED TO MAK "`. | Treat `0` SAR as `null` (not free!), preserve raw whitespace only when POSTing `trate.php`, and trim on ingestion into `vendor_catalog_rates`. |
| **`KPT-EC-15`** | **P2** | **Sensitive PII / Wholesale Leakage in Raw HTML (`SEC-01`, `SEC-02`, `SEC-03`)**: Live PNRs, wholesale buy costs, and Google Maps keys are embedded in checkout/calculator HTML over insecure `PHPSESSID`. | Never persist raw `confirm-*.php` HTML to logs or public R2 buckets; redact PNRs & wholesale net columns before any non-`super_admin` view (`CONST-SEC-03`). |
