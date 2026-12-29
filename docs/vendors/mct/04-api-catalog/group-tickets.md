# 04.2 — Internal Group Tickets Web/AJAX & Admin Inventory API (`mcttravels.com`)

> **Domain Scope**: **13 unique contracts** (**4 live-verified** across **`9` live HTTP calls** + **9 statically extracted**, zero booking commits or admin mutations invoked).
> **Reconciliation**: Matches [README.md](./README.md) rows `#32`–`#44` 1:1.
> **Supply-Chain & Security Warning**: **`200 / 220` (`90.9%`)** of tickets returned by `GET /admin/booking/groups?type=0` (JSON) are GMS-resold blocks from **SkyPass (`gms_id: 1`, `116` rows)**, **Travel Network (`gms_id: 2`, `74` rows)**, and **Al Haider (`gms_id: 3`, `10` rows)** marked up a flat **`+1,000 PKR`** — only **`20 / 220` (`9.1%`)** are direct MCT blocks (`gms_id: null`, 100% `MUX-JED-MUX` `UMRAH`). The JSON endpoint simultaneously triggers **CRITICAL `SEC-01` (BOLA third-party passenger/passport leak across `61/220` groups)**, **`SEC-02` (`purchase_price` leak on `220/220`)**, and **`SEC-03` (live 6-char `pnr` leak on `220/220`)**!

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 32 | `GET` | `/admin/booking/groups?type=0` | Session | **200 Live 2× (#5 HTML 636.8 KB [191]; #14 JSON 700.6 KB [220])** | Dual HTML/JSON board; HTML deduplicates `28` GMS dupes, JSON leaks `bookings[]`, `purchase_price`, `pnr` |
| 33 | `GET` | `/admin/booking/create/{groupId}` | Session | **200 Live 5× (#26 HTML; #27–#30 JSON: direct + GMS 1/2/3)** | Dual HTML/JSON ticket booking screen; leaks `purchase_price`, `pnr`, `gms_id`, `gms_group_id` |
| 34 | `POST` | `/check/available_seats` | Session | **200 Live (#32: 12 B, 648 ms; `{"seats":17}`)** | Read-only pre-booking seat check (no price field, unlike `travelnetwork.pk`) |
| 35 | `GET` | `/admin/get/airlines` | Session | **404 Live (#16: 21 B, 482 ms; `{"message":""}`)** | Dead/unmounted legacy route referenced by `new-booking.js` |
| 36 | `POST` | `/admin/booking/store` | Session | Static (**WRITE — NEVER CALLED**) | Shared Ticket & Umrah booking hold commit (`bookings-create.js`) |
| 37 | `POST` | `/admin/group/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates group ticket block + flight legs (`groups-create.js`) |
| 38 | `GET` | `/admin/group/edit/{id}` | Admin | Static (`groups-index.js`) | Admin edit group view |
| 39 | `POST` | `/admin/group/edit/{id}` | Admin | Static (`groups-edit.js`) | Fetches group edit JSON (`{id}`) |
| 40 | `POST` | `/admin/group/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates group block + flight legs (`groups-edit.js`) |
| 41 | `POST` | `/admin/group/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes group block (`{id}`) |
| 42 | `POST` | `/admin/group/{id}/visibility` | Admin | Static (**WRITE — NEVER CALLED**) | Toggles `{is_hidden: boolean}` (`groups-index.js`) |
| 43 | `GET` | `/admin/airline/edit/{id}` | Admin | Static (`airlines-index.js`) | Admin edit airline view |
| 44 | `POST` | `/admin/airline/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes airline record (`{id}`) |

---

## 2. Live-Verified Endpoints (`4` Contracts / `9` Requests)

### 2.1 `GET /admin/booking/groups?type=0` (`2` Live Calls)
- **Live Captures**:
  - `#5` (`Accept: text/html`, `?type=0&airline_id=0`): `636,816 B`, `200 OK`, `714 ms` — server-rendered Blade table listing **`191` deduplicated group tickets** with a `<form class="ticket-filter-panel" method="GET">` (`type`, `airline_id`, `sector`, `dept_date`).
  - `#14` (`Accept: application/json`, `X-Requested-With: XMLHttpRequest`, `?type=0&keyword=&airline_id=0&dept_date=&sector_name=&sectors=true`): `700,611 B`, `200 OK`, `1,102 ms` — returns `{ "sectors": string[22], "filteredRecords": Airline[19] }` containing **`220` un-deduplicated ticket groups** (`9` active airlines, `10` empty airlines).
- **Query Parameters**: `type` (`0` All, `UAE ONEWAY`, `KSA ONEWAY`, `UK ONEWAY`, `BAHRAIN ONEWAY`, `QATAR ONEWAY`, `UMRAH`, `OMAN ONEWAY`), `keyword`, `airline_id` (`0` for all), `dept_date` (`YYYY-MM-DD`), `sector_name`, `sectors` (`true`).
- **Deduplication Divergence (`220` JSON vs. `191` HTML / `193` Partner API)**:
  - The Blade HTML renderer (`#5`) and the official Partner REST API `/api/available/groups` suppress **`28` duplicate GMS rows** (`14` `gms_id=1` + `14` `gms_id=2`) where another GMS provider offers an equal or lower fare on the same `(airline_id, sector, dept_date)` (plus `1` timing delta on `id: 12885`). The JSON AJAX mode skips deduplication and dumps all `220` rows.
- **CRITICAL Security Disclosures in JSON Mode (`SEC-01`, `SEC-02`, `SEC-03`)**:
  - **`SEC-01` (CRITICAL BOLA / OWASP API3)**: Eager-loaded Eloquent `bookings[]` (with nested `passengers[]` and `booking_details[]`) are serialized onto **`61 / 220` ticket rows**, exposing **`145` third-party agency bookings** (`105` direct, `40` API), **`216` passengers**, **`108` passport numbers**, DOB/DOE, mobile numbers, emails, net fares, and **`54` unique third-party agency identities** to any authenticated agent! (Scrubbed immediately on disk; `mct_mcp` MUST strip `bookings` in parser memory before touching disk or DB.)
  - **`SEC-02` (HIGH)**: Exposes raw `purchase_price`, `gms_id`, `gms_group_id`, and `gms_airline_id` on `220 / 220` rows (proving flat `+1,000 PKR` GMS markup on `200/200` rows and `-2k` to `-5k` negative-margin clearance on `11/20` direct Saudia rows).
  - **`SEC-03` (HIGH)**: Exposes raw 6-char airline `pnr` on `220 / 220` rows before booking.

### 2.2 `GET /admin/booking/create/{groupId}` (`5` Live Calls)
- **Live Captures**:
  - `#26` (HTML, `12321`): `26,522 B`, `200 OK`, `778 ms` — Blade shell mounting `<bookings-create route="https://mcttravels.com/admin/booking/store" package_id="" group_id="12321" :user="<REDACTED>" :can='{"is_super_admin":false,"can_view_provider":false}'>`.
  - `#27`–`#30` (JSON with trailing slash `/admin/booking/create/{id}/`, `Accept: application/json`):
    - `#27` `12321/` (**Direct MCT** `PA` `MUX-JED-MUX`, `gms_id: null`): `1,825 B`, `516 ms` — `purchase_price: 176000`, `price: 182000`, `no_of_pax: 20`, `available_no_of_pax: 17`, `cancel_after_hour: 1`, header `baggage: "20+7"` vs leg `baggage: "20+5"`.
    - `#28` `12885/` (**SkyPass GMS `1`** `PF` `ISB-DMM`, `gms_group_id: 12347`, `gms_airline_id: 8`): `1,456 B`, `1,008 ms` — `purchase_price: 88000`, `price: 89000`, `no_of_pax: 5`, `available_no_of_pax: 1`, `seats_policy: 0`, `cancel_after_hour: 0`.
    - `#29` `12773/` (**Travel Network GMS `2`** `PF` `LHE-DMM`, `gms_group_id: 12126`, `gms_airline_id: 27`): `1,452 B`, `650 ms` — `purchase_price: 102000`, `price: 103000`, `no_of_pax: 1`, `available_no_of_pax: 1`, `seats_policy: 1`, `cancel_after_hour: 0`.
    - `#30` `13774/` (**Al Haider GMS `3`** `PF` `LHE-DMM`, `gms_group_id: 3862`, `gms_group_detail_id: 77670`): `1,447 B`, `1,900 ms` — `purchase_price: 98000`, `price: 99000`, `no_of_pax: 1`, `available_no_of_pax: 1`, `flight_no: "PF-742"`, Title Case `"Lahore"` -> `"Dammam"`.
- **Sanitized JSON Specimen (`GET /admin/booking/create/12321/`)**:
```json
{
  "id": 12321,
  "gms_id": null,
  "gms_group_id": null,
  "gms_airline_id": null,
  "airline_id": 3,
  "sector": "MUX-JED-MUX",
  "type": "UMRAH",
  "dept_date": "2027-02-12",
  "arv_date": "2027-03-11",
  "price": 182000,
  "sale_price": 182000,
  "commission_amount": null,
  "price_on_call": 0,
  "purchase_price": 176000,
  "no_of_pax": 20,
  "available_no_of_pax": 17,
  "packages_no_of_pax": 0,
  "available_package_seats": 0,
  "seats_policy": 1,
  "baggage": "20+7",
  "meal": "YES",
  "pnr": "<REDACTED_PNR>",
  "cancel_after_hour": 1,
  "status": 1,
  "is_hidden": false,
  "airline": { "id": 3, "airline_name": "AirBlue", "short_name": "PA", "code": "084", "doi_required": false },
  "details": [
    { "id": 1861415, "sr": 1, "flight_no": "PA870", "flight_date": "2027-02-12", "origin": "MULTAN (MUX)", "destination": "JEDDAH (JED)", "seats": 20, "baggage": "20+5", "dept_time": "22:30:00", "arv_time": "02:15:00" },
    { "id": 1861416, "sr": 2, "flight_no": "PA871", "flight_date": "2027-03-11", "origin": "JEDDAH (JED)", "destination": "MULTAN (MUX)", "seats": 20, "baggage": "20+5", "dept_time": "03:30:00", "arv_time": "10:30:00" }
  ],
  "umrah_package": null
}
```
*(Notice: Unlike `travelnetwork.pk`, MCT has **zero `price_details[]` tiered slab array** — every group ticket carries a single flat `price`.)*

### 2.3 `POST /check/available_seats` (`1` Live Read-Only Call)
- **Live Capture**: `#32` (`POST https://mcttravels.com/check/available_seats`, body `{"group_id":12321,"umrah_package_id":""}`): `200 OK`, `12 B`, `648 ms`.
- **Verbatim Response**: `{"seats":17}`. Confirmed 100% non-mutating read check (does NOT soft-hold seats; returns `{seats}` only without `price`).

### 2.4 `GET /admin/get/airlines` (`1` Live Call — `404 Not Found`)
- **Live Capture**: `#16` (`21 B`, `482 ms`, `404 Not Found`, body `{"message":""}`). Referenced statically by `new-booking.js`, confirming the legacy `<new-booking>` airline dropdown route is unmounted on MCT (airlines are instead returned inline inside `/admin/booking/groups?type=0` `filteredRecords[]`).

---

## 3. Static-Only Contracts (`9` Contracts — Never Invoked)

### 3.1 Booking Commit (`#36` — `bookings-create.js`)
- **`POST /admin/booking/store`** (**WRITE — NEVER CALLED**):
  - **Payload**:
    ```json
    {
      "group_id": "12321",
      "umrah_package_id": "",
      "hotel_type": "sharing",
      "agency_info": {
        "group_id": null,
        "agency_name": "<AGENT_NAME>",
        "email": "<REDACTED_EMAIL>",
        "mobile": "<REDACTED_PHONE>",
        "created_by_id": 1450,
        "adults": 1,
        "child": 0,
        "infant": 0,
        "fares": 182000,
        "agent_notes": null,
        "family_head": null
      },
      "booking_details": [
        { "type": "Adult", "title": "MR", "surname": "<REDACTED>", "given_name": "<REDACTED>", "passport_no": "<REDACTED_PASSPORT>", "dob": "1990-01-01", "doi": "2024-01-01", "doe": "2034-01-01" }
      ]
    }
    ```
  - **Client Validation Rules Decompiled from `bookings-create.js`**:
    1. **Child Seat Cap (`seats_policy`)**: When `seats_policy === 0` (`116/220` rows, all `gms_id=1` SkyPass), child input is disabled/hidden; when `seats_policy > 0` (`104/220` rows), max children = `Math.floor(adults / seats_policy)` at **100% Adult fare**.
    2. **Hardcoded `0 PKR` Infant UI Bug**: `estimatedBookingTotal` parses `agency_info.infant` and immediately discards it (`return t * n + e * n`), and the UI renders a static `<div class="price-pill"><span>Infant</span> <strong>0 PKR</strong></div>` on all standalone group tickets!
    3. **Passport Date of Issue (`doiRequired`)**: Required whenever `airline.doi_required === true` (**`XY` Flynas**, `25` rows) OR whenever booking an eCRM Umrah package (`Boolean(umrahPackage.supplier)`).
    4. **Price-Change Alert**: If server returns `{ error: true, data: { price_changed: true }, message }`, UI pops SweetAlert `"Supplier price changed"`.

### 3.2 Admin Group & Airline CRUD (`#37`–`#44` — `groups-create/edit/index.js`, `airlines-index.js`)
- **`POST /admin/group/store`**: Submits `{ group_info, group_details }`. Enforces `cancel_after_hour` in multiples of `60` minutes (`0` disables auto-cancel).
- **`GET /admin/group/edit/{id}`**, **`POST /admin/group/edit/{id}`** (`{id}`), **`POST /admin/group/update/{id}`** (`{ group_info, group_details }`), **`POST /admin/group/delete/{id}`** (`{id}`), **`POST /admin/group/{id}/visibility`** (`{ is_hidden: boolean }`).
- **`GET /admin/airline/edit/{id}`**, **`POST /admin/airline/delete/{id}`** (`{id}`).
- *Prop-injected admin CRUD routes*: `groups-index.js` (`POST this.route?page=`), `airlines-index.js` (`POST this.route?page=`), `airlines-create.js` (`POST this.route`), `airlines-edit.js` (`GET this.show_route`, `POST this.route`).
