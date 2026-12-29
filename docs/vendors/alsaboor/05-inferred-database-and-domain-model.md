# 05 — Inferred Database & Domain Model (Journey Online PHP 5.6 / MySQL ERP + Gondal Viaggi Sabre GDS)

By correlating `.booknow` `data-*` attributes and `#form_submit` `19` hidden `<input>` fields on `/all-departure-umrah.php`, `POST /ajax_view_detail.php` (`group_id`, `fixid`, `test=seats`, `testing=tabel`), `POST /ajax-book1.php` (`booked_seats`, `seat_rs`, `agent_id`, `fix_dep_id`), `/newusers/credit-history.php` filter enums (`module`, `action_type`), `/newusers/pay_payments.php` bank IDs (`1..24`), `/agent-registration-new.php` master city (`113`) & consultant (`10`) IDs, AND the Gondal Viaggi `/flights/*` session search slots (`s_id`/`count_id`), `bk_id` composite tokens (`{bin}_{it_idx}_{fare_id}_{Sabre|NDC}`), `59`-field `booking_detail.php` → `thankyou.php` checkout schema, and `ajax-sabre-pnr-action.php` (`m_id` / `fk_master_id` / `fb_id`), we reconstruct Al-Saboor Portal's hybrid **Journey Online MySQL + Gondal Viaggi Sabre GDS** relational and session-state model.

---

## 1. Reconstructed Dual-Engine Entity-Relationship Diagram

```mermaid
erDiagram
    ACCOUNTS_LEDGER_MASTER ||--o{ AGENTS : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ LEDGER_ENTRIES : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ PAYMENT_RECEIPTS : "acc_id"
    BANK_ACCOUNTS ||--o{ PAYMENT_RECEIPTS : "bank_id"
    CONSULTANTS ||--o{ AGENTS : "consultant_id"
    CITIES_MASTER ||--o{ AGENTS : "city_id"

    AGENTS ||--o{ CREDIT_HISTORY : "agent_id"
    AGENTS ||--o{ GROUP_BOOKINGS : "agent_id"
    AGENTS ||--o{ SABRE_FLIGHT_BOOKINGS : "agent_id"

    GROUP_SUPPLIERS ||--o{ FIX_DEPARTURES : "agent_id"
    FIX_DEPARTURES ||--o{ FIX_DEPARTURE_LEGS : "fix_dep_id"
    FIX_DEPARTURES ||--o{ GROUP_BOOKINGS : "fix_dep_id"
    GROUP_BOOKINGS ||--o{ GROUP_BOOKING_PAX : "booking_id"

    SABRE_SEARCH_SESSIONS ||--o{ SABRE_CACHED_ITINERARIES : "count_id"
    SABRE_FLIGHT_BOOKINGS ||--o{ SABRE_FLIGHT_SEGMENTS : "fk_master_id"
    SABRE_FLIGHT_BOOKINGS ||--o{ SABRE_FLIGHT_PAX : "fk_master_id"

    ACCOUNTS_LEDGER_MASTER {
        int acc_id PK "REDACTED_ACC_ID; exposed in ledpdf.php?acc_id="
        string acc_title "e.g. Al Ramlah Travels"
        string acc_type "debit_id | credit_id | supplier | bank"
        decimal wallet_balance_pkr "0.00 PKR"
        decimal credit_limit_pkr "0.00 PKR (Debit ID)"
    }

    AGENTS {
        int user_id PK "Internal agent PK"
        int acc_id FK "Ledger account PK"
        string ag_code UK "3760 (Al Ramlah Travels)"
        string name "Agency name"
        string email UK "csemail login identifier"
        string password_hash "cspass (EOL PHP 5.6 auth)"
        string first_name "Contact person"
        string last_name
        string csphno "Phone"
        int city_id FK "113 master cities"
        int consultant_id FK "10 Al-Saboor sales consultants"
        string ntn "Hidden update_query.php field"
        string stn "Hidden update_query.php field"
        tinyint activation "0=Deactive, 1=Active"
        tinyint sabre_hold_allowed "1 (Hold: ON)"
        tinyint sabre_cancel_allowed "0 (Cancel: OFF)"
        tinyint sabre_issue_allowed "0 (Issue: OFF)"
    }

    CONSULTANTS {
        int consultant_id PK "4, 5, 6, 7, 9, 11, 16, 26, 31, 32"
        string full_name "e.g. TAHIR IQBAL CH, SABA NISAR BUTT"
    }

    CITIES_MASTER {
        int city_id PK "0..112 (113 registration options)"
        string city_name "Pakistan + Intl cities"
    }

    GROUP_SUPPLIERS {
        int agent_id PK "43=IDARA AL HARMAIN PVT LTD, 44=ROD TRAVEL"
        string supplier_name "Leaked in data-sup on 43/43 blocks"
    }

    FIX_DEPARTURES {
        int fixid PK "806..1037 (43 active); display AG-{fixid}; === SAER tour_id!"
        int agent_id FK "43 (24 blocks) | 44 (19 blocks)"
        string group_cat "UMRAH GROUP (43) | ONE WAY GROUP (0)"
        string group_name "SAUDI ARABIAN AIRLINES-{SECTOR}"
        string airline "SAUDI ARABIAN AIRLINES (43/43)"
        string sector "LHE-JED-LHE (20) | MUX-JED-MUX (18) | ISB-JED-ISB (5)"
        date dep_date "2027-01-02..2027-02-26"
        int days "15 | 16 | 21 | 24 | 25 | 28"
        string currency "PKR"
        decimal reo "1 (ROE = 1 for PKR)"
        int price "Sell adult PKR (185000 or 190000)"
        int adult_pkr "Wholesale adult PKR === price (0 spread leaked)"
        int pchild "1 PKR placeholder bug (43/43)"
        int child_pkr "1 PKR placeholder bug (43/43)"
        int pinfant "1 PKR placeholder bug (43/43)"
        int infant_pkr "1 PKR placeholder bug (43/43)"
        int tot_seats "15..51 (Sum = 1972)"
        int ava_seats "1..50 (Sum = 772)"
        tinyint seat_check "1 (triggers ajax_view_detail test=seats)"
        string pnr_1 "REDACTED_PNR (6-char SV PNR leaked in DOM)"
        string pnr_2 "Empty / secondary PNR slot"
    }

    FIX_DEPARTURE_LEGS {
        int id PK
        int fix_dep_id FK "Links to fixid (2 legs per Umrah block)"
        tinyint leg_no "1 (Outbound) | 2 (Return)"
        string flight_no_raw "25/43 bare numeric (739/734, 801/800) | 18/43 SV-prefixed"
        date flight_date "2027-01-02..2027-03-22"
        string sector_route "LHE-JED | JED-LHE | MUX-JED | JED-MUX | ISB-JED | JED-ISB"
        time dep_time "Desktop HH:MM (Mobile DOM corrupts to HH00!)"
        time arr_time "Desktop HH:MM (Mobile DOM corrupts to HH00!)"
        string baggage "46-KG Baggage (30 sym) | 23-KG OB / 46-KG IB (13 ROD Feb)"
    }

    GROUP_BOOKINGS {
        int booking_id PK
        int fix_dep_id FK
        int agent_id FK
        int no_of_seat "Adults + Children (max 5/booking in modal)"
        int infant_count "0 seats; age <= 730d on dep_date"
        decimal total_price_pkr
        string status "reserved (ajax-book1) | confirmed | cancelled"
        datetime created_at
    }

    GROUP_BOOKING_PAX {
        int id PK
        int booking_id FK
        string pax_type "adult | child (<=4380d) | infant (<=730d)"
        string title
        string surname
        string given_name
        string passport_no
        date dob
        date doi
        date doe
        string passport_file_path "PNG/JPG/JPEG/PDF"
    }

    SABRE_SEARCH_SESSIONS {
        int count_id PK "Session-scoped s_id=1..N in PHP $_SESSION"
        string trip_type "oneway(0) | round_trip(1) | multi_city(2)"
        string cabin "Economy | Business | First-Class"
        string origins_json "LHE, etc."
        string destinations_json "JED, etc."
        string dep_dates_json "DD/MM/YYYY[]"
        string ret_date "DD/MM/YYYY or empty"
        int adult
        int child
        int infant
        tinyint branded "1=expand branded fare families"
        tinyint rate_type "0"
        string currency "PKR (via set_currency.php)"
    }

    SABRE_CACHED_ITINERARIES {
        string bk_id PK "{bin}_{it_idx}_{fare_id}_{Sabre|NDC}"
        int count_id FK
        string source "gds (25) | ndc (25)"
        string validating_carrier "OV | XY | PK | WY | X1 | GF | SV | ET | EK | QR | RJ | EY"
        string fare_basis "e.g. HFVGDS, VBLIT3PK (empty on Sabre NDC)"
        string rbd "e.g. H"
        decimal base_fare_pkr "e.g. 73960"
        decimal taxes_pkr "e.g. 41959"
        decimal total_pkr "e.g. 115919 (exact Base + Taxes)"
        tinyint refundable_card "Card flag (verify via ajax_fare_rules!)"
        string sol_id "Sabre solution token e.g. TLDOPAE1"
    }

    SABRE_FLIGHT_BOOKINGS {
        int fk_master_id PK "Also m_id in ajax-sabre-pnr-action / fb_id in request.php"
        int agent_id FK
        string gds_provider "sabre (Sabre GDS or Sabre NDC)"
        string pnr_locator "REDACTED_PNR (created by thankyou.php create_pnr=1)"
        string validating_carrier
        decimal total_pkr
        string status "held | issue_requested | ticketed | cancelled"
        datetime hold_expires_at
        datetime created_at
    }

    SABRE_FLIGHT_SEGMENTS {
        int id PK
        int fk_master_id FK
        string flight_type "e.g. Multicity 1"
        string airline_code
        string operating_airline_code
        string flight_no
        string operating_flight_no
        string class_cabin "Economy | Business | First-Class"
        string sub_class "RBD e.g. H"
        string fare_basis_code "e.g. HFVGDS"
        string depart_iata
        string dep_terminal
        datetime depart_dt
        string arr_iata
        string arr_terminal
        datetime arr_dt
        string hand_baggage "e.g. 7 KG"
        string check_baggage "e.g. 1 PC"
        string meal "Yes | No"
    }

    SABRE_FLIGHT_PAX {
        int id PK
        int fk_master_id FK
        string title "adult_title1"
        string gender "adult_gender_1"
        string surname "adult_s_name[]"
        string given_name "adult_g_name[]"
        date dob "adult_dob[]"
        string nationality "adult_nationality[]"
        string passport_no "adult_pass_port[]"
        date passport_exp "adult_pass_exp[]"
        string passport_img_path "adult_pass_img[] (MRZ OCR assisted)"
    }

    BANK_ACCOUNTS {
        int bank_id PK "1..24 (15 Arbab Chaudhry, 7 Al-Saboor, 1 Cash, 1 Demo)"
        string bank_name
        string account_title
        string account_no "REDACTED"
        string iban "REDACTED"
        string branch_address
    }

    PAYMENT_RECEIPTS {
        int main_id PK
        int acc_id FK
        int bank_id FK "1..24"
        date c_date
        string description
        decimal amount_pkr
        string attach_path "Uploaded deposit slip"
        tinyint trash "1=Un-Posted | 0=Posted"
    }

    LEDGER_ENTRIES {
        int voucher_id PK
        int acc_id FK
        date dated
        string description
        decimal debit_pkr
        decimal credit_pkr
        decimal balance_pkr
    }

    CREDIT_HISTORY {
        int id PK
        int agent_id FK
        string module "credit_limit | sabre_flight | group_booking | umrah_package"
        string action_type "assign_limit | increase_limit | reduce_limit | flight_ticket_issue | group_booking_confirm | package_booking_confirm"
        decimal amount_pkr
        datetime created_at
    }
```

---

## 2. Supplier Split, Key Provenance & Cross-Vendor Identity

### 2.1 Upstream Group-Seat Suppliers (`data-agentid` / `data-sup`)
Unlike KPT Travels (which holds direct carrier PSA accounts `1081`, `2461`, `1055`), Al-Saboor's `43` live Saudia Umrah blocks are sourced from **two upstream wholesale ticket suppliers** whose internal IDs and legal names leak verbatim into every `.booknow` button and `ajax_view_detail.php` card:

| `agent_id` | `data-sup` (Verbatim) | Active Blocks | Sectors Covered | Flight Number Format | Baggage Policy | Price Band (`PKR`) | Seats (Avail / Total) |
| :-: | :--- | --: | :--- | :--- | :--- | :---: | --: |
| **`43`** | `IDARA AL HARMAIN PVT LTD` | **24** | `MUX-JED-MUX` (14), `LHE-JED-LHE` (5), `ISB-JED-ISB` (5) | **100% bare numeric (`24/24`)** (`739/734`, `801/800`, `727/722`, `723/726`) | **100% symmetric `46-KG / 46-KG`** | `185,000` (17), `190,000` (7) | `434 / 1,076` |
| **`44`** | `ROD TRAVEL` | **19** | `LHE-JED-LHE` (15), `MUX-JED-MUX` (4), `ISB` (0) | `1` bare (`1018`: `801/800`), `4` `SV735` no-space, `14` `SV 735` w/ space | `6` symmetric `46-KG` (Jan + `AG-930`) + **`13` asymmetric `23-KG OB / 46-KG IB`** (all Feb 2027!) | `185,000` (6), `190,000` (13) | `338 / 896` |
| **Total** | **2 Upstream Suppliers** | **43** | `LHE` (20), `MUX` (18), `ISB` (5) | `25` bare numeric + `18` `SV`-prefixed | `30` symmetric + `13` asymmetric | `185,000` (23), `190,000` (20) | **`772 / 1,972`** |

### 2.2 Key Identifier & SAER Provenance Relationships
- **`fixid` === `tour_id` === `AG-{fixid}` === SAER `portal_6a47f395cb7e30814815e0c7_{tour_id}`**: Every active block carries an auto-increment integer `fixid` (`806`–`1037`). Offline cross-join against SAER's Dec 22 snapshot proves **`37 / 43` (`86.0%`)** exact integer matches in SAER `flights/agency` and **`39 / 43` (`90.7%`)** in SAER `flight-board`, with **`37 / 37` (`100%`)** identical `tot_seats` and **`37 / 37` (`100%`)** exact `+0 PKR` pass-through! Even Al-Saboor's bare numeric flight strings (`739/734`, `801/800`) and full carrier string `"SAUDI ARABIAN AIRLINES"` propagate directly into SAER (`SAER-EC-07`).
- **Sabre Composite Offer Key `bk_id`**: Encodes `{bin}_{it_idx}_{fare_id}_{Sabre|NDC}` scoped to PHP session slot `count_id` (`s_id`). Examples: `0_0_0_Sabre` (`OV 522/285` GDS Standard), `0_15_0_NDC` (`SV 737` Direct Sabre NDC Fare 0).
- **Sabre Master Booking Key**: Referenced interchangeably as `fk_master_id` (`final_ticket_pirnt.php`), `m_id` (`ajax-sabre-pnr-action.php`), and `fb_id` (`request.php?req=iss&fb_id=`).

---

## 3. Three-Way Journey Online PHP Lineage Diff (`alsaboorportal.com` vs `upsky.pk` vs `b2b-kpttravels.com`)

| Architectural Dimension | `upsky.pk` (UpSky) | `b2b-kpttravels.com` (KPT) | `alsaboorportal.com` (Al-Saboor) |
| :--- | :--- | :--- | :--- |
| **PHP Runtime / Host** | Journey Online PHP on Hostinger `hws` | Journey Online PHP on Hostinger `hws` | **Dual-PHP**: **EOL `PHP/5.6.40`** (root & `/newusers/*`) + **`PHP/8.5.14`** (`/flights/*`) on Hostinger `hpanel`/`hcdn` |
| **Authentication & 2FA** | 1-step `agent-login.php`, zero 2FA | **2-step `agent-login.php` + mandatory Google Auth TOTP** (24h trust) | **1-step `agent-login.php`, zero 2FA**, login CAPTCHA commented out, Session Fixation |
| **Post-Login `/index.php`** | `200 OK` | **HTTP `500` crash** at Payment Alert Modal | **`200 OK`** (clean Shell A landing) |
| **Back-Office Prefix** | `/newusers/*` | `/users/*` (`/newusers/*` → `404`) | **`/newusers/*`** (`/users/*` → `404` despite `/flights/` links!) |
| **Live Group Tickets** | `46–47` Umrah (`SV`+`PA`) on `/all-departure-umrah.php` | `0` on `/all-departure-umrah.php`; `66` Ticket-Only inside `/package2/` | **`43` Saudia Umrah blocks** on `/all-departure-umrah.php` (`0` OW) |
| **Live Umrah Packages** | `299` combos (`comtype=0/1` `-22k` split) | `594` combos (`66×9` MUX, `-25k` offline comm) | **`0` live packages** (`comtype` ignored) |
| **Live SAR Hotels / Calc** | `0` hotel rows, calc works | `37` live SAR hotels (`df_roe=75`), calc works | **`0` hotel rows**, `/umrah_calculator.php` **`302` auth loop**, `/transport-rates.php` `404` |
| **Live GDS Flight Engine** | Absent | Travelport GDS (`/flights/index.php`, `loading.php`) | **White-labeled Gondal Viaggi LIVE Sabre GDS + Sabre NDC (`/flights/init-search.php` → `snrd.php` → `ajax_sabre_search.php`, Hold: ON, MRZ OCR)** |
| **Child / Infant Ticket Pricing** | Child `175k`, Infant `35k` | Ticket-Only Child `-15k/-20k`, Infant `30k` | **`1 PKR` placeholder bug on `43/43` blocks!** |
| **SAER Portal Provenance** | `portal_6a47f347cb7e30814815e0c6` | Independent (`0/689` SAER) | **`portal_6a47f395cb7e30814815e0c7` (`37/43` agency, `39/43` board, `+0 PKR`)** |

---

## 4. Domain Lifecycles (Session, Group Ticket Hold & Live Sabre GDS)

```mermaid
stateDiagram-v2
    state "Shared Session & Multi-Shell Auth Lifecycle" as Auth {
        [*] --> PreAuth : "GET /agent-login.php (mints PHPSESSID: HttpOnly, Secure, NO SameSite)"
        PreAuth --> Authenticated : "POST /agent-login.php (ag_code=3760 + csemail + cspass -> 302 index.php, 0 Set-Cookie = Session Fixation)"
        Authenticated --> ShellAB : "Access /index.php, /all-departure-umrah.php, /compact_view.php"
        Authenticated --> ShellC : "Access /newusers/* (Ledger, 24 Banks, Bookings)"
        Authenticated --> ShellD : "Access /flights/* (Sabre GDS + NDC Engine)"
        Authenticated --> CalcLoop : "GET /umrah_calculator.php -> 302 /agent-login.php?red=1 (Session stays valid!)"
        ShellAB --> [*] : "GET /logout.php or session expiry"
        ShellD --> [*] : "GET /flights/log_out.php or session expiry"
    }
```

```mermaid
stateDiagram-v2
    state "Umrah Group Ticket Hold & Settlement Lifecycle" as GroupTicket {
        [*] --> CatalogLoaded : "GET /all-departure-umrah.php (43 desktop articles, ava_seats 1..50)"
        CatalogLoaded --> ModalOpened : "Click .booknow -> POST /ajax_view_detail.php (testing=tabel)"
        ModalOpened --> SeatRecheck : "Validate Child<=4380d, Infant<=730d, max 5 seats -> POST /ajax_view_detail.php (test=seats)"
        SeatRecheck --> SeatsHeld : "POST /ajax-book1.php -> JSON {success:'1'} (decrements ava_seats)"
        SeatsHeld --> BookingSubmitted : "POST /all-departure-umrah.php (#form_submit multipart w/ passports)"
        BookingSubmitted --> DebitPosted : "Debit posted to /newusers/user_ledger.php + credit_history (group_booking_confirm)"
        DebitPosted --> SlipUploaded : "POST /newusers/pay_payments.php (bank 1..24, status Un-Posted)"
        SlipUploaded --> Settled : "Al-Saboor Accounts marks receipt Posted -> ticket/PNR released"
        Settled --> [*]
    }
```

```mermaid
stateDiagram-v2
    state "Live Sabre GDS + Sabre NDC Booking Lifecycle (On-Demand Only)" as SabreFlow {
        [*] --> CalendarBrowse : "Optional GET /flights/ajax_calendar_fares.php (31-day sabre_ad7_multi JSON)"
        CalendarBrowse --> SearchInit : "POST /flights/init-search.php -> 302 snrd.php?s_id=N"
        SearchInit --> ResultsLoaded : "POST /flights/ajax_sabre_search.php (count_id=N -> 50 itins / 114 branded fares)"
        ResultsLoaded --> FareRulesChecked : "POST /flights/ajax_fare_rules.php (verify Sabre Live Fare Rules penalties/taxes)"
        FareRulesChecked --> CheckoutForm : "GET /flights/booking_detail.php?count_id=N&bk_id=... (Base+Tax + MRZ OCR)"
        CheckoutForm --> PnrHeld : "Manual Agent Action: POST /flights/thankyou.php (create_pnr=1 -> Hold: ON)"
        PnrHeld --> IssueRequested : "GET /flights/request.php?req=iss&fb_id=ID (Issue/Cancel self-service OFF on Debit ID)"
        IssueRequested --> Ticketed : "Manual bank deposit + Al-Saboor desk issues e-ticket (final_ticket_pirnt.php)"
        Ticketed --> [*]
    }
```
