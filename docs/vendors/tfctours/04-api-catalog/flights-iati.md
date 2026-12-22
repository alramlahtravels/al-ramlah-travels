# API Catalog — Live Flights (IATI GDS/NDC/LCC), Admin Issuance & Saved Passengers (20 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **20 unique endpoints** — **5 verified live** (including Pass-2 read-only live IATI `/airports`, `/search`, `/flight-detail`, and `/saved-passengers`!), **12 in Agency SPA**, **8 Admin-only** (`/admin-portal/`).  
> **Upstream Engine**: **IATI (`iati.com`)** B2B Flight API under **Office ID `3376` (`"TFC TOURS"`)**, proxied from TFC's Ubuntu server **`72.60.193.91`** (leaked inside `audit.request_ip` on every IATI response!). Multi-City tab redirects to sibling portal `https://agent.tfctours.com/` (see [../09-sibling-portals-and-gds.md](../09-sibling-portals-and-gds.md)).

---

## 1. `POST /api/flight-search/airports` *(Verified Live in Pass 2 — HTTP 200, 380 B)*
- **Auth**: Bearer · **Surface**: Agency SPA
- **Exact Request Body**: `{ "language_code": "EN", "search": "LHE" }`
- **Verified Live Response (`200 OK`, 380 bytes)**:
```json
{
  "success": true,
  "data": [
    {
      "_id": "6abe7f22555da021856c8ef2",
      "iata_code": "LHE",
      "language_code": "EN",
      "__v": 0,
      "city_code": "LHE",
      "city_name": "Lahore",
      "country_code": "PK",
      "country_name": "PAKISTAN",
      "createdAt": "2026-10-01T15:41:21.716Z",
      "latitude": 5,
      "longitude": 31.521564,
      "name": "Lahore Arpt",
      "synced_at": "2026-12-20T07:39:58.925Z",
      "updatedAt": "2026-12-20T07:39:58.932Z"
    }
  ],
  "synced": false
}
```
- **Forensic Insights**: (1) Backed by a MongoDB cache synced daily from IATI (`synced_at`). (2) **Data Corruption in TFC's DB**: Lahore's `latitude` (`31.521564° N`) was saved into `longitude`, while `latitude` was truncated to `5`!

---

## 2. `POST /api/flight-search/search` *(Verified Live in Pass 2 — HTTP 200, 960,384 B / 249 Flights!)*
- **Auth**: Bearer · **Surface**: Agency SPA
- **Exact Request Body** *(correcting Pass-1's static guess — UI checkboxes `directOnly`, `refundableOnly`, `baggageOnly`, and `removeCommission` are 100% client-side and NOT sent to `/search`!)*:
```json
{
  "from_destination": { "city": false, "code": "LHE" },
  "to_destination": { "city": false, "code": "JED" },
  "departure_date": "2027-01-20",
  "pax_list": [{ "type": "ADULT", "count": 1 }],
  "accept_pending": false,
  "cabin_type": "ECONOMY"
}
```
*(For round-trip searches, `"return_date": "YYYY-MM-DD"` is added; `cabin_type` accepts `"ECONOMY"` or `"BUSINESS"` only — Multi-City is blocked client-side with `"IATI's search endpoint does not support multi-city searches."`)*

### 2.1 Live `LHE -> JED` (`2027-01-20`) Response Census Across 8 IATI PCC Providers
One read-only search returned **`249` itineraries (`251` fare options)** across **17 airlines** (`EK`, `ET`, `EY`, `FZ`, `GF`, `KU`, `OV`, `PA`, `PF`, `PK`, `QR`, `RJ`, `SV`, `TG`, `TK`, `WY`, `XY`), ranging from **`PKR 102,080` to `PKR 2,325,785`**, sourced from **8 distinct TFC IATI PCC / NDC credentials**:

| `provider_key` (IATI PCC) | Flights | Fares | Carriers Observed | `price_info.service_fee` (PKR) | `price_info.supplement` (PKR) | `agency_commission` | Min – Max `total_fare` (PKR) |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| **`SABRE TFC`** | 87 | 87 | EK, ET, EY, FZ, GF, KU, OV, PK, QR, SV, TG, TK, WY, XY | `1,000` | `0` or `3,644`–`4,088` | `0` | `102,080` – `2,325,785` |
| **`TFC NDC`** | 60 | 60 | EY, QR, SV, XY | `2,000` | `0` | `0` | `113,544` – `1,705,063` |
| **`Sabre Ndc TFC`** | 40 | 40 | EK, EY, FZ, QR, SV, XY | `1,000` or `1,500` | `0` | `0` | `112,544` – `1,704,063` |
| **`GALILEO TFC`** | 30 | 30 | EK, EY, FZ, GF, KU, OV, PK, QR, RJ, SV, TK, WY | `1,200` | `0` | `0` | `123,634` – `439,350` |
| **`TFC NDC EK`** | 15 | 15 | EK, FZ | `1,000` | `0` | `0` | `179,485` – `351,335` |
| **`TFC 1`** | 10 | 10 | EK, PF, TK | `1,000` | `700` – `22,820.97` | `0` | `110,690` – `480,240.31` |
| **`PIA TFC`** | 6 | 6 | PK | `0` | `21,020` | `0` | `134,507` – `159,717` |
| **`Air Blue AVT`** | 1 | 3 | PA | `1,000` | `37,000` | `0` | `109,422` – `116,822` |

> **Notice `Sabre Ndc TFC` (`112,544`) vs `TFC NDC` (`113,544`)**: Identical NDC itinerary priced **exactly PKR 1,000 apart** solely because `TFC NDC` configures `service_fee: 2,000` whereas `Sabre Ndc TFC` configures `service_fee: 1,000` inside IATI!

### 2.2 Verified Live Itinerary, Fare, Price & Baggage Schema (`fare_key` Redacted)
```json
{
  "success": true,
  "data": {
    "departure_flights": [
      {
        "provider_key": "PIA TFC",
        "package_info": { "packaged": false },
        "legs": [
          {
            "flight_number": "PK303",
            "aircraft": "32S",
            "departure_info": {
              "airport_code": "LHE",
              "date": "2027-01-20 12:00:00",
              "airport_name": "Lahore Arpt",
              "city_name": "Lahore"
            },
            "arrival_info": {
              "airport_code": "KHI",
              "date": "2027-01-20 13:45:00",
              "airport_name": "Quaid E Azam International",
              "city_name": "Karachi"
            },
            "time_info": {
              "leg_duration_time_minute": 105,
              "wait_time_in_minute_before_next_leg": 490,
              "flight_time_hour": 6,
              "flight_time_minute": 50,
              "layover_time_in_minutes": 490,
              "day_cross": false
            },
            "airline_info": {
              "carrier_code": "PK",
              "carrier_name": "Pakistan International Airlines",
              "operator_code": "PK",
              "operator_name": "Pakistan International Airlines",
              "operating_airline_code": "PK"
            },
            "baggages": [
              { "amount": 0, "type": "KILO", "alternative_type": "K", "class_code": "H", "passenger_type": "ADULT" }
            ],
            "cabin_baggages": [
              { "amount": 1, "type": "PIECE", "alternative_type": "P", "class_code": "H", "passenger_type": "ADULT" }
            ]
          }
        ],
        "fares": [
          {
            "fare_key": "<BASE64_IATI_FARE_KEY_JSON:{searchId,itineraryId,fareType,segments}>",
            "fare_info": {
              "class_codes": ["H", "L"],
              "cabin_types": ["ECOHIGH", "ECOHIGH"],
              "fare_detail": {
                "currency_code": "PKR",
                "price_info": {
                  "total_fare": 134507,
                  "base_fare": 95570,
                  "service_fee": 0,
                  "agency_commission": 0,
                  "tax": 17917,
                  "supplement": 21020
                },
                "pax_fares": [
                  {
                    "currency_code": "PKR",
                    "price_info": {
                      "total_fare": 134507,
                      "base_fare": 95570,
                      "service_fee": 0,
                      "agency_commission": 0,
                      "tax": 17917,
                      "supplement": 21020
                    },
                    "pax_type": "ADULT",
                    "number_of_pax": 1,
                    "baggage_allowances": [
                      {
                        "amount": 0,
                        "type": "KILO",
                        "alternative_type": "K",
                        "class_code": "H",
                        "departure_airport": "LHE",
                        "arrival_airport": "KHI",
                        "carrier": "PK",
                        "flight_number": "PK303"
                      }
                    ],
                    "cabin_baggage_allowances": [
                      {
                        "amount": 1,
                        "type": "PIECE",
                        "alternative_type": "P",
                        "class_code": "H",
                        "departure_airport": "LHE",
                        "arrival_airport": "KHI",
                        "carrier": "PK",
                        "flight_number": "PK303"
                      }
                    ],
                    "fare_basis_codes": [
                      {
                        "flight_number": "PK303",
                        "departure_airport": "LHE",
                        "arrival_airport": "KHI",
                        "class_code": "H",
                        "fare_basis_code": "LOWLT"
                      }
                    ]
                  }
                ]
              },
              "free_seats": 9,
              "fare_basis_codes": ["LOWLT", "LOWLT"]
            }
          }
        ],
        "office": { "office_id": 3376, "office_name": "TFC TOURS" },
        "book_type": "DIRECT",
        "charter": false
      }
    ]
  },
  "audit": {
    "test": false,
    "reference": "a2f10733-262f-4dc1-b98d-c823324e0a1d",
    "request_ip": "72.60.193.91",
    "service": "search",
    "timestamp": "2026-12-21 07:18:08"
  }
}
```

### 2.3 Exact `"Remove Agency Commission"` & Fare Formula (`index-B5Df6QDt.js` offsets `2,124,615` & `2,230,793`)
1. **Server-Side IATI Fare Math**: `total_fare = base_fare + tax + supplement + service_fee` (`95,570 + 17,917 + 21,020 + 0 = 134,507`). Across all 251 live fares, IATI's `price_info.agency_commission` is **`0`**. TFC's own wholesale markup is baked into IATI's per-PCC `service_fee` (`1,000`–`2,000` PKR) and `supplement`!
2. **What `"Remove Agency Commission"` Actually Does**:
   ```js
   // Decompiled from FlightSearch & applyFlightMargin
   const effectiveUser = useMemo(() => removeCommission ? { ...user, marginType: "None" } : user, [removeCommission, user]);
   const getFlightMargin = (total, u) => {
     const amt = Number(u?.marginType === "Percentage" ? u?.flightMarginPercent : u?.marginType === "Amount" ? u?.flightMarginAmount : 0);
     return amt <= 0 ? 0 : Math.round((u.marginType === "Percentage" ? (total * amt) / 100 : amt) * 100) / 100;
   };
   const displayedPrice = Number(total_fare) + getFlightMargin(total_fare, effectiveUser);
   ```
   Checking **"Remove Agency Commission"** does **NOT** subtract `service_fee` or `price_info.agency_commission` — it simply suppresses the **sub-agency's own B2C retail display markup** (`user.flightMarginPercent` / `user.flightMarginAmount` from `/api/auth/profile`) so the agent sees their true TFC B2B net purchase price!
3. **Baggage Filter (`hasBaggageAllowance`)**: Collects all objects from `fare.baggage_allowances`, `fare.fare_info.baggage_allowances`, `pax_fares[].baggage_allowances`, and `legs[].baggages`, and passes `"With Baggage Only"` iff `some(b => Number(b?.amount) > 0)` (`type: "KILO" | "PIECE"`, `alternative_type: "K" | "P"`, observed amounts `0`, `20`, `30`, `40`, `50` KILO and `1`, `2` PIECE; cabin types observed: `"ECONOMY"`, `"ECOHIGH"` [rendered as `"Premium Economy"`], `"BUSINESS"`, `"PROMO"`).

---

## 3. `POST /api/flight-search/flight-detail` *(Verified Live in Pass 2 — HTTP 200, 3,710 B)*
- **Auth**: Bearer · **Surface**: Agency SPA
- **Request Body**: `{ "fare_key": "<BASE64_IATI_FARE_KEY_JSON>" }`
- **Verified Live Response (`200 OK`, 3,710 bytes)**: Returns `{ "success": true, "data": { provider_key, package_info, legs, fares, book_type, charter }, "audit": { "service": "flight-detail", "request_ip": "72.60.193.91", ... } }` — re-confirming live `free_seats`, per-segment `baggage_allowances`, `cabin_baggage_allowances`, and `fare_basis_codes` for the selected `fare_key` (omitting `office` wrapper present on `/search`).

---

## 4. Remaining Agency IATI Checkout, Order & Saved Passenger Endpoints (9 Endpoints)

| Method | Path | Status | Purpose & Request / Response Contract |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/flight-search/fare` | Static | Body: `{ departure_fare_key, return_fare_key?, pax_list }` → `{ data: { fare_detail_key, offers } }`. Re-prices itinerary right before `/option`. |
| `POST` | `/api/flight-search/option` | Static *(Mutation — NOT invoked!)* | Places live IATI PNR hold (`OPTIONED`) using `fare_detail_key`, `contact`, `contact_person_name`, and `pax_list` (`identity_info.passport`, `cnic`, `not_turkish_citizen: true`). |
| `GET` | `/api/flight-search/bookings` | **200 Live** (26 B) | Query: `?limit=1000` (+ `search`, `status`, `sector`, `airline`, `fromDate`). Returns `{ success: true, data: [] }`. |
| `GET` | `/api/flight-search/bookings/:id` | Static | Hydrates `/dashboard/flight-booking/:id` (`IatiFlightBookingDetail`) and A4 `printIatiBooking` (which lazy-calls `GET /api/bank`). |
| `GET` | `/api/flight-search/order/:orderId` | Static | Live IATI order check returning `status` (`"OPTION" \| "OPTIONED" \| "TICKETED" \| "CANCELLED"`) and `option_info.last_ticketing_date`. |
| `POST` | `/api/flight-search/option/:orderId/request` | Static *(Mutation)* | Body: `{ "action": "ISSUE" \| "CANCEL" }`. Sends ticket-issuance or hold-cancellation request to TFC Admin queue. |
| `POST` | `/api/flight-search/bookings/:id/cancel` | Static *(Mutation)* | Cancels an agency IATI booking record. |
| `GET` | `/api/saved-passengers` | **200 Live** (32 B) | Pass-2 live verified: `{ "success": true, "passengers": [] }`. |
| `POST` | `/api/saved-passengers` | Static *(Mutation)* | Saves reusable traveler (`title`, `firstName`, `lastName`, `dob`, `gender`, `nationality`, `passport`, `expiry`, `cnic`). |

---

## 5. Admin IATI Ticketing & Zip Accounts Voucher Posting Endpoints (8 Endpoints — Admin SPA)

Decompiled from `/admin-portal/flight-bookings` and `/admin-portal/flight-bookings/:id` (`admin_portal__index-CkmpUoJf.js` offsets `4,342,730`–`4,349,900`):

| Method | Path | Purpose & Exact Operational Flow |
| :---: | :--- | :--- |
| `GET` | `/api/flight-search/admin/bookings` | Lists all agencies' IATI flight holds, `ISSUE`/`CANCEL` requests (`optionOperation`), and issued/manual tickets. |
| `GET` | `/api/flight-search/admin/bookings/:id` | Loads full Admin IATI booking view including `orders[]`, `pricing`, `isManualTicket`, and `ledgerPosting` status (`POSTED` / `POSTING` / `voucherIds[]`). |
| `PATCH` | `/api/flight-search/admin/bookings/:id` | **Manual Ticket Override**: Body `{ details: { status, bookingMode, contactPersonName, contact, passengers, orders, itinerary, pricing, optionExpiresAt, notes }, remarks, updatedAt }`. Marks `isManualTicket: true` without mutating IATI upstream. |
| `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/refresh` | Pulls fresh order status & ticket numbers directly from IATI into MongoDB. |
| `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/book` | **Direct IATI Ticket Issuance + Auto Zip Accounts Voucher!** Calls IATI to issue e-tickets. Enforces server-side **`ZIP_VOUCHER_PRECHECK`** (verifying agency `zipId` & IATI supplier ledger mapping). If precheck fails, Admin can double-confirm `{ "skipZipVoucher": true }` to issue on IATI immediately and post the Zip Accounts ledger manually later! |
| `POST` | `/api/flight-search/admin/bookings/:id/orders/:orderId/cancel` | Cancels the held `OPTIONED` PNR directly in IATI. |
| `GET` | `/api/flight-search/admin/suppliers` | Returns Zip Accounts supplier ledger heads (`[{ _id, account_name }]`) for manual ticket cost posting. |
| `POST` | `/api/flight-search/admin/bookings/:id/ledger` | **Double-Entry Zip Accounts Ticket Posting**: Body `{ "supplierId": "<zipAccountId>", "buyingCost": number }`. Requires `status === "BOOKED"` and `pricing.currency === "PKR"`. Debits the Agency (`pricing.total`), credits the Zip Accounts Supplier (`buyingCost`), and books `pricing.total - buyingCost` into **`Ticket Income`**! |
