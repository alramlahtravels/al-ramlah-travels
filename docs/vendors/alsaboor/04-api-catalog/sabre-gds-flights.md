# 04.3 — Gondal Viaggi Live Sabre GDS + Sabre NDC Flights API Catalog (`/flights/*`)

> **Scope**: Complete HTTP/AJAX contract specification for Al-Saboor's **white-labeled Gondal Viaggi Live Flight Engine** mounted under `/flights/` (`X-Powered-By: PHP/8.5.14`, `<title>Gondal Viaggi -Travels</title>`, `gv-*` UI classes) — **ENABLED on Al Ramlah Travels' account (`Agent Code 3760`, Sabre PNR Permissions: `Hold: ON · Cancel: OFF · Issue: OFF`, ZERO 2FA!)**.
> **Reconciled Count**: **29 unique contracts** (**11 live-verified** across **`12`** live HTTP calls + **18 static-only** covering PNR mutations, UI helpers, and `8` disabled NDC/LCC adapters). Zero PNR holds, ticket issues, or cancellations were executed.
> **Strategic Significance**: Makes Al-Saboor our **4th live GDS/NDC flight portal** — our **ONLY live Sabre GDS + Sabre NDC** portal with **zero 2FA** (complementing TravelsNetwork.pk Travelport+NDC, KPT Travelport [2FA], and TFC IATI). **STRICT GOVERNANCE RULE**: Live Sabre GDS endpoints are **ON-DEMAND ONLY — NEVER cron-synced!**

---

## 1. End-to-End Live Search & Fare-Rule Call Sequence

```mermaid
sequenceDiagram
    participant C as Client / alsaboor_flights_search
    participant IDX as /flights/index.php
    participant INIT as /flights/init-search.php
    participant SNRD as /flights/snrd.php?s_id=N
    participant SABRE as /flights/ajax_sabre_search.php
    participant CAL as /flights/ajax_calendar_fares.php
    participant ALT as /flights/ajax_sabre_alt_dates.php
    participant RULES as /flights/ajax_fare_rules.php
    participant BK as /flights/booking_detail.php

    Note over C,IDX: Shared PHPSESSID from POST /agent-login.php (0 2FA)
    C->>CAL: Optional GET 31-day lowest fares (sabre_ad7_multi JSON)
    C->>INIT: POST form1 (type, tripType, cabin, origin[], destination[], depDate[], adult/child/infant)
    INIT-->>C: HTTP 302 Location: snrd.php?s_id=1 (stores search in PHP session)
    C->>SNRD: GET /flights/snrd.php?s_id=1 (extracts count_id=1, confirms sabre_ajax_call="not")
    C->>SABRE: POST count_id=1 (5.33s -> 1.15 MB HTML: 50 itins / 114 branded fares, 25 GDS + 25 NDC)
    C->>ALT: Optional POST count_id=1&refresh=0 (2.91s -> ±3d 7-day lowest-fare HTML strip)
    C->>RULES: Optional POST count_id=1&bin=0&it_idx=0&fare_id=0&force_live=0 (4.74s -> Sabre Live Fare Rules JSON)
    C->>BK: Optional GET ?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS (Base + Tax breakdown)
    Note over C,BK: STOP HERE FOR READ-ONLY! Never POST thankyou.php or ajax-sabre-pnr-action.php unless agent confirms Hold.
```

---

## 2. Live-Verified Contracts (11 Contracts / 12 Live Requests)

### 2.1 `GET /flights/index.php` (#31)
- **Observed (2 live calls)**:
  1. **Authenticated (`25-flights-index.html`)**: `HTTP 200`, **`723,931 B` (`724 KB`)**, `787 ms`, `<title>AL-SABOOR GROUP - Modern Flight Booking</title>`.
  2. **Unauthenticated (`57-unauth-flights-index.html`)**: `HTTP 302` → `Location: login.php`, `0 B`, `1,315 ms`.
- **Embedded Capabilities & Master Data**:
  - Trip types: `oneway` (`type=0`), `round_trip` (`type=1`), `multi_city` (`type=2`, dynamic leg builder `#multi_city_box`).
  - Cabins: `Economy`, `Business`, `First-Class`.
  - Embedded master catalogs: **`169` airlines** (JS array) and **`20` featured airports** (`KHI, LHE, ISB, PEW, MUX, SKT, JED, MED, RUH, DMM, DXB, SHJ, AUH, DOH, MCT, KWI, LHR, IST, GYD, KUL`), backed by live `GET /flights/ajax_airlines.php`.
  - Live calendar preview wired directly to `GET /flights/ajax_calendar_fares.php`.

### 2.2 `POST /flights/init-search.php` (#32) — **Search Session Initializer**
- **Observed (`40-flights-init-search.html`)**: `HTTP 302 Found` → `Location: snrd.php?s_id=1`, `0 B`, `546 ms`.
- **Request Payload (`application/x-www-form-urlencoded`, 18 form fields from `#form1`)**:
  | Field | Type | Observed Specimen / Allowed Values | Notes |
  | :--- | :--- | :--- | :--- |
  | `type` | `int` | `0` (`oneway`), `1` (`round_trip`), `2` (`multi_city`) | Numeric mirror of `tripType` |
  | `tripType` | `enum` | `oneway` \| `round_trip` \| `multi_city` | Radio selector |
  | `cabin` | `enum` | `Economy` \| `Business` \| `First-Class` | Exact casing required |
  | `origin[]` | `IATA[]` | `LHE` | One element per leg (`multi_city` appends legs) |
  | `destination[]` | `IATA[]` | `JED` | One element per leg |
  | `write_dep[]` | `string[]` | `Lahore (LHE)` | Display label stored in session |
  | `write_arr[]` | `string[]` | `Jeddah (JED)` | Display label stored in session |
  | `depDate[]` | `DD/MM/YYYY[]` | `20/01/2027` | **Slash-delimited `DD/MM/YYYY`!** |
  | `ret_date` | `DD/MM/YYYY` | `""` (OW) or `DD/MM/YYYY` (RT) | Blank for One-Way |
  | `adult`, `child`, `infant` | `int` | `1`, `0`, `0` | Passenger counts |
  | `branded` | `0\|1` | `1` | Enables branded fare family expansion (`114` fares across `50` itins) |
  | `rate_type` | `0\|1` | `0` | `0` = standard, `1` = direct/non-stop or special flag |
  | `selected_apis` | `string` | `""` (default all active = Sabre) | Optional carrier/API filter |
  | `promo_code`, `debug`, `get_flight` | `string\|0\|1` | `""`, `0`, `1` | Optional flags |

### 2.3 `GET /flights/snrd.php` (#33) — **Results Shell & Provider Feature Flags**
- **Observed (`40-flights-search-hop1.html`)**: `GET /flights/snrd.php?s_id=1` → `HTTP 200`, **`815,212 B` (`815 KB`)**, `467 ms`, `<title>AL-SABOOR GROUP</title>`.
- **Provider Activation State (Extracted Verbatim from Inline `<script>`)**:
  ```js
  var sabre_ajax_call       = "not";       // ACTIVE — triggers POST ajax_sabre_search.php
  var sb_alt_ajax_call      = "lazy";      // ACTIVE — triggers POST ajax_sabre_alt_dates.php
  var count_id              = 1;           // Matches ?s_id=1 search slot in PHP $_SESSION
  var pia_ndc_ajax_call     = "disabled";  // Disabled
  var pia_ajax_call         = "disabled";  // Disabled (PIA Hitit)
  var blue_ajax_call        = "disabled";  // Disabled (AirBlue)
  var air_arabia_ajax_call  = "disabled";  // Disabled (Air Arabia)
  var al_jazeera_ajax_call  = "disabled";  // Disabled (Jazeera)
  var fly_ajax_call         = "disabled";  // Disabled (FlyDubai)
  var em_ajax_call          = "disabled";  // Disabled (Emirates Direct NDC)
  var tk_ajax_call          = "disabled";  // Disabled (Turkish NDC)
  ```
- **Session Slot Indexing**: Each `POST init-search.php` increments `s_id` / `count_id` (`1`, `2`, `3`, …) inside the PHP session; subsequent `ajax_sabre_search.php`, `ajax_sabre_alt_dates.php`, `ajax_fare_rules.php`, and `booking_detail.php` calls reference that exact `count_id`.

### 2.4 `POST /flights/ajax_sabre_search.php` (#34) — **Live Sabre GDS + NDC Results**
- **Observed (`41-flights-sabre-search-results.html`)**: `HTTP 200`, **`1,154,143 B` (`1.15 MB`)**, **`5,330 ms`**, `Content-Type: text/html; charset=UTF-8`. Note: also re-emits `Set-Cookie: PHPSESSID` (`HttpOnly; Secure`).
- **Request Payload** (`application/x-www-form-urlencoded`): `count_id=1`.
- **Response Architecture (Unified Sabre GDS + Sabre NDC HTML Fragment)**:
  - Returns **`50` itineraries** (`114` total branded fare options) across **`12` airlines** for `LHE → JED` (`2027-01-20`, 1 ADT Economy):
    - **`25` Sabre EDIFACT GDS itineraries** (`data-source="gds"`): `OV` (2), `XY` (5), `PK` (3), `WY` (2), `X1` (2), `GF` (2), `ET` (1), `EK` (1 interline via `PK 305`), `RJ` (3), `EY` (4). Booking links use `bk_id=0_{it_idx}_{fare_id}_Sabre&gds=sabre&farebasic=_{CODE}`.
    - **`25` Sabre NDC itineraries** (`data-source="ndc"`): **`SV` (`3` direct flights `SV 737/739/735`, `8` branded fares!)**, `QR` (`12` itins, `39` branded fares), `EK` (`10` itins, `20` branded fares). Booking links use `bk_id=0_{it_idx}_{fare_id}_NDC&gds=sabre&farebasic=`.
  - **Key DOM `data-*` Attributes on Result Cards & Fare Options**: `data-airline`, `data-airname`, `data-price`, `data-pkr_price`, `data-total_price`, `data-source` (`gds|ndc`), `data-stop`/`data-stops`, `data-duration`, `data-count_id`, `data-bin`, `data-it_idx`, `data-fare_id`, `data-bk_id`, `data-sol_id`/`data-sol_ids`, `data-plane_code`, `data-od_info`.

### 2.5 `POST /flights/ajax_sabre_alt_dates.php` (#35) — **±3-Day Alternate Dates Matrix**
- **Observed (`42-flights-sabre-alt-dates.html`)**: `HTTP 200`, `20,395 B`, `2,911 ms`, `Content-Type: text/html; charset=UTF-8`.
- **Request Payload**: `count_id=1&refresh=0` (`refresh=1` bypasses session cache).
- **Response**: `#sbCalendarCard` (`data-provider="sabre"`, `data-cal-count="7"`, `data-had-live="1"`) containing 7 `.fcx-cell.date-box` cells (`2027-01-17` → `2027-01-23`) with `data-dep`, `data-ret`, `data-price`, `data-dmy`, `data-is-active`, carrier code (`OV, EK, PK`), and lowest-fare pill (`PKR 95,478` on `2027-01-21` `PK`), plus a hidden `#flightForm` (`POST init-search.php`) to re-query any clicked date.

### 2.6 `GET /flights/ajax_calendar_fares.php` (#36) — **31-Day Sabre Fare Calendar JSON**
- **Observed (`39-flights-ajax-calendar-LHE-JED.json`)**: `HTTP 200`, `3,080 B`, `2,877 ms`, `Content-Type: application/json; charset=UTF-8`.
- **Query Parameters**:
  `origin=LHE&destination=JED&trip_type=oneway&stage=dep&month=2027-01&dep_date=2027-01-20&stay_days=0&cabin=Economy`
  *(For Round-Trip return calendar: `trip_type=round_trip&stage=ret&stay_days=<N>`.)*
- **Response JSON Schema (Verbatim Structure)**:
  ```json
  {
    "ok": true,
    "source": "sabre_ad7_multi",
    "origin": "LHE",
    "destination": "JED",
    "trip_type": 0,
    "stage": "dep",
    "month": "2027-01",
    "min_price": 95478,
    "min_full": "PKR 95,478",
    "fares": {
      "2027-01-20": { "price": 115919, "short": "116k", "full": "PKR 115,919", "airline": "OV", "tier": "mid" },
      "2027-01-21": { "price": 95478, "short": "95.5k", "full": "PKR 95,478", "airline": "PK", "tier": "low" }
    }
  }
  ```
- **Coverage**: Returned all `31` days of Jan 2027 (`PKR 95,478`–`154,692`, tiers `low | mid | high`) across `7` carriers (`PK, OV, QR, EY, GF, XY, EK`).

### 2.7 `POST /flights/ajax_fare_rules.php` (#37) — **Sabre Live Fare Rules JSON**
- **Observed (`53-flights-ajax-fare-rules.json`)**: `HTTP 200`, `1,835 B`, `4,738 ms`, `Content-Type: application/json; charset=UTF-8`.
- **Request Payload**: `count_id=1&bin=0&it_idx=0&fare_id=0&force_live=0` (values read from `.js-live-fare-rules` `data-*` attributes on each search card).
- **Response JSON Schema (Verbatim Specimen — `OV 522/285` `HFVGDS`)**:
  ```json
  {
    "ok": true, "count_id": 1, "bin": 0, "it_idx": 0, "fare_id": 0,
    "route": "LHE → JED", "airline_code": "OV", "airline_name": "SALAM AIR",
    "brand_name": "Standard", "price_display": "PKR 115,919", "cabin": "Economy",
    "rbds": "H", "fare_basis": "HFVGDS", "is_ndc": false,
    "brands": [{ "fare_id": 0, "brand_name": "Standard", "cabin": "Economy", "rbds": "H", "fare_basis": "HFVGDS", "price_display": "PKR 115,919", "is_ndc": false, "active": true }],
    "source": "Sabre Live Fare Rules", "cached": false, "fetched_at": "28 Dec 2026, 08:07",
    "baggage": "1 PC", "validity_note": "VALIDATING CARRIER SPECIFIED - OV",
    "stay_note": "Maximum Stay — Latest Travel Start: 31 Mar 2027 (Ex-LHE)",
    "penalties": {
      "refundable": true, "changeable": false,
      "refund_before": "Permitted (No Fee)", "refund_after": "Permitted (No Fee)",
      "change_before": "Not Permitted", "change_after": "Not Permitted", "raw_penalties": []
    },
    "categories": [
      { "title": "Cancellation & Date Change Penalties", "items": ["..."] },
      { "title": "Fare Restrictions & Ticket Validity", "items": ["VALIDATING CARRIER SPECIFIED - OV"] },
      { "title": "Stay & Travel Validity", "items": ["Maximum Stay — Latest Travel Start: 31 Mar 2027 (Ex-LHE)"] },
      { "title": "Tax Refund Conditions", "items": ["YQI Tax (LHE → MCT) [Before]: Refundable — PKR 2,437", "... (8 lines total)"] }
    ]
  }
  ```
- **Critical Discrepancy Noted**: `ajax_sabre_search.php` flagged `OV 522/285` as `refundable: false` on the summary card, whereas `ajax_fare_rules.php` (`Sabre Live Fare Rules`) returned `penalties.refundable: true` (`Permitted (No Fee)`) + `8` refundable `YQI`/`YRI` tax lines (`PKR 2,437` / `8,787` / `7,322`). Always verify refundability via `ajax_fare_rules.php` before quoting!

### 2.8 `GET /flights/booking_detail.php` (#38) — **Fare Breakdown & Passenger Checkout**
- **Observed (`54-flights-booking-detail-sabre.html`)**: `GET /flights/booking_detail.php?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS` → `HTTP 200`, `292,409 B`, `1,552 ms`.
- **Verified Fare Breakdown (`OV 522/285`, `LHE → MCT → JED`, Standard, RBD `H`, FareBasis `HFVGDS`)**:
  - **Base Fare**: `PKR 73,960` · **Taxes & Surcharges**: `PKR 41,959` · **Grand Total**: `PKR 115,919` (`Base + Taxes === Total`, exact `0 PKR` discrepancy).
  - **Inclusions**: Hand baggage `7 KG`, Checked baggage `1 PC`, Meal `Yes`, Terminals (`LHE` Terminal `M`, `JED` Terminal `4`).
- **Checkout Form (`#form1` → `POST thankyou.php?count_id=1&bk_id=0_0_0_Sabre`, `multipart/form-data`, `59` fields)**:
  - Per-segment hidden arrays (`2` legs): `validating_carrier`, `flight_type[]`, `class_cabin[]`, `sub_class[]`, `depart[]`, `depart_date[]`, `depart_time[]`, `dep_terminal[]`, `arr[]`, `arr_date[]`, `arr_time[]`, `arr_terminal[]`, `flight_no[]`, `operating_flight_no[]`, `airline_code[]`, `operating_airline_code[]`, `flight_duration[]`, `hand_baggage[]`, `check_baggage[]`, `meal[]`, `FareBasisCode[]`.
  - Passenger inputs: `adult_title1`, `adult_gender_1`, `adult_s_name[]`, `adult_g_name[]`, `adult_dob[]`, `adult_nationality[]`, `adult_pass_cni[]`, `adult_pass_port[]`, `adult_pass_exp[]`, `adult_pass_img[]` (`file`), `phone`, `email`, `create_pnr=1`, `remarks`, `return_booking_url`.
- **Built-in Passport MRZ OCR Scanner**: Embeds client-side MRZ crop modal + ICAO 9303 check-digit validator (`mrzCharVal`, `mrzCheckDigit`) with OCR confusion repair and sliding alignment (`1–3` noise char tolerance).

### 2.9 `GET /flights/ajax_airlines.php` (#39) — **Live Airport Autocomplete**
- **Observed (`38-flights-ajax-airlines-JED.json`)**: `GET /flights/ajax_airlines.php?term=JED` (client also appends `&sid=<Date.now()>`) → `HTTP 200`, `150 B`, `486 ms`, `Content-Type: application/json; charset=utf-8`.
- **Response (Verbatim)**:
  ```json
  [{"code":"JED","name":"Jeddah International","airport":"Jeddah International","city_name":"Jeddah","country_name":"SAUDI ARABIA","country_code":"sa"}]
  ```

### 2.10 `GET /flights/flightBookingDashboard.php` (#40) & `GET /flights/all_bookings.php` (#41)
- **`flightBookingDashboard.php`**: `HTTP 200`, `150,454 B`, `640 ms`, `<title>Gondal Viaggi -Travels</title>` — GDS KPI dashboard displaying Al Ramlah's Sabre PNR permission flags (**`Hold: ON · Cancel: OFF · Issue: OFF`**), balance/markup widget (`per` % or fixed PKR), and `0` bookings.
- **`all_bookings.php`**: `HTTP 200`, `193,689 B`, `553 ms`, `<title>AL-SABOOR GROUP - My Bookings</title>` — GDS PNR management table (`0` bookings) wiring `ajax-sabre-pnr-action.php` (`issue`/`cancel`), `final_ticket_pirnt.php?fk_master_id=`, and `request.php?req=iss&fb_id=`.

---

## 3. Static-Only Contracts (18 Contracts — NEVER CALLED)

| # | Method | Path (`/flights/...`) | Status in Code | Parameters / Semantics |
| :-: | :---: | :--- | :---: | :--- |
| 42 | `POST` | `/flights/thankyou.php` | **Active (WRITE)** | `?count_id={n}&bk_id={bin}_{it}_{fare}_{Sabre\|NDC}` (`multipart/form-data`, `59` fields, `create_pnr=1`) — **creates live Sabre PNR hold**. NEVER automate without explicit human operator confirmation! |
| 43 | `POST` | `/flights/ajax-sabre-pnr-action.php` | **Active (WRITE)** | `FormData { action: "issue" \| "cancel", m_id: <fk_master_id> }` → JSON `{ ok, message }`. Blocked by account perms (`Cancel: OFF`, `Issue: OFF`). |
| 44 | `GET` | `/flights/final_ticket_pirnt.php` | Active (Print) | `?fk_master_id={id}` — printable e-ticket view (verbatim typo `pirnt`). |
| 45 | `GET` | `/flights/request.php` | **Active (WRITE)** | `?req=iss&fb_id={id}` — submits manual ticket-issue request to Al-Saboor desk when self-issue is `OFF`. |
| 46 | `POST` | `/flights/set_currency.php` | Active (Session) | `currency={CODE}` (`application/x-www-form-urlencoded`) — switches display currency stored in PHP session. |
| 47 | `GET` | `/flights/ajax_set_airline_filter.php` | Active (UI) | Returns dynamic sidebar airline filter HTML after Sabre results inject into `#container`. |
| 48 | `POST` | `/flights/ajax-get-promo.php` | Active (UI) | `{ airline: "<IATA>" }` — checks carrier-level promo codes when single airline selected. |
| 49 | `POST` | `/flights/ajax_tk_promo.php` | Commented / Disabled | Replaced by `ajax-get-promo.php` in Sabre-only mode (`// var promoEndpoint = (airlines[0] === 'TK') ? 'ajax_tk_promo.php' : ...`). |
| 50 | `POST` | `/flights/loading.php` | Legacy Fallback | Legacy search form target (`21` inputs) commented/hidden inside `snrd.php`; superseded by `init-search.php`. |
| 51 | `POST` | `/flights/ajax_pia_ndc.php` | Disabled | `{ count_id, ajax_call: 1 }` — disabled (`pia_ndc_ajax_call = "disabled"`). |
| 52 | `POST` | `/flights/ajax_tk_ndc_search.php` | Disabled | `{ count_id }` → JSON `{ cards_html }` — disabled (`tk_ajax_call = "disabled"`). |
| 53 | `POST` | `/flights/ajax_ek_calendar.php` | Disabled | `{ count_id, cal_action: "init"\|"batch", pairs }` — disabled (`em_ajax_call = "disabled"`). |
| 54 | `POST` | `/flights/ajax_tk_calendar.php` | Disabled | `{ count_id, cal_action: "init"\|"batch", pairs }` — disabled (`tk_ajax_call = "disabled"`). |
| 55 | `POST` | `/flights/ajax_alt_date_find_flight.php` | Commented Legacy | Commented-out predecessor to `ajax_sabre_alt_dates.php`. |
| 56 | `POST` | `/flights/ajax_view_detail.php` | Embedded Bridge | `{ fixid, testing: "tabel" }` — loads group-ticket preview inside `snrd.php` modal `#gb_sec_ajax`. |
| 57 | `GET` | `/flights/new-destination.php` | Hotel Stub | Destination autocomplete for `#region-title` in `snrd.php` (min 3 chars). |
| 58 | `GET` | `/flights/city_srch2.php` | Hotel Stub | Legacy destination autocomplete in `flights/index.php` (min 3 chars). |
| 59 | `GET` | `/flights/get-hotels.php` | Hotel Stub | `?keyword={kw}&region={reg}` → JSON hotel autocomplete stub. |
