# 04B — Dynamic Umrah Flight-Board, Land-Only, Hotels-Only & Umrah Orders API Catalog

> **Domain Scope**: **19** unique `METHOD + path` contracts (**8** live-verified via strictly read-only captures + **11** statically decompiled from `index-1MepNEm2.js`, `UmrahPackagesPage-DnMlDaQp.js`, and `UmrahOrderForm-LGvj90eU.js`).
> **Sync Significance**: **PRIMARY SYNC TARGET** — powers SAER's dynamic Umrah engine (`All Flights` board, `Custom Umrah — Hotels, Visa & Transport`, and `Only Hotels` multi-stay builder).

---

## 1. Dynamic All-Flights Board & Facet Matching (3 Contracts)

### 1.1 `GET /api/public-packages/flight-board` *(Live Verified — `200 OK` Auth / `403` Unauth)*
- **Auth**: **STRICTLY BEARER-GATED** (despite `/public-packages/` path prefix!). Unauthenticated `GET` returns `HTTP 403` `{"detail":"Not authenticated"}` (`30 B`, FastAPI `HTTPBearer`).
- **Query Parameters**: Optional `?refresh=true` (forces board rebuild; **no `?full=true` parameter exists** anywhere in the SPA bundles).
- **Source**: `index-1MepNEm2.js@973565`.
- **Observed Live Response (`200 OK`, `2,638,163 B` / `2.64 MB`)**:
  - Top-level keys (`10`): `flights[]` (**`404`** flights across `5` upstream `portal_<24hex>` feeds), `room_types` (`["sharing","double","triple","quad"]`), `per` (`"adult"`), `hotels{}` (**`40`** contracted Haramain hotels: `19` Makkah + `21` Madinah), `hotel_keys[]` (`40` lowercase `"name|city"` keys indexed by each flight's `hotel_ids[]`), `generated_at`, `built_at`, `full: false`, `enabled: true`, `building: false`.
  - Summary mode (`full: false`) embeds **3 cheapest inline `rows[]`** per flight (`1,212` inline rows total) alongside `row_count` (`71,850` total hotel-pair combinations across all `404` flights) and `by_days` (`{ "<nights>": { "count", "from" } }`).
- **Exact Redacted Flight Summary Schema**:
  ```json
  {
    "flight_id": "portal_6a64a79de34569f29b78f454_10954",
    "airline": "Pakistan International Airlines",
    "airline_code": "PK",
    "seats": 2,
    "package_days": 21,
    "infant_fare_pending": false,
    "from_price": 262789,
    "departure_date": "2026-12-23",
    "departure_city": "Lahore",
    "row_count": 207,
    "by_days": { "20": { "count": 207, "from": 262789 } },
    "hotel_ids": [0, 1, 2, "...39"],
    "flight_details": {
      "airline": "Pakistan International Airlines",
      "airline_name": "Pakistan International Airlines",
      "airline_code": "PK",
      "flight_number": "PK 759",
      "flight_type": "Non-Stop",
      "departure_city": "LAHORE",
      "departure_city_name": "Lahore",
      "departure_airport": "Allama Iqbal International Airport",
      "arrival_city": "JEDDAH",
      "arrival_city_name": "Jeddah",
      "arrival_airport": "King Abdulaziz International Airport",
      "departure_datetime": "2026-12-23T16:20:00",
      "arrival_datetime": "2026-12-23T20:20:00",
      "baggage_weight": "30+7",
      "baggage_piece": null,
      "segments": [ { "from": "LAHORE", "to": "JEDDAH", "..." : "..." } ],
      "return_trip": { "flight_number": "PK 760", "segments": [ "..." ] }
    },
    "rows": [
      {
        "hotels": [
          { "name": "HOTEL NUMBER ONE 3", "city": "Makkah", "nights": 6, "distance_meters": 1500 },
          { "name": "RETAJ AL MADINA", "city": "Madinah", "nights": 8, "distance_meters": 1200 },
          { "name": "HOTEL NUMBER ONE 3", "city": "Makkah", "nights": 6, "distance_meters": 1500 }
        ],
        "num_days": 20,
        "package_name": "20 Days Umrah Package Economy From lahore (Jeddah)",
        "prices": { "sharing": 262789, "double": 299935, "triple": 279299.34, "quad": 268980 },
        "from_price": 262789
      }
    ]
  }
  ```

### 1.2 `GET /api/public-packages/flight-board?flight=:flightId` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (triggered on `150ms` card hover or clicking **View packages**).
- **Source**: `index-1MepNEm2.js@974011`.
- **Observed Live Response (`26-sample-1stop-flight-detail.json`, `78,663 B`, `383 ms`)**:
  - Top-level keys: `{ "flight": { ... }, "enabled": true, "built_at": "..." }` — **`hotels{}` dictionary is OMITTED** (caller must join hotel metadata from the summary board's `hotels{}` map!).
  - Returns **all `row_count` hotel-pair rows** (e.g., `207` rows for `FZ 392`, `78.7 KB`). Note: premium/near-Haram rows omit `"sharing"` from `prices` (`39 / 207` rows on `FZ 392`).
  - Returns `404` when a flight has been removed/sold out since `built_at`.

### 1.3 `POST /api/public-packages/flight-board/match` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@974411`.
- **Request Body**: `{ "sets": [[...hotelIdIndices]], "rooms": ["sharing"|"double"|"triple"|"quad"] }` (AND across sets, OR within each set).
- **Observed Live Response (`19-flight-board-match.json`, `51,596 B`, `561 ms`)**: Returns per-flight matching counts and cheapest filtered `from_price` without expanding all `71,850` rows.

---

## 2. Live Umrah Search (`With Flight` & `Land-Only`), Quote Snapshots & Hotels-Only (4 Contracts)

### 2.1 `POST /api/public-packages/search` *(Live Verified — `200 OK` Across Both Modes)*
- **Auth**: Optional Bearer JWT (sending Bearer applies our agency's `discount_group_id` `PKR 16,000` discount server-side).
- **Source**: `UmrahPackagesPage-DnMlDaQp.js@146909, 227040`.
- **Request Body Schema**:
  - **With-Flight Mode** (`30-search-with-flight-jan-family.json`, `952 KB`, `207` results, `682 ms`):
    ```json
    {
      "adults": 2, "children": 1, "children_without_bed": 1, "infants": 1,
      "departure_date": "2027-01-05", "departure_location": "Lahore",
      "rooms": 1, "is_sharing": false, "occupancy_type": "Triple",
      "room_distribution": { "Triple": 1 }, "children_room_split": null,
      "with_flight": true, "flight_id": "portal_6a47f3cfcb7e30814815e0c8_sky-b89e0279f915",
      "duration": "14 Days"
    }
    ```
  - **Land-Only (`Without Flight`) Mode** (`21-search-land-only-15d.json` `306 KB` & `22-search-land-only-family-cwb-infant.json` `323 KB`, `207` results each):
    ```json
    {
      "adults": 2, "children": 1, "children_without_bed": 1, "infants": 1,
      "departure_date": "2027-01-10", "departure_location": "",
      "return_date": "2027-01-24", "arrival_airport": "JED", "exit_airport": "JED",
      "custom_nights": [{ "city": "Makkah", "nights": 7 }, { "city": "Madinah", "nights": 7 }],
      "duration": "15 Days", "rooms": 1, "is_sharing": false,
      "occupancy_type": "Triple", "room_distribution": { "Triple": 1 },
      "children_room_split": null, "with_flight": false
    }
    ```
- **Observed Live Response**: `{ "results": [ ... ] }` (`207` hotel combinations). Each result includes a `1`-hour ephemeral UUID `sid`, `expires_at`, `hotels[]` (with `check_in`/`check_out`), `transport` route string, `ziyarats[]` (currently `[]` on `207/207`), `prices.<tier>.{adult, child_with_bed, child_without_bed, infant}`, `group_total`, `group_per_person`, `inclusions: { visa: true, ticket: true|false, hotel: true, transport: true }`, and `booking_tag` (`"instant"` for With-Flight vs `"flexible"` for Land-Only).
- **Lead-Time Cutoff Quirk**: Querying `flight[0]` departing the next day (`2026-12-23`) returned `200 OK { "results": [] }` (`20-search-with-flight-family.json`), proving server enforces a minimum lead-time cutoff even when a flight still appears on `flight-board`!

### 2.2 `GET /api/public-packages/search-result/:sid` *(Live Verified — `200 OK` UNAUTHENTICATED!)*
- **Auth**: **NONE!** (`25-search-result-land-only.json` returned `200 OK`, `1,468 B`, `288 ms` with zero `Authorization` header; `32-search-result-with-flight-jan.json` returned `200 OK`, `4,530 B` with full `flight_details` + full 40-field hotel metadata).
- **Source**: `index-1MepNEm2.js@496463`.
- **TTL**: **1 hour (`3,600s`)** from `/search`; expired `sid` returns `HTTP 410` or `404` (*"This price has expired. Search again for today's price."*).

### 2.3 `POST /api/public-packages/hotel-stays` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@497112`.
- **Request Body** (`28-hotel-stays-makkah-madinah.json` — supports up to `20` stays and `90` nights in any Makkah/Madinah order):
  ```json
  {
    "stays": [
      { "city": "makkah", "check_in": "2027-01-10", "check_out": "2027-01-17" },
      { "city": "madinah", "check_in": "2027-01-17", "check_out": "2027-01-24" }
    ],
    "adults": 2, "children": 0, "children_without_bed": 0, "infants": 0,
    "is_sharing": false, "room_distribution": { "Double": 1 }
  }
  ```
- **Observed Live Response (`200 OK`, `21,585 B`, `434 ms`)**: `{ "search_id": "stays:<uuid>", "expires_at": "...", "stays": [{ "city", "check_in", "check_out", "nights", "options": [ ...19 Makkah / 21 Madinah hotels with prices.{double} & total ] }], "people": { "double": 2 }, "room_types": ["double"], "guests": {...} }`.

### 2.4 `POST /api/public-packages/hotel-stays/choose` *(Static — Creates Hotels-Only `sid`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@497227`. Commits chosen per-stay hotel keys from `hotel-stays` into a bookable `sid` (`hotels_only: true`, zero visa/transport/flight).

---

## 3. Umrah Order Quoting, Passport OCR, Booking Lifecycle & Vouchers (12 Contracts)

### 3.1 `POST /api/umrah-orders/quote` *(Live Verified — `200 OK` Across Land-Only & With-Flight)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@497359`.
- **Request Body**: `{ "sid": "<uuid>", "ziyarat_selections": {} }`.
- **Observed Live Responses**:
  - Land-Only (`29-quote-land-only.json`, `177 B`, `370 ms`): `{ "base_total": 246392.5, "ziyarat_total": 0, "total": 246392.5, "travellers": 2, "lines": [{ "type": "adult", "room": "double", "count": 2, "each": 123196.25, "amount": 246392.5 }], "ziyarats": [] }`.
  - With-Flight Family (`31-quote-with-flight-jan-family.json`, `412 B`, `307 ms`):
    ```json
    {
      "base_total": 1174791.8, "ziyarat_total": 0, "total": 1174791.8, "travellers": 5,
      "lines": [
        { "type": "adult", "room": "triple", "count": 2, "each": 284845.6, "amount": 569691.2 },
        { "type": "child", "room": "triple", "count": 1, "each": 284845.6, "amount": 284845.6 },
        { "type": "child_without_bed", "room": null, "count": 1, "each": 248025, "amount": 248025 },
        { "type": "infant", "room": null, "count": 1, "each": 72230, "amount": 72230 }
      ],
      "ziyarats": []
    }
    ```

### 3.2 Remaining Umrah Order, Booking & Public Voucher Endpoints (11 Contracts)

| # | Method | Path | Live / Static | Auth | Behavior & Source Offset |
| :-: | :---: | :--- | :--- | :---: | :--- |
| 9 | `POST` | `/api/umrah-orders/read-passport` | Static (Mutation/OCR) | Bearer | `index@496877`. `multipart/form-data` (`file`) -> returns auto-extracted passport MRZ fields. |
| 10 | `POST` | `/api/umrah-orders/book` | Static (Mutation) | Bearer | `index@497495`. Places order (zero wallet charge yet; agency must WhatsApp desk to confirm hotels before `send-to-desk`). |
| 11 | `GET` | `/api/umrah-orders/:orderId` | Static | Bearer | `index@497590`. Fetches full Umrah order status, hotel confirmation state, and download links. |
| 12 | `POST` | `/api/umrah-orders/:orderId/send-to-desk` | Static (Mutation) | Bearer | `index@497664`. Holds total order amount in prepaid ledger and triggers desk seat/package issuance (`{}`). |
| 13 | `POST` | `/api/umrah-orders/:orderId/cancel` | Static (Mutation) | Bearer | `index@497792`. Free cancellation prior to `send-to-desk` (`{}`). |
| 14 | `PUT` | `/api/umrah-orders/:orderId/own-flight` | Static (Mutation) | Bearer | `index@497907`. Attaches passenger's own airline/PNR/outbound+return legs for Land-Only orders. |
| 15 | `GET` | `/api/umrah-orders/:orderId/hotel-voucher` | Static (PDF) | Bearer | `index@498608`. Binary `Hotel-Voucher-<ref>.pdf` (unlocked after desk confirmation). |
| 16 | `GET` | `/api/umrah-bookings/` | **200 Live (`2 B`, `[]`)** | Bearer | `index@546316`. Paginated Umrah booking history (`agency.history_umrah.view`, `limit=500`, max `5,000`). |
| 17 | `POST` | `/api/umrah-bookings/:bookingId/pay-ledger` | Static (Mutation) | Bearer | `index@498021`. Deducts Umrah booking payment from prepaid agency wallet (`{}`). |
| 18 | `GET` | `/api/umrah-bookings/public/voucher/:token` | Static (Public, `SEC-08`) | **Public** | `index@975714`. Unauthenticated JSON voucher verification backing `/verify-booking/:token`. |
| 19 | `GET` | `/api/umrah-bookings/public/voucher/:token/pdf` | Static (Public PDF) | **Public** | `index@579771`. Unauthenticated binary `Hotel-Voucher-<ref>.pdf` download. |
