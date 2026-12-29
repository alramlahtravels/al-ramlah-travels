# 05 — Inferred Database Schema, GMS/eCRM Federation & Domain Lifecycles (`mcttravels.com`)

> **Database Architecture Verdict**: `mcttravels.com` runs a **Laravel (`PHP 8.3.38`) + MySQL (`utf8mb4`) + Spatie `laravel-permission`** relational schema authored by **Upheld Solutions** — sharing the core table lineage of [`travelnetwork.pk`](../travelnetwork/05-inferred-database-and-domain-model.md) (`users`, `airlines`, `groups`, `group_details`, `umrah_packages`, `hotels`, `hotel_pricings`, `visas`, `bookings`, `booking_details`, `booking_payments`, `bank_details`, `site_settings`, `galleries`, `packages`, `feedbacks`), while **diverging in 5 major architectural dimensions**:
> 1. **GMS Multi-Vendor Ticket Federation (`gms_preferences`, `gms_id`, `gms_group_id`, `gms_airline_id`, `gms_group_detail_id`, `gms_booking_id`)**: Pulls and resells group tickets from `3` upstream portals (`gms_id: 1` SkyPass, `gms_id: 2` Travel Network, `gms_id: 3` Al Haider) at a flat `+1,000 PKR` markup.
> 2. **eCRM Umrah Package Federation (`gms_id: 4`, `supplier: "ecrm"`, `supplier_connection`, `supplier_id` UUIDv4, `package_code: "UP-*"`, `supplier_synced_at`)**: Polls Travel Store International's Arch Tech eTravel CRM tenant every `~10` minutes, mirroring `175` groups / `2,625` packages (**99.43% UUIDv4 identical to SkyPass's Umrah API**) with `makkah_hotel_id: null` and synthetic `supplier:<sha256>` hotel descriptors.
> 3. **Umrah Package Templates (`umrah_package_templates`)**: Dedicated reusable hotel-pairing templates with bulk group expansion (`POST /admin/umrah-package-templates/bulk-packages`).
> 4. **Zero Catalyst ERP, Zero Tiered `group_price_details`, Zero Self-Service `payment_requests`**: Replaces Catalyst ERP ledger with native `agents/ledger/report` and replaces 3-slab tiered ticket pricing with single flat `groups.price` + `groups.sale_price`.
> 5. **BOLA Eager-Load Exposure (`SEC-01`)**: `GET /admin/booking/groups?type=0` (JSON) eagerly serializes `bookings[]` (`39` columns) and `passengers[]`/`booking_details[]` (`24` columns) of third-party agencies onto `61 / 220` group rows, giving exact verbatim verification of the booking tables below.

---

## 1. Reconstructed Entity-Relationship Diagram (Laravel MySQL + Spatie RBAC + GMS/eCRM)

```mermaid
erDiagram
    USERS {
        bigint id PK "Observed 1450 (Al Ramlah Travels)"
        string name
        string email UK
        timestamp email_verified_at
        string password
        string mobile_no
        string city
        string guard_name "web"
        tinyint status "10=Active, 20=Inactive, 50=Deleted"
        boolean api_access "Official /api/* Bearer access (false on #1450)"
        tinyint umrah_api_access "0 on #1450"
        boolean add_team_members "Observed in /api/show/booking"
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at "SoftDeletes (supports /admin/user/restore)"
    }

    ROLES {
        bigint id PK "3=Agent"
        string name "Super Admin, Admin, Agent"
        string guard_name "web"
    }

    PERMISSIONS {
        bigint id PK "6=create_bookings, 9=manage_bookings, 11=view_bank_detail"
        string name
        string guard_name "web"
    }

    GMS_PREFERENCES {
        bigint id PK "1=SkyPass, 2=TravelNetwork, 3=AlHaider, 4=eCRM (Travel Store Intl)"
        string provider_name "Inferred from bookings-index gms_preferences prop"
        string base_url
        string api_token_encrypted
        int markup_pkr "Flat +1000 PKR on gms_id 1..3"
        boolean is_active
    }

    AIRLINES {
        bigint id PK "1..21 (19 master rows live; 9 active on tickets, 6 on Umrah)"
        bigint gms_id FK "Nullable upstream link"
        bigint gms_airline_id "Nullable upstream airline ID"
        string airline_name "e.g. SAUDI AIR LINES, AIRSIAL, Fly Jinah"
        string short_name "2-char IATA (or 9P-G9)"
        string code "3-digit numeric airline prefix (084=PA, 673=PF)"
        string path_type "upload or logo_url"
        string logo_path "Local storage or travelnetwork.pk / skypass.pk URL!"
        tinyint status "1=Active"
        boolean doi_required "true ONLY on id=12 XY Flynas"
        timestamp deleted_at
    }

    GROUPS {
        bigint id PK "11668..13861 (tickets) & 13013..137xx (Umrah)"
        bigint gms_id FK "null=MCT Direct (20), 1=SkyPass (116), 2=TN (74), 3=AlHaider (10), 4=eCRM (175)"
        bigint gms_group_id "Upstream group ID (null on direct & eCRM)"
        bigint gms_airline_id "Upstream airline ID"
        bigint airline_id FK
        string sector "22 ticket sectors (incl PEW-DUBAI.) + 7 Umrah sectors"
        string type "KSA ONEWAY, UMRAH, UAE ONEWAY, OMAN ONEWAY, BAHRAIN ONEWAY, UMRAH_PACKAGE"
        date entry_date "Nullable on gms_id=2"
        date dept_date
        date arv_date "Nullable on one-way"
        int purchase_price "LEAKED 220/220 tix & 175/175 Umrah! (typo 25 on id=13496)"
        int price "Displayed net/resale PKR (min sharing on eCRM)"
        int sale_price "=== price on 219/220 (181k vs 179k on id=13374)"
        int commission_amount "null on 219/220 (2000 on id=13374)"
        tinyint price_on_call "0 on 220/220"
        int no_of_pax "Allocated seats (capped 1 on gms_id 2 & 3; real eCRM cap)"
        int available_no_of_pax "Live unsold seats (real seats for BOTH tickets & eCRM Umrah!)"
        int packages_no_of_pax "0 on all 175 eCRM groups (native builder pool only)"
        int packages_consumed_no_of_pax "0 on all eCRM groups"
        tinyint seats_policy "0=no child (gms_id=1), 1=floor(adults/1) child cap"
        string baggage "Header string ('1' on 15 direct SV; '20 KG' on eCRM)"
        string meal "YES, Yes, or No"
        string pnr "LEAKED 220/220 tix & 175/175 Umrah!"
        int cancel_after_hour "0 on GMS/eCRM; 1..2 on 20 direct MCT blocks"
        tinyint status "0=Not Published, 1=Published, 3=Sold"
        boolean is_hidden "Admin visibility toggle"
        string supplier "null on tickets; 'ecrm' on 175/175 Umrah"
        string supplier_connection "64-char hex SHA-256 connection hash"
        string supplier_id "UUIDv4 group_oid (99.43% === SkyPass!)"
        timestamp supplier_synced_at "Refreshed every ~10 min"
        timestamp deleted_at
    }

    GROUP_DETAILS {
        bigint id PK
        bigint group_id FK
        bigint gms_group_detail_id "Nullable upstream leg ID"
        tinyint sr "1..2 (eCRM FZ compresses 4 legs into 2 with '392/827')"
        string flight_no "PA870, PF 742, PF-742, or bare '718' on eCRM"
        date flight_date
        string origin "MULTAN (MUX), MULTAN 9MUX) typo, LYP-DXB, Lahore"
        string destination "JEDDAH (JED), DUBAI., MED, DXB-LYP"
        int seats
        string baggage "Authoritative leg baggage ('1PC X 23', '20 KG', '30 KG')"
        time dept_time
        time arv_time
        timestamp deleted_at
    }

    HOTELS {
        bigint id PK "Native admin-only catalog (0 live packages using it)"
        string city "makkah or madina"
        string name
        string distance
        decimal rate_of_exchange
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

    VISAS {
        bigint id PK "Native admin-only catalog"
        string company_name
        decimal visa_rate "SAR"
    }

    UMRAH_PACKAGE_TEMPLATES {
        bigint id PK "Reusable Makkah+Madinah hotel templates for bulk generator"
        bigint makkah_hotel_id FK
        bigint madina_hotel_id FK
        bigint visa_detail_id FK
        boolean ziarat
        string transport_type
    }

    UMRAH_PACKAGES {
        bigint id PK "2,625 live eCRM rows"
        bigint umrah_package_template_id FK "null on eCRM"
        bigint group_id FK
        bigint makkah_hotel_id FK "null on eCRM (uses JSON makkah.id='supplier:<sha256>')"
        json makkah_stays "null on eCRM; [{from,to,order}] on native"
        int makkah_nights "6..14"
        bigint madina_hotel_id FK "null on eCRM"
        json madina_stays "null on eCRM"
        int madina_nights "8..14"
        bigint visa_detail_id FK "null on eCRM"
        decimal visa_rate "null on eCRM"
        int allowed_seats "null on eCRM"
        int consumed_seats "null on eCRM"
        boolean ziarat "true on 2,625/2,625 eCRM!"
        decimal ziarat_rate "null on eCRM"
        string transport_type "sharing on 2,625/2,625"
        decimal transport_fare "null on eCRM"
        decimal rate_of_exchange "null on eCRM"
        decimal commission "null on eCRM"
        decimal profit "null on eCRM"
        json pricing_details "{sharing?,quad,triple,double}.{adult,child,infant}"
        int infant_ticket_fare "0 on eCRM (baked into pricing_details)"
        int infant_package_fare "0 on eCRM"
        string status "active"
        string supplier "'ecrm' on 2,625/2,625"
        string supplier_id "UUIDv4 package_oid (99.43% === SkyPass!)"
        string supplier_detail_id "null"
        int supplier_available_seats "1..51 (=== group.available_no_of_pax)"
        boolean supplier_bookable "true on 2,625/2,625"
        string package_code "UP-112628..UP-115747"
        string currency "PKR"
        boolean manually_disabled "false"
        boolean supplier_removed "false"
        string supplier_skip_reason "null"
        timestamp supplier_synced_at
        timestamp deleted_at
    }

    BOOKINGS {
        bigint id PK "39 columns verified from SEC-01 BOLA leak & /api/show/booking"
        string category "TICKET or UMRAH PACKAGE"
        bigint group_id FK
        bigint umrah_package_id FK "Nullable"
        bigint agency_id FK
        string agency_name
        string agent_name
        string email
        string mobile
        int adults
        int child
        int infant
        int cancel_adult
        int cancel_child
        decimal fares
        text agent_notes
        string family_head "Required on Umrah packages"
        text admin_notes
        bigint follower_admin_id FK
        bigint created_by_id FK
        string guard_name "web"
        tinyint status "0=Hold, 1=Sold/Confirmed, 2=Refunded, 3=Canceled"
        boolean enable_pax_update
        timestamp auto_close_after "Closes agent pax-edit access"
        string source "'direct' (105) or 'api' (40)"
        timestamp auto_cancel_after
        boolean auto_cancel
        timestamp sold_at
        timestamp refunded_at
        timestamp canceled_at
        bigint gms_booking_id "Upstream GMS booking ID"
        string supplier_attempt_id "eCRM reservation attempt ref"
        string supplier_reservation_no "eCRM confirmed reservation no"
        string supplier_status "Upstream status string"
        timestamp deleted_at
    }

    BOOKING_DETAILS {
        bigint id PK "24 columns verified from SEC-01 leak (aliased as passengers[])"
        bigint booking_id FK
        string type "Adult, Child, Infant"
        string title "MR, MRS, MS, CHD, INF"
        string surname
        string given_name
        string passport_no
        string passport_image_path
        string passport_image_name
        string visa_file_path
        string visa_file_name
        date dob
        date doi "Required on XY Flynas & all eCRM packages"
        date doe
        decimal fare
        decimal discount
        decimal net_fare
        string etkt_no
        bigint gms_booking_detail_id
        tinyint status "0=Hold, 1=Confirmed, 3=Canceled"
        timestamp refunded_at
        timestamp canceled_at
        timestamp deleted_at
    }

    BOOKING_PAYMENTS {
        bigint id PK
        bigint booking_id FK
        int amount
        string reason
        timestamp created_at
    }

    BANK_DETAILS {
        bigint id PK "8 Mian Channu banks (MIAN CHANNU TRAVELS INTERNATIONAL)"
        string bank_name
        string branch
        string account_title
        string account_no
    }

    SITE_SETTINGS {
        bigint id PK
        string key "umrah_setting_roe, commission, profit_loss, infant_*_fare"
        string value
    }

    GMS_PREFERENCES ||--o{ GROUPS : "federates (gms_id 1..4)"
    AIRLINES ||--o{ GROUPS : "operates"
    GROUPS ||--|{ GROUP_DETAILS : "1..2 flight legs"
    GROUPS ||--o{ UMRAH_PACKAGES : "15 eCRM variants/group"
    HOTELS ||--o{ HOTEL_PRICINGS : "seasonal SAR slabs"
    HOTELS ||--o{ UMRAH_PACKAGE_TEMPLATES : "pairs Makkah/Madinah"
    VISAS ||--o{ UMRAH_PACKAGE_TEMPLATES : "attaches visa"
    UMRAH_PACKAGE_TEMPLATES ||--o{ UMRAH_PACKAGES : "bulk-generates (native)"
    USERS }o--o{ ROLES : "Spatie model_has_roles"
    ROLES }o--o{ PERMISSIONS : "Spatie role_has_permissions"
    USERS ||--o{ BOOKINGS : "creates / follows"
    GROUPS ||--o{ BOOKINGS : "reserves seats"
    UMRAH_PACKAGES ||--o{ BOOKINGS : "optional package"
    BOOKINGS ||--|{ BOOKING_DETAILS : "passengers manifest"
    BOOKINGS ||--o{ BOOKING_PAYMENTS : "admin receipts"
```

---

## 2. Reconstructed State Machines (`stateDiagram-v2`)

### 2.1 Group Ticket Hold, Auto-Cancel (`0h` GMS vs. `1–2h` Direct) & GMS Rebook Lifecycle

```mermaid
stateDiagram-v2
    [*] --> SeatCheck : POST /check/available_seats ({group_id, umrah_package_id})
    SeatCheck --> PriceChangedAbort : Server returns {error:true, data:{price_changed:true}}
    SeatCheck --> HoldCreated : POST /admin/booking/store (or POST /api/create/booking)
    note right of HoldCreated
        status = 0 (Hold), source = "direct" | "api".
        MCT Direct blocks (20/220): cancel_after_hour = 1h (id=12321) or 2h (19 rows).
        GMS Resold blocks (200/220): cancel_after_hour = 0 (auto-cancel disabled locally;
        governed by upstream GMS provider hold timeout!).
        GMS 2 (TN) & GMS 3 (Al Haider) cap available_no_of_pax = 1 seat per group!
    end note

    HoldCreated --> ConfirmedSold : Admin settles receipt (POST /admin/booking/payment/store) & sets status=1
    HoldCreated --> Canceled : Auto-cancel timer expires OR agent/admin cancels (status=3)

    ConfirmedSold --> ConfirmedSold : Passport/Visa upload (POST /admin/booking/update/{id}) or refresh_provider pull
    ConfirmedSold --> Refunded : Admin refunds booking (status=2)
    ConfirmedSold --> Canceled : Admin cancels booking (status=3)

    Canceled --> HoldCreated : Admin GMS Rebook (POST /admin/booking/rebook/{id}) -> clones pax into new booking!
    Refunded --> [*]
```

### 2.2 eCRM Umrah Package Sync (~10m Polling) & Booking Validation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> EcrmPoll : Cron polls Travel Store Intl eCRM every ~10m (12:46, 12:56 PKT)
    EcrmPoll --> ActiveSynced : supplier_removed=false, manually_disabled=false, supplier_bookable=true
    note right of ActiveSynced
        Upserts 175 groups (gms_id=4, supplier='ecrm', supplier_id=UUIDv4)
        + 2,625 packages (UP-112628..115747, available_seats=group.available_no_of_pax).
        group.packages_no_of_pax remains 0! Sharing omitted cleanly on 350 Markazia rows.
    end note

    ActiveSynced --> BookingValidate : Agent clicks package on /admin/booking/create/{groupId}/{pkgId}
    note right of BookingValidate
        eCRM supplier forces 4 mandatory checks in bookings-create.js:
        1) agency_info.mobile required
        2) family_head selection required
        3) passenger Gender (Male/Female) required
        4) passport DOI required (doiRequired forced true!)
    end note

    BookingValidate --> EcrmHold : POST /admin/booking/store -> receives supplier_reservation_no + HOLD
    ActiveSynced --> DisabledOrRemoved : supplier_removed=true OR manually_disabled=true OR seats=0
```

---

## 3. Forensic Schema & Upheld Codebase Diff (`mcttravels.com` vs. `travelnetwork.pk`)

| Dimension | `travelnetwork.pk` (Upheld Variant A) | `mcttravels.com` (Upheld Variant B) |
| :--- | :--- | :--- |
| **Upstream Federation (`GMS` / `eCRM`)** | **None** (`100%` direct local allotments) | **Heavy multi-vendor federation**: `gms_id 1` (SkyPass), `2` (TN), `3` (Al Haider), `4` (Travel Store Intl eCRM) + `rebook` & `import_gms` |
| **Airlines Table Architecture** | `139` numbered route-buckets + `carriers` table (`1..11`) | `19` clean carrier rows (`1..21`, no `carriers` table, adds `doi_required` + `gms_airline_id`) |
| **Ticket Pricing Model** | 3-slab rolling `group_price_details` (`sr_no 1..3`) + `ticket_price` | Single flat `price` + `sale_price` + `commission_amount` (`0` slabs) |
| **Umrah Seats Pool Column** | `available_package_no_of_pax` (`17` groups have `available_no_of_pax=0`) | **`available_no_of_pax` / `pkg.available_seats`** (`available_package_seats=0` on all `175` eCRM groups!) |
| **Umrah Templates & Bulk Gen** | Absent | Full `umrah_package_templates` + `/bulk-packages` generator |
| **ERP & IBFT Payments** | Catalyst ERP (`catalyst_*_id`) + self-service `/admin/payment/request/*` | Native `/admin/agents/ledger/report` (XLSX) + admin-only `/admin/booking/payment/store` |
| **BOLA Leak (`bookings[]`)** | Clean (`0` third-party bookings serialized) | **CRITICAL `SEC-01`**: `61/220` groups leak `145` bookings / `216` passengers / `108` passports |
| **Official Public REST API** | Dormant (`404` Fern docs) | Live 10-endpoint Postman collection (`/api/*`, tickets only, `SEC-04` leaked demo creds) |
