# 04.3 — Live Sabre GDS + Sabre NDC Flight Engine API Catalog (`/flights/*`)

> **Scope**: Complete HTTP/AJAX contract specification for Amaar Shoaib Tours' **Journey Online / Agent1 White-Label Live Sabre GDS + Sabre NDC Flight Engine** mounted at `/flights/` (`<title>Ammar Shoaib | Book Flights</title>` — note `"Ammar"` typo!) — **ENABLED on Al Ramlah Travels' account (`Agent Code 1010`, ZERO 2FA!)**, making Amaar Shoaib our **5th live GDS/NDC portal**.
> **Reconciled Count**: **16 unique contracts** (**8 live-verified** across **`12`** live HTTP calls + **8 static-only** covering EDIFACT vs NDC PNR creation, `3` disabled adapters, footer newsletter, FAQ, and logout) from our live read-only forensic capture (2026-12-28). Zero PNR holds or bookings were submitted.
> **CRITICAL OPERATIONAL WARNING (EDIFACT GDS ONLY — DO NOT TRUST `snrd.php` NDC PRICES!)**:
> - **Sabre EDIFACT GDS (`24` itins / `47` options)**: **CLEAN & ACCURATE** (`PKR 115,919–241,049`; cheapest `OV:522/285 = PKR 115,919` matches [Al-Saboor's Sabre GDS](../../alsaboor/04-api-catalog/sabre-gds-flights.md) to the exact rupee and verifies identically on `booking_detail.php`!).
> - **Sabre NDC (`26` itins / `66` options)**: **SEVERELY BROKEN ON `snrd.php`** — all `26` NDC cards display partial/tax-only prices (`SV:739` shows `PKR 45,852`, `EK:625` `PKR 22,109`, `QR:629` `PKR 43,221`), while `booking_detail.php` proves `SV:739` is actually **`PKR 221,792` (`Business Basic C(I)`, `2 PC`)** despite searching `cabin=Economy`! Furthermore, `snrd.php` exhibits a **`+2h` naive wall-clock duration bug** across all `50` cards.
> - **STRICT GOVERNANCE**: Live `/flights/*` queries are **ON-DEMAND ONLY — NEVER cron-synced!**

---

## 1. End-to-End Live Search & Checkout Flow

```mermaid
sequenceDiagram
    participant C as Client / amaarshoaib_flights_search
    participant IDX as /flights/
    participant AIR as /flights/ajax_airlines.php
    participant LOAD as /flights/loading.php
    participant FIND as /flights/find-flight.php
    participant SNRD as /flights/snrd.php?s_id=1
    participant BK as /flights/booking_detail.php

    Note over C,IDX: Shared PHPSESSID from POST /agent-login.php (0 2FA)
    C->>AIR: Optional POST dd=1 (returns 8 featured PK airports; dd=0 live lookup broken!)
    C->>LOAD: POST 15-field search form (type=0/1/2, origin[], destination[], depDate[], cabin, brand=1)
    LOAD-->>C: HTTP 200 HTML w/ hidden #find-flight form (comma/dash-prefixed values)
    C->>FIND: POST #find-flight FormData (6.18s live Sabre GDS + NDC shop)
    FIND-->>C: HTTP 200 JSON {"exitcode":0,"s_id":1}
    C->>SNRD: GET /flights/snrd.php?s_id=1 (1.22 MB SSR HTML: 24 EDIFACT GDS + 26 broken NDC)
    C->>BK: GET ?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS (verifies real price, duration & cabin!)
    Note over C,BK: STOP HERE FOR READ-ONLY! EDIFACT submits to thankyou.php; NDC submits to thankyou_ndc.php!
```

---

## 2. Live-Verified Contracts (8 Contracts / 12 Live Requests)

### 2.1 `GET /flights` (#55) & `GET /flights/` (#56)
- **`GET /flights` (Req #14)**: `HTTP 301 Moved Permanently` → `Location: https://amaarshoaibtoursportal.com/flights/`, `291 B`, `507 ms`.
- **`GET /flights/` (2 live calls)**:
  1. **Authenticated (Req #15)**: `HTTP 200`, `81,055 B`, `591 ms`, `<title>Ammar Shoaib | Book Flights</title>`.
  2. **Unauthenticated (Req #64)**: `HTTP 302` → `Location: agent-login.php`, `1 B`, `526 ms` (properly gated; zero unauth GDS access).
- **Search Form (`POST loading.php`, `15` fields)**: `type` (`0` One-Way / `1` Round-Trip / `2` Multi-City), `brand` (`1` branded fares), `longFlight` (`0|1`), `write_dep[]`, `long_dep[]`, `origin[]`, `write_arr[]`, `long_arr[]`, `destination[]`, `depDate[]`, `adult`, `child`, `infant`, `cabin` (`Economy` | `Business` | `First-Class`), `get_filght` *(verbatim misspelling!)*.
- **Third-Party Script Risk (`AST-SEC-06`)**: Loads live external JS from `https://agent1.pk/flight/assets/js/*` (`jquery-3.6.0`, `bootstrap`, `custom.js`) inside authenticated `/flights/*` pages.

### 2.2 `POST /flights/ajax_airlines.php` (#57) — **Airport Autocomplete (Live Search Broken!)**
- **Observed (3 live calls — `Content-Type: text/html; charset=UTF-8` despite JSON body)**:
  1. **Default Featured List (`dd=1`, Req #45)**: `HTTP 200`, `1,484 B`, `520 ms` — returns JSON `{"code":"","label":[...]}` listing **`8` Pakistan airports** (`KHI, LHE, ISB, LYP, UET, PEW, MUX, SKT`).
  2. **Live Search (`query=JED&dd=0`, Req #46)** & **`query=Jeddah&dd=0` (Req #54)**: Both return `HTTP 200`, `23 B`, `519 ms` / `518 ms` → verbatim **`{"code":[],"label":[]}`**! Clients MUST pass IATA airport codes directly in `origin[]`/`destination[]` without relying on `dd=0` autocomplete.

### 2.3 `POST /flights/loading.php` (#58) — **Search Handoff Bridge**
- **Observed (Req #47)**: `HTTP 200`, `19,522 B`, `877 ms`, `<title>Loading | Flights</title>`.
- **Behavior**: Accepts the `15`-field search POST and renders hidden `<form id="find-flight" enctype="multipart/form-data">` normalizing multi-leg arrays with leading delimiters (`origin=",LHE"`, `destination=",JED"`, `depDate=",2027-01-20"`, `write_dep="-Lahore (LHE)"`, `long_dep="-LHE, Lahore, Pakistan"`, `stop=""`), then immediately posts `#find-flight` via `$.ajax` to `find-flight.php`.

### 2.4 `POST /flights/find-flight.php` (#59) — **Live Sabre GDS + NDC Shop Executor**
- **Observed (Req #48)**: `HTTP 200`, `23 B`, **`6,182 ms`**, `Content-Type: text/html; charset=UTF-8`.
- **Response (Verbatim JSON)**:
  ```json
  {"exitcode":0,"s_id":1}
  ```
- **Behavior**: Executes the live Sabre EDIFACT GDS + Sabre NDC shop against Sabre APIs, persists the result set in PHP session slot `s_id=1`, and redirects browser JS to `snrd.php?s_id=1`.

### 2.5 `GET /flights/snrd.php` (#60) — **SSR Flight Results Page (`1.22 MB`)**
- **Observed (Req #49)**: `GET /flights/snrd.php?s_id=1` → `HTTP 200`, **`1,224,367 B` (`1.22 MB`)**, `662 ms`, `<title>Select Flight - Ammar Shoaib</title>`.
- **Provider Split (`LHE → JED`, `2027-01-20`, 1 ADT Economy, `brand=1`)**:
  - **`50` itineraries** across **`11` airlines** (`OV` 2, `XY` 5, `PK` 5, `WY` 2, `X1` 2, `GF` 2, `EK` 10, `QR` 13, `RJ` 3, `SV` 3, `EY` 3; `3` Non-Stop, `42` 1-Stop, `5` 2-Stop) and **`113` real `booking_detail.php` fare links** (`47` `_Sabre` + `66` `_NDC`; note `1` JS template link `booking_detail.php?count_id=` brings raw string count to `114`):
    - **`24` Sabre EDIFACT GDS itineraries** (`bk_id=0_{idx}_{opt}_Sabre&gds=sabre&farebasic=_{CODE}`): Accurate PKR fares **`115,919 – 241,049`** (`median 128,088`).
    - **`26` Sabre NDC itineraries** (`bk_id=0_{idx}_{opt}_NDC&gds=sabre&farebasic=`): **BROKEN PARTIAL/TAX DISPLAY** (`EK:625` shows `PKR 22,109`, `QR:629` `PKR 43,221`, `SV:739/735/737` `PKR 45,852`).
- **Two Additional `snrd.php` Defects**:
  1. **`+2h` Timezone Duration Bug**: Computes naive wall-clock subtraction ignoring `LHE (UTC+5)` vs `JED (UTC+3)` — `OV:522/285` displays `14 H 35 M` (real `12 H 35 M`), `SV:739` displays `05 H 40 M` (real `03 H 40 M`).
  2. **White-Label Contamination (`AST-SEC-06`)**: Embeds `113` hotlinked `https://faizantravels.pk/flights/assets/load.gif` images plus live JS redirects to `https://razzartravel.com/booking_detail.php?count_id=` (AirBlue RT) and `https://aryantravelagency.com/booking_detail.php?count_id=` (FlyDubai RT).
- **Disabled Adapters (Inline JS Flags)**: `blue_ajax_call = ""`, `fly_ajax_call = ""`, `sb_alt_ajax_call = ""`.

### 2.6 `GET /flights/booking_detail.php` (#61) — **Authoritative Re-Price, Cabin Verification & Checkout**
- **Observed (2 live calls proving EDIFACT accuracy vs NDC corruption)**:
  1. **Sabre EDIFACT GDS (`0_0_0_Sabre` — `OV:522/285`, Req #55)**:
     - URL: `/flights/booking_detail.php?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS`
     - Result: `HTTP 200`, `79,408 B`, `2,360 ms`, `<title>Ammar Shoaib | Flights Details</title>`.
     - Confirms **Total Amount `PKR 115,919`** (matches `snrd.php` & Al-Saboor to the exact rupee!), true **Total Duration `12 H 35 M`** (`LHE 03:25 → MCT 05:40` `02h15m`, `07h50m` stopover, `MCT 13:30 → JED 16:00` `02h30m`), Cabin `Y(H) / Y(H)`, Baggage `1 PC` (card header shows `30 kg`), Meal `S / S`, `FareBasisCode[] = HFVGDS`.
     - Submits `41`-field `#frm` → **`POST thankyou.php?count_id=1&bk_id=0_0_0_Sabre`**.
  2. **Sabre NDC (`0_33_0_NDC` — `SV:739` Direct, Req #56)**:
     - URL: `/flights/booking_detail.php?count_id=1&bk_id=0_33_0_NDC&gds=sabre&farebasic=`
     - Result: `HTTP 200`, `73,097 B`, `2,177 ms`.
     - **CRITICAL PROOF**: Exposes true **Total Amount `PKR 221,792`** (`+PKR 175,940` / **`4.84×` higher** than `snrd.php`'s `PKR 45,852`!), true **Total Duration `03 H 40 M`** (`LHE 01:35 → JED 05:15`, vs `05 H 40 M` on `snrd.php`!), and **Cabin `Business Basic C(I)`** (`class_cabin[]=C`, `sub_class[]=I`, `baggage[]=2 PC`, `meal[]=N/A`) despite searching `Economy`!
     - Submits `31`-field `#frm` → **`POST thankyou_ndc.php?count_id=1&bk_id=0_33_0_NDC`** carrying Sabre NDC tokens `trxID`, `offers_id`, `offers_item_id`.
- **Duplicate PNR Client Guard (`localStorage.bookingLocks`)**: Both checkout pages enforce a client-side `localStorage.bookingLocks` lock keyed by `passportNumber_passportExp_givenName_fatherName` (`shortExpiry = 15 min`, `longExpiry = 40 hours`) to warn against duplicate Sabre PNR creation. Unlike [Al-Saboor](../../alsaboor/04-api-catalog/sabre-gds-flights.md), Amaar Shoaib has **NO Passport MRZ OCR scanner**, **NO 31-day fare calendar JSON**, **NO live fare-rules endpoint**, and **NO separate Hold/Cancel/Issue permission toggles** exposed on read-only pages.

### 2.7 `GET /flights/users/index.php` (#62)
- **Observed (Req #67)**: `HTTP 200`, `46,395 B`, `553 ms` — broken `/flights/` navbar link soft-404 rewritten to `/index.php`.

---

## 3. Static-Only Contracts (8 Contracts — NEVER CALLED)

| # | Method | Path (`/flights/...`) | Status in Code | Parameters / Mutation Semantics |
| :-: | :---: | :--- | :---: | :--- |
| 63 | `POST` | `/flights/thankyou.php` | **Active (WRITE)** | `?count_id={n}&bk_id={b}_{i}_{f}_Sabre` (`41` fields: per-leg `class_cabin[]`, `sub_class[]`, `depart[]`, `arr[]`, `flight_no[]`, `airline_code[]`, `baggage[]`, `meal[]`, `FareBasisCode[]` + pax `adult_title0`, `adult_gender[]`, `adult_g_name[]`, `adult_s_name[]`, `adult_dob[]`, `phone`, `email`, `adult_nationality[]`, `cnic[]`, `adult_pass_port[]`, `adult_pass_exp[]`, `create_pnr`). **Creates live Sabre EDIFACT PNR — NEVER automate without human confirmation!** |
| 64 | `POST` | `/flights/thankyou_ndc.php` | **Active (WRITE)** | `?count_id={n}&bk_id={b}_{i}_{f}_NDC` (`31` fields: segment arrays + pax fields + Sabre NDC `trxID`, `offers_id`, `offers_item_id`, `create_pnr`). **Creates live Sabre NDC Order — NEVER automate!** |
| 65 | `POST` | `/flights/ajax_airBlue.php` | Disabled | `{ count_id, ajax_call: 1 }` — gated by `blue_ajax_call == 'not'` (currently `""`). |
| 66 | `POST` | `/flights/ajax_fly_find_flight.php` | Disabled | `{ count_id, ajax_call: 1 }` — gated by `fly_ajax_call == 'not'` (currently `""`). |
| 67 | `POST` | `/flights/ajax_sabre_alt_date_find_flight.php` | Disabled | `{ count_id }` — gated by `sb_alt_ajax_call == 'not'` (currently `""`). |
| 68 | `GET` | `/flights/faqs.php` | Static Link | Footer link across `/flights/{index,snrd,booking_detail}.php`. |
| 69 | `GET` | `/flights/logout.php` | Static Auth | Header logout link inside `/flights/*`. |
| 93 | `POST` | `/flights/` *(newsletter)* | Static Footer | Empty-action footer newsletter form (`email` + submit) across `/flights/{index,snrd,booking_detail}.php`. |
