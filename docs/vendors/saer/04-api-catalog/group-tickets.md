# 04C — Aggregated Group Tickets & Ticket Bookings API Catalog

> **Domain Scope**: **15** unique `METHOD + path` contracts (**5** live-verified via strictly read-only captures + **10** statically decompiled from `index-1MepNEm2.js` and `UmrahPackagesPage-DnMlDaQp.js`).
> **Sync Significance**: **SECONDARY SYNC TARGET** — `GET /api/flights/agency` returns **689–691 live group airline seats** aggregated across **7 upstream B2B portals** (`portal_<24hex>_*`), including `398` Umrah Round-Trip seats and `291` Gulf One-Way/Return seats (in the `689`-row bootstrap snapshot).

---

## 1. Group Ticket Inventory, Live Seat Verification & Admin Fare Offers (5 Contracts)

### 1.1 `GET /api/flights/agency` *(Live Verified — `200 OK`, Primary Group Ticket Feed)*
- **Auth**: Bearer JWT (`agency.group_tickets.view`).
- **Source**: `index-1MepNEm2.js@883267` (invoked in parallel with `GET /api/others/flight-iata?is_active=true`).
- **Query Parameters (Verified Live Across 3 Calls)**:
  - `limit`: Integer (UI passes `1000`).
  - `landing`: `0` \| `1` — purely a behavioral/analytics marker (`1` on first landing before tab switch, `0` thereafter); returns identical inventory structure.
  - `offset`: **IGNORED BY SERVER!** Live probe `GET /api/flights/agency?limit=1000&offset=1000&landing=0` (`1,100,802 B`) returned the **exact same `691` ticket IDs in identical order** as `landing=1` (`offset=0`)! *(Critical warning for sync clients: never loop `offset += limit` unless stopping immediately on duplicate ID sets!)*
- **Observed Live Snapshots (21-Minute Drift Window)**:
  - Bootstrap (`landing=0`): `689` tickets (`1,694,898 B` pretty / `~1.10 MB` compact) across `7` upstream `portal_<24hex>` IDs (`11,628` total seats / `8,782` available seats).
  - Phase B1 (`landing=1` & `offset=1000`): `691` tickets (`+5` added, `-3` removed in 21 minutes — proving live continuous upstream portal syncing).
- **Exact Redacted Item Schema (`31` Top-Level Fields)**:
  ```json
  {
    "_id": "portal_6a47f347cb7e30814815e0c6_3769",
    "trip_type": "Round-trip",
    "departure_trip": {
      "flight_type": "1-Stop",
      "airline": "airblue",
      "flight_number": "PA 470",
      "departure_datetime": "2026-12-18T23:00:00",
      "arrival_datetime": "2026-12-19T03:15:00",
      "departure_city": "LHE",
      "arrival_city": "JED",
      "baggage_weight": "20 KG",
      "baggage_checked": "20 KG",
      "baggage_hand": ""
    },
    "return_trip": null,
    "adult_selling": 175000,
    "child_selling": 175000,
    "infant_selling": 35000,
    "total_seats": 6,
    "available_seats": 1,
    "seats_plus": false,
    "umrah_seat": true,
    "is_active": true,
    "meal": true,
    "tour_id": "3769",
    "group_price_detail_id": "",
    "group_name": "airblue-LHE-JED-LHE",
    "group_cat": "UMRAH GROUP",
    "sector": "LHE-JED-LHE",
    "sector_name": "LAHORE JEDDAH LAHORE",
    "all_flights": ["PA 470", "PA 471"],
    "times": ["23:00 - 03:15", "04:30 - 11:35"],
    "baggage": ["20 KG", "30 KG"],
    "baggage_split": [
      { "checked": "20 KG", "checked_kg": 20, "hand": "", "hand_kg": null, "outbound_checked": "", "inbound_checked": "", "raw": "20 KG", "parsed": true },
      { "checked": "30 KG", "checked_kg": 30, "hand": "", "hand_kg": null, "outbound_checked": "", "inbound_checked": "", "raw": "30 KG", "parsed": true }
    ],
    "ret_raw": "07-01-2027",
    "leg_routes": [],
    "leg_dates": [],
    "legs": [
      { "flight_no": "PA 470", "origin": "LHE", "destination": "JED", "dep_date": "2026-12-18", "dep_time": "23:00", "arr_time": "03:15", "baggage": "20 KG" },
      { "flight_no": "PA 471", "origin": "JED", "destination": "LHE", "dep_date": "2027-01-07", "dep_time": "04:30", "arr_time": "11:35", "baggage": "30 KG" }
    ],
    "days": 0,
    "stay_city": "",
    "stay_days": 0,
    "created_at": "...",
    "updated_at": "..."
  }
  ```
- **Critical Schema Quirks (Verified Across 689/689 Rows)**:
  1. **`return_trip` is ALWAYS `null` (`689/689`)** — return leg details live in `legs[1]`, `all_flights[1]`, `times[1]`, `baggage[1]`, and `ret_raw` (`DD-MM-YYYY`)!
  2. **`departure_trip.flight_type` False `"1-Stop"` Bug**: Backend labels **439 / 689** rows `"1-Stop"` (every `legs.length >= 2` ticket, including `432` direct non-stop round-trips!). True connecting round-trips have `legs.length === 4` (`7` rows — Flydubai `FZ`).
  3. **Expired Departure Leak**: Includes `portal_6a47f347cb7e30814815e0c6_3769` (`2026-12-18`, UpSky `fixid=3769` — 4 days in the past on `2026-12-22`).
  4. **Sparse Child/Infant Pricing**: Only **`79 / 689`** tickets (`65` from UpSky `portal_6a47f347cb7e30814815e0c6` + `14` from `portal_6a5f38a5649a787125d1f929`) populate `child_selling > 0` and `infant_selling > 0`; remaining **`610 / 689`** return `0`.
  5. **Polymorphic `group_price_detail_id`**: Integer on `254` rows (`portal_6a64a79de34569f29b78f454`), empty string `""` on `435` rows.

### 1.2 `POST /api/flights/seats` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@865964`.
- **Request Body**: `{ "ids": ["<flight_id_1>", "<flight_id_2>", ...] }` (batch real-time seat check before opening booking form).
- **Observed Live Response (`200 OK`, `484 B`, `2,531 ms`)**:
  ```json
  {
    "portal_6a47f3cfcb7e30814815e0c8_sky-0be9db9d172e": { "available": null, "total": null, "found": false },
    "portal_6a47f347cb7e30814815e0c6_3769": { "available": 1, "total": 6, "found": true, "live": true },
    "portal_6a64a79de34569f29b78f454_12239": { "available": 2, "total": 11, "found": true, "live": true },
    "portal_6a47f3cfcb7e30814815e0c8_sky-dfd05f416843": { "available": 5, "total": 5, "found": true, "live": true },
    "portal_6a47f3cfcb7e30814815e0c8_sky-24d95010e449": { "available": 2, "total": 2, "found": true, "live": true }
  }
  ```

### 1.3 `GET /api/flights/umrah-seats/summary` *(Live Verified — `200 OK`)*
- **Auth**: Optional Bearer JWT (`cache: "no-store"`).
- **Source**: `UmrahPackagesPage-DnMlDaQp.js@227494`.
- **Observed Live Response (`200 OK`, `128,140 B`, `6,687 ms`)**:
  ```json
  {
    "generated_at": "2026-12-22T09:24:32.131418",
    "date_count": 58,
    "total_flights": 405,
    "total_seats": 7937,
    "dates": [
      {
        "date": "2026-12-18",
        "weekday": "Friday",
        "flight_count": 1,
        "total_seats": 1,
        "cities": ["Lahore"],
        "durations": [20],
        "destinations": ["Jeddah"],
        "flights": [
          {
            "departure_city": "Lahore",
            "departure_code": "LHE",
            "departure_airport": "Allama Iqbal International Airport, Lahore",
            "arrival_city": "JED",
            "destination": "Jeddah",
            "airline": "airblue",
            "airline_code": "PA",
            "flight_number": "PA-470",
            "seats": 1,
            "nights": 20,
            "duration_label": "20 Days",
            "return_date": "2027-01-07"
          }
        ]
      }
    ]
  }
  ```
- **Reconciliation & Anomaly**: `405` flights = exact `404` flights in `flight-board` + `1` expired `2026-12-18` `PA-470` (`fixid=3769`). Notice `arrival_city` reports `"DUBAI"` (intermediate hub) on the `7` connecting Flydubai (`FZ`) Madinah flights while `destination` reports `"Madinah"`, and mixes `"JED"` (`259`) vs `"JEDDAH"` (`134`).

### 1.4 `PUT /api/flights/:flightId/fare-offer` *(Static — Admin Impersonation Mutation, Not Invoked)*
- **Auth**: Bearer JWT (requires active admin impersonation session `Cd()`).
- **Source**: `index-1MepNEm2.js@878717`.
- **Request Body**: `{ "adult": number, "child": number|null, "minutes": 5..10080 }` (5 min to 7 days). Disables `discount_group_id` discounts while active!

### 1.5 `DELETE /api/flights/:flightId/fare-offer` *(Static — Admin Impersonation Mutation, Not Invoked)*
- **Auth**: Bearer JWT (admin impersonation).
- **Source**: `index-1MepNEm2.js@879121`. Withdraws active fare offer.

---

## 2. Group Ticket Bookings, Hold Settlement, Remake & Schedule Alerts (10 Contracts)

### 2.1 `GET /api/ticket-bookings/` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (`agency.group_history.view`).
- **Source**: `index-1MepNEm2.js@546203` (paginated by `NA`: `limit=500`, max `5,000`).
- **Observed Live Response (`200 OK`, `2 B`, `369 ms`)**: `[]` (zero historical group ticket bookings on this agency account).

### 2.2 `POST /api/ticket-bookings/` *(Static — Mutation, Not Invoked, `SEC-07`)*
- **Auth**: Bearer JWT (`agency.group_tickets.view`).
- **Source**: `index-1MepNEm2.js@867939`.
- **Behavior**: Creates an initially unpaid **held** group ticket booking (except flights departing within **3 days**, which require immediate payment at booking). Submits passenger passport fields (name, passport no, DOB, issue/expiry dates), `subtotal`, `grand_total`, `base_price_per_person`, `discount_group_id`, `discount_amount`, full `ticket_details` snapshot, and `notes` (`"Adults:X@price Children:Y@price Infants:Z@on-request"`).

### 2.3 `GET /api/ticket-bookings/:bookingId` *(Static — Detail View)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@434179`.

### 2.4 `DELETE /api/ticket-bookings/:bookingId` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`agency.group_cancel.view`).
- **Source**: `index-1MepNEm2.js@435073`. Free cancellation strictly **before** sending to desk (`pay-ledger`).

### 2.5 `POST /api/ticket-bookings/:bookingId/pay-ledger` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@434796`. Deducts booking amount from prepaid portal wallet and dispatches to SAER ticketing desk for airline confirmation.

### 2.6 `GET /api/ticket-bookings/:bookingId/invoice-pdf` *(Static — Binary PDF)*
- **Auth**: Bearer JWT (`agency.group_invoice.view` / `agency.group_ticket.view`).
- **Query**: `?show_prices=true` (Agency Invoice with PKR rates) or `?show_prices=false` (White-label Customer Ticket without prices).
- **Source**: `index-1MepNEm2.js@435310, 498690`.

### 2.7 `GET /api/ticket-bookings/:bookingId/remake-quote` *(Static — 6-Hour Expiry Remake Quote)*
- **Auth**: Bearer JWT (`agency.group_remake.view`).
- **Source**: `index-1MepNEm2.js@436882`. Evaluates whether an expired unpaid booking within **6 hours** of expiry can be remade (`{ price_changed, available_seats, ... }`).

### 2.8 `POST /api/ticket-bookings/:bookingId/remake` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`agency.group_remake.view`).
- **Query**: `?accept_price_change=true|false`.
- **Source**: `index-1MepNEm2.js@437271`. Recreates expired booking; returns structured `detail.reason === "price_changed"` with updated `quote` if fare drifted.

### 2.9 `GET /api/ticket-bookings/my/schedule-alerts` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (polled every `5` minutes / `300,000 ms`).
- **Source**: `index-1MepNEm2.js@961066`.
- **Observed Live Response (`200 OK`, `13 B`)**: `{ "alerts": [] }`.

### 2.10 `POST /api/ticket-bookings/:bookingId/schedule-change/acknowledge` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@424334, 961561`. Acknowledges airline schedule change alert on a booked ticket.
