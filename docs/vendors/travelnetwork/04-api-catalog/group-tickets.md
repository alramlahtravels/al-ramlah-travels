# 04.2 — Group Tickets Inventory, Tiered Pricing Slabs & Booking Commit (`travelnetwork.pk`)

> **Domain Scope**: **15 unique contracts** (**4 live-verified** across **`13` live HTTP requests** + **11 statically extracted**, zero bookings/holds/mutations invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#22`–`#36` 1:1.
> **Proven SAER Origin**: This exact JSON API (`GET /admin/booking/groups?type=0&sectors=true`) is the **100% mathematically proven upstream source** of SAER's `portal_6a64a79de34569f29b78f454` (`221/249` future rows exact `tour_id === groups.id`, `214/221` exact `group_price_detail_id`, `6/6` `"PESHAWAR-DUBAI."`, `1/1` lowercase `"ksa"`, `130/141` `flight-board`, `0 PKR` median pass-through; full proof in [10-exhaustive-catalog-census-and-edge-cases.md](../10-exhaustive-catalog-census-and-edge-cases.md)).

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 22 | `GET` | `/admin/new/booking` | Session | **200 Live (#3: 38,270 B, 535 ms)** | Post-login hub with 7 category cards + 3-slide promo modal |
| 23 | `GET` | `/admin/get/airlines` | Session | **200 Live (#6: 76,432 B, 539 ms)** | All `139` airline route-buckets JSON (populates airline dropdown) |
| 24 | `GET` | `/admin/booking/groups?type={0\|UMRAH\|KSA\|UAE\|OMAN\|UK}` | Session | **200 Live 7× (#9,#11–#16: 30.9–463.2 KB)** | Dual HTML/JSON group tickets board (`233` tickets across `134` buckets) |
| 25 | `GET` | `/admin/booking/create/{groupId}` | Session | **200 Live 4× (#29,#30,#41,#42: 1.9–34.0 KB)** | Dual HTML/JSON group ticket detail exposing `price_details[1..3]` slabs |
| 26 | `POST` | `/check/available_seats` | Session | Static (**NEVER CALLED**) | Live pre-booking seat + price recheck (`{group_id, umrah_package_id}`) |
| 27 | `POST` | `/admin/booking/store` | Session | Static (**WRITE — NEVER CALLED**) | Creates Ticket or Umrah Package booking in `HOLD` (`0`) status |
| 28 | `POST` | `/admin/group/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates group block + flight legs + `price_details` (`groups-create`) |
| 29 | `GET` | `/admin/group/edit/{id}` | Admin | Static (`groups-index` / `groups-tier`) | Admin group edit view |
| 30 | `POST` | `/admin/group/edit/{id}` | Admin | Static (`groups-edit` in `app.js`) | Loads existing group JSON for admin editor |
| 31 | `POST` | `/admin/group/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates group + `details_version` optimistic lock + `price_details` |
| 32 | `POST` | `/admin/group/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes group block `{ id }` (`groups-index` / `groups-tier`) |
| 33 | `GET` | `/admin/groups/{id}/activity` | Admin | Static (`groups-edit` in `app.js`) | Group audit timeline feed (`<activity-timeline>`) |
| 34 | `GET` | `/admin/airline/edit/{id}` | Admin | Static (`airlines-index` in `app.js`) | Edit airline route-bucket view |
| 35 | `POST` | `/admin/airline/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Delete airline route-bucket `{ id }` |
| 36 | `GET` | `/admin/carriers/{id}/edit` | Admin | Static (`carriers-index` in `app.js`) | Edit canonical operating carrier view |

---

## 2. Live-Verified Endpoints (`4` Contracts / `13` Requests)

### 2.1 `GET /admin/new/booking`
- **Live Capture**: `captures/portal/admin-new-booking.html` (`38,270 B`, `200 OK`, `535 ms`).
- **Component**: `<new-booking auth_name="Al Ramlah Travels" booking_route="https://travelnetwork.pk/admin/booking/groups">` (`mod 9885`).
- **7 Launcher Cards**: `UMRAH_PACKAGE` (*Complete Umrah Package*), `UMRAH` (*Umrah Tickets*), `KSA` (*KSA Oneway Groups*), `UAE` (*UAE Groups*), `OMAN` (*Oman Oneway Groups*), `UK` (*UK Oneway Groups*), and `0` (*All Groups*).
- **Login Promo Carousel (`#galleryPopupSlider`)**: Renders 3 featured banners from `/storage/gallery/*` (`1795703765.jpeg` — `PKR 30,000` Umrah Package Discount; `1795703739.jpeg` — Live GDS/NDC Airline Discounts; `1796985657.png` — `SAFEER SAKNI-2` Madinah hotel promo).

### 2.2 `GET /admin/get/airlines`
- **Live Capture**: `captures/api/get-airlines.json` (`76,432 B`, `200 OK`, `539 ms`).
- **Response Schema**: Flat JSON array of **`139`** airline route-bucket objects (all `status: 1`). Unlike traditional carrier lookup tables, Travel Network models **each carrier + route corridor** as a separate `airlines` row (e.g., `"01. PIA LHE-DXB"`, `"47. SAUDI AIRLINE UMRAH LHE"`) linked optionally to `carrier_id` (`1`–`11`, `null` on `66` legacy/newer rows including `RX` Riyadh Air `146`/`147`). Note: `5` of the `139` buckets (`id: 65, 88, 107, 115, 128`) are omitted from `/admin/booking/groups`'s `134`-bucket envelope.

### 2.3 `GET /admin/booking/groups?type={0|UMRAH|KSA|UAE|OMAN|UK}` (`7` Live Calls)
- **Content Negotiation**:
  - `Accept: text/html` (`#16` `?type=0`, `30,886 B`, `306 ms`): Returns Blade shell mounting `<available-groups :sector_cities="[13 cities]" :poster_enabled="false" type="0" ...>`.
  - `Accept: application/json` + `X-Requested-With: XMLHttpRequest` (`#9`, `#11`–`#15`): Returns `{ sectors: string[], filteredRecords: AirlineBucket[] }`.
- **Query Parameters**: `type` (`0`, `UMRAH`, `KSA`, `UAE`, `OMAN`, `UK`), `sectors=true` (returns distinct `sectors[]` array), plus optional `airline_id`, `dept_date`, `sector_name`, `keyword`.
- **6-Category Live Telemetry**:

| Req # | Query | Accept Mode | Status | Bytes | Latency (ms) | Buckets Returned | Non-Empty Buckets | Groups | `sectors[]` |
| :-: | :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 9 | `?type=0&sectors=true` | JSON | `200` | 463,228 | 6,937 | 134 | 32 | **233** | 22 |
| 11 | `?type=UMRAH&sectors=true` | JSON | `200` | 362,995 | 3,452 | 134 | 8 | **131** | 5 |
| 12 | `?type=KSA&sectors=true` | JSON | `200` | 120,716 | 2,962 | 134 | 18 | **68** | 10 |
| 13 | `?type=UAE&sectors=true` | JSON | `200` | 85,129 | 1,105 | 134 | 6 | **34** | 7 |
| 14 | `?type=OMAN&sectors=true` | JSON | `200` | 52,807 | 487 | 134 | 0 | **0** | 0 |
| 15 | `?type=UK&sectors=true` | JSON | `200` | 52,807 | 477 | 134 | 0 | **0** | 0 |
| 16 | `?type=0` | HTML | `200` | 30,886 | 306 | — | — | Blade shell | — |

- **Critical Findings**:
  1. **Exact Partition Parity**: `131 (UMRAH) + 68 (KSA: 67 "KSA" + 1 lowercase "ksa") + 34 (UAE) + 0 (OMAN) + 0 (UK) = 233 === type=0`. Because MySQL uses case-insensitive collation (`utf8mb4_unicode_ci`), `?type=KSA` automatically includes `group 12133` (`type: "ksa"`).
  2. **Single-Call Full Sync Efficiency**: `GET /admin/booking/groups?type=0&sectors=true` returns **all `233` live group tickets with exact `available_no_of_pax`, `group_price_detail_id`, and all flight legs in ONE HTTP GET** (`463 KB`, `6.94s`) — eliminating per-flight detail crawling!
  3. **Sensitive Data Leaks**: Every single group ticket row (`233/233`) leaks live airline `pnr` (`[REDACTED_PNR]`), and **`74/233` rows** leak internal wholesale `purchase_price` (PKR)! Sync adapters MUST strip both fields immediately on ingest.
  4. **Empty Category Bloat**: Even when `0` groups exist (`OMAN`, `UK`), the API serializes all `134` empty airline bucket records (`52,807 B`).

### 2.4 `GET /admin/booking/create/{groupId}` (`4` Live Calls)
- **Live Captures**:
  - `#29`: `GET /admin/booking/create/12443?active_price=65000` (HTML, `34,012 B`, `348 ms`) → mounts `<bookings-create route="https://travelnetwork.pk/admin/booking/store" group_id="12443" package_id="" :user="..." :can="...">`.
  - `#30`: `GET /admin/booking/create/12443` (JSON, `1,900 B`, `291 ms`) → `UAE` `PK 203` `LAHORE-DUBAI`, `price: 65000`, `available_no_of_pax: 2`, `price_details` slabs: **Slab 1** (`id: 26780`, `price: 65000`, `no_of_pax: 8`, `sold_pax: 6`), **Slab 2** (`id: 26781`, `price: 68000`, `no_of_pax: 2`, `sold_pax: 0`), **Slab 3** (`id: 26782`, `0/0`).
  - `#41`: `GET /admin/booking/create/12634` (JSON, `4,221 B`, `311 ms`) → `UMRAH` `SV 739/734` `LAHORE-JEDDAH-LAHORE`, proving **`group.price = 182000`** (from active Slab 1 `id: 27353`) while **`group.ticket_price = 180000`** AND nested `umrah_package_info.group.price = 180000`!
  - `#42`: `GET /admin/booking/create/12133` (JSON, `1,909 B`, `294 ms`) → confirms lowercase `type: "ksa"`, `purchase_price: 98700` vs `price: 98000` (`-700 PKR` negative gross margin), Slab 1 `25851` (`7 pax, 3 sold`), Slab 2 `25852` (`3 pax, 0 sold`).
- **Sanitized JSON Sample (`GET /admin/booking/create/12443`)**:
```json
{
  "id": 12443,
  "airline_id": 134,
  "catalyst_supplier_id": "230000000000000101",
  "dept_date": "2026-12-30",
  "arv_date": null,
  "sector": "LAHORE-DUBAI",
  "type": "UAE",
  "price": 65000,
  "purchase_price": null,
  "no_of_pax": 10,
  "available_no_of_pax": 2,
  "meal": "Yes",
  "pnr": "[REDACTED_PNR]",
  "group_price_detail_id": 26780,
  "ticket_price": 0,
  "price_details": [
    { "id": 26780, "sr_no": 1, "group_id": 12443, "price": 65000, "no_of_pax": 8, "sold_pax": 6, "status": "gray_box" },
    { "id": 26781, "sr_no": 2, "group_id": 12443, "price": 68000, "no_of_pax": 2, "sold_pax": 0, "status": "gray_box" },
    { "id": 26782, "sr_no": 3, "group_id": 12443, "price": 0, "no_of_pax": 0, "sold_pax": 0, "status": "gray_box" }
  ]
}
```
*(Notice: `price_details[]` is **only** included in `/admin/booking/create/{groupId}`, NOT in `/admin/booking/groups?type=0`! Also note `12443` has `available_no_of_pax: 2` matching the `2` remaining seats in Slab 1 [`8 - 6 = 2`], while Slab 2 holds `2` more seats at `68,000 PKR` that roll over automatically once Slab 1 fills!)*

---

## 3. Static-Only Contracts (`11` Contracts — Never Invoked)

### 3.1 Agent Booking Pre-Check & Commit (`2` Contracts — Extracted from `bookings-create` `mod 6677`)
1. **`POST /check/available_seats`** (**NEVER CALLED**):
   - Triggered when an agent enters passenger counts (`adults`, `child`, `infant`) and advances to passenger details.
   - **Request Body**: `{ "group_id": "<int>", "umrah_package_id": "<int|''>" }`.
   - **Expected Response**: `{ "seats": <int>, "price": <int> }`. Client checks `(adults + child) <= seats` (infants consume **`0` seats**) and mutates `this.group.price = parseInt(e.data.price)` live in case a `price_details` slab rolled over!
2. **`POST /admin/booking/store`** (**WRITE — NEVER CALLED**):
   - Shared commit endpoint for both Group Tickets (`package_id: ""`) and Complete Umrah Packages (`package_id: "<int>"`).
   - **Request Body**:
     ```json
     {
       "group_id": "12443",
       "package_id": "",
       "group_price_detail_id": 26780,
       "umrah_package_price_plan": {},
       "agency_info": {
         "group_id": null,
         "agency_name": "...",
         "email": "[REDACTED_AGENT_EMAIL]",
         "mobile": "[REDACTED_MOBILE]",
         "created_by_id": 6054,
         "adults": 1,
         "child": 0,
         "infant": 0,
         "fares": 65000,
         "agent_notes": null
       },
       "booking_details": [
         {
           "uid": 1,
           "type": "Adult",
           "title": "MR",
           "surname": "DOE",
           "given_name": "JOHN",
           "passport_no": "[REDACTED]",
           "dob": "1990-01-01",
           "doe": "2030-01-01"
         }
       ]
     }
     ```
   - **Success Response**: `{ "success": true, "data": { "auto_cancel_after": "<ISO/datetime>" } }`. Displays SweetAlert confirming status **`HOLD`** (`0`) and redirects to `/admin/bookings` (tickets) or `/admin/umrah_bookings` (packages).

### 3.2 Admin Group, Airline Bucket & Carrier Management (`9` Contracts — Extracted from `app.js`)
- **`POST /admin/group/store`** (`groups-create`, `mod 6600`): Persists `{ group_info, group_details, price_details, umrah_package_info, umrah_package_price_plans }`.
- **`GET /admin/group/edit/{id}`**, **`POST /admin/group/edit/{id}`** (`{ id }`), **`POST /admin/group/update/{id}`** (`{ group_info, group_details, details_version, price_details, umrah_package_info, umrah_package_price_plans }`), **`POST /admin/group/delete/{id}`** (`{ id }`), and **`GET /admin/groups/{id}/activity`** (`<activity-timeline>`): Extracted from `groups-edit` (`mod 5497`), `groups-index` (`mod 6312`), and `groups-tier` (`mod 2585`).
- **`GET /admin/airline/edit/{id}`**, **`POST /admin/airline/delete/{id}`** (`{ id }`), and **`GET /admin/carriers/{id}/edit`**: Extracted from `airlines-index` (`mod 234`) and `carriers-index` (`mod 535`).
