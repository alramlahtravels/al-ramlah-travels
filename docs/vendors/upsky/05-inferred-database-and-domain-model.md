# 05 — Inferred Database & Domain Model (MySQL / Journey Online ERP)

By correlating hidden form field names on `package2/confirm-package-old.php`, raw leaked PHP variable expressions (`$room['triple_total']`, `$mh['buying_pkr']`), `.booknow` `data-*` attributes, AJAX lookup keys (`city_id=57/58`, `fixid`, `group_price_detail_id`, `fk_master_id`, `entry_no`), and `newusers/` ledger/booking schemas, we can reconstruct UpSky's underlying MySQL relational database with high fidelity.

---

## 1. Reconstructed Entity-Relationship Diagram

```mermaid
erDiagram
    ACCOUNTS_LEDGER_MASTER ||--o{ AGENTS : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ SUPPLIERS : "supplier_acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ LEDGER_VOUCHERS : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ PAYMENT_RECEIPTS : "acc_id"
    COMPANY_BANKS ||--o{ PAYMENT_RECEIPTS : "bank_id"

    PACKAGE_MASTERS ||--o{ PACKAGE_FLIGHT_LEGS : "fk_master_id"
    PACKAGE_MASTERS ||--o{ PACKAGE_HOTEL_OPTIONS : "package_id"
    PACKAGE_MASTERS ||--o{ PACKAGE_TRANSPORT_LEGS : "package_id"
    PACKAGE_HOTEL_OPTIONS ||--o{ PACKAGE_HOTEL_STAYS : "hotel_id / entry_no"
    PACKAGE_MASTERS ||--o{ PACKAGE_BOOKINGS : "package_id"
    AGENTS ||--o{ PACKAGE_BOOKINGS : "agent_id"
    PACKAGE_BOOKINGS ||--o{ BOOKING_PASSENGERS : "booking_id"

    GROUP_TICKETS ||--o{ GROUP_TICKET_LEGS : "fix_dep_id"
    SUPPLIERS ||--o{ GROUP_TICKETS : "supplier_acc_id"
    GROUP_TICKETS ||--o{ TICKET_BOOKINGS : "fix_dep_id"
    AGENTS ||--o{ TICKET_BOOKINGS : "agent_id"
    TICKET_BOOKINGS ||--o{ BOOKING_PASSENGERS : "booking_id"

    CITIES ||--o{ HOTELS : "city_id (57/58)"
    HOTELS ||--o{ HOTEL_RATES : "hotel_id"
    VISA_TYPES ||--o{ UMRAH_CALC_BOOKINGS : "visa_type_id"
    TRANSPORT_VEHICLES ||--o{ TRANSPORT_ROUTES : "vehicle_id"
    TRANSPORT_ROUTES ||--o{ UMRAH_CALC_BOOKINGS : "route_id"

    ACCOUNTS_LEDGER_MASTER {
        int acc_id PK "e.g. 642, 690, 5014, 5501, 6409, 7997, 8005, 8440, 8452"
        string acc_title "e.g. SIX SIGMA LAHORE, AIRSIAL ID EMD, IMRAN MATCHLESS"
        enum acc_type "agent | supplier | bank | revenue"
        decimal opening_balance
        enum balance_side "Dr | Cr"
    }

    AGENTS {
        int id PK
        int acc_id FK
        string ag_code UK
        string name "Agency Display Name"
        string first_name "Contact Person"
        string email UK
        string password_hash
        string now_phone
        string now_city
        string now_country
        string image "Logo for poster.php"
    }

    PACKAGE_MASTERS {
        int package_id PK "Display code UPV{id}, e.g. 725, 736"
        int fk_master_id "Linked group allotment master, e.g. 704, 715"
        string pkg_name "e.g. PF21D-LHE, SV21D-LHE"
        tinyint comtype "0=non_commission (Net), 1=commission (Gross)"
        string airline "SAUDI ARABIAN AIRLINES | AIR SIAL"
        string sector "LHE-JED-LHE | ISB-JED-ISB | MUX-JED-MUX"
        int duration_days "15 | 21 | 28"
        date created_date
        int seats "Total block seats (e.g. 20)"
        int ava_seats "Remaining available seats"
        tinyint seat_check "1=enforce live cap"
        string pnr "Group PNR"
        int supplier_acc_id FK "Air ticket supplier"
        int group_price "Ticket adult buying PKR"
        int price_infants "Ticket infant buying PKR"
        int s_price "Ticket adult selling PKR"
        int s_infant_pkr "Ticket infant selling PKR"
        int df_roe "Default SAR-to-PKR ROE (75 or 76)"
        string visa_type "transport | only_visa"
        string visa_route "JED-MAK-MED-MAK-JED"
        decimal visa_buy_price "SAR (520-530)"
        decimal visa_buy_roe "75-76"
        int visa_buy_pkr "39520-39750"
        decimal visa_sell_price "SAR (550)"
        decimal visa_sell_roe "75"
        int visa_sell_pkr "41250"
        int supplier_acc_id_v FK "Visa supplier"
        decimal inf_buying_price "SAR (460)"
        int inf_buying_pkr "34960"
        int inf_selling_pkr "37000"
        int buying_no_bed "CWB buying PKR (0)"
        int selling_no_bed "CWB selling PKR (0)"
    }

    PACKAGE_FLIGHT_LEGS {
        int id PK
        int fk_master_id FK
        string flight_no "PF 716 | SV 733"
        date flight_date
        date arrival_date
        string sector_from "LHE | JED | ISB | MUX"
        string sector_to "JED | LHE | ISB | MUX"
        string flight_class "economy"
        time departure_date_time
        time arrival_date_time
        string meal "Meal Included"
        string baggage "20 KG | 23 KG | 46 KG"
        string terminal
        string to_terminal
    }

    PACKAGE_HOTEL_OPTIONS {
        int entry_no PK "e.g. 1828, 1883"
        int package_id FK
        int hotel_id "Option group ID, e.g. 1176, 1231"
        int shared_total "Per-person PKR"
        int quad_total "Per-person PKR"
        int triple_total "Per-person PKR ($room['triple_total'])"
        int double_total "Per-person PKR"
    }

    PACKAGE_HOTEL_STAYS {
        int id PK
        int entry_no FK
        int leg_order "1=Makkah, 2=Madinah, 3=Makkah return"
        string hotel_city "Makkah | Madina"
        string hotel_name "e.g. Jafria (600m) or similar"
        int hotel_distance "meters"
        date hotel_checkin
        date hotel_checkout
        int hotel_nights "6 | 7 | 8"
        decimal buying_per "SAR/room/night (150-380)"
        decimal selling_per
        decimal buying_price "PKR per person ($mh['buying_pkr'])"
        decimal selling_price "PKR per person"
        int supplier_acc_id_h FK
    }

    GROUP_TICKETS {
        int fixid PK "Also tour_id / fix_dep_id, e.g. 3663"
        tinyint api "0=native DB, 2=external aggregator API"
        int group_price_detail_id "Nullable external detail ID"
        string group_cat "UMRAH GROUP | KSA ONEWAY | UAE"
        string goup_type "Umrah | KSA-One-Way | UAE-One-Way"
        string group_name "SAUDI ARABIAN AIRLINES-LHE-JED-LHE"
        string airline
        string pnr_1
        string pnr_2
        date dep_date_h
        int tot_seats
        int ava_seats
        tinyint seat_check
        string currency "PKR"
        decimal reo "Exchange rate (0 or 1)"
        int adult_pkr "Wholesale adult cost (leaked on V1)"
        int child_pkr "Wholesale child cost (leaked on V1)"
        int infant_pkr "Wholesale infant cost (leaked on V1)"
        int price "Adult selling"
        int p_child "Child selling"
        int p_infants "Infant selling"
        int agentid "Internal creator/owner ID [REDACTED]"
        string supplier_name "data-sup (e.g. MAHAM)"
    }

    BOOKING_PASSENGERS {
        int id PK
        int booking_id FK
        enum human_type "1=Adult, 2=Child, 3=Infant"
        string title "Mr|Mrs|Ms|Mstr|Miss|INF|adult|child|infant"
        tinyint child_bed_type "1=With Bed, 0=Without Bed"
        string given_name
        string sur_name
        string pass_no
        date dob
        date doi
        date doe
        string passport_photo_path
    }

    LEDGER_VOUCHERS {
        int voucher_id PK
        int acc_id FK
        date dated
        string description
        decimal debit
        decimal credit
        enum status "Un-Posted | Posted (trash column)"
    }
```

---

## 2. Observed Identifier Formats & Enums

| Entity | Observed ID / Code Format | Live Examples |
| :--- | :--- | :--- |
| **Package Display Code** | `UPV<numeric_package_id>` | `UPV725`, `UPV736`, `UPV822` |
| **Package Internal Name** | `<IATA><DAYS>D-<ORIGIN>` | `PF21D-LHE`, `SV21D-LHE` |
| **Package Hotel Option Key** | Composite `(package_id, hotel_id, entry_no)` | `(736, 1231, 1883)`, `(725, 1176, 1828)` |
| **Flight Allotment Master** | Numeric `fk_master_id` | `704`, `715` |
| **Group Ticket Primary Key** | Numeric `fixid` / `tour_id` / `fix_dep_id` | `3663`..`3817` |
| **Accounting Ledger ID** | Numeric `acc_id` / `supplier_acc_id` | `642`, `690`, `5014`, `5501`, `6409`, `7997`, `8005`, `8440`, `8452` |
| **City IDs (Calculator)** | Numeric `city_id` | `57` (`MAKKAH`), `58` (`MADINA`) |
| **Commission Tier Enum** | `comtype` (`0 \| 1`) | `0` = Non-Commission (Net), `1` = Commission (Gross) |
| **Ticket API Source Enum** | `data-api` (`0 \| 2`) | `0` = Native UpSky DB (`db_type`), `2` = External Partner Aggregator (`tn_type` / `fam_type` / `api_type=amaar` via `ajax_api_call.php`) |
| **Room Occupancy Enum** | `room_type` | `shared`, `quad`, `triple`, `double` *(no `quint` on `package2`, though `Quint` column exists on `makkah-hotels-rates.php`)* |
| **Passenger Human Type** | `human_type` (`1 \| 2 \| 3`) | `1` = Adult, `2` = Child (`<=12y`), `3` = Infant (`<=2y`) |
| **Booking Status Enum** | `bk_status` | `On Request`, `Partial`, `Confirm`, `Cancel` |
| **Payment Voucher Status** | `trash` column (!) | `Un-Posted`, `Posted` *(colloquial legacy column name for posting status)* |
