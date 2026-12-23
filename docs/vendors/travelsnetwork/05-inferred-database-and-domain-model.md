# 05 — Inferred Database & Domain Model (Laravel / PHP 8.3.38 + MySQL)

TravelsNetwork.pk (`https://travelsnetwork.pk`, branded **"Travel-Network-Live"**, built by **TheCubixSolution**) runs on **Laravel / PHP 8.3.38** over **MySQL / MariaDB** hosted on **Hostinger hPanel / LiteSpeed** (evidenced by sequential integer primary keys such as bank chart-of-accounts IDs `1142`–`1146` and agent/account IDs, double-entry `debit_account_id` / `credit_account_id1` accounting FKs, Laravel `b2_session` + `XSRF-TOKEN` + `remember_B2G_*` guard cookies, PHP `ErrorException: Undefined array key 2` on Ignition `APP_DEBUG=true`, and 600-second server-cached flight search sessions keyed by 32-hex `token` + integer `itr`).

Sister domain `https://travelnetwork.pk` runs a **separate Laravel installation** behind **Cloudflare** with an **isolated authentication database** and cookie **`travel_network_tours_session`** (`Max-Age=7200`, missing `Secure` flag).

---

## 1. Reconstructed Entity-Relationship Diagram (Mermaid ERD)

```mermaid
erDiagram
    ADMIN_USER ||--o{ ANNOUNCEMENT : publishes
    ADMIN_USER ||--o{ AGENT : approves
    ADMIN_USER ||--o{ PAYMENT : posts_to_ledger

    CHART_OF_ACCOUNT ||--o{ BANK_ACCOUNT : maps_debit_account
    CHART_OF_ACCOUNT ||--o{ AGENT : maps_credit_account
    CHART_OF_ACCOUNT ||--o{ LEDGER_ENTRY : records_journal

    AGENT ||--o{ FLIGHT_SEARCH_SESSION : initiates
    AGENT ||--o{ BOOKING : creates_pnr
    AGENT ||--o{ PAYMENT : uploads_ibft_slip
    AGENT ||--o{ PSID_INVOICE : generates_1link
    AGENT ||--o{ LEDGER_ENTRY : owns_statement
    AGENT ||--o{ UMRAH_BOOKING : creates_stub
    AGENT ||--o{ HOTEL_BOOKING : creates_stub

    FLIGHT_SEARCH_SESSION ||--o{ BOOKING : converts_within_600s
    BOOKING ||--|{ BOOKING_SEGMENT : flies
    BOOKING ||--|{ PASSENGER : tickets
    BOOKING ||--o{ LEDGER_ENTRY : debits_upon_issuance

    BANK_ACCOUNT ||--o{ PAYMENT : receives_deposit
    PAYMENT ||--o| LEDGER_ENTRY : credits_when_posted
    PSID_INVOICE ||--o| LEDGER_ENTRY : credits_when_paid

    AIRPORT ||--o{ BOOKING_SEGMENT : origin_destination
    CALENDAR_FARE_CACHE ||--o{ AIRPORT : caches_min_fare

    ADMIN_USER {
        bigint id PK
        string email UK
        string password_hash
        string role "admin"
    }

    AGENT {
        bigint id PK "sequential integer e.g. profileUpdate/{agentId}"
        bigint credit_account_id FK "hidden credit_account_id1 in ibftForm"
        string username UK "readonly in profile"
        string name "readonly in profile"
        string email UK "readonly in profile"
        string number "readonly in profile"
        string agency_name "readonly in profile"
        string ntn "readonly in profile"
        string dts_license "readonly in profile"
        string password_hash "editable"
        string logo_path "editable file upload"
        boolean show_agent "editable branding toggle"
        string remember_token "guard remember_B2G_*"
        timestamp created_at
        timestamp updated_at
    }

    CHART_OF_ACCOUNT {
        bigint id PK "1142..1146 banks; agent credit accounts"
        string account_type "bank | agent_receivable | revenue"
        string account_title
        string currency "PKR"
    }

    BANK_ACCOUNT {
        bigint id PK
        bigint debit_account_id FK "1142=HBL, 1143=BAFL, 1144=MZB, 1145=FBL, 1146=UBL"
        string bank_name "HABIB BANK LIMITED (HBL).."
        string account_name "TRAVEL NETWORK & TOURS"
        string account_number "0611-7900406403.."
        string iban "PK05HABB0006117900406403.."
        string branch_city "FAISALABAD"
        boolean is_active
    }

    FLIGHT_SEARCH_SESSION {
        char32 token PK "32-hex Laravel cache/session key"
        bigint agent_id FK
        int itr "monotonically incrementing per-session search counter"
        string trip_type "oneway | return | multicity"
        int total_legs
        char3 from_iata
        char3 to_iata
        date dep_date
        date ret_date "nullable"
        int adults
        int children
        int infants
        string cabin "Economy.."
        json cached_provider_results "travelport|airblue|pia|airsial|oneapi|flydubai"
        timestamp expires_at "created_at + 600s (+05:00 PKT)"
    }

    BOOKING {
        bigint id PK
        bigint agent_id FK
        char32 search_token FK
        int itr
        string supplier "travelport | airblue | pia | airsial | oneapi | flydubai"
        string content_source "GDS | NDC | pia"
        string pnr "airline/GDS locator"
        string ticket_type "SITO"
        string action_type "continue_hold"
        string validating_carrier "2-char IATA"
        string route_summary
        date departure_date
        decimal base_fare_pkr
        decimal taxes_pkr
        decimal fees_pkr
        decimal total_fare_pkr
        tinyint status "1=Hold, 2=Issued, 3=Refund, 4=Cancel, 5=CancelNoIssue, 6=ManualCancel"
        timestamp expire_date "synced via GET /getExpireTime"
        string agent_phone
        string agent_sim_operator
        string booker_email
        string client_phone
        string client_sim_operator
        string client_email
        timestamp created_at
    }

    BOOKING_SEGMENT {
        bigint id PK
        bigint booking_id FK
        int sequence
        char3 dep_iata
        date dep_date
        time dep_time
        string dep_terminal
        char3 arr_iata
        date arr_date
        time arr_time
        string arr_terminal
        int flight_duration_min
        string stopover
        char2 marketing_carrier
        string marketing_flight_no
        char2 operating_carrier
        string operating_flight_no
        string equipment "320 | 777 | 32S | A320NX | BUS | Aircraft"
        string fare_name "AirlinePrivateFare | PublicFare"
        string cabin_class "Economy"
        string sub_cabin "RBD e.g. V, L, U"
    }

    PASSENGER {
        bigint id PK
        bigint booking_id FK
        string pax_type "ADT | CHD | INF"
        string title "MR | MRS | MS | MSTR | MISS"
        string first_name
        string last_name
        date dob
        string passport_or_cnic "9-char passport or 13-digit CNIC"
        string nationality
        string passport_issuing_country
        date passport_expiry "min today + 6 months"
        string hand_baggage
        string checked_baggage
        string meal_policy
        string change_policy
        string refund_policy
    }

    PAYMENT {
        bigint id PK
        bigint agent_id FK
        bigint debit_account_id FK "1142..1146"
        bigint credit_account_id1 FK
        bigint credit_account_id2 FK "nullable"
        date transaction_date
        string deposit_type "Topup"
        string payment_method "ibft | onelink | card"
        decimal amount_pkr
        string transaction_id "UTR / IBFT ref"
        string sender_bank
        string slip_img_path
        tinyint status "0=Un-Posted, 1=Posted"
        timestamp inserted_at
    }

    PSID_INVOICE {
        bigint id PK
        bigint agent_id FK
        string psid UK "1Link Consumer/PSID Number"
        string voucher_number UK
        string customer_name
        string customer_mobile
        string customer_cnic
        decimal amount_wid_date "Amount Within Due Date (PKR)"
        decimal amount_ad_date "Amount After Due Date (PKR)"
        date issue_date
        date due_date
        string status "unpaid | paid (client computes expired if due_date < now)"
    }

    LEDGER_ENTRY {
        bigint id PK
        bigint account_id FK
        string voucher_number
        date entry_date
        string description
        decimal debit_pkr
        decimal credit_pkr
        decimal running_balance_pkr
        timestamp created_at
    }

    ANNOUNCEMENT {
        bigint id PK
        string title
        text body
        string banner_image_path "/public/announcements/<ts>_<rand>.jpg"
        date published_date
        boolean is_active
    }

    AIRPORT {
        bigint id PK
        string code UK "3-char IATA (plus dirty 4-char BBAA)"
        string city_name
        string country_name "UPPERCASE"
        string name
    }

    CALENDAR_FARE_CACHE {
        bigint id PK
        char3 from_iata
        char3 to_iata
        date travel_date
        decimal min_fare_pkr
        char3 currency "PKR"
        timestamp updated_at
    }

    UMRAH_BOOKING {
        bigint id PK "empty stub table (d-none)"
        bigint agent_id FK
        date booking_date
        int pax_count
        json hotels_summary
        json transports_summary
        json flights_summary
        decimal price_sar
        tinyint status "0=Pending, 1=Confirmed, 2=Cancelled"
        tinyint booking_type "1=MOFA/Umrah, 2=Regular"
    }

    HOTEL_BOOKING {
        bigint id PK "unimplemented stub (returns 1B '0')"
        bigint agent_id FK
    }
```

---

## 2. Inferred Table-by-Table Evidence & Column Provenance

| # | Inferred Table | Evidence Source(s) | Key Constraints & Observations |
| :-: | :--- | :--- | :--- |
| 1 | `agents` (or `users` with `B2G` guard) | `/Agent/login`, `/Agent/Profile/profile`, `POST /Agent/Profile/profileUpdate/{agentId}`, `credit_account_id1` in `addPayment` | Sequential integer PK `{agentId}`; custom Laravel remember-me cookie `remember_B2G_*` ("B2G" / B2B Agent guard); `7` KYC fields readonly (`username`, `name`, `email`, `number`, `agency_name`, `ntn`, `dts_license`); no sub-agent or RBAC child table. |
| 2 | `chart_of_accounts` & `bank_accounts` | `/Agent/Banks/allBanks`, `debit_account_id` select (`1142`..`1146`), `credit_account_id1` hidden input in `#ibftForm` | Classic double-entry travel ERP COA pattern: corporate bank accounts occupy consecutive IDs `1142`–`1146`, while each agent has a linked receivable/wallet account ID (`credit_account_id1`). |
| 3 | `flight_search_sessions` (Laravel Cache / Session) | `POST /loading`, `GET /search/status`, `GET /flight_listing`, `GET /traveller-details/*` | Ephemeral `600`-second TTL (`window.TOKEN_TTL_SECONDS = 600`, `TOKEN_EXPIRES_AT` in `+05:00` PKT). Keyed by 32-hex `token` + incrementing `itr` (`1`, `2`, ...). Caches all 6 provider JSON payloads so `/traveller-details/{itr}/{itId}/{src}/{fareKey}` can hydrate the booking review page without re-querying suppliers. |
| 4 | `bookings` & `booking_segments` | `GET/POST /Agent/Flights/allFlight`, `GET /getExpireTime`, `#travellerForm` Travelport hidden arrays | Multi-supplier flight booking header with `status` enum `1..6`, `ticket_type='SITO'`, `action_type='continue_hold'`, `pnr`, and `expire_date` refreshed synchronously in bulk via `GET /getExpireTime` for all `supplier='travelport' AND status=1` rows. |
| 5 | `passengers` | `#travellerForm` (`adult_*[]`, `adult_hand_baggage[]`..`adult_refund_policy[]`) | Stores passenger identity, passport/CNIC (`IS_LOCAL` switches between 9-char passport and 13-digit CNIC), 6-month minimum expiry check (`PASSPORT_EXPIRY_MIN`), and per-segment baggage/meal/change/refund snapshots. |
| 6 | `payments` | `/Agent/Banks/addPayment`, `POST /Agent/Banks/createPayment`, `/Agent/Banks/viewPayment` | Manual IBFT bank-slip ledger queue (`status: 0=Un-Posted, 1=Posted`, `deposit_type='Topup'`, `payment_method='ibft'`, `slip_img` file upload). |
| 7 | `psid_invoices` | `/Agent/Banks/getAgentPSIDs`, `POST /Agent/Banks/generatePSID`, `/Agent/Banks/getPSIDDetails/{psid}` | 1Link Bill Payment PSID table storing `psid`, `voucher_number`, `customer_name`, `customer_mobile`, `customer_cnic`, `amount_wid_date`, `amount_ad_date`, `issue_date`, `due_date`, and `status` (`unpaid`\|`paid`). |
| 8 | `ledger_entries` | `/Agent/Accounts/ledger` | Running PKR ledger table (`Voucher #`, `Date`, `Description`, `Debit (PKR)`, `Credit (PKR)`, `Balance (PKR)`). |
| 9 | `announcements` | `/Agent/Announcements` | Global broadcast announcements with uploaded banners under `/public/announcements/{unix_ts}_{10char}.jpg`. |
| 10 | `airports` & `calendar_fare_cache` | `/ajax/airports?q=`, `/calendarFares` | Global airport lookup table (contains dirty 4-char code `BBAA`; returns `LIMIT 10 ORDER BY code ASC`) + pre-computed/cached minimum PKR fares per `(from, to, date)` pair. |
| 11 | `umrah_bookings` & `hotel_bookings` | `/Agent/UmrahPackages/Bookings` (empty SAR table), `/Agent/Hotels/getHotelBookings` (`1 B` `"0"`) | Dormant / unfinished schema stubs hidden behind `class="slide d-none"` in the sidebar. Notably `umrah_bookings` prices in **SAR** (`Price (SAR)`) and distinguishes `booking_type` `1=MOFA/Umrah` vs `2=Regular`, unlike the PKR-denominated GDS flights module. |

---

## 3. ID Taxonomies, Status Enums & Booking Lifecycle

### 3.1 Identifier Patterns Across Providers & Modules

| Entity / Provider | Observed ID Pattern | Example(s) | Lookup Key Used in `/traveller-details` & `/booking-confirmation-success` |
| :--- | :--- | :--- | :--- |
| **Search Session Token** | 32-char lowercase hex MD5/random string | `<32_HEX_TOKEN>` (redacted in docs) | `?token=<32hex>` |
| **Search Iteration (`itr`)** | Sequential per-session integer (`1, 2, ...`) | `1`, `2` | Path segment `{itr}` |
| **Travelport GDS Itinerary** | `it_<N>` (`N` = `1..18`) | `it_1`, `it_18` | `{itineraryId}=it_1`, **`{fareKey}=0` (integer index!)** — string `j1` causes **HTTP 500** |
| **Travelport NDC Itinerary** | `it_<N>` (`N` = `19..36`) | `it_19`, `it_36` | `{itineraryId}=it_19`, **`{fareKey}=0` (integer index!)** — string `SV__CC01` causes **HTTP 500** |
| **AirBlue Itinerary** | `ab_it_<N>` | `ab_it_1`, `ab_it_2` | `{itineraryId}=ab_it_1`, **`{fareKey}=ab_combo_ab_1_0`** (top-level `combinabilityCode` per `flight-listing` L2288–2289; probe sending numeric `0` hit silent `200 OK / 0 RS` fallback) |
| **AirSial Itinerary** | `as_it_<N>` | `as_it_1` | `{itineraryId}=as_it_1`, **`{fareKey}=as_combo_as_0`** (top-level `combinabilityCode` per `flight-listing` L2288–2289; probe sending inner-leg `as_0` hit silent `200 OK / 0 RS` fallback) |
| **PIA Itinerary** | `pia_it_<N>_<5hex>` | `pia_it_1_26ef8` | `{itineraryId}=pia_it_1_26ef8`, **`{fareKey}=0` (integer index `0..N`!)** per `flight-listing` L2288–2289; probe sending string `pia_62f5e47a` hit silent `200 OK / 0 RS` fallback |
| **Corporate Bank Account** | Sequential COA integer | `1142`..`1146` | `debit_account_id` in `#ibftForm` |

### 3.2 `ticketType=SITO` & `action_type=continue_hold` Booking State Machine

```mermaid
stateDiagram-v2
    [*] --> SearchInitiated: POST /loading (mints 32-hex token + itr, TTL=600s)
    SearchInitiated --> ResultsLoaded: GET /flight_listing + 6x provider GETs
    ResultsLoaded --> ReviewHoldForm: GET /traveller-details/{itr}/{itId}/{src}/{fareKey}
    ReviewHoldForm --> TokenExpired: 600s timer elapses -> redirect /Agent/Flights/index
    ReviewHoldForm --> Status1_Hold: POST /booking-confirmation-success (action_type=continue_hold, ticketType=SITO)
    Status1_Hold --> Status1_Hold: GET /getExpireTime (auto-polls Travelport TTL 1.5s after allFlight load)
    Status1_Hold --> Status2_Issued: Ticket Issuance (debits agent PKR ledger)
    Status1_Hold --> Status5_CancelNoIssue: Cancel prior to issuance / TTL expiry
    Status1_Hold --> Status6_ManualCancel: Manual desk cancellation
    Status2_Issued --> Status3_Refund: Refund processed
    Status2_Issued --> Status4_Cancel: Post-issuance cancel / void
```

- **`ticketType = "SITO"`**: Aviation/IATA BSP billing code (**Sold Inside, Ticketed Outside** — standard Pakistani BSP/consolidator agency issuance indicator passed identically across Travelport GDS, Travelport NDC, AirBlue, AirSial, and PIA).
- **`action_type = "continue_hold"`**: Confirms TravelsNetwork uses a **Hold-First PNR workflow** (no instant auto-ticketing button was exposed on any of the 5 captured `/traveller-details` pages; every provider renders a single `"Continue & Hold"` `.js-submit-action` button). Ticket issuance is a separate downstream step once the agent's PKR wallet is funded via IBFT or 1Link PSID.

---

## 4. Dual-Domain Session, Cookie & Cache Architecture Comparison

| Architectural Layer | `travelsnetwork.pk` ("Travel-Network-Live") | `travelnetwork.pk` ("Travel Network & Tours") |
| :--- | :--- | :--- |
| **Hosting / Edge Proxy** | Hostinger hPanel / **LiteSpeed** (`platform: hostinger`, `panel: hpanel`, `x-powered-by: PHP/8.3.38`) | **Cloudflare** (`server: cloudflare`, `cf-cache-status: DYNAMIC`, `cf-ray: *-MCT`) |
| **Session Cookie Name** | **`b2_session`** | **`travel_network_tours_session`** |
| **Session Cookie TTL & Flags** | `Max-Age=3600` (1 hour); `HttpOnly; Secure; SameSite=Lax` | `Max-Age=7200` (2 hours); `HttpOnly; SameSite=Lax` (**missing `Secure`!**) |
| **CSRF Cookie & Refresh** | `XSRF-TOKEN` (`Max-Age=3600; Secure`) + `GET /refresh-csrf` every **15 min** (`900s`) | `XSRF-TOKEN` (`Max-Age=7200`, missing `Secure`); no `/refresh-csrf` poller |
| **Auth Guard & User DB** | Custom guard `remember_B2G_*`; active B2B GDS accounts | Standard Laravel `web` guard; **completely separate user DB** (rejects `travelsnetwork.pk` login with `"These credentials do not match our records."`) |
| **Search State Caching** | 32-hex `token` stored server-side for **`600s`** (10 min), validated via `GET /search/status?token=` | None (no flight search engine on public surface) |
| **Debug / Error Hygiene** | **CRITICAL**: `APP_DEBUG=true` leaks full `2.11 MB` Laravel Ignition exception traces on HTTP 500 | Standard Laravel `Not Found` page (`8,259 B`) on `/sitemap.xml` |
