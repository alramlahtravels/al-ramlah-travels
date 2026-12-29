# 05 — Inferred Database Schema, Passport API Layer & Domain Lifecycles (`alhaidertravel.pk`)

> **Database Architecture Verdict**: `alhaidertravel.pk` runs a **monolithic Laravel PHP (`PHP/8.2.27`) + MySQL (`utf8mb4`)** relational database backed by **Spatie `laravel-permission`** (`guard_name: "web"`) and **Laravel Passport** (`oauth_access_tokens` for 1-year Bearer API tokens, hard-capped at `10` active tokens per account). Every table, column, enum, accessor, and state transition below is reconstructed directly from live authenticated payloads (`22` group ticket blocks across `5` airlines, `166` leaked booking structures [aggregate schema only — zero PII], `<bookings-create>` embedded `:group` / `:auth` props, `8` bank rows, A4 ledger HTML), the official 12-endpoint Postman API collection (`27-postman-api-docs.json`), and static decompilation of all **`32` Vue 2 SFCs** inside `/js/app.js` (`2,010,522 B`).
> **Lineage vs Sibling Upheld Solutions Portal (`travelnetwork.pk`)**: Both portals share Upheld Solutions' core Laravel + Vue 2 group-ticketing engine, but `alhaidertravel.pk` is a **pure Group Airline Tickets consolidator** with **zero Catalyst ERP coupling**, **zero `carriers` abstraction**, **zero `group_price_details` 3-slab tiers**, and **zero structured Umrah package/hotel/visa tables** — instead adding **(a)** a live **Laravel Passport `/api/*` REST distribution layer** (`55.4%` of bookings arrive via `source: "api"`), **(b)** **5 per-airline passenger validation switches** (`require_passport_number`, `require_passport_issue_date`, `require_passport_expiry_date`, `require_birth_date`, `require_nationality`) + `passenger_name_sequence`, and **(c)** **merged multi-user agency ledgers** keyed on shared `(account_title, account_number)` (`##-##-###`).

---

## 1. Reconstructed Entity-Relationship Diagram (Laravel MySQL + Spatie RBAC + Passport)

```mermaid
erDiagram
    USERS {
        bigint id PK "Observed 3668 (3.6k+ B2B accounts)"
        string name "Agency or admin name"
        string email UK
        timestamp email_verified_at
        string password
        string remember_token "5-year remember_web_* cookie hash"
        string image "Nullable avatar path"
        string mobile_no "03######### mask"
        string city
        string guard_name "web"
        tinyint status "10=Active, 20=Inactive, 40=Declined"
        bigint main_account_id FK "Nullable parent agency link"
        string account_title "Nullable merged ledger group title"
        string account_number "Nullable ##-##-### merged ledger code"
        boolean api_access "Gate for /api/* (default false; #3668=false)"
        boolean skip_follow_up "Default false"
        boolean add_team_members "Observed in /api/show/booking created_by"
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at "SoftDeletes (filter status=50)"
    }

    OAUTH_ACCESS_TOKENS {
        string id PK "Passport token ID (shown in Token History)"
        bigint user_id FK "Max 10 active tokens (PKR 20k -> 50)"
        string name "Token label"
        boolean revoked "0=Active, 1=Revoked"
        timestamp created_at
        timestamp expires_at "1 year from POST /api/login"
    }

    ROLES {
        bigint id PK "4=Agent (guard web)"
        string name "Super Admin, Admin, Agent, etc."
        string guard_name "web"
    }

    PERMISSIONS {
        bigint id PK "6=create_bookings, 9=manage_bookings, 11=view_bank_detail"
        string name "Spatie permission slug"
        string guard_name "web"
    }

    AIRLINES {
        bigint id PK "Observed active IDs: 5, 6, 8, 10, 11"
        string airline_name "AIR SIAL, FLY JINNAH, SALAM AIR, FLYNAS, flyadeal"
        string short_name "2-char IATA: PF, 9P, OV, XY, F3"
        string passenger_name_sequence "last_name or given_name (all 5 live=given_name)"
        boolean require_passport_number "true on PF/9P/F3/XY; false on OV"
        boolean require_passport_issue_date "true ONLY on XY Flynas"
        boolean require_passport_expiry_date "true on PF/9P/F3/XY; false on OV"
        boolean require_birth_date "true on 5/5 live carriers"
        boolean require_nationality "true on 5/5 live carriers"
        string path_type "upload or external url"
        string logo_path "airlines/<ts>.png|jpeg"
        tinyint status "0=Inactive, 1=Active"
        timestamp deleted_at "SoftDeletes"
    }

    GROUPS {
        bigint id PK "3498..3890 (=== TFC al-haider & SAER portal_6a5f tour_id)"
        bigint airline_id FK
        string sector "Compact IATA corridor e.g. ISB-RUH, ISB-MCT-JED"
        string type "KSA ONEWAY, UAE, UMRAH, MUSCAT"
        date entry_date "Block purchase/creation date"
        date dept_date "Scheduled departure date (effective_dept_date accessor)"
        time dept_time "Scheduled dept time (may lag details[0].dept_time!)"
        date arv_date "TRAP: populated=dept_date on 12/22 ONE-WAY XY+OV blocks!"
        int price "Active net/list fare PKR (84,000..112,000)"
        tinyint price_on_call "0=Fixed PKR, 1=Display On Call"
        int purchase_price "Admin wholesale cost (null in agent JSON)"
        int no_of_pax "Current Seats for Sale tranche (3..17, sum 139)"
        int available_no_of_pax "Live unsold seats out of no_of_pax (1..5, sum 62)"
        string baggage "Always null on header; stored per leg in group_details"
        string meal "Yes or No"
        string pnr "6-char airline PNR (LEAKED on 22/22 blocks!)"
        int cancel_after_hour "0=use global auto_cancel_policies slab"
        tinyint status "0=Not Published, 1=Published, 2=Partial Sold, 3=Sold, 4=UnSold, 5=Closed"
        timestamp deleted_at "SoftDeletes"
    }

    GROUP_DETAILS {
        bigint id PK "Observed 77270..77675"
        bigint group_id FK
        tinyint sr "Leg sequence: 1 (direct) or 1..2 (OV via MCT)"
        string flight_no "e.g. PF-768, OV-564, F3-658"
        date flight_date
        string origin "City name (Islamabad, Lahore, Peshawar, Muscat)"
        string destination "City name (Riyadh, Dammam, Jeddah, Dubai, Muscat)"
        int seats "Original total airline PNR block T (10, 11, 15, 20)"
        string baggage "20+7, 20+10, 25+7, 20+5"
        time dept_time "Actual/updated flight leg departure time"
        time arv_time "Actual/updated flight leg arrival time"
        timestamp deleted_at "SoftDeletes"
    }

    BOOKINGS {
        bigint id PK "Formatted zero-padded 6-digit INV#"
        bigint group_id FK
        bigint agency_id FK "Nullable agency reference"
        bigint created_by_id FK "Booking agent users.id"
        bigint follower_admin_id FK "Assigned ops staff users.id"
        string agency_name
        string agent_name
        string email
        string mobile
        int adults
        int child
        int infant
        int cancel_adult "Retained count after cancellation"
        int cancel_child "Retained count after cancellation"
        decimal fares "Per-seat fare snapshot at booking"
        string source "direct (44.6%) or api (55.4%)"
        text agent_notes
        text admin_notes
        string guard_name "web or api"
        tinyint status "0=Hold, 10=Partial Sold, 1=Sold/Confirmed, 2=Refunded, 3=Canceled"
        timestamp auto_cancel_after "Hold expiry deadline (PKT)"
        timestamp sold_at
        timestamp refunded_at
        timestamp canceled_at
        timestamp deleted_at
    }

    BOOKING_DETAILS {
        bigint id PK
        bigint booking_id FK
        string type "Adult, Child, Infant"
        string title "MR, MRS, MS, CHD, INF (plus API Mr)"
        string surname
        string given_name
        string passport_no "Nullable if airline.require_passport_number=false"
        date doi "Passport issue date (required on XY Flynas)"
        date dob "Birth date"
        date doe "Passport expiry date"
        string nationality "Default Pakistani (196 options)"
        decimal fare "Gross list fare PKR"
        decimal discount "Manual/partner discount PKR (0, 1500, 2000, 2500, 84000)"
        string ticket_no "Nullable e-ticket number"
        tinyint status "0=Hold, 1=Confirmed, 2=Refunded, 3=Canceled"
        timestamp refunded_at
        timestamp canceled_at
        timestamp deleted_at
    }

    BOOKING_PAYMENTS {
        bigint id PK "Formatted 6-digit Pay#"
        bigint booking_id FK
        bigint created_by_id FK "Admin creator users.id"
        decimal amount "PKR receipt applied to booking"
        timestamp created_at
    }

    BANK_DETAILS {
        bigint id PK "8 Faisalabad accounts (7 Al-Haider + 1 Tabaruk Manpower)"
        string bank_name "UBL, MZB, HBL, BAFL, ABL"
        string title "AL HAIDER INTERNATIONAL TRAVEL or TABARUK MANPOWER"
        string account_no "Redacted"
        string address "Faisalabad branch address"
        string image "images/banks/*.png"
    }

    PAYMENT_REQUESTS {
        bigint id PK
        bigint user_id FK "Submitting agent users.id"
        bigint bank_id FK
        string bank_name
        string account_number
        string account_title
        string receipt_number
        string from_account_name
        date payment_date
        int amount "Integer PKR"
        string receipt "Receipt proof image (<2 MB)"
        string thumbnail "Thumbnail preview path"
        text remarks "Agent remarks"
        text admin_remarks "Decline/review remarks"
        boolean is_applicable "Resubmit flag when declined"
        tinyint status "0=Pending, 1=Approved, 2=Declined"
        timestamp created_at
    }

    AUTO_CANCEL_POLICIES {
        bigint id PK
        int from_time "Hours before departure (0, 49, 121)"
        int to_time "Hours before departure (48, 120, 0=unbounded)"
        int auto_cancel_time "Hold expiry in minutes (45, 180, 360)"
    }

    BOOKING_LOGS {
        bigint id PK
        bigint booking_id FK
        bigint by_user_id FK
        json old_values
        json new_values
        timestamp created_at
    }

    PACKAGES {
        bigint id PK "Empty B2C marketing card table (0 live rows)"
        string name "e.g. AUSTRALIA"
        string duration "Free text e.g. 3 DAYS"
        date travel_date
        int price
        text details
        string image "370x300 <2 MB"
        tinyint status "0=Unpublished, 1=Published"
    }

    GALLERIES {
        bigint id PK "Empty public photo table (0 live rows)"
        string image
    }

    FEEDBACKS {
        bigint id PK
        bigint user_id FK
        string title
        text message
        timestamp created_at
    }

    USERS ||--o{ OAUTH_ACCESS_TOKENS : "mints (max 10 active)"
    USERS }o--o{ ROLES : "model_has_roles"
    ROLES }o--o{ PERMISSIONS : "role_has_permissions"
    USERS }o--o{ PERMISSIONS : "model_has_permissions"
    USERS ||--o{ BOOKINGS : "creates (created_by_id)"
    USERS ||--o{ BOOKINGS : "follows (follower_admin_id)"
    USERS ||--o{ PAYMENT_REQUESTS : "submits"
    USERS ||--o{ BOOKING_PAYMENTS : "records"
    USERS ||--o{ FEEDBACKS : "submits"
    AIRLINES ||--o{ GROUPS : "operates"
    GROUPS ||--|{ GROUP_DETAILS : "has 1..2 legs"
    GROUPS ||--o{ BOOKINGS : "allocates seats"
    BOOKINGS ||--|{ BOOKING_DETAILS : "contains passengers"
    BOOKINGS ||--o{ BOOKING_PAYMENTS : "receives receipts"
    BOOKINGS ||--o{ BOOKING_LOGS : "audits changes"
    BANK_DETAILS ||--o{ PAYMENT_REQUESTS : "receives IBFT"
```

---

## 2. Structural Comparison vs Sibling Upheld Solutions Portal (`travelnetwork.pk`)

| Subsystem | `alhaidertravel.pk` (Audited Here) | `travelnetwork.pk` (Sibling Upheld Portal) | Architectural Implication for Al Ramlah |
| :--- | :--- | :--- | :--- |
| **Inventory Verticals** | **Group Airline Tickets ONLY** (`22` live blocks; `0` Umrah, `0` Hotels, `0` Visas, `0` GDS) | Group Tickets (`233`) + Complete Umrah Packages (`443` across `69` groups) + sister `travelsnetwork.pk` GDS | `alhaider_mcp` syncs strictly to `group_tickets` (`defaultAutoPublishPackages: false`, `defaultAutoPublishTickets: true`). |
| **Airline Hierarchy** | Clean 1-level `airlines` table (`1` row per carrier: `PF`, `9P`, `F3`, `XY`, `OV`) with **5 passenger requirement flags** | 2-level `carriers` (`11`) + `airlines` (`139` numbered corridor buckets, `66` with `carrier_id: null`) | Al-Haider's airline table is dramatically cleaner (`airline.short_name` maps 1:1 to IATA carrier code). |
| **Pricing Structure** | Single flat `group.price` per block (manually bumped by admin as seats sell) + per-pax manual/partner `discount` | 3-slab `group_price_details` table (`sr_no 1..3`) with automatic `group_price_detail_id` rollover | No hidden slab rollover on Al-Haider; `group.price` is always the current fare, though admin raises it dynamically (`98k -> 109k`). |
| **Official Partner API** | **LIVE & DOCUMENTED**: 12-endpoint Laravel Passport `/api/*` (`55.4%` of live bookings via `source: "api"`) | Dormant (`api_access: false`, Fern docs `404`) | Prefer `/api/available/groups` once `api_access = true` is granted — completely eliminates the web BOLA leak! |
| **ERP / Ledger Layer** | Native Laravel ledger (`/admin/party/ledger/report`) with `(account_title, account_number)` multi-user merge | Tightly coupled external **Catalyst ERP** (`catalyst_customer_id`, `catalyst_supplier_id`, `catalyst_account_id`) | Zero external ERP latency or failure modes on Al-Haider. |
| **Critical Data Leak** | **OWASP API3/BOLA**: `GET /admin/booking/groups` leaks `166` third-party `bookings[]` (`96.5%` of payload) + `22/22` PNRs; `purchase_price` is `null` | Leaks `233/233` PNRs + `74/233` `purchase_price` (no third-party `bookings[]` leak) | Web session fallback MUST strip `bookings[]` and `pnr` in memory before any logging, caching, or persistence! |

---

## 3. Core Domain State Machines

### 3.1 Booking Lifecycle (`bookings.status` & `booking_details.status`)

Reconstructed verbatim from `bookings-show` (`mod 7525`), `agent-booking-show` (`mod 831`), `bookings-create` (`mod 3022`), and Postman `/api/*`:

```mermaid
stateDiagram-v2
    [*] --> Hold_0 : POST /admin/booking/store OR /api/create/booking\n(Computes auto_cancel_after from SLA slab;\ndecrements available_no_of_pax by adults+child)

    Hold_0 --> PartiallySold_10 : Admin updateBooking(status=10, amount?)\n(can_partial_sold_bookings / super_admin)
    Hold_0 --> Sold_1 : Admin updateBooking(status=1, amount?) OR PATCH /api/confirm/booking/{id}\n(Sets sold_at; LOCKS agent passenger edits!)
    Hold_0 --> Canceled_3 : Auto-cancel cron (now > auto_cancel_after)\nOR Agent PATCH /admin/booking/cancel/{id}\nOR PATCH /api/cancel/booking/{id}\n(Sets canceled_at; restores available_no_of_pax)

    PartiallySold_10 --> Sold_1 : Admin settles remaining passengers\n(Sets sold_at)
    PartiallySold_10 --> Canceled_3 : Admin cancels remaining hold

    Sold_1 --> Refunded_2 : Admin refund (can_refund / super_admin)\n(Sets refunded_at; terminal state)
    Sold_1 --> Canceled_3 : Admin cancel (can_cancel / super_admin)

    Canceled_3 --> Hold_0 : Super Admin reinstate ONLY IF today <= dept_date
    Canceled_3 --> PartiallySold_10 : Super Admin reinstate ONLY IF today <= dept_date
    Canceled_3 --> Sold_1 : Super Admin reinstate ONLY IF today <= dept_date
    Refunded_2 --> [*]
```

- **Passenger Edit Lock Rule**:
  - **Agent (`agent-booking-show` `mod 831`)**: `editable(detail.status)` returns `true` **ONLY** when `detail.status === 0` (Hold) **AND** `dept_date >= today (YYYYMMDD)`. Once confirmed (`status === 1`), passenger names, passport numbers, DOB, DOE, DOI, and nationality are permanently locked for the agent!
  - **Admin (`bookings-show` `mod 7525`)**: `editable(detail.status)` returns `true` when `detail.status IN (0, 1, 10)` **AND** `dept_date >= today`.
- **Single-Passenger Partial Cancel/Refund**: Both agent (on Hold) and admin (on Hold/Confirmed) can cancel (`status: 3`) or refund (`status: 2`) an individual `booking_detail` ONLY when `booking_details.length > 1`.

### 3.2 Group Inventory, Payment Request & User Lifecycles

- **Group Block Statuses (`groups.status`, `groups-index` `mod 5644`)**:
  - `0` = `Not Published` (draft, hidden from agents)
  - `1` = `Published` (live on `/admin/booking/groups` and `/api/available/groups` while `available_no_of_pax > 0`)
  - `2` = `Partially Sold` (highlighted amber `#ffab0038`)
  - `3` = `Sold` (auto-displayed red `#e3342f45` whenever `available_no_of_pax === 0`)
  - `4` = `UnSold` (filter status for expired unsold blocks)
  - `5` = `All Closed` (archived / past departure)
- **Payment Request Statuses (`payment_requests.status`, `payment-index` `mod 7914` & `payment-edit` `mod 6323`)**:
  - `0` (`Pending` / `Not Approved`) → Editable & deletable; admin moves to `1` (`Approved`, terminal for agent) or `2` (`Declined`, requires `admin_remarks` — agent can edit and check `again_apply` to resubmit when `is_applicable === true`).
- **User Account Statuses (`users.status`, `users-index` `mod 9550`)**:
  - Self-registered accounts enter `account_requests` → Admin `POST /admin/user/update_account/{id}` sets `10` (`Active`) or `40` (`Declined`); Admin user editor toggles `10` (`Active`) vs `20` (`Inactive`); `POST /admin/user/delete/{id}` sets `deleted_at` (`status` filter `50` = Deleted), reversible via `POST /admin/user/restore/{id}`.

---

## 4. Seat Accounting, BOLA Eager-Loading Root Cause & Domain Invariants

### 4.1 Three Distinct Seat Counters on Every Group Block (`22 / 22` Mismatch Explained)
Inspection of `groups-index` (`mod 5644`) resolves why `details[0].seats` NEVER equals `group.no_of_pax` on any of the `22` live blocks:
- **`group_details[0].seats`** (`T10`, `T11`, `T15`, `T20` — sum `292` across 22 blocks): **Total airline PNR allotment (`T`)** purchased from the airline.
- **`groups.no_of_pax`** (`3`–`17` — sum `139`): **"Seats for Sale"** — the subset currently released onto the B2B portal tranche (rendered in admin table as `"{available_no_of_pax} out of {no_of_pax} (T{details[0].seats})"`).
- **`groups.available_no_of_pax`** (`1`–`5` — sum `62`): **Live unsold seats** available for immediate hold (`POST /check/available_seats` & `GET /api/available/seats/{id}` return this exact counter). On `21 / 22` live blocks, `no_of_pax - sum(active adults + child - canceled) === available_no_of_pax` exact; on `group 3499`, `no_of_pax = 8`, active leaked bookings = `2`, yet `available_no_of_pax = 4` (2 seats withheld/reserved off-book by admin).

### 4.2 Root Cause of the `697.9 KB` (`96.5%`) BOLA Bloat on `GET /admin/booking/groups`
Decompiling `10-groups-all.json` proves why the web AJAX search endpoint leaks `166` third-party bookings (`196` passengers) and inflates a `22,392 B` catalog by **31.2×** to **`697,861 B`**:
1. The Laravel controller executes eager loading equivalent to `Airline::with(['groups.details', 'groups.bookings'])` WITHOUT scoping `bookings` to `created_by_id = auth()->id()` and WITHOUT removing `bookings` from the JSON response.
2. The `Booking` Eloquent model has `$with` / `$appends` that serialize **BOTH** `passengers[]` (`164,324 B`) **AND** `booking_details[]` (`406,915 B`) — duplicating every passenger twice — AND each `BookingDetail` model eagerly serializes its parent **`booking` back-reference (`309,123 B`)**!
3. Together, `bookings[]` accounts for **`674,789 B` (`96.8%` of compact JSON / `96.5%` of wire bytes)** while contributing **zero UI functionality** (`available-groups` `mod 3519` NEVER reads `group.bookings`!).

### 4.3 Pricing, Schedule-Variance & One-Way `arv_date` Domain Invariants
1. **Child & Infant Fare Rules**:
   - **Child**: Consumes `1` seat (`adults + child <= available_no_of_pax`) and bills at **100% of adult fare** (confirmed by `group 3864` Child record: `fare = 108,000`, `discount = 0`).
   - **Infant**: Consumes **`0` seats**, initially enters at adult list fare, and receives a manual back-office `discount` (confirmed on `2` confirmed `Air Sial` infants on `group 3857`: `fare = 102,000`, `discount = 84,000`, **net `18,000 PKR`**).
2. **Partner Discounts (`2,000–2,500 PKR`)**: `80 / 196` (`40.8%`) historical passengers carry non-zero `discount`: `69× 2,000 PKR` (`37 direct` + `32 api`), `8× 2,500 PKR` (`1 direct` + `7 api`), `1× 1,500 PKR` (`direct`), and `2× 84,000 PKR` (infants). Discounts are applied post-booking in `bookings-show` (`can_discount_in_bookings`) or negotiated per partner — never exposed in public search JSON.
3. **Schedule-Variance Tracking (`group.dept_time` vs `details[0].dept_time`)**: `groups-edit` (`mod 7817`) treats `group.dept_date + group.dept_time` as the **original scheduled time** and `details[0].flight_date + details[0].dept_time` as the **current updated flight time**, displaying `Late:` / `Early:` / `On Time`. On `group 3826` (`F3-658` `PEW-RUH`), `group.dept_time = 11:45:00` while `details[0].dept_time = 16:00:00` (`Late: 4h 15m`) — consumers MUST read flight times strictly from `details[]`.
4. **One-Way `arv_date` Pollution Trap (`12 / 22` Blocks)**: `groups-create` (`mod 1601`) assigns `group_info.arv_date = group_details.length > 1 ? group_details[last].flight_date : null`, causing all `8` 2-leg connecting Salam Air (`OV`) one-way blocks AND all `4` Flynas (`XY`) single-leg one-way blocks to carry `arv_date === dept_date` despite `type === "KSA ONEWAY"`! Round-trip detection MUST check `type === "UMRAH"` or return-to-origin leg geometry — NEVER `Boolean(group.arv_date)`.
