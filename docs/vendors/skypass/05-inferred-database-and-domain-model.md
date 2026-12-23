# 05 — Inferred Database Schema & Dual-Engine Domain Model (`skypass.pk`)

> **Database Architecture Verdict**: `skypass.pk` runs a **hybrid dual-engine persistence model** inside a single Laravel (PHP) application:
> 1. **Engine A (Local Laravel MySQL — Group Tickets, Seat Holds, Bookings, Banks & Ledger)**: Classic relational MySQL schema with auto-increment integer primary keys (`group_tickets.id` observed in range `12230`–`14445`, **proven 1:1 identical** to SAER `portal_6a47f3cfcb7e30814815e0c8`'s `group_id`; `open_seats_slots.id` observed in range `30985`–`31762`; `airlines.id` observed in `1`–`28`; `bookings` with `11,574` distinct platform-wide PNRs leaked in `<select name="pnr_num">`).
> 2. **Engine B (Upstream Arch Tech eTravel CRM Bridge — Umrah Group Packages API)**: Stateless/cached server-side HTTP bridge consuming an **independent third Arch Tech (`archerpsoftware.com`) eTravel CRM tenant** backed by DevExpress XPO UUIDv4 `Oid` primary keys (`group_oid` + `package_oid`) and `UP-*` package codes (`UP-110183` on sample PDF), paired with a local Laravel `hotels` gallery table (`6` Makkah + `3` Madinah) and local `umrah_api_bookings` shadow log.

---

## 1. Reconstructed Entity-Relationship Diagram (Local MySQL + Upstream CRM Bridge)

```mermaid
erDiagram
    USERS_AGENTS {
        bigint id PK
        string name
        string agent_company
        string email UK
        string mobile
        string address
        string city
        string country
        string password_hash
        int agent_overbooking
        timestamp created_at
    }

    AIRLINES {
        bigint id PK "1=SV, 7=G9, 8=PF, 10=9P, 12=FZ, 22=XY, 24=PK, 26=OV, 27=F3, 28=RX"
        string name
        string order "2-char IATA code"
        string image "uploads/airline_images/<ts>.png"
    }

    GROUP_TICKETS {
        bigint id PK "=== SAER group_id (12230..14445)"
        bigint airline_id FK
        string top_filter "Umrah, KSA-One-Way, UAE-One-Way, OM-One-Way, BAH-One-Way, QATAR-One-Way, UK-One-Way"
        string sector_group "27 active sectors"
        string trip_type "One-way or Round-trip"
        int total_seats
        int available_seats "Rendered as JS var av = Number(N)"
        int adult_price_pkr
        int child_price_pkr "Stored in DB; commented out in Blade JS"
        int infant_price_pkr "Stored in DB; commented out in Blade JS"
        int seats_policy "Default 0"
        int max_child "Default 0"
        boolean meal
        string baggage_raw "Some rows carry lowercase kg -> double KG bug"
        boolean is_active
    }

    GROUP_TICKET_LEGS {
        bigint id PK
        bigint ticket_id FK
        tinyint leg_index "1=outbound or 1st hop, 2=return or 2nd hop"
        date flight_date
        string flight_number
        string origin_iata
        string destination_iata
        time dep_time
        time arr_time
        string baggage_text
    }

    OPEN_SEATS_SLOTS {
        bigint id PK "open_seats_slot (30985..31762)"
        bigint group_id FK "References GROUP_TICKETS.id"
        bigint agent_id FK
        int locked_quantity
        int hold_minutes "2 * quantity (default 10)"
        timestamp expires_at
        string status "open, locked, released, consumed"
    }

    TICKET_BOOKINGS {
        bigint id PK
        bigint ticket_id FK
        bigint agent_id FK
        string pnr_num "Unscoped 11,574 distinct PNRs leaked in SEC-01"
        string status "pending, on_hold, on_hold_partial, credit_given, confirmed, cancelled"
        int adult_count
        int child_count
        int infant_count
        int total_price_pkr
        int paid_amount_pkr
        int discount_pkr
        timestamp hold_expires_at "Drives syotimer data-time minutes"
        timestamp created_at
    }

    BOOKING_PASSENGERS {
        bigint id PK
        bigint booking_id FK
        string pax_type "adult, child, infant"
        string title "Mr, Mrs, Ms"
        string sur_name
        string given_name
        string passport_number
        date dob
        date passport_expiry
        string nationality
        int unit_price_pkr
        int discount_pkr
    }

    AGENT_LEDGER_ENTRIES {
        bigint id PK
        bigint agent_id FK
        bigint booking_id FK "Nullable; drives GET /agents/booking_details/<id>"
        date entry_date
        string description
        string remarks
        decimal debit_pkr
        decimal credit_pkr
        decimal running_balance_pkr
    }

    BANK_ACCOUNTS {
        bigint id PK
        string type "ticketing (3 rows) or umrah (0 rows)"
        string bank_name "HBL, Meezan Bank limited, United Bank Limited"
        string account_title "SKY PASS TRAVEL AND TOURS PVT LTD"
        string account_number
        string iban
        string branch_address
    }

    AGENT_NOTIFICATIONS {
        bigint id PK
        bigint agent_id FK
        string type
        string status "unread or read"
        text message
        timestamp created_at
    }

    LOCAL_HOTEL_GALLERY {
        bigint id PK
        string city_type "Makkah (6 rows, 1 misfiled) or Madinah (3 rows)"
        string hotel_name
        string image_path "Only 1 of 9 populated"
    }

    UPSTREAM_CRM_UMRAH_GROUP {
        uuid group_oid PK "Arch Tech eTravel CRM XPO Oid (+ 32-hex MD5 suffix in Blade)"
        string airline_label "PK-Pakistan International, SV-Saudi Arabian Airlines, etc."
        string sector_code "7 sectors incl LYP-DXB-MED-DXB-LYP"
        date departure_date
        int duration_days "15..29 days"
        int total_seats "Trailing int in booking-details URL (sum 6,776)"
        int child_without_bed_pkr "206,000 or 220,000"
        int infant_pkr "75,000 flat"
        string baggage_summary
    }

    UPSTREAM_CRM_UMRAH_PACKAGE {
        uuid package_oid PK "Arch Tech eTravel CRM XPO Oid (2,925 rows)"
        uuid group_oid FK
        string package_code "UP-110183 series (rendered as dompdf Title)"
        string makkah_hotel_raw "5 live properties"
        string makkah_meta "Distance or Shuttle + nights"
        string madinah_hotel_raw "4 live properties"
        string madinah_meta "Distance or Shuttle or Markazia + nights"
        int price_sharing_pkr "0 on 390 Madinah Markazia rows"
        int price_quad_pkr "Multiples of 500 PKR"
        int price_triple_pkr "Multiples of 500 PKR"
        int price_double_pkr "Multiples of 500 PKR"
    }

    UMRAH_API_BOOKINGS {
        bigint id PK
        bigint agent_id FK
        uuid group_oid
        uuid package_oid
        string room_type "sharing, quad, triple, double"
        string family_head
        int adults
        int children
        int infants
        json passengers_payload "family_name, first_name, passport_no, gender, dob, issue_date, expiry_date"
        string status
        timestamp created_at
    }

    AIRLINES ||--o{ GROUP_TICKETS : "operates"
    GROUP_TICKETS ||--|{ GROUP_TICKET_LEGS : "has 1 or 2 legs"
    GROUP_TICKETS ||--o{ OPEN_SEATS_SLOTS : "soft-holds via"
    USERS_AGENTS ||--o{ OPEN_SEATS_SLOTS : "allocates"
    GROUP_TICKETS ||--o{ TICKET_BOOKINGS : "booked into"
    USERS_AGENTS ||--o{ TICKET_BOOKINGS : "owns"
    TICKET_BOOKINGS ||--|{ BOOKING_PASSENGERS : "lists"
    USERS_AGENTS ||--o{ AGENT_LEDGER_ENTRIES : "tracks balance"
    TICKET_BOOKINGS ||--o{ AGENT_LEDGER_ENTRIES : "posts debit/credit"
    USERS_AGENTS ||--o{ AGENT_NOTIFICATIONS : "receives"
    UPSTREAM_CRM_UMRAH_GROUP ||--|{ UPSTREAM_CRM_UMRAH_PACKAGE : "15 hotel tiers each"
    USERS_AGENTS ||--o{ UMRAH_API_BOOKINGS : "submits"
    UPSTREAM_CRM_UMRAH_PACKAGE ||--o{ UMRAH_API_BOOKINGS : "references UUID"
```

---

## 2. Engine A (Group Tickets) Seat-Hold & Booking State Machine

```mermaid
stateDiagram-v2
    [*] --> TicketListed : GET /agents/book-group-tickets or POST /agents/filter-groups
    TicketListed --> DetailOpened : GET /agents/book-tickets/booking-details/<encryptedId>
    note right of DetailOpened
        Server injects plaintext ticket_id (= group_id),
        live var av = Number(N), and pre-allocates
        integer open_seats_slot (e.g. 30985).
    end note

    DetailOpened --> SeatSoftHeld : blur(#adults) -> POST /agents/check-seats-available
    note right of SeatSoftHeld
        timeToRefresh = 2 * quantity minutes (default 10m).
        Seats soft-locked on open_seats_slot.
    end note

    SeatSoftHeld --> ReleasedToPool : Timer expiry OR window.onbeforeunload -> POST /agents/release-seats
    ReleasedToPool --> TicketListed : location.reload()

    SeatSoftHeld --> PendingOrOnHold : POST /agents/submit-ticket-booking (id=myForm)
    PendingOrOnHold --> OnHoldPartial : POST /agents/adjust_payment_booking (partial deposit)
    PendingOrOnHold --> CreditGiven : Admin grants agency credit
    PendingOrOnHold --> Confirmed : Full settlement verified -> PNR issued
    OnHoldPartial --> Confirmed : Balance settled
    CreditGiven --> Confirmed : Credit settled
    PendingOrOnHold --> Cancelled : POST /agents/cancel_booking OR syotimer expiry
    OnHoldPartial --> Cancelled : Expiry / admin cancel
```

---

## 3. Hidden Schema Artifacts Discovered Forensically

1. **Encrypted URL ID vs Plaintext Integer `ticket_id` (`group_tickets.id`)**:
   - The list table masks `group_tickets.id` inside a Laravel `Crypt::encrypt()` Base64 JSON blob (`{iv, value, mac, tag}`), but `booking-details/<encryptedId>` echoes the raw integer in `<input type="hidden" name="ticket_id" value="12982">` and JS `group_id: '12982'`.
   - Observed IDs span `12230` (`ISB-DMM` `9P 710`) through `14445` (`ISB-RUH` `RX 662`) — confirming roughly `~14,500` cumulative group-ticket blocks created over the portal's lifetime, closely matching the **`11,574` distinct PNRs** leaked in `<select name="pnr_num">`.
2. **Stored-but-Suppressed `child_price_pkr` & `infant_price_pkr` Columns**:
   - Every single one of the `5` captured `booking-details/<encryptedId>` HTML files renders commented-out Blade lines containing real database values (e.g., `// var childPriceInput = '84000';`, `// var infantsPriceInput = '34000';` on SalamAir `ticket_id = 13496`, and `// var childPriceInput = '184000';`, `// var infantsPriceInput = '35000';` on Saudia `ticket_id = 14362`), proving the MySQL `group_tickets` table still stores numeric child and infant tariffs even though SkyPass disabled online child/infant pricing (`Child: N/A`, `Infant: Price On Call`).
3. **Un-Deduplicated `airlines_list` Query Leak**:
   - `POST /agents/filter-groups` executes a `JOIN airlines ON ...` without `DISTINCT`, emitting `238` raw `{ id, name, image, order, route }` objects (`1` per flight row). Notably, the `order` column holds the **2-character IATA carrier code** (`SV`, `G9`, `PF`, `9P`, `FZ`, `XY`, `PK`, `OV`, `F3`, `RX`) rather than a numeric sort order!
4. **Composite `group_oid` MD5 Suffix (`<uuidv4>-<32-hex-md5>`)**:
   - On `/agents/book-umrah-packages-api` cards and `/group/<group_oid>/pdf` links, SkyPass's Laravel bridge appends a 32-hex MD5 suffix (`14` distinct suffixes observed across `195` groups, led by `11be962ffbc68ce15465bf0fc0ff8239` on `88` cards and `6b005fc2af378ca9d250fffeccfce487` on `34` cards) to the upstream Arch Tech XPO UUIDv4 `group_oid` — whereas `/booking-details/<roomType>/<package_oid>/<group_oid>/<total_seats>` strips the suffix and passes the bare 36-char UUIDv4 directly to the upstream CRM API!

---

## 4. Offline Schema Comparison: SkyPass Umrah API vs Rahimia vs Jinnah/FUP (Arch Tech eTravel CRM Lineage)

Because SkyPass's Engine B uses **DevExpress XPO UUIDv4 `Oid`s** (`group_oid`, `package_oid`) and **`UP-*` package codes** (`UP-110183`), we compared its data model offline against the two other Arch Tech (`archerpsoftware.com`) eTravel CRM deployments already documented in `web/docs/vendors/`: **Rahimia (`rahimiagroup.pk`)** and **Jinnah/FUP (`fullumrahpackage.com`)**.

| Schema / Domain Axis | SkyPass Umrah API (`skypass.pk` Engine B) | Rahimia (`rahimiagroup.pk`) | Jinnah / FUP (`fullumrahpackage.com`) |
| :--- | :--- | :--- | :--- |
| **Underlying Commercial ERP** | **Arch Tech eTravel CRM** (consumed via server-side API bridge into Laravel Blade) | **Arch Tech eTravel CRM** (direct ASP.NET WebForms + DevExpress XPO) | **Arch Tech eTravel CRM** (wrapped in invoXol Next.js facade behind Cloudflare) |
| **Primary Key Architecture** | UUIDv4 `group_oid` (+ Laravel `-<md5>` suffix on cards/PDF) + UUIDv4 `package_oid` | DevExpress XPO UUIDv4 `Oid` + `UG-100908..101127` / `UP-101xxx` | DevExpress XPO UUIDv4 `oid` + `UG-101xxx` / `UP-118xxx` |
| **Observed `UP-*` Code Range** | **`UP-110183`** (on `dompdf 2.0.3` PDF Title) | `UP-101xxx` (`305` active rows) | `UP-118xxx` (`3,443` active rows) |
| **Carrier Naming Convention** | `PK-Pakistan International`, `SV-Saudi Arabian Airlines`, `9P-FLY-JINNAH`, `PF-Air Sial`, `XY-Flynas`, `FZ-Flydubai` | `SV-Saudi Arabian Airlines`, `9P-FLY-JINNAH` *(identical `IATA-NAME` convention!)* | `SV` / `Saudi Arabian Airlines`, `PK`, `PA` *(split by Next.js transformer)* |
| **Passenger Booking Fields** | `family_head`, `family_name`, `first_name`, `passport_no`, `gender`, `dob`, `issue_date`, `expiry_date` | `FamilyHead`, `SurName`, `GivenName`, `PassportNo`, `Gender`, `DOB`, `IssueDate`, `ExpiryDate` *(1:1 eTravel CRM parity!)* | Public lead capture only (`POST /api/inquiries`) |
| **Pricing Rounding Signature** | **100% exact multiples of `500 PKR`** (`0` or `500` mod 1000 across all `11,310` non-zero prices) | Multiples of `500` / `1,000 PKR` | **100% `...99 PKR`** psychological endings (`225,099`–`439,899`) |
| **CWB & Infant Pricing** | CWB: `206,000` (7) / `220,000` (188); Infant: **`75,000` flat** (`195/195`) | Variable per package | CWB: `210,000`; Infant: `75,000` |
| **Hotel Set Overlap** | `5` live Makkah + `4` live Madinah (`WEDAM SIX`, `MASARAT GOLDEN`, `HAMOUDA AL MASI`, `HAMOUDA NEBRAS 1&2`, etc.) | **`0 / 9` shared hotels** with SkyPass | **`0 / 9` identical DB records** (`1` shared real-world building `LAND PREMIUM / LOLO TOHEED` vs `LOLO TAUHEED`, contracted independently) |
| **Gateway / Airline Profile** | `6` airlines (`SV`, `9P`, `PK`, `PF`, `XY`, `FZ`), `7` sectors (`ISB`, `LHE`, `SKT`, `MUX`, `PEW`, `LYP-JED`, `LYP-DXB-MED`), **`0` `KHI`** | `2` airlines (`SV`, `9P`), `4` sectors (`LHE`, `ISB`, `MUX`, `KHI`) | `3` airlines (`SV`, `PK`, `PA`), `3` sectors (`LHE`, `KHI`, `MUX`), **`0` `ISB`/`PEW`/`SKT`/`LYP`** |
| **Lineage Verdict** | **INDEPENDENT THIRD ARCH TECH eTRAVEL CRM TENANT** | Independent Tenant #1 | Independent Tenant #2 |

**Bottom Line**: SkyPass's Umrah Packages API is **NOT** mirrored from `fullumrahpackage.com` (Jinnah) and **NOT** mirrored from `rahimiagroup.pk` (Rahimia). It is an **independent third Arch Tech eTravel CRM wholesaler tenant** (likely a northern-Punjab/Islamabad Umrah consolidator given `ISB: 81` + `LHE: 59` + `SKT: 16` + `PEW: 12` + `LYP: 13` and `0` Karachi flights) bridged into SkyPass's Laravel portal via API.
