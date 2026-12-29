# 05 — Inferred Database & Domain Model (Journey Online PHP/MySQL ERP + Agent1 Sabre GDS/NDC)

By correlating `.booknow` `data-*` attributes and `#form_submit` `19` hidden `<input>` fields on `/umrah-group-booking.php` and `/all-departure-umrah.php`, `<article>` wholesale-vs-selling attributes on `/airline-groups.php`, `#sector_form` `20` inputs on `/make-booking.php`, `POST /ajax_view_detail.php`, `POST /ajax-book1.php`, live calculator schemas on `/umrah_calculator.php` (`cities`, `visas`, `transport`, `trate.php`), `/newusers/pay_payments.php` (`bank` IDs `1..2`, `trash` statuses), `/newusers/all-bookings.php` (`group_cat` enum), AND the `/flights/*` Sabre GDS+NDC session search slots (`s_id`/`count_id`), `bk_id` composite tokens (`{bin}_{idx}_{opt}_{Sabre|NDC}`), `41`-field EDIFACT (`thankyou.php`) vs `31`-field NDC (`thankyou_ndc.php` with `trxID`/`offers_id`/`offers_item_id`) checkout forms, we reconstruct Amaar Shoaib Tours' relational MySQL and PHP session-state model from our live read-only forensic capture (2026-12-28).

---

## 1. Reconstructed Entity-Relationship Diagram

```mermaid
erDiagram
    ACCOUNTS_LEDGER_MASTER ||--o{ AGENTS : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ LEDGER_ENTRIES : "acc_id"
    ACCOUNTS_LEDGER_MASTER ||--o{ PAYMENT_RECEIPTS : "acc_id"
    BANK_ACCOUNTS ||--o{ PAYMENT_RECEIPTS : "bank_id"

    AGENTS ||--o{ GROUP_BOOKINGS : "agent_id"
    AGENTS ||--o{ SABRE_FLIGHT_BOOKINGS : "agent_id"
    AGENTS ||--o{ UMRAH_CALC_BOOKINGS : "agent_id"

    GROUP_SUPPLIERS ||--o{ FIX_DEPARTURES : "agent_id (53)"
    SECTORS_MASTER ||--o{ FIX_DEPARTURES : "sector_id (hardcoded 4!)"
    FIX_DEPARTURES ||--o{ FIX_DEPARTURE_LEGS : "fix_dep_id (2 or 3 legs)"
    FIX_DEPARTURES ||--o{ GROUP_BOOKINGS : "fix_dep_id"
    GROUP_BOOKINGS ||--o{ GROUP_BOOKING_PAX : "booking_id"

    CALC_CITIES ||--o{ CALC_HOTELS : "city_id (57/58)"
    CALC_VEHICLES ||--o{ CALC_TRANSPORT_ROUTES : "vehicle_id (1)"
    CALC_VISAS ||--o{ UMRAH_CALC_BOOKINGS : "visa_id (1)"

    SABRE_SEARCH_SESSIONS ||--o{ SABRE_CACHED_OFFERS : "s_id / count_id"
    SABRE_FLIGHT_BOOKINGS ||--o{ SABRE_FLIGHT_SEGMENTS : "booking_id"
    SABRE_FLIGHT_BOOKINGS ||--o{ SABRE_FLIGHT_PAX : "booking_id"

    ACCOUNTS_LEDGER_MASTER {
        int acc_id PK "Blank on 0-row account; exposed in ledpdf.php?acc_id="
        string acc_title "Al Ramlah Travels"
        decimal total_debit_pkr "0"
        decimal total_credit_pkr "0"
        decimal balance_pkr "0 Cr"
        decimal credit_limit_pkr "0"
    }

    AGENTS {
        int user_id PK "Internal agent PK"
        int acc_id FK "Ledger account PK"
        string ag_code UK "1010 (assigned post-signup; NOT required on login!)"
        string name "Al Ramlah Travels"
        string email UK "csemail login identifier"
        string password_hash "cspass (password-only, 0 2FA/CAPTCHA)"
        string first_name "Muhammad Ismail"
        string last_name
        string now_phone "REDACTED"
        string now_city
        string now_country "Pakistan"
        string ntn "Hidden update_query.php field"
        string stn "Hidden update_query.php field"
        tinyint activation "0=Deactive, 1=Activate"
    }

    GROUP_SUPPLIERS {
        int agent_id PK "53 = ALTAQWA TRAVELS (27/27 blocks)"
        string supplier_name "Leaked in data-sup on airline-groups & all-departure-umrah"
    }

    SECTORS_MASTER {
        int sector_id PK "4 = Lahore-jeddah-Lahore (ONLY option in filter!)"
        string sector_code "LHE-JED-LHE (hardcoded on airline-groups even for MUX!)"
    }

    FIX_DEPARTURES {
        int fixid PK "1215..1286 (27 active); display AG-{fixid}; === TFC amaar-shoaib id!"
        int agent_id FK "53 (ALTAQWA TRAVELS, 27/27)"
        int sector_id FK "4 (causes LHE-JED-LHE bug on MUX rows)"
        string group_cat "UMRAH GROUP (27) | ONE WAY GROUP (0) | UAE ONE WAY GROUP (0)"
        string group_name "SAUDI ARABIAN AIRLINES-{LHE-JED-LHE | MUX-JED-MUX | LHE-JED-RUH-LHE}"
        string airline "SAUDI ARABIAN AIRLINES (27/27)"
        date dep_date "2026-12-31..2027-02-27 (+ stray 2028-07-23 in dropdown)"
        int days "12 | 13 | 14 | 15 | 17 | 20 | 21 | 28"
        string currency "PKR"
        decimal reo "1"
        int price "Sell adult PKR (179500..191000); SWAPPED on airline-groups.php!"
        int adult_pkr "Leaked wholesale cost (177000..190000); spread -5500..+8000"
        int pchild "Sell child PKR (181000..190000; 183k > 179.5k inversion on 1230!)"
        int child_pkr "Leaked wholesale child cost (177000..190000)"
        int pinfant "Sell infant PKR (32000 fixed on 27/27)"
        int infant_pkr "Wholesale infant cost (32000 fixed on 27/27)"
        int tot_seats "10..40 (Sum = 536)"
        int ava_seats "1..35 (Sum = 357; Sold = 179)"
        tinyint seat_check "1"
        string pnr_1 "REDACTED_PNR (6-char live SV PNR leaked in DOM on 27/27)"
        string pnr_2 "Empty"
    }

    FIX_DEPARTURE_LEGS {
        int id PK
        int fix_dep_id FK "2 legs (24 blocks) | 3 legs via RUH (3 blocks: 1284, 1273, 1272)"
        tinyint leg_no "1 (OB) | 2 (IB or JED-RUH) | 3 (RUH-LHE)"
        string flight_no_raw "SV:733, SV:735, SV:737, SV:739, SV:732, SV:734, SV:738, SV:801, SV:800, SV:1022, SV:736"
        date flight_date "2026-12-31..2027-03-25"
        string route "LHE-JED | JED-LHE | MUX-JED | JED-MUX | JED-RUH | RUH-LHE"
        time dep_time "Desktop HH:MM (Mobile .one-third corrupts 27/27 to HH00!)"
        time arr_time "Desktop HH:MM (AG-1284 leg 3 typo: 18:55 -> 18:45!)"
        string baggage "46-KG Baggage (26/27) | 23-KG OB / 46-KG IB (AG-1230 only)"
    }

    GROUP_BOOKINGS {
        int booking_id PK
        int fix_dep_id FK
        int agent_id FK
        int no_of_seat "BUG in make-booking.php JS deducts infants from seat cap!"
        decimal adult_price "Client-editable hidden input (AST-SEC-04)"
        decimal child_price "Client-editable hidden input"
        decimal infant_price "Client-editable hidden input"
        datetime payment_deadline "Renders epoch 0: Thu 01 Jan 1970 05:00 PKT"
        string status "reserved | confirmed | cancelled"
    }

    GROUP_BOOKING_PAX {
        int id PK
        int booking_id FK
        tinyint human_type "1=Adult | 2=Child | 3=Infant"
        string title "Mr | Mrs | Ms | Mstr | Miss | INF"
        string given_name
        string sur_name
        string pass_no
        date dob
        date doe
    }

    CALC_CITIES {
        int city_id PK "57=MAKKAH, 58=MADINA"
        string city_name
    }

    CALC_HOTELS {
        int hotel_id PK "0 live rows; dropdown artifacts Badar Al Masa & kayan al masi"
        int city_id FK
        string room_type "private | sharing"
        decimal distance_m "200.00 | 600.00"
    }

    CALC_VISAS {
        int visa_id PK "1=Umrah"
        string currency "SAR"
        decimal adult_buy "485 SAR (leaked in DOM)"
        decimal adult_sell "500 SAR (+15 SAR)"
        decimal child_buy "485 SAR"
        decimal child_sell "500 SAR"
    }

    CALC_VEHICLES {
        int vehicle_id PK "1=Sharing Bus"
        string vehicle_name "Sharing Bus"
    }

    CALC_TRANSPORT_ROUTES {
        int id PK
        int vehicle_id FK "1"
        string route_label "jed mak med mak jed"
        decimal rate_buy_sar "65.00 SAR (leaked by /trate.php)"
        decimal selling_rate_sar "85 SAR (+20 SAR)"
    }

    UMRAH_CALC_BOOKINGS {
        int id PK
        int agent_id FK
        int visa_id FK
        string room_row_type "private | sharing"
        decimal total_sar
    }

    SABRE_SEARCH_SESSIONS {
        int s_id PK "Session slot 1..N returned by POST find-flight.php"
        tinyint type "0=OW | 1=RT | 2=Multi-City"
        string cabin "Economy | Business | First-Class"
        string origin_csv "Comma-prefixed e.g. ,LHE"
        string destination_csv "Comma-prefixed e.g. ,JED"
        string dep_date_csv "Comma-prefixed e.g. ,2027-01-20"
        int adult
        int child
        int infant
        tinyint brand "1=branded fares"
    }

    SABRE_CACHED_OFFERS {
        string bk_id PK "0_{idx}_{opt}_{Sabre|NDC}"
        int s_id FK
        string channel "Sabre (24 itins / 47 opts) | NDC (26 itins / 66 opts)"
        string airline_code "OV|XY|PK|WY|X1|GF|EK|QR|RJ|SV|EY"
        string fare_basis "Populated on Sabre EDIFACT; empty on NDC"
        string trx_id "Sabre NDC UUID (on booking_detail.php)"
        string offers_id "Sabre NDC offer ID"
        string offers_item_id "Sabre NDC offer item ID"
        decimal snrd_price_pkr "Accurate on EDIFACT; CORRUPT partial tax on NDC!"
        decimal detail_price_pkr "Authoritative re-price on booking_detail.php"
        string detail_cabin "Y(H) on EDIFACT; C(I) Business leak on SV NDC!"
    }

    SABRE_FLIGHT_BOOKINGS {
        int booking_id PK
        int agent_id FK
        string channel "Sabre -> thankyou.php | NDC -> thankyou_ndc.php"
        string pnr_locator "REDACTED_PNR"
        decimal total_pkr
        string status "booked | cancelled"
    }

    SABRE_FLIGHT_SEGMENTS {
        int id PK
        int booking_id FK
        string airline_code
        string flight_no
        string class_cabin "Y | C"
        string sub_class "H | I"
        string depart_iata
        string arr_iata
        datetime depart_dt
        datetime arr_dt
        string baggage "1 PC | 2 PC"
        string meal
    }

    SABRE_FLIGHT_PAX {
        int id PK
        int booking_id FK
        string title "Mr. | Mrs. | Miss."
        string gender "Male | Fe-Male"
        string given_name
        string surname
        date dob
        string nationality
        string cnic
        string passport_no
        date passport_exp
    }

    BANK_ACCOUNTS {
        int bank_id PK "1=MEEZAN BANK, 2=ALL BANKS (zeros placeholder)"
        string bank_name
        string account_title
        string account_no "REDACTED"
        string iban "REDACTED"
        string branch_address
    }

    PAYMENT_RECEIPTS {
        int main_id PK
        int acc_id FK
        int bank_id FK "1..2"
        date c_date
        string description
        decimal amount_pkr
        string attach_path
        tinyint trash "1=Un-Posted | 0=Posted"
    }

    LEDGER_ENTRIES {
        int voucher_id PK
        int acc_id FK
        date dated
        string description
        decimal debit_pkr
        decimal credit_pkr
    }
```

---

## 2. Wholesale Spread, Upstream Supplier & Key Provenance

### 2.1 Single Upstream Wholesaler (`ALTAQWA TRAVELS`, `agentId = 53`) & Leaked Margin Spread
Every single one of Amaar Shoaib's **`27` live Saudia Umrah blocks** (`IDs 1215–1286`, `357` avail / `536` allocated seats, `179` sold) carries **`data-agentid="53"`** and **`data-sup="ALTAQWA TRAVELS"`**. Unlike Al-Saboor (where `adult_pkr === price` on `43/43` blocks), Amaar Shoaib leaks an active **wholesale-vs-selling spread** across `5 / 27` blocks:

| Spread Category | Blocks | IDs (`AG-*`) | Buying Cost (`adult_pkr`) | Selling Price (`data-price`) | Spread (`Sell - Buy`) | Operational Meaning |
| :--- | --: | :--- | --: | --: | --: | :--- |
| **Distress Liquidation (Below Cost)** | **2** | `AG-1230` (`31-Dec`, `2/11` seats), `AG-1249` (`13-Jan MUX`, `10/10` seats) | `185,000` / `183,000` | `179,500` / `181,000` | **`-5,500` / `-2,000 PKR`** | Near-departure clearance; **`AG-1230` also inverts Child (`183,000`) > Adult (`179,500`)** because admin discounted adult selling price without lowering `pchild`! |
| **Zero-Spread Pass-Through** | **22** | `1215–1284` (excl. 5 non-zero) | `183,000–190,000` | `183,000–190,000` | **`+0 PKR`** | Net pass-through over `ALTAQWA TRAVELS` cost. |
| **Positive Portal Markup** | **3** | `AG-1286` (`24-Jan`, `10/38` seats), `AG-1241` (`21-Feb`, `3/20`), `AG-1245` (`26-Feb`, `20/30`) | `177,000` / `190,000` | `185,000` / `191,000` | **`+8,000` / `+1,000` / `+1,000 PKR`** | Demonstrates why scraping `/airline-groups.php` (which puts wholesale `177k`/`190k` into `data-price`!) corrupts retail pricing! |

### 2.2 Three-Leg Connecting Return Routing (`LHE → JED → RUH → LHE`)
Three February 2027 blocks (`AG-1284` [`15-Feb`, 15d], `AG-1273` [`16-Feb`, 28d], `AG-1272` [`19-Feb`, 28d]) are **3-leg itineraries** returning from Jeddah to Lahore via a Riyadh (`RUH`) domestic+international connection (`SV:1022 JED-RUH` → `SV:736 RUH-LHE`). Note `AG-1284` leg 3 (`02MAR RUH-LHE`) also has a portal admin time typo (`18:55 → 18:45`, arrival 10 min before departure, vs `13:20 → 19:10` on `AG-1273`/`1272`).

### 2.3 Cross-Vendor Key Identity (`TFC amaar-shoaib` 100% Confirmed; SAER 100% Disproved)
- **`fixid === tour_id === AG-{fixid} === TFC amaar-shoaib id`**: `27 / 27` (`100.0%`) exact integer ID match (`1215–1286`) and `27 / 27` exact `+0 PKR` adult pass-through on TFC Tours' `amaarShoaib` (`source="amaar-shoaib"`) feed — while direct portal ingestion strictly outperforms TFC because TFC wipes `childPrice = 0` and `infantPrice = 0` (losing real `181k–190k` Child & `32k` Infant fares!) and omits total seat allocations (`536`).
- **SAER.PK Disproved (`0 / 27`)**: Zero integer ID or flight matches against either unsolved SAER portal (`portal_6a47f417cb7e30814815e0c9` `69` rows, `IDs 1893–2166`; `portal_6a5f38a5649a787125d1f929` `14` rows, `IDs 719–837`) — confirming Amaar Shoaib is **NOT** present in SAER.PK.

---

## 3. Four-Way Journey Online PHP Lineage Diff (`upsky.pk` vs `b2b-kpttravels.com` vs `alsaboorportal.com` vs `amaarshoaibtoursportal.com`)

| Architectural Dimension | `upsky.pk` (UpSky) | `b2b-kpttravels.com` (KPT) | `alsaboorportal.com` (Al-Saboor) | `amaarshoaibtoursportal.com` (Amaar Shoaib) |
| :--- | :--- | :--- | :--- | :--- |
| **Hosting / PHP Runtime** | Hostinger `hws` | Hostinger `hws` | Hostinger `hcdn` **Dual-PHP** (`EOL 5.6.40` + `8.5.14` `/flights/`) | **Bluehost Shared Hosting** (`Apache`, single PHP runtime, `.htaccess` soft-404 rewrite, `409 humans_21909` JS gate on `/contact-us.php`) |
| **Auth / 2FA / Cookies** | `ag_code` + email/pass, 0 2FA | `ag_code` + **mandatory TOTP 2FA** (24h) | `ag_code` + email/pass, 0 2FA, `HttpOnly; Secure`, Session Fixation | **Email + pass ONLY (no `ag_code`)**, 0 2FA/CAPTCHA, **`0` cookie flags**, Session Fixation, **`302` missing `exit;` body leaks (`AST-SEC-01`)** |
| **Back-Office Crash** | `/newusers/index.php` `200` | `/index.php` `500` crash | All `200` (`/umrah_calculator.php` `302` loop) | **`/newusers/index.php` HTTP `500` mid-render** (`12.7 KB` after card #3) |
| **Live Group Tickets** | `46–47` Umrah (`SV`+`PA`) | `66` Ticket-Only inside `/package2/` | `43` SV Umrah (`772/1,972` seats; `1 PKR` child/inf bug!) | **`27` SV Umrah (`357/536` seats; `100%` `ALTAQWA TRAVELS`; real Child `181k–190k` & Infant `32k`!; `3` 3-leg `RUH` returns)** |
| **Live Umrah Packages** | `299` combos (`-22k` `comtype=1`) | `594` combos (`-25k` offline) | `0` (`/package2/` empty) | **`0`** (`/package2/` & `/umrah-packages.php` soft-404 to `/index.php`) |
| **Live Calculator / Hotels** | `0` hotels, calc live | `37` live SAR hotels (`ROE 75`), calc live | `0` hotels, calc `302` broken | **`0` hotels (`Badar Al Masa` / `kayan al masi` empty), calc LIVE (`Umrah Visa 485/500 SAR`, `Sharing Bus 65/85 SAR`)** |
| **Live GDS Flight Engine** | Absent | Travelport GDS (`/flights/`, TOTP 2FA) | **Gondal Viaggi Sabre GDS + CLEAN Sabre NDC** (`PHP 8.5`, 31d JSON cal, live fare rules, MRZ OCR) | **Agent1/Journey Online Sabre GDS + BROKEN Sabre NDC** (`snrd.php` partial-price `45k` & Business-in-Economy leak + `+2h` duration bug; EDIFACT matches Al-Saboor to exact rupee!) |
| **Supply-Chain Provenance** | TFC `upsky` + SAER `portal_6a47f347` | Independent (`0` SAER) | SAER `portal_6a47f395` (`37/43` exact, `+0 PKR`) | **100% TFC `amaar-shoaib` (`27/27` exact IDs, `+0 PKR`) · `0/27` SAER disproved** |

---

## 4. Domain Lifecycles (Auth, Group Booking & Live Sabre GDS/NDC)

```mermaid
stateDiagram-v2
    state "Single-Session Auth & Broken Guard Lifecycle" as Auth {
        [*] --> PreAuth : "GET / -> 302 agent-login.php (mints PHPSESSID w/ 0 security flags)"
        PreAuth --> UnauthLeak : "GET /airline-groups.php (no cookie) -> 302 WITH 288.9 KB full body (AST-SEC-01!)"
        PreAuth --> Authenticated : "POST /agent-login.php (csemail + cspass -> 302 index.php, 0 Set-Cookie = Session Fixation)"
        Authenticated --> GroupBoards : "GET /umrah-group-booking.php (27 SV blocks) or /umrah_calculator.php"
        Authenticated --> SabreEngine : "GET /flights/ (Sabre EDIFACT GDS + NDC)"
        Authenticated --> AdminCrash : "GET /newusers/index.php -> HTTP 500 mid-render (other /newusers/* = 200)"
        GroupBoards --> [*] : "GET /logout.php"
    }
```

```mermaid
stateDiagram-v2
    state "Group Ticket Hold & Manual Bank Settlement" as GroupFlow {
        [*] --> CatalogFetch : "GET /umrah-group-booking.php (27 SV blocks, exact sell price + wholesale cost)"
        CatalogFetch --> BookingForm : "GET /make-booking.php?id=ID&grp=UMRAH%20GROUP (exact URL-encoded grp required!)"
        BookingForm --> ClientQuirks : "JS deducts infants from seat cap & shows 01 Jan 1970 deadline; editable hidden prices"
        ClientQuirks --> CommitHold : "POST /make-booking.php (#sector_form) OR POST /ajax-book1.php + #form_submit"
        CommitHold --> BankSlip : "IBFT to Meezan Bank -> POST /newusers/pay_payments.php (status Un-Posted)"
        BankSlip --> Settled : "Amaar Shoaib Accounts posts receipt -> voucher via /ticket-print.php"
        Settled --> [*]
    }
```

```mermaid
stateDiagram-v2
    state "Live Sabre GDS vs Sabre NDC Flow (/flights/ — On-Demand Only)" as SabreFlow {
        [*] --> SearchSubmit : "POST /flights/loading.php (15 fields, manual IATA since ajax_airlines dd=0 is empty)"
        SearchSubmit --> ShopExec : "POST /flights/find-flight.php -> JSON {exitcode:0, s_id:1} (6.18s)"
        ShopExec --> ResultsSSR : "GET /flights/snrd.php?s_id=1 (1.22 MB: 24 EDIFACT GDS + 26 broken NDC, +2h duration bug)"
        ResultsSSR --> EdifactDetail : "EDIFACT: GET booking_detail.php?bk_id=..._Sabre -> Exact price & true duration"
        ResultsSSR --> NdcReprice : "NDC: GET booking_detail.php?bk_id=..._NDC -> Reveals TRUE 4.8x price & true C(I) cabin!"
        EdifactDetail --> EdifactBook : "Manual Human Confirmation: POST /flights/thankyou.php (41 fields, localStorage.bookingLocks)"
        NdcReprice --> NdcBook : "Manual Human Confirmation: POST /flights/thankyou_ndc.php (31 fields + trxID/offers_id)"
        EdifactBook --> [*]
        NdcBook --> [*]
    }
```
