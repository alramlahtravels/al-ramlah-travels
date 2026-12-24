# 05 — Inferred Database Schema, Catalyst ERP Bridge & Domain Lifecycles (`travelnetwork.pk`)

> **Database Architecture Verdict**: `travelnetwork.pk` runs a **monolithic Laravel PHP + MySQL (`utf8mb4_unicode_ci` case-insensitive collation)** relational database integrated synchronously with **Catalyst ERP** (via `catalyst_customer_id`, `catalyst_supplier_id`, and `catalyst_account_id` foreign identifiers) and **Spatie `laravel-permission`** (`guard_name: "web"`). Every table, column, enum, and state transition below is reconstructed directly from live authenticated JSON payloads (`233` group tickets, `69` Umrah groups / `443` packages, `139` airline buckets, `8` banks, `9` site settings, `4` booking-create detail endpoints) and static decompilation of all **`50` first-party Vue components** inside `bundles/app.js` (`3.15 MB`).
> **Sister Portal Isolation**: `travelsnetwork.pk` (*Travel-Network-Live*, Hostinger LiteSpeed `PHP/8.3.38`, `b2_session`) runs a separate application stack for 6-provider live GDS/NDC ticketing with shared B2B agent credentials but **zero shared Group Ticket or Umrah Package tables**.

---

## 1. Reconstructed Entity-Relationship Diagram (Laravel MySQL + Spatie RBAC + Catalyst ERP)

```mermaid
erDiagram
    USERS {
        bigint id PK "Observed 6054 (6k+ B2B accounts)"
        string name
        string email UK
        timestamp email_verified_at
        string password
        string mobile_no
        string city
        string image "Nullable avatar path"
        tinyint status "10=Active/Approved, 40=Suspended"
        boolean skip_follow_up "Default false"
        boolean api_access "Partner Tickets API flag (default false)"
        boolean umrah_api_access "Partner Umrah API flag (default false)"
        string callback_url "Nullable partner webhook URL"
        string catalyst_customer_id FK "Catalyst ERP customer ledger ID"
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at "SoftDeletes"
    }

    ROLES {
        bigint id PK "3=Agent (guard web)"
        string name "Super Admin, Admin, Agent, etc."
        string guard_name "web"
    }

    PERMISSIONS {
        bigint id PK "Observed up to 46+"
        string name "manage_bookings, create_bookings, view_bank_detail, etc."
        string guard_name "web"
    }

    CARRIERS {
        bigint id PK "1=PK, 2=PA, 3=PF, 4=SV, 5=9P, 6=G9, 7=FZ, 8=XY, 9=F3, 10=OV, 11=RX"
        string name "PIA, SAUDI AIRLINE, FLYDUBAI, FLYNAS, etc."
        string short_code "2-char IATA"
        string logo
        boolean is_active
    }

    AIRLINES {
        bigint id PK "139 route-bucket rows (1..147)"
        bigint carrier_id FK "Nullable on 66 legacy/RX rows"
        string airline_name "Numbered corridor bucket e.g. 47. SAUDI AIRLINE UMRAH LHE"
        string short_name "IATA code (or composite 9P-G9)"
        string airline_code "Nullable legacy IATA copy"
        string catalyst_supplier_id "Nullable or 0"
        string path_type "upload"
        string logo_path "airlines/<ts>.png|webp"
        tinyint status "1=Active"
        timestamp deleted_at
    }

    GROUPS {
        bigint id PK "=== SAER portal_6a64 tour_id (10918..12872)"
        bigint airline_id FK
        string catalyst_supplier_id "18-digit ERP supplier ID 230000000000000xxx"
        date entry_date
        date dept_date
        date arv_date "Nullable on one-way"
        string sector "Free-text corridor (22 CI / 23 exact strings)"
        string type "UMRAH, KSA, ksa, UAE, OMAN, UK, UMRAH PACKAGE"
        int price "Active gross slab PKR (or ticket_price in UMRAH_PACKAGE)"
        int ticket_price "Bundled Umrah airfare component PKR (0 if ticket-only)"
        int purchase_price "Nullable wholesale cost PKR (LEAKED on 74/233!)"
        int no_of_pax "Standalone ticket seat allocation"
        int available_no_of_pax "Remaining standalone ticket seats"
        int package_no_of_pax "Umrah package seat allocation"
        int available_package_no_of_pax "Remaining Umrah package seats"
        int total_pax "no_of_pax + package_no_of_pax"
        string baggage "Always null on header; stored per leg"
        string meal "Yes or No"
        string pnr "LEAKED on 233/233 & 69/69!"
        int cancel_after_hour "Observed 0 across 233/233"
        tinyint status "0=Not Published, 1=Published, 3=Sold"
        bigint group_price_detail_id FK "Active slab ID (=== SAER group_price_detail_id)"
        timestamp deleted_at
    }

    GROUP_DETAILS {
        bigint id PK "Observed 164891..184594"
        bigint group_id FK
        tinyint sr "1..4 leg sequence (4 for FZ DXB-MED RT)"
        string flight_no "e.g. SV 739, FZ 392"
        date flight_date
        date arrival_date "Always null in live snapshot"
        string origin "City name (LAHORE, DUBAI, etc.)"
        string destination "City name (JEDDAH, MADINAH, dubai)"
        int seats
        string baggage "20+7, 23+23+7, 30+7, 40+7, etc."
        time dept_time
        time arv_time
        timestamp deleted_at
    }

    GROUP_PRICE_DETAILS {
        bigint id PK "22323..28067 (3 slabs per group)"
        bigint group_id FK
        tinyint sr_no "1, 2, or 3"
        int price "Tiered slab gross PKR (0 if unused)"
        int no_of_pax "Seats allocated to slab"
        int sold_pax "Seats sold in slab (auto-rolls when sold==no_of_pax)"
        string status "gray_box"
    }

    HOTELS {
        bigint id PK "Observed 36..66 (8 Makkah + 7 Madinah live)"
        string city "makkah or madina"
        string name "Includes distance & OR SIMILER suffix"
        string tag "Optional tier tag"
        string distance "200 METER..1200 METER or SHUTTLE"
        decimal rate_of_exchange "Optional hotel ROE default"
    }

    HOTEL_PRICINGS {
        bigint id PK
        bigint hotel_id FK
        date start_date
        date end_date
        decimal sharing_rate "SAR/night"
        decimal quad_rate "SAR/night"
        decimal triple_rate "SAR/night"
        decimal double_rate "SAR/night"
    }

    VISA_DETAILS {
        bigint id PK "Observed 2 (441 pkgs) and 8 (2 pkgs)"
        string company_name
        decimal visa_rate "Observed 550 SAR (443/443)"
    }

    UMRAH_PACKAGES {
        bigint id PK "Observed 1646..2159 (443 live variants)"
        bigint group_id FK
        bigint makkah_hotel_id FK
        string makkah_nights "6..13 stored as string"
        json makkah_stays "Array of {from, to} intervals"
        bigint madina_hotel_id FK
        string madina_nights "7..10 stored as string"
        json madina_stays "Array of {from, to} intervals"
        bigint visa_detail_id FK
        int visa_rate "550 SAR"
        boolean ziarat "false on 443/443"
        int ziarat_rate "0 on 443/443"
        string transport_type "sharing on 443/443"
        int transport_fare "0 on 443/443"
        int rate_of_exchange "76 on 443/443"
        int commission "30000 PKR on 443/443 (GROSS included!)"
        int profit "0 on 442/443, 2000 on 1 row"
        int allowed_seats "0 (inherits group package quota)"
        int consumed_seats "0..9 tracked per variant"
        json pricing_details "{sharing,quad,triple,double}.{adult,child,infant}"
        decimal child_without_bed_rate "200000..230000 (2050000 typo on 10919!)"
        int infant_ticket_fare "30000, 35000, or 45000"
        int infant_package_fare "40000 or 45000"
        date accommodation_start_date "Can precede dept_date on red-eye!"
        date accommodation_end_date
        string status "active"
        timestamp deleted_at
    }

    BOOKINGS {
        bigint id PK
        bigint group_id FK
        bigint umrah_package_id FK "Nullable (null=TICKET, int=UMRAH PACKAGE)"
        bigint group_price_detail_id FK
        bigint created_by_id FK "Agent users.id"
        bigint follower_admin_id FK "Assigned ops staff users.id"
        string agency_name
        string email
        string mobile
        int adults
        int child
        int infant
        int fares
        text agent_notes
        tinyint status "0=Hold, 10=Partial Sold, 1=Confirmed/Sold, 2=Refunded, 3=Canceled"
        boolean enable_pax_update "Admin unlock for post-sale pax edit"
        timestamp auto_cancel_after "Computed from AUTO_CANCEL_POLICIES"
        timestamp created_at
    }

    BOOKING_DETAILS {
        bigint id PK
        bigint booking_id FK
        string type "Adult, Child, Infant"
        string title "MR, MRS, MS, CHD, INF"
        string surname
        string given_name
        string passport_no
        date dob
        date doe "Passport expiry"
        int fare
        int discount
        int child_discount
        tinyint status "0=Hold, 1=Confirmed, 3=Canceled"
        string passport_file "/storage/ upload path"
        string visa_file "/storage/ upload path"
        string hotel_voucher_file "/storage/ upload path"
    }

    BOOKING_PAYMENTS {
        bigint id PK
        bigint booking_id FK
        bigint payment_request_id FK "Nullable link to approved IBFT"
        bigint created_by_id FK
        int amount "PKR"
        timestamp created_at
    }

    BANK_DETAILS {
        bigint id PK "1..8 (6 active status=10, 2 dummy XYZ status=20)"
        int bank_id "0, 1, 3, 4, 6, 9, 19"
        string bank_name "HBL, BAFL, MZB, FBL, UBL, ABPL"
        string catalyst_account_id "Catalyst ERP bank GL ID"
        string title "TRAVEL NETWORK & TOURS or CASH IN HAND"
        string account_no "Redacted"
        string iban "Redacted"
        string address "Regency Road Civil Lines on row 8"
        string image "images/banks/*.png"
        tinyint status "10=Active, 20=Inactive/Dummy"
    }

    PAYMENT_REQUESTS {
        bigint id PK
        bigint user_id FK "Submitting agent"
        bigint bank_id FK
        string bank_name
        string account_number
        string account_title
        string from_account_name
        string receipt_number
        string receipt_url "Uploaded IBFT slip (<2 MB)"
        date payment_date
        int amount "Integer PKR"
        text remarks
        text admin_remarks
        tinyint status "0=Pending, 1=Approved, 2=Declined"
        timestamp created_at
    }

    AUTO_CANCEL_POLICIES {
        bigint id PK
        int from_time "Hours before departure lower bound (0, 49, 121)"
        int to_time "Hours upper bound (48, 120, 0=unbounded)"
        int auto_cancel_time "Hold expiry minutes (45, 180, 360)"
    }

    SITE_SETTINGS {
        bigint id PK
        string key "direct_mobile_*, inquiry_phone_*, umrah_setting_roe/commission/profit_loss"
        string value
        timestamp deleted_at
    }

    GALLERIES {
        bigint id PK
        string image_path "storage/gallery/<ts>.jpeg|png"
        string caption
        boolean popup_featured
        int popup_position
    }

    ACTIVITY_LOGS {
        bigint id PK
        string module "groups, group_details, rates, umrah_packages, bookings, booking_details, discounts, booking_payments"
        bigint subject_id
        bigint causer_id FK "Nullable (system)"
        json properties
        timestamp created_at
    }

    USERS ||--o{ BOOKINGS : "creates"
    USERS }o--o{ ROLES : "Spatie model_has_roles"
    ROLES }o--o{ PERMISSIONS : "Spatie role_has_permissions"
    CARRIERS ||--o{ AIRLINES : "categorizes"
    AIRLINES ||--o{ GROUPS : "hosts corridor"
    GROUPS ||--|{ GROUP_DETAILS : "1, 2, or 4 flight legs"
    GROUPS ||--|{ GROUP_PRICE_DETAILS : "up to 3 tiered slabs"
    GROUPS ||--o{ UMRAH_PACKAGES : "4..8 hotel variants"
    HOTELS ||--o{ HOTEL_PRICINGS : "seasonal SAR slabs"
    HOTELS ||--o{ UMRAH_PACKAGES : "makkah_hotel_id / madina_hotel_id"
    VISA_DETAILS ||--o{ UMRAH_PACKAGES : "visa_detail_id"
    GROUPS ||--o{ BOOKINGS : "reserved via"
    UMRAH_PACKAGES ||--o{ BOOKINGS : "optional package"
    BOOKINGS ||--|{ BOOKING_DETAILS : "passenger manifest"
    BOOKINGS ||--o{ BOOKING_PAYMENTS : "settled by"
    BANK_DETAILS ||--o{ PAYMENT_REQUESTS : "deposited into"
    USERS ||--o{ PAYMENT_REQUESTS : "submits IBFT"
    PAYMENT_REQUESTS ||--o{ BOOKING_PAYMENTS : "allocates funds"
```

---

## 2. Reconstructed State Machines (`stateDiagram-v2`)

### 2.1 Seat Hold, Auto-Cancel Slabs (`45m / 180m / 360m`) & Booking Lifecycle

```mermaid
stateDiagram-v2
    [*] --> SeatCheck : Agent enters Adults + Child (+ Infant=0 seats)
    SeatCheck --> HoldBooked : POST /check/available_seats OK -> POST /admin/booking/store
    note right of HoldBooked
        status = 0 (Hold). auto_cancel_after set by departure horizon:
        0..48h -> 45 min | 49..120h -> 180 min | 121h+ -> 360 min.
        Tiered slab sold_pax increments; rolls slab when sold_pax == no_of_pax.
    end note

    HoldBooked --> Canceled : Countdown timer expires (auto-cancel cron) OR admin/agent cancel (status=3)
    HoldBooked --> PartialSold : Partial IBFT approved / admin sets status=10 (partial_hold_bookings)
    HoldBooked --> ConfirmedSold : Full payment settled / admin sets status=1 (confirm_bookings)
    PartialSold --> ConfirmedSold : Balance settled (status=1)
    PartialSold --> Canceled : Unsettled / admin cancel (status=3)

    ConfirmedSold --> ConfirmedSold : Media upload (passport/visa/hotel_voucher) or enable_pax_update edit
    ConfirmedSold --> Refunded : Admin refunds ticket (status=2, refund_bookings)
    ConfirmedSold --> Canceled : Admin cancels (status=3, cancel_bookings)

    Canceled --> HoldBooked : Super-Admin reinstate ONLY if today <= group.dept_date
    Refunded --> [*]
```

### 2.2 IBFT Payment Request & Booking Allocation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending : Agent POST /admin/payment/request/create (multipart slip <2MB, status=0)
    Pending --> Pending : Agent/Admin edits via POST /admin/payment/request/update/{id}
    Pending --> Approved : Admin POST /admin/payment/request/status/{id} (status=1)
    Pending --> Declined : Admin POST /admin/payment/request/status/{id} (status=2 + admin_remarks)

    Approved --> Allocated : Admin POST /admin/payment/request/{id}/booking ({allocations})
    note right of Allocated
        Creates booking_payments rows linked to bookings;
        synced to Catalyst ERP customer ledger.
    end note

    Approved --> ReversedPendingOrDeclined : Admin changes status away from 1 -> reverses linked booking_payments!
    Declined --> Pending : Agent re-applies via edit form (again_apply=true)
    Pending --> Deleted : POST /admin/payment/request/delete/{id}
```

### 2.3 Umrah Package Booking & Dual Quota Pool Isolation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> GroupCreated : Admin creates group (total_pax = no_of_pax + package_no_of_pax)
    GroupCreated --> TicketPool : no_of_pax > 0 -> Listed in GET /admin/booking/groups?type=0
    GroupCreated --> PackagePool : package_no_of_pax > 0 -> Listed in ?type=UMRAH_PACKAGE
    note right of PackagePool
        17/69 live Umrah groups have no_of_pax=0 (Package-Exclusive!).
        52/69 are shared across BOTH pools with independent ticket_price vs slab price.
    end note

    PackagePool --> VariantSelected : Agent selects room_type (sharing|quad|triple|double) on pkgId
    VariantSelected --> SeatRecheck : POST /check/available_seats {group_id, umrah_package_id}
    SeatRecheck --> UmrahHold : POST /admin/booking/store -> status=0 (Hold), decrements available_package_no_of_pax
    UmrahHold --> UmrahConfirmed : Payment settled -> /admin/umrah_bookings + voucher/visa upload
    UmrahHold --> UmrahCanceled : Auto-cancel (45/180/360m) -> restores available_package_no_of_pax
```

---

## 3. Forensic Schema Discoveries & Hidden Columns

1. **Private Partner API Architecture Built Directly Into `users`**:
   - The serialized `:user` prop and `users-create`/`users-edit` Vue models expose **`api_access`**, **`umrah_api_access`**, and **`callback_url`** (`false`, `false`, `null` on the audit account). Travel Network operates a gated B2B partner API + webhook callback infrastructure — explaining why SAER (`portal_6a64a79de34569f29b78f454`) mirrors Travel Network's exact `groups.id` (`tour_id`), `group_price_detail_id`, and even verbatim typo strings (`"PESHAWAR-DUBAI."`, `"ksa"`)!
2. **Dual Seat Quotas & Dual Pricing Columns on `groups`**:
   - Every `groups` row maintains **two completely separate seat pools** (`no_of_pax` / `available_no_of_pax` for standalone tickets vs `package_no_of_pax` / `available_package_no_of_pax` for Complete Umrah Packages, summing to `total_pax`) AND **two separate airfare columns** (`price` driven by active `group_price_details` slab vs `ticket_price` used as the internal bundled airfare component inside `umrah_packages`).
3. **3-Slab Auto-Rolling Tiered Pricing (`group_price_details`)**:
   - Every group ticket initializes up to `3` sequential `group_price_details` rows (`sr_no: 1, 2, 3`, `status: "gray_box"`). Only the active slab's `id` (`group_price_detail_id`) and `price` are projected onto `GET /admin/booking/groups?type=0`; full slab ladders appear only on `GET /admin/booking/create/{groupId}`. When `sold_pax == no_of_pax` on Slab 1, the active pointer rolls to Slab 2 (e.g., `group 12443`: `8` seats at `65,000` [`6` sold, `2` left] → rolls to `2` seats at `68,000`!).
4. **Hardcoded Super-Admin Email Bypass in Frontend (`app.js`)**:
   - Both `groups-tier` (`mod 2585`) and `bookings-show` (`mod 1260`) check `["[REDACTED_SUPERADMIN_GMAIL]", "admin@travelnetwork.pk"].includes(this.auth_user_email)` alongside Spatie RBAC (`can.is_super_admin`).
5. **Derived Non-Persisted Computed Fields on `umrah_packages`**:
   - Live API responses compute `accommodation_segments[]` (chronological stay chain: `makkah -> madina -> makkah` on `396` rows, `madina -> makkah -> madina` on `47` FlyDubai rows) and `intercity_transfers[]` (`2` transfers on `443/443` rows) dynamically from `makkah_stays` + `madina_stays`, while legacy text columns `makkah_hotel` and `madina_hotel` are `null` on `443/443` rows (superseded by relational `makkah_hotel_id` / `madina_hotel_id`).
6. **Catalyst ERP Foreign Keys Across 3 Tables**:
   - `users.catalyst_customer_id` (B2B agent receivable ledger), `groups.catalyst_supplier_id` (18-digit consolidator payable code `230000000000000xxx`, non-null on `233/233` tickets and `69/69` Umrah groups), and `bank_details.catalyst_account_id` (corporate bank GL code, e.g., `CASH IN HAND` ledger mapping).
