# 05 — Inferred Database Schema & Domain Model

> **Database Engine Proof**: Every native TFC API response contains 24-character hex MongoDB ObjectIds (`_id`), Mongoose version keys (`__v: 0`), and `createdAt`/`updatedAt` ISO-8601 timestamps. Pass-2 live `GET /api/umrahpackages/upsky_725_1828` also captured a raw Mongoose `CastError` proving the exact registered model name **`"umrahPackagemodel"`** (`Cast to ObjectId failed ... at path "_id" for model "umrahPackagemodel"`). TFC runs **Node.js + Express + MongoDB (Mongoose)** alongside an integrated **Zip Accounts** MongoDB ledger database and runtime adapters to **8 external group-ticket vendors**, **3 external Umrah package feeds**, and **IATI GDS (Office 3376)**.

---

## 1. Reconstructed Entity-Relationship Diagram (Mermaid ERD)

```mermaid
erDiagram
    USER ||--o{ USER : "parentAdminId (SubAgent / Admin SubUser)"
    USER ||--|| ZIP_ACCOUNT : "zipId"
    USER ||--o{ GROUP_BOOKING : "creates"
    USER ||--o{ UMRAH_BOOKING : "creates"
    USER ||--o{ IATI_FLIGHT_BOOKING : "creates"
    USER ||--o{ UMRAH_CALCULATOR_RECORD : "creates"
    USER ||--o{ TOUR_CALCULATOR_RECORD : "creates"
    USER ||--o{ PAYMENT : "submits"
    USER ||--o{ SAVED_PASSENGER : "owns"
    USER ||--o{ ACTIVITY_LOG : "actor"

    GROUP_TICKETING ||--o{ GROUP_BOOKING : "groupId (native)"
    GROUP_TICKETING ||--o{ UMRAH_PACKAGE : "selectedGroupTicketId"
    AIRLINE ||--o{ GROUP_TICKETING : "airlineName"
    SECTOR ||--o{ GROUP_TICKETING : "sector"

    UMRAH_PACKAGE ||--o{ UMRAH_BOOKING : "packageId"
    PACKAGE_VISA ||--o{ UMRAH_PACKAGE : "visaId"
    PACKAGE_TRANSPORT ||--o{ UMRAH_PACKAGE : "transports[]"
    HOTEL ||--o{ HOTEL_RATE_SLAB : "embeds rateSlabs[]"
    HOTEL_RATE_SLAB ||--o{ ROOM_OPTION : "embeds roomOptions[]"

    UMRAH_VISA_RATE ||--o{ UMRAH_CALCULATOR_RECORD : "visaType"
    TRANSPORT_ROUTE_RATE ||--o{ UMRAH_CALCULATOR_RECORD : "transportList[]"
    TOUR_VISA_RATE ||--o{ TOUR_CALCULATOR_RECORD : "visaSelections[]"

    BANK_ACCOUNT ||--o{ PAYMENT : "bankAccount"
    ZIP_SUBHEAD ||--o{ ZIP_ACCOUNT : "subhead_id"
    ZIP_ACCOUNT ||--o{ IATI_FLIGHT_BOOKING : "ledgerPosting.supplierId"
    GROUP_BOOKING ||--o{ PAYMENT : "optional booking"

    USER {
        ObjectId _id PK
        string email UK
        string password "hashed"
        string plainPassword "PLAINTEXT stored on Agency"
        string role "Agency | SubAgent | Admin | Super Admin"
        string status "Active | Pending | Inactive | Suspended"
        string agencyCode
        ObjectId zipId FK
        ObjectId parentAdminId FK
        boolean isSubUser
        string_array permissions "16 Agency keys or 56 Admin keys"
        boolean priceOnCall
        boolean showHideButton
        string marginType "Percentage | Amount | None"
        number flightMarginPercent
        number flightMarginAmount
        string groupMarginType "Percentage | Amount"
        number groupMarginPercent
        number groupMarginAmount
    }

    PRICING_RULE {
        ObjectId _id PK
        string scope "provider | sector | group"
        string key "source or SECTOR or source:id"
        boolean isHidden
        number margin "additive PKR server markup"
        string label
    }

    GLOBAL_SETTING {
        ObjectId _id PK
        string type "marquee | booking_hold_duration"
        string api_key "admin | mct | upsky | ecrm | al-haider | skypass | travel-network | ALSABOOR"
        string text "marquee text"
        json timeSlabs "timeFrom, timeTo, holdDurationHours, status"
    }

    GROUP_TICKETING {
        ObjectId _id PK
        string voucher_id "VCH-ts-rand"
        string groupBookingId "GRP-ts-rand"
        string evoucherAccount
        string sector
        string airline
        string groupCategory
        string groupType
        number totalSeats
        number partialSeats
        number totalSeatsAfterPartial
        boolean showSeat
        boolean hidePartial
        string internalStatus "Public | Private"
        json price "buying* vs selling*B2B"
        json flights "embedded legs[]"
    }

    SECTOR {
        ObjectId _id PK
        string name
        number order
    }

    UMRAH_PACKAGE {
        ObjectId _id PK "umrahPackagemodel (upstream merged in-memory as upsky_G_P / ecrm_UUID)"
        string packageSource "local-db | upsky | ecrm | travel-network"
        string internalStatus "Public | Private"
        boolean visibility "upstream visibility override"
        number packageMargin "per-package PKR override"
        string packageName
        number days
        number availableRooms
        ObjectId selectedGroupTicketId FK
        json flights "embedded legs[]"
        json hotels "embedded city stays[]"
        json transports "embedded routes[]"
        json visa "nullable visa object"
        json rooms "sharing..double + child/infant"
        json packageTotals "shared..double + incentive"
    }

    PACKAGE_VISA {
        ObjectId _id PK
        string visaType "with/without transport"
        number buyingPrice
        number sellingPrice
    }

    PACKAGE_TRANSPORT {
        ObjectId _id PK
        string transportType
        string route
        number buyingPrice
        number sellingPrice
    }

    GROUP_BOOKING {
        ObjectId _id PK
        string bookingReference UK
        string groupId "ObjectId or upstream ID"
        string groupType
        string status "on hold | pending | confirmed | cancelled"
        datetime expiresAt
        string sector
        string pnr
        json passengers "embedded pax[] + ticketNumber"
        json pricing "adult/child/infant/discounts/grandTotal"
    }

    UMRAH_BOOKING {
        ObjectId _id PK
        string bookingNumber UK
        string packageId
        string packageSource
        string roomType "sharing | quint | quad | triple | double"
        string overallStatus "Pending | On Hold | In Progress | Confirmed | Completed | Cancelled"
        datetime expiresAt
        json paymentStatus "status + paymentHistory[]"
        json visaStatus
        json hotelStatus
        json passengers
        json pricing
    }

    IATI_FLIGHT_BOOKING {
        ObjectId _id PK
        string bookingType "iati"
        boolean isManualTicket
        string pnr
        string status "on hold | confirmed | cancelled | BOOKED"
        string providerStatus "OPTION | OPTIONED | TICKETED | BOOKED | CANCELLED"
        json orders "orderId + status + ticketingDeadline"
        json pricing "baseFare + tax + total + currency"
        json ledgerPosting "status POSTED/POSTING, supplierId, buyingCost, sellingTotal, voucherIds[]"
    }

    AIRPORT {
        ObjectId _id PK
        string iata_code UK
        string language_code
        string city_code
        string city_name
        string country_code
        string country_name
        number latitude
        number longitude
        string name
        datetime synced_at
    }

    HOTEL {
        ObjectId _id PK
        string hotelName
        string city
        string country
        number distance
        number rating
        boolean isActive
        string checkInTime
        string checkOutTime
    }

    HOTEL_RATE_SLAB {
        string fromDate "YYYY-MM-DD"
        string toDate "YYYY-MM-DD"
    }

    ROOM_OPTION {
        ObjectId _id PK
        string name
        number capacity
        string buyingCurrency "SAR | PKR"
        number buyingPrice
        number buyingRoe
        number buyingPricePerNight
        string sellingCurrency "SAR | PKR"
        number sellingAmount
        number sellingRoe
        number sellingPricePerNight
    }

    UMRAH_VISA_RATE {
        ObjectId _id PK
        string visaName UK "umrahWithTransport | umrahWithoutTransport"
        string supplierAccount
        number adultVisaCost
        number adultVisaSelling
        number childVisaCost
        number childVisaSelling
        number infantVisaCost
        number infantVisaSelling
    }

    TOUR_VISA_RATE {
        ObjectId _id PK
        string country
        string visaTitle
        number adultBuyingPrice
        number adultSellingPrice
        number childBuyingPrice
        number childSellingPrice
        number infantBuyingPrice
        number infantSellingPrice
    }

    TRANSPORT_ROUTE_RATE {
        ObjectId _id PK
        string supplier
        string selectTransport "5 vehicle classes"
        string route
        number buyingRate
        number sellingRate
        string status "active"
    }

    UMRAH_CALCULATOR_RECORD {
        ObjectId _id PK
        string voucher_id
        string status "Pending | On Process | Confirm | Cancel"
        string visaType
        string roomType
        json passengerCounts
        json hotelRooms "dateFormatVersion: local"
        json transportList
        json groupTicketPricing
        number totalCost
    }

    TOUR_CALCULATOR_RECORD {
        ObjectId _id PK
        string status "Pending | On Process | Confirm | Cancel"
        json visaSelections
        json passengerCounts
        json hotelRooms
        string selectedGroupId
        json groupTicketPricing
        json customFlight
    }

    PAYMENT {
        ObjectId _id PK
        date date
        string description
        ObjectId bankAccount FK
        ObjectId booking FK
        number amount
        string status "Un Posted | Posted | Rejected"
        string receiptUrl
    }

    ZIP_ACCOUNT {
        ObjectId _id PK
        string account_name
        ObjectId subhead_id FK
        number account_debit
        number account_credit
        number account_total
        string account_status
        string currency
    }

    ZIP_SUBHEAD {
        ObjectId _id PK
        string subhead2_name
    }

    BANK_ACCOUNT {
        ObjectId _id PK
        string bankName
        string accountTitle
        string status "Active | Inactive"
    }

    AIRLINE {
        ObjectId _id PK
        string airlineCode UK
        string airlineName
        string shortCode
        string status "Active"
    }

    SAVED_PASSENGER {
        ObjectId _id PK
        string firstName
        string lastName
        string passport
        string cnic
        string nationality
    }

    ACTIVITY_LOG {
        ObjectId _id PK
        string type "Auth | Sub User | Ticket Booking | UmrahBooking | UmrahPackage | GroupTicketing | Hotel | Visa | Transport | Payment | Other"
        string method
        string path
        number statusCode
        string outcome "success | failure"
        number durationMs
        string requestId
    }
```

---

## 2. ID Format Taxonomy & The `ObjectId`-Only `:id` Trap

| Entity / Source | Observed ID Format | Example | `:id` Detail Endpoint Behavior |
| :--- | :--- | :--- | :--- |
| **Native MongoDB Entities** (`User`, `GroupTicketing`, `Hotel`, `Airline`, `Bank`, `Airport`, `ActivityLog`, `ZipAccount`) | 24-character lowercase hex ObjectId | `6b07dd234d15207003a20da4` | Works (`200 OK` verified live on `GET /api/group-ticketing/6b07dd234d15207003a20da4`). |
| **Native Group Ticketing Voucher / Ref** | `VCH-<unixMs>-<6alnum>` / `GRP-<unixMs>-<6alnum>` | `VCH-1795677475236-XSEIB4` | Stored as string properties on `GroupTicketing`. |
| **Umrah Package — UpSky** | `upsky_<groupId>_<pkgId>` | `upsky_725_1828` | **CRASHES `GET /api/umrahpackages/:id` with `500 CastError` (`umrahPackagemodel`)!** Synthesized in-memory on `GET /api/umrahpackages/`. |
| **Umrah Package — eCRM** | `ecrm_<UUIDv4>` (`ecrm_package_oid`, `ecrm_group_oid`) | `ecrm_fc746d1a-68cd-4c4a-aece-865beaa656f5` | **CRASHES `GET /api/umrahpackages/:id` with `500 CastError` (`umrahPackagemodel`)!** Synthesized in-memory on `GET /api/umrahpackages/`. |
| **Unified Group — MCT (`mct`)** | Integer | `12616` | Keyed in `PricingRule` as `"mct:12616"`. |
| **Unified Group — Al Haider (`al-haider`)** | Integer | `3496` | Keyed in `PricingRule` as `"al-haider:3496"`. |
| **Unified Group — Amaar Shoaib (`amaar-shoaib`)** | Numeric string | `"1028"` | Keyed in `PricingRule` as `"amaar-shoaib:1028"`. |
| **Unified Group — UpSky (`upsky`)** | Numeric string | `"3663"` | Keyed in `PricingRule` as `"upsky:3663"`; **omitted from unauthenticated `/api/sector/public/groups`**. |
| **Unified Group — SkyPass (`skypass`)** | `skypass_<ticketId>_...` | `skypass_12345_1` | Triggers `POST /api/sector/holdSkyPassSeats` on `BookingForm` mount. |

---

## 3. Canonical Enums & Status Lifecycles

### 3.1 Group Ticket Booking Lifecycle (`/api/bookings`)
- `POST /api/bookings` → `"on hold"` (or `"pending"`, rendered identically as `"On Hold"` in UI; `expiresAt` derived from `GlobalSettings` `booking_hold_duration` `timeSlabs` for that provider `api_key`; editable via `PUT /api/bookings/:id`; extendable by Admin via `PATCH /:id/extend-hold`).
- Admin `PATCH /:id/status` → `"confirmed"` (ticket numbers added via `PATCH /:id/ticket-number`; refundable via `POST /:id/refund`).
- Agency `PATCH /:id/cancel`, Admin `PATCH /:id/status`, or hold expiry → `"cancelled"`.
- `DELETE /:id` → hard-deleted.

### 3.2 Umrah Package Booking Lifecycle (`/api/umrah-bookings`)
- **`overallStatus`**: `Pending` → `On Hold` → `In Progress` → `Confirmed` → `Completed` | `Cancelled` (`PATCH /:id/overall-status`, `PATCH /:id/extend-hold`, `PATCH /savePassengerDiscounts`).
- **`paymentStatus.status`**: Unpaid → `Pending` (`POST /:id/submit-payment`) → Reviewed by Admin (`PATCH /payment/:id/review`) → Verified/Paid | Rejected.
- **`visaStatus.status`** (`PATCH /:id/visa-status`) & **`hotelStatus.status`** (`PATCH /:id/hotel-status`): Independent fulfillment axes.

### 3.3 IATI GDS Flight Booking & Zip Accounts Voucher Lifecycle (`/api/flight-search/*`)
- Agency `/search` → `/flight-detail` → `/fare` (`fare_detail_key`) → `/option` → `status: "on hold"`, `providerStatus: "OPTION" | "OPTIONED"`.
- Agency `POST /option/:orderId/request` (`{ action: "ISSUE" | "CANCEL" }`) → queues Admin action (`optionOperation`).
- Admin `POST /flight-search/admin/bookings/:id/orders/:orderId/book`:
  1. Runs **`ZIP_VOUCHER_PRECHECK`** (validating agency `zipId` + supplier GL mapping).
  2. Issues ticket on IATI (`status: "BOOKED"`, `providerStatus: "TICKETED"`) and auto-posts per-passenger vouchers (`ledgerPosting.source: "AUTO_ISSUE"`, `status: "POSTED"`, `voucherIds[]`) — or, if `skipZipVoucher: true` was confirmed, leaves ledger unposted for manual `POST /flight-search/admin/bookings/:id/ledger` (`{ supplierId, buyingCost }`).
- Admin `PATCH /flight-search/admin/bookings/:id` → marks `isManualTicket: true` for offline manual issuance.

### 3.4 Calculator & Payment Lifecycles
- **Umrah & Tour Calculators**: `Pending` → `On Process` → `Confirm` | `Cancel` (`PUT /api/{umrah,tour}-calculator/:id/status`, with Admin line-item rate edits via `PUT /:id/rates`).
- **Payment Deposit Vouchers (`/api/payment`)**: `Un Posted` → `Posted` (credits agency Zip Accounts GL) | `Rejected` (`PUT /api/payment/:id`).
