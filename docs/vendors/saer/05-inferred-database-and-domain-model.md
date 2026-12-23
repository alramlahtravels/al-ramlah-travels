# 05 — Inferred Database & Domain Model (MongoDB + FastAPI / Pydantic)

SAER.PK (`https://api.saer.pk`) runs on **Python FastAPI / Uvicorn** backed by **MongoDB** (evidenced by 24-character hexadecimal `_id` ObjectIds such as `6a476b8806a5eb8f10d5bc53`, embedded nested subdocuments, PKT `+05:00` ISO-8601 `created_at`/`updated_at` timestamps, polymorphic fields like `group_price_detail_id: int | ""`, and ephemeral UUID search-result cache documents with 1-hour `expires_at` TTLs).

---

## 1. Reconstructed Entity-Relationship Diagram (Mermaid ERD)

```mermaid
erDiagram
    ORGANIZATION ||--o{ BRANCH : operates
    ORGANIZATION ||--o{ AGENCY : onboards
    ORGANIZATION ||--o{ DISCOUNT_GROUP : defines
    ORGANIZATION ||--o{ SERVICE_CHARGE_GROUP : defines
    ORGANIZATION ||--o{ BANK_ACCOUNT : owns
    ORGANIZATION ||--o{ AGENCY_NOTICE : publishes
    ORGANIZATION ||--o{ AGENCY_GUIDE : publishes
    ORGANIZATION ||--o{ CONTRACTED_HOTEL : contracts

    BRANCH ||--o{ AGENCY : manages
    DISCOUNT_GROUP ||--o{ AGENCY : discounts
    SERVICE_CHARGE_GROUP ||--o{ AGENCY : prices

    AGENCY ||--o{ AGENCY_MARKUP : configures
    AGENCY ||--o{ AGENCY_DIRECT_APPLICATION : submits
    AGENCY ||--o{ BANK_ACCOUNT : registers
    AGENCY ||--o{ PAYMENT_DEPOSIT : uploads
    AGENCY ||--o{ LEDGER_ENTRY : posts_to
    AGENCY ||--o{ TICKET_BOOKING : creates
    AGENCY ||--o{ UMRAH_ORDER : creates
    AGENCY ||--o{ GDS_BOOKING : creates

    UPSTREAM_PORTAL ||--o{ AGGREGATED_GROUP_FLIGHT : scrapes
    FLIGHT_IATA ||--o{ AGGREGATED_GROUP_FLIGHT : identifies_carrier
    AGGREGATED_GROUP_FLIGHT ||--o{ TICKET_BOOKING : allocates_seats
    AGGREGATED_GROUP_FLIGHT ||--o{ FLIGHT_BOARD_CACHE : feeds_umrah_seats
    CONTRACTED_HOTEL ||--o{ HOTEL_TARIFF_SLAB : prices_nightly_sar
    CONTRACTED_HOTEL ||--o{ FLIGHT_BOARD_CACHE : pairs_dynamically

    SEARCH_RESULT_SNAPSHOT ||--o{ UMRAH_ORDER : converts_within_1h
    TICKET_BOOKING ||--o{ SCHEDULE_ALERT : triggers
    GDS_BOOKING ||--o{ REFUND_REQUEST : opens

    ORGANIZATION {
        objectid _id PK "6a476b8806a5eb8f10d5bc53"
        string legal_name "Saer Karo Travel and Tours SMC Pvt Ltd"
        boolean auto_activate_registration
    }

    AGENCY {
        objectid _id PK
        objectid organization_id FK
        objectid branch_id FK
        string agency_id UK "AGN-#####"
        string agency_type "full | area"
        objectid service_charge_group_id FK
        objectid commission_group_id FK
        objectid discount_group_id FK
        objectid group_id FK
        number credit_limit "0"
        number credit_used "0"
        int credit_limit_days "30"
        boolean is_active
        boolean portal_access_enabled
        boolean email_change_used
        boolean totp_enabled
        boolean totp_required
        array permissions "21..42 RBAC keys"
        string logo_url
        array contacts
    }

    DISCOUNT_GROUP {
        objectid _id PK
        objectid organization_id FK
        string name "NEW AGENCIES DISCOUNT"
        number ticket_discount "0"
        string ticket_discount_type "fixed | percentage"
        number package_discount "16000"
        string package_discount_type "fixed | percentage"
        number package_discount_child "16000"
        number package_discount_child_no_bed "16000"
        number package_discount_infant "0"
        array hotel_discounts
        boolean is_active
    }

    AGENCY_MARKUP {
        objectid agency_id PK
        int flights "client display only"
        int group_tickets "client display only"
        int umrah "client display only"
    }

    AGENCY_DIRECT_APPLICATION {
        objectid agency_id PK
        string status "none | pending | approved | rejected"
        array documents "dts_licence..other"
        boolean revoked
        datetime applied_at
        datetime reviewed_at
    }

    UPSTREAM_PORTAL {
        objectid portal_id PK "7 active portal_<24hex> sources"
        string source_kind "upsky | skypass | alhaider | nct | other"
        boolean active
    }

    AGGREGATED_GROUP_FLIGHT {
        string _id PK "portal_<24hex>_<upstreamId>"
        string tour_id
        string group_id
        string group_price_detail_id "int or empty string"
        string group_cat "UMRAH GROUP | GROUP | UMRAH | KSA | UAE..."
        string trip_type "Round-trip | One-way"
        boolean umrah_seat
        boolean is_active
        boolean seats_plus
        boolean meal
        int total_seats
        int available_seats
        number adult_selling
        number child_selling
        number infant_selling
        string sector
        string ret_raw "DD-MM-YYYY"
        object departure_trip
        array legs
        array baggage_split
        object fare_offer "optional admin override"
    }

    CONTRACTED_HOTEL {
        string code UK "MAK-#### | MED-#### (1 empty)"
        string name
        string city "Makkah | Madinah"
        string hotel_type "1 STAR..4 STAR | ECONOMY | ECONOMY PLUS"
        int distance_meters
        int walking_distance_meters
        int walking_time_minutes
        boolean shuttle "true | false | null"
        string road
        string landmark
        string address
        string video_url
        array photos "currently empty on 40/40"
        float latitude "currently null on 40/40"
        float longitude "currently null on 40/40"
    }

    HOTEL_TARIFF_SLAB {
        objectid _id PK
        string hotel_code FK
        date valid_from
        date valid_to
        int sar_per_night_double "50..555 SAR x 75.50 ROE"
        int sar_per_night_triple
        int sar_per_night_quad
        int sar_per_night_sharing "nullable on 39/207 combos"
    }

    FLIGHT_BOARD_CACHE {
        string flight_id PK
        datetime built_at
        int package_days "14 | 21 | 28"
        boolean infant_fare_pending
        int row_count "sum 71850 across 404 flights"
        number from_price
        object by_days
        array hotel_ids "indices into 40-item hotel_keys"
        array rows "3 summary inline / full on ?flight="
    }

    SEARCH_RESULT_SNAPSHOT {
        uuid sid PK "1h TTL unauthenticated lookup"
        datetime expires_at
        boolean with_flight
        boolean hotels_only
        string booking_tag "instant | flexible"
        string group_ticket_id FK
        int adults
        int children
        int children_without_bed
        int infants
        object room_distribution
        array hotels
        object prices
        object inclusions
        array ziyarats
    }

    UMRAH_ORDER {
        objectid _id PK
        objectid agency_id FK
        uuid sid FK
        string voucher_token UK "public verify-booking token"
        string status "placed | hotels_confirmed | sent_to_desk | confirmed | cancelled"
        number base_total
        number ziyarat_total
        number total
        array travellers "passport MRZ + issue/expiry"
        object own_flight "mandatory for Land-Only"
    }

    TICKET_BOOKING {
        objectid _id PK
        objectid agency_id FK
        string flight_id FK
        string status "held | sent_to_desk | confirmed | expired | cancelled"
        number subtotal
        number discount_amount
        number grand_total
        datetime payment_deadline
        array passengers
    }

    GDS_BOOKING {
        objectid _id PK
        objectid agency_id FK
        string bookingRefId
        string pnr
        string eTicketNo
        int supplierCode "2 | 11"
        string status "HK | TK | Cancelled"
    }

    REFUND_REQUEST {
        objectid _id PK
        objectid booking_id FK
        string request_type "refund | reissue | extra"
        string status "pending | in_progress | completed"
        object offer
        array messages
    }

    BANK_ACCOUNT {
        objectid _id PK
        objectid organization_id FK
        objectid agency_id FK
        string account_type "Organization | Agency"
        string bank_name
        string account_title
        string status "Active | Inactive"
        boolean is_active "legacy bool: true even when Inactive"
    }

    PAYMENT_DEPOSIT {
        objectid _id PK
        objectid agency_id FK
        string method "bank_transfer | cash | cheque"
        number amount
        string slip_url
        string status "Pending | Approved | Rejected"
    }

    LEDGER_ENTRY {
        objectid _id PK
        objectid agency_id FK
        number debit
        number credit
        number running_balance
        string reference
        datetime created_at
    }

    FLIGHT_IATA {
        objectid _id PK
        string iata_code UK "1219 active rows"
        string airline_name
        string logo_url "314 local / 905 pics.avs.io"
        boolean is_active
    }

    AGENCY_NOTICE {
        objectid _id PK
        string title
        string category "offer | info"
        boolean is_active
        object audience
    }

    AGENCY_GUIDE {
        objectid _id PK
        string topic "start | group_tickets | payments | umrah | bookings"
        string title
        string video_url
        int sort_order
    }

    SCHEDULE_ALERT {
        objectid _id PK
        objectid booking_id FK
        boolean acknowledged
    }
```

---

## 2. Primary Key, Identifier & Timestamp Formats

| Entity | Identifier Format | Observed Live Examples |
| :--- | :--- | :--- |
| **Core MongoDB Collections** | 24-hex ObjectId (`string`) | Org: `6a476b8806a5eb8f10d5bc53` · Discount: `6b26e22d5fda651e281e9a1f` · Bank: `6b161d4e480705e7f4847891` |
| **Agency Human Code** | `AGN-#####` | `<REDACTED_AGENCY_CODE>` (`agency_id` & `code` identical) |
| **Aggregated Group Flights & Board** | `portal_<24hex>_<upstreamId>` | `portal_6a47f347cb7e30814815e0c6_3769` (UpSky), `portal_6a47f3cfcb7e30814815e0c8_sky-b89e0279f915` (SkyPass) |
| **Contracted Hotels** | `MAK-####` / `MED-####` (1 blank) | `MAK-0077` (`HOTEL NUMBER ONE 3`), `MED-0054` (`RETAJ AL MADINA`), `""` (`SAWAD & AFKAR`) |
| **Hotel Board Dictionary Keys** | Lowercase `"<name>\|<city>"` | `"waqar rotana\|madinah"`, `"hotel number one 3\|makkah"` |
| **Ephemeral Search Snapshots** | UUID v4 (`sid`) or `stays:<uuid>` | `54c29be1-d0b2-4233-aa8a-3362305fe715` (`1h` TTL), `stays:738cce2b-bd04-4a30-8aa8-b0ac3a129007` |
| **Timestamps** | ISO-8601 (mixed TZ!) | MongoDB CRUD collections emit explicit PKT offset (`+05:00`, e.g., `2026-12-20T01:21:24.897000+05:00`), whereas `flight-board` (`built_at`), `search-result` (`expires_at`), `agency-statement` (`generated_at`), and `flight_details` emit **naive ISO-8601 without timezone suffix** (UTC on `generated_at`/`expires_at`, local wall-clock on flight legs)! |

---

## 3. Verified State Lifecycles & Domain Constraints

1. **Umrah Order State Machine (`All Flights` / `Custom Land-Only` / `Hotels-Only`)**:
   - `Search (sid, 1h TTL)` -> `Order Placed (POST /umrah-orders/book, 0 wallet hold, NO seats held!)` -> `Manual WhatsApp Desk Hotel Confirmation` -> `Hotels Confirmed (email notification unlocks Send-to-Desk)` -> `Sent to Desk (POST /send-to-desk, wallet funds held)` -> `Confirmed (unlocks Group Ticket PDF + Hotel Voucher PDF + public /verify-booking/:token)`.
   - Branch: `Placed` -> `Cancelled (free via POST /cancel)` strictly prior to `send-to-desk`.
2. **Group Ticket Booking State Machine**:
   - `Book (POST /ticket-bookings/, seats held immediately unless <=3d departure requiring upfront payment)` -> `Sent to Desk (POST /pay-ledger, wallet debited)` -> `Confirmed (Ticket PDF + Invoice PDF)`.
   - Branches: `Held` -> `Cancelled (free via DELETE /:id)` · `Held` -> `Expired (seats released)` -> `Remade (within 6h via /remake-quote + /remake)`.
3. **Deposit & Wallet Ledger State Machine**:
   - `Pending (POST /payments/ with mandatory bank slip)` -> `Approved (wallet balance incremented)` | `Rejected (reason attached)`.
4. **Bank Account Status Trap**:
   - `bank_accounts` carries **both** `status: "Active" | "Inactive"` AND `is_active: true`. Inactive organization accounts retain `is_active: true`; consumers MUST gate on `status === "Active"`.
5. **Direct-Agency KYC State Machine**:
   - `none` -> `documents uploaded (5 required of 7 doc_types)` -> `pending (POST /apply)` -> (`withdrawn` via `POST /withdraw`) -> `approved` | `rejected` | `revoked`.
