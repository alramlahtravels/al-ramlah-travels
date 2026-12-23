# 05 — Inferred Database & Domain Model (Journey Online PHP / MySQL ERP)

By correlating **`101–137` leaked hidden `<input>` names** across `/package2/confirm-package-old.php`, `/package2/confirm-ticket-only.php`, and `/quick-package/confirm-package-old.php`, `.booknow` `data-*` attributes on `/all-departure.php`, AJAX lookup keys (`city_id=57/58`, `hotel_id=86`, `room_type_id=451..454,825`, `fixid=915`, `fk_master_id`, `entry_no`, `vtype=2|444|454|654|365|466`), `/admins/umrah-calculator/*` JSON schemas (`floors`, `room_types`, `available_rooms`), corporate bank PKs (`1, 4, 5, 6`), and `/users/` ledger/booking tables, we reconstruct KPT Travels' underlying **Journey Online (`journeyonline.pk` / `agent1.pk`) MySQL relational database** with high fidelity.

---

## 1. Reconstructed Entity-Relationship Diagram

```mermaid
erDiagram
    ACCOUNTS_LEDGER_MASTER ||--o{ AGENTS : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ SUPPLIERS : "supplier_acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ LEDGER_ENTRIES : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ PAYMENT_RECEIPTS : "acc_id"
    BANK_ACCOUNTS ||--o{ PAYMENT_RECEIPTS : "bank_id"

    AGENTS ||--o{ TFA_TRUSTED_DEVICES : "agent_id"
    AGENTS ||--o{ BOOKINGS : "agent_id"

    UMRAH_PACKAGES ||--o{ AIRLINE_GROUP_LEGS : "fk_master_id"
    UMRAH_PACKAGES ||--o{ PACKAGE_HOTELS : "package_id"
    PACKAGE_HOTELS ||--o{ PACKAGE_HOTEL_STAYS : "entry_no"
    SUPPLIERS ||--o{ UMRAH_PACKAGES : "supplier_acc_id"
    UMRAH_PACKAGES ||--o{ BOOKINGS : "package_id"

    FIX_DEPARTURES ||--o{ AIRLINE_GROUP_LEGS : "fix_dep_id"
    FIX_DEPARTURES ||--o{ BOOKINGS : "fix_dep_id"

    CITIES ||--o{ HOTELS : "city_id"
    HOTELS ||--o{ HOTEL_FLOORS : "hotel_id"
    HOTELS ||--o{ HOTEL_RATES : "hotel_id"
    HOTEL_FLOORS ||--o{ HOTEL_ROOM_TYPES : "floor_no"

    TRANSPORT_VEHICLES ||--o{ TRANSPORT_RATES : "vehicle_id"
    VISA_RATES ||--o{ BOOKINGS : "visa_type_id"
    BOOKINGS ||--o{ BOOKING_PASSENGERS : "booking_id"

    ACCOUNTS_LEDGER_MASTER {
        int acc_id PK "e.g. 1055, 1081, 1254, 2461, REDACTED_ACC_ID"
        string acc_title "e.g. SAUDI AIRLINE, PIA PSA ADVANCE EMD 2025"
        string acc_type "agent | supplier | bank | revenue"
        decimal opening_balance
        string balance_side "Dr | Cr"
    }

    AGENTS {
        int agent_id PK "e.g. 4, 44, 165"
        int acc_id FK "Ledger account PK"
        string ag_code UK "Optional B2B login code"
        string name "Agency display name"
        string email UK "csemail login identifier"
        string password_hash "cspass"
        string first_name "Contact person"
        string last_name
        string now_phone
        string now_city
        string now_country
        string ntn
        string stn
        tinyint activation "0=Deactive, 1=Active"
        string totp_secret "Google Authenticator Base32 seed"
        string image "Uploaded agency logo"
    }

    TFA_TRUSTED_DEVICES {
        int id PK
        int agent_id FK
        string device_token_hash "Cookie value when trust_device=1"
        datetime expires_at "24-hour TTL"
        string ip_address
        datetime created_at
    }

    UMRAH_PACKAGES {
        int package_id PK "890..965; also group_id / fk_master_id"
        string pkg_name "e.g. JANUARY UMRAH GROUP PACKAGES SV"
        string group_cat "Umrah Package"
        string group_name "SAUDI ARABIAN AIRLINES-MUX-JED-MUX"
        string airline "SAUDI ARABIAN AIRLINES | PIA | AIRBLUE"
        int agent_id FK "Package owner agent (44 or 165)"
        string agent_name "KPT"
        int supplier_acc_id FK "1081 | 2461 | 1055"
        string pnr "Group PNR (REDACTED)"
        date created_date "e.g. 2026-12-07..2026-12-14"
        int seats "Total block seats (e.g. 19, 20, 30)"
        int ava_seats "Remaining available seats"
        tinyint seat_check "1=enforce live cap"
        int df_roe "Fixed SAR-to-PKR ROE = 75"
        int group_price "Wholesale adult ticket buy PKR"
        int price_child "Wholesale child ticket buy PKR"
        int price_infants "Wholesale infant ticket buy PKR"
        int s_price "Internal package adult ticket sell PKR"
        int s_price_child "Internal package child ticket sell PKR"
        int s_price_infants "Internal package infant sell PKR (30000)"
        int adult_price "Ticket-Only adult sell PKR"
        int child_price "Ticket-Only child sell PKR"
        string visa_type "transport"
        string visa_route "JED-MAK-MED-MAK-JED | MED-MAK-MED"
        decimal visa_buy_price "530 SAR"
        int visa_buy_pkr "39750 PKR"
        decimal visa_sell_price "550 SAR"
        int visa_sell_pkr "41250 PKR"
        int supplier_acc_id_v FK "1254 (Test 1)"
        decimal inf_buying_price "460 SAR (34500 PKR)"
        decimal inf_selling_price "480 SAR (36000 PKR)"
        int infant_price "66000 PKR (36k visa + 30k ticket)"
    }

    AIRLINE_GROUP_LEGS {
        int id PK
        int fk_master_id FK "Links to package_id or fix_dep_id"
        string flight_no "SV801 | SV800 | PK715 | PK716 | PA-870..873 | PF746"
        date flight_date
        date arrival_date
        string sector_from "MUX | JED | MED | LHE"
        string sector_to "JED | MED | MUX | SHJ"
        string flight_class "economy | empty"
        time departure_date_time
        time arrival_date_time
        string meal "Yes"
        string baggage "23+23+7 | 30+7 | 20"
        string terminal
        string to_terminal
    }

    PACKAGE_HOTELS {
        int entry_no PK "e.g. 4864, 4938, 4993, 5098, 5413, 5450"
        int package_id FK
        int hotel_id "Combo template ID (11..20+)"
        string badge "Package 1..Package 14 or empty"
        int shared_total "Per-person PKR (594/594 populated)"
        int quad_total "Per-person PKR (531/594 populated)"
        int triple_total "Per-person PKR (540/594 populated)"
        int double_total "Per-person PKR (576/594 populated)"
    }

    PACKAGE_HOTEL_STAYS {
        int id PK
        int entry_no FK
        int leg_order "1..3 (MAK-MAD-MAK or MAD-MAK-MAD)"
        string hotel_city "MAKKAH | MADINAH"
        string hotel_name
        int hotel_distance "Meters from Haram"
        date hotel_checkin
        date hotel_checkout
        int hotel_nights
        decimal buying_per "SAR/room/night"
        decimal selling_per "SAR/room/night"
        int buying_price "PKR per person"
        int selling_price "PKR per person"
        int supplier_acc_id_h FK "1254 (Test 1)"
    }

    FIX_DEPARTURES {
        int fixid PK "Display AG-{id}, e.g. AG-915"
        string group_cat "ONE WAY GROUP | UMRAH GROUP"
        string group_name "AIR ARABIA-LHE-SHJ"
        string airline "AIR ARABIA (corrupted for PF746)"
        int agent_id FK "4"
        string pnr_1 "REDACTED_PNR"
        string pnr_2
        date dep_date_h
        int tot_seats "10"
        int ava_seats "6"
        int adult_pkr "Wholesale buy 70000"
        int child_pkr "Wholesale buy 70000"
        int infant_pkr "Wholesale buy 30000"
        int price "Sell adult 80000"
        int pchild "Sell child 80000"
        int pinfant "Sell infant 40000"
    }

    CITIES {
        int city_id PK "57=MAKKAH, 58=MADINA"
        string city_name
    }

    HOTELS {
        int hotel_id PK "67..172 active in ajax_index.php"
        int city_id FK
        string hotel_name "91 Makkah + 80 Madinah dropdown entries"
        int star_rating "1..5"
        decimal distance_meters "e.g. 300.00..1500.00 (bug: 8.00)"
    }

    HOTEL_RATES {
        int id PK
        int hotel_id FK
        date valid_from
        date valid_to
        decimal sharing_sar "Per-bed SAR/night (0=unavailable)"
        decimal double_sar "Whole-room SAR/night"
        decimal triple_sar "Whole-room SAR/night"
        decimal quad_sar "Whole-room SAR/night"
        decimal quint_sar "Whole-room SAR/night"
        decimal hexa_sar "Exposed via ajax_index room_id=825"
    }

    HOTEL_FLOORS {
        int id PK
        int hotel_id FK
        string floor_no "Queried via /admins/umrah-calculator/ajax_get_floors.php"
    }

    HOTEL_ROOM_TYPES {
        int room_type_id PK "451=Double, 452=Triple, 453=Quad, 454=Quint, 825=Hexa"
        int hotel_id FK
        int floor_no FK
        string room_type_mode "private | sharing"
        string room_name
    }

    TRANSPORT_VEHICLES {
        int vehicle_id PK "1=Staria, 2=Sharing Bus, 3=Car, 4=Nukaba, 5=Economy Bus"
        string vehicle_name
    }

    TRANSPORT_RATES {
        int id PK
        int vehicle_id FK
        string route_name "e.g. JED-MAK, MED(A)-MED(H), MAK TO JED"
        decimal rate "Wholesale buy SAR (trate.php)"
        decimal selling_rate "B2B sell SAR (trate.php & transport-rates.php)"
    }

    VISA_RATES {
        int visa_type_id PK "1=With Accomm, 2=Only Visa, 3=3 Month"
        string visa_label
        decimal adult_buy_sar "680 | 520 | 520"
        decimal adult_sell_sar "850 | 585 | 600"
        decimal child_buy_sar "680 | 520 | 520"
        decimal child_sell_sar "850 | 530 | 550"
    }

    BOOKINGS {
        int booking_id PK
        string booking_no
        string booking_type "package | ticket_only | quick_package | oneway | calculator | manual_voucher"
        int vtype "2 | 444 | 454 | 654 | 365 | 466"
        int agent_id FK
        int package_id FK
        int fix_dep_id FK
        int no_pax
        int infant_count
        string room_type "shared | quad | triple | double | ticket_only | package"
        decimal final_price "PKR"
        string status "pending | reserved | confirmed | mofa_issued | cancelled"
        datetime created_at
    }

    BOOKING_PASSENGERS {
        int id PK
        int booking_id FK
        string pax_type "adult | child | infant"
        string title "MR | MRS | MSTR | MISS | INF"
        string first_name
        string pass_no
        string passport_photo_path
    }

    LEDGER_ENTRIES {
        int voucher_id PK "Column V #."
        int acc_id FK
        date dated
        string description
        decimal debit "PKR"
        decimal credit "PKR"
        decimal running_balance "Dr / Cr"
        string added_by
    }

    BANK_ACCOUNTS {
        int bank_id PK "1=HBL, 4=Meezan, 5=UBL, 6=Alfalah"
        string bank_name
        string account_no
        string account_title
        string iban
        tinyint is_active
    }

    PAYMENT_RECEIPTS {
        int main_id PK
        int acc_id FK
        int bank_id FK
        date c_date
        string description
        decimal amount "PKR"
        string attach_path "Uploaded slip"
        string status "Un-Posted | Posted"
        string remarks
    }
```

---

## 2. Supplier Account (`supplier_acc_id`) & Internal Key Taxonomy

Unlike broker portals that buy blocks from third-party wholesalers, KPT's leaked `supplier_acc_id` / `supplier_acc_name` fields prove **direct airline PSA / group allotment ledger accounts** alongside an internal placeholder land-services account:

| `supplier_acc_id` | `supplier_acc_name` (Verbatim) | Role in KPT ERP | Evidence Source |
| :---: | :--- | :--- | :--- |
| **`1081`** | `SAUDI AIRLINE` | Direct Saudia (`SV801`/`SV800` `MUX-JED-MUX`) group allotment supplier (`23` packages) | `confirm-hotelpkg-890`, `confirm-package-890`, `confirm-ticket-890` |
| **`2461`** | `PIA PSA  ADVANCE EMD 2025` | Direct PIA Passenger Sales Agent (`PK715`/`PK716` `MUX-MED-MUX`) EMD advance allotment (`18` packages) | `confirm-hotelpkg-916`, `confirm-package-916`, `confirm-ticket-916` |
| **`1055`** | `R/A AIR BLUE (GROUPS)` | Direct Airblue (`PA-870`..`PA-873` `MUX-JED-MUX`) group allotment supplier (`25` packages) | `confirm-package-933`, `confirm-ticket-933` |
| **`1254`** | `Test 1` | Placeholder/internal ledger account attached to ALL hotel (`supplier_acc_id_h[]`) and visa (`supplier_acc_id_v`) rows on inspected packages | All `8` captured `confirm-*.html` files |
| **`0`** | `""` (empty) | Unused transport leg placeholder (`supplier_acc_id_t[] = 0`) because transport is bundled into `visa_type="transport"` | All `8` captured `confirm-*.html` files |

### Key Identifier Relationships
- **`package_id` = `group_id` = `fk_master_id[]`**: On KPT, all three integer keys are identical on every inspected package (`890`, `916`, `933`) — unlike UpSky where `package_id` (`725`) and `fk_master_id` (`704`) diverged by an offset of `21`. Active package IDs span `890`–`965` (`66` live cards).
- **`entry_no` & `hotel_id`**: Each flight card (`package_id`) spawns exactly `9` `PACKAGE_HOTELS` rows identified by unique `entry_no` (e.g., `4864`, `4938`, `4993`, `5098`, `5413`, `5450`) and a reusable hotel-combo template `hotel_id` (`11`–`19` for `MUX-JED`, `20`–`28` for `MUX-MED`).
- **`fixid` / `tour_id` / `fix_dep_id`**: Primary key for standalone group flights on `/all-departure.php` (display code `AG-915`, `fixid=915`, `agent_id=4`).
- **`agent_id` Ownership**: Flight blocks on `package2` are owned by KPT internal agency IDs `165` (Saudia & PIA, contact `MEHRAB`) and `44` (Airblue, blank contact), both displaying `agent_name="KPT"`.
- **Personal Account ID**: Authenticated partner agency ledger ID (`<REDACTED_ACC_ID>`) appears in `users/ledpdf.php?acc_id=<REDACTED_ACC_ID>`.

---

## 3. Journey Online ERP Lineage: `b2b-kpttravels.com` vs `upsky.pk`

| Schema / Runtime Dimension | `upsky.pk` (UpSky Group) | `b2b-kpttravels.com` (KPT Travels) |
| :--- | :--- | :--- |
| **ERP Base Software** | Journey Online PHP + MySQL on Hostinger `hws` | Identical Journey Online / Agent1.pk PHP + MySQL on Hostinger `hws` |
| **Agent Dashboard Path** | `/newusers/*` | `/users/*` (`/newusers/*` returns `404` despite dead nav links) |
| **Authentication** | Single-step `agent-login.php` (`ag_code`, `csemail`, `cspass`) | **2-step `agent-login.php`**: credentials -> inline Google Authenticator `2fa_code` + 24h `trust_device=1` |
| **Commission Model** | `comtype` (`0` Net vs `1` Gross w/ `-PKR 10,000` deduction) | **Zero commission deduction (`commissionDeductionPkr = 0`)**; dual margin split (`Ticket-Only` vs `s_price`) |
| **SAR Exchange Rate (`df_roe`)** | `75` or `76` PKR/SAR | Fixed **`75`** PKR/SAR across all visa, hotel, and transport formulas |
| **City Primary Keys** | `57 = Makkah`, `58 = Madina` | Identical **`57 = MAKKAH`**, **`58 = MADINA`** |
| **Live `hotel_rates` Table** | `0` active rows | **`37` live contracted SAR rows** (`24` Makkah + `13` Madinah) + `Hexa` via `ajax_index.php` |
| **Manual Voucher Engine** | Legacy `/umrah_calculator.php` only | `/umrah_calculator.php` **PLUS** split `/users/umrah-calculator/add-umrah-booking-split.php` (`6` `vtype` modes) calling `/admins/umrah-calculator/*` |
| **GDS Flight Engine** | Absent | Custom **`/flights/index.php`** Travelport GDS search + monthly `ajax_fare_calendar.php` |
| **Poster Generator** | Server-side `/package2/poster.php` | **100% Client-side `html2canvas`** (`makePoster()`) |
| **Hotel Leg Sequences** | `MAK -> MAD -> MAK` only (`JED` arrivals) | Both **`MAK -> MAD -> MAK`** (`MUX-JED`) AND **`MAD -> MAK -> MAD`** (`18` direct PIA `MUX-MED` blocks) |

---

## 4. Domain Lifecycles (Session, Booking & Payment)

```mermaid
stateDiagram-v2
    state "Authentication & 2FA Session Lifecycle" as Auth {
        [*] --> UnauthSession : "GET /agent-login.php (sets PHPSESSID)"
        UnauthSession --> Pre2FA : "POST /agent-login.php (ag_code + csemail + cspass -> HTTP 200)"
        Pre2FA --> Pre2FA : "Invalid/expired 2fa_code (HTTP 200 retry)"
        Pre2FA --> AuthSession : "Valid 2fa_code (+ optional trust_device=1 24h -> 302 index.php)"
        AuthSession --> LandingCrash500 : "GET /index.php (HTTP 500 at Payment Alert Modal)"
        LandingCrash500 --> ActivePortal : "Bypass directly to /package2/index.php or /users/index.php"
        ActivePortal --> [*] : "GET /logout.php or session expiry"
    }
```

```mermaid
stateDiagram-v2
    state "Package / Group Booking & Ledger Settlement Lifecycle" as Booking {
        [*] --> Browsing : "GET /package2/index.php (66 flights / 594 combos)"
        Browsing --> TicketOnlyForm : "GET /package2/confirm-ticket-only.php (101 hiddens)"
        Browsing --> QuickPkgForm : "GET /quick-package/confirm-package-old.php (104 hiddens)"
        Browsing --> FullPkgForm : "GET /package2/confirm-package-old.php (137 hiddens)"
        TicketOnlyForm --> PendingBooking : "POST self (multipart/form-data + passport scans)"
        QuickPkgForm --> PendingBooking : "POST self (multipart/form-data + passport scans)"
        FullPkgForm --> PendingBooking : "POST self (multipart/form-data + passport scans)"
        PendingBooking --> SeatsDeducted : "seat_check=1 decrements ava_seats"
        SeatsDeducted --> LedgerDebited : "Debit entry posted to LEDGER_ENTRIES (Dr balance)"
        LedgerDebited --> SlipUploaded : "POST /users/pay_payments.php (Un-Posted receipt)"
        SlipUploaded --> PostedCredit : "KPT Accounts verifies HBL/MBL/UBL/BAF deposit (Posted Cr)"
        PostedCredit --> MofaAndVoucher : "MOFA & Voucher listed under /users/umrah-calculator/*"
        MofaAndVoucher --> [*]
    }
```
