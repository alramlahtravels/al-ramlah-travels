# 09 — Master Reference Catalogs (Corporate Banks, Sabre Airports & Airlines, Group Schedule Patterns, Calculator Rates, Registration Codes & Contamination Roster)

> **Source Integrity**: 100% verbatim offline extraction from our live read-only forensic capture (2026-12-28) across `/newusers/bank-details.php`, `/newusers/pay_payments.php`, `/flights/ajax_airlines.php`, `/flights/snrd.php`, `/umrah-group-booking.php`, `/all-departure.php`, `/umrah_calculator.php`, `/transport.php`, `/trate.php`, `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/agent-registration-new.php`, `/index.php`, and `/newusers/all-bookings.php`.
> **Redaction Compliance**: All bank account numbers, IBANs, live airline PNRs, ledger `acc_id` values, and personal mobile numbers are strictly replaced with `<REDACTED>`.

---

## 1. Corporate Bank Accounts (`2` Entries — `/newusers/bank-details.php` & `/newusers/pay_payments.php`)

Matched 1:1 between `/newusers/bank-details.php` and `<select name="bank">` IDs `1..2` on `/newusers/pay_payments.php`. Only **`bank_id=1`** is a real settlement account; `bank_id=2` is a zeros placeholder entry.

| `bank_id` | Bank Label (Verbatim) | Account Title (Verbatim) | Account No. | IBAN | Branch Address (Verbatim) | Operational Status |
| :-: | :--- | :--- | :---: | :---: | :--- | :--- |
| **`1`** | `MEEZAN BANK` | `AMAAR SHOAIB TOURS & TRAVELS PVT LTD` | `<REDACTED_ACCOUNT>` | `<REDACTED_IBAN>` | `MAIN BOULEVARD GULBERG LAHORE` | **Active Primary Settlement Account** |
| `2` | `ALL BANKS` *(Placeholder)* | `AMAAR SHOAIB TOURS & TRAVELS` | `<REDACTED_ZEROS_PLACEHOLDER>` | `<REDACTED_ZEROS_PLACEHOLDER>` | `UG : 5,6 EDEN HEIGHTS` | **Placeholder Entry — Exclude from Finance SOPs** |

---

## 2. Live Sabre GDS Featured Airports (`8` Entries — `POST /flights/ajax_airlines.php` `dd=1`)

Returned as the default instant-pick airport catalog (`dd=1`, `1,484 B`). **CRITICAL**: Live search (`dd=0`) returned empty `{"code":[],"label":[]}` for both `JED` and `Jeddah` during our live read-only capture (2026-12-28) — international/Saudi IATA codes MUST be supplied directly by the caller.

| # | IATA | Airport Name (Verbatim) | City | Country |
| :-: | :-: | :--- | :--- | :--- |
| 1 | `KHI` | `Quaid E Azam International` | Karachi | Pakistan |
| 2 | `LHE` | `Allama Iqbal International` | Lahore | Pakistan |
| 3 | `ISB` | `Islamabad International` | Islamabad | Pakistan |
| 4 | `LYP` | `Faisalabad International` | Faisalabad | Pakistan |
| 5 | `UET` | `Quetta International` | Quetta | Pakistan |
| 6 | `PEW` | `Peshawar International` | Peshawar | Pakistan |
| 7 | `MUX` | `Multan International Multan Pakistan` *(city/country concatenated)* | Multan | Pakistan |
| 8 | `SKT` | `Sialkot International` | Sialkot | Pakistan |

---

## 3. Master Airline Directories (Group Boards vs. Live Sabre GDS/NDC)

### 3.1 Group Ticket Filter Dropdowns (`/umrah-group-booking.php` `10` Carriers vs. `/all-departure.php` `8` Carriers)
| # | Verbatim Airline Label | Canonical IATA | On `/umrah-group-booking.php`? | On `/all-departure.php` Sidebar? | Live Blocks (`2026-12-28`) |
| :-: | :--- | :-: | :-: | :-: | --: |
| 1 | `SAUDI ARABIAN AIRLINES` | `SV` | Yes | Yes | **`27`** *(100% of live inventory)* |
| 2 | `SALAM AIR` | `OV` | Yes | Yes | `0` |
| 3 | `SERENE AIR` | `ER` | Yes | Yes | `0` |
| 4 | `AIR SIAL` | `PF` | Yes | Yes | `0` |
| 5 | `AIRBLUE` | `PA` | Yes | Yes | `0` |
| 6 | `FLY JINNAH` | `9P` | Yes | Yes | `0` |
| 7 | `PIA` | `PK` | Yes | Yes | `0` |
| 8 | `AIR CANADA` | `AC` | Yes | Yes | `0` |
| 9 | `AIR ARABIA` | `G9` | Yes | No | `0` |
| 10 | `JAZEERA AIRWAYS` | `J9` | Yes | No | `0` |

### 3.2 Live Sabre GDS + Sabre NDC Carriers Observed (`11` Carriers — `LHE → JED`, `2027-01-20`)
`OV` (SalamAir · `2` EDIFACT) · `XY` (Flynas · `5` EDIFACT) · `PK` (PIA · `5` EDIFACT incl. `SV`/`XY`/`ET`/`EK` interlines) · `WY` (Oman Air · `2` EDIFACT) · `X1` (Hahn Air / `X1` · `2` EDIFACT) · `GF` (Gulf Air · `2` EDIFACT) · `RJ` (Royal Jordanian · `3` EDIFACT) · `EY` (Etihad Airways · `3` EDIFACT) · `EK` (Emirates · `10` Sabre NDC *[broken `snrd.php` price]*) · `QR` (Qatar Airways · `13` Sabre NDC *[broken `snrd.php` price]*) · `SV` (Saudia · `3` Direct Sabre NDC *[broken `45,852` vs true `221,792` Business Basic `C(I)`]*).

---

## 4. Saudia Umrah Group Flight Schedule Patterns & Upstream Supplier (`27` Blocks)

All `27` blocks are supplied by **`ALTAQWA TRAVELS` (`agentId = 53`)** on **Saudia (`SV`)**, departing `2026-12-31` → `2027-02-27` (`357` avail / `536` total seats; Child `181k–190k`; Infant `32,000` flat).

| Derived Sector | Normalized Flight Pattern | Legs | Blocks | Desktop OB (`HH:MM`) | Desktop IB (`HH:MM`) | Durations (Days) | Baggage |
| :--- | :--- | :-: | --: | :--- | :--- | :--- | :--- |
| `LHE-JED-LHE` | `SV733 / SV732` | 2 | **2** | `18:10–21:45/21:50` | `09:50–16:30` | `21d` (2) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV733 / SV738` | 2 | **2** | `18:10–21:50` | `17:15–23:55` | `13d` (1), `21d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV733 / SV734` | 2 | **1** | `18:05–21:45` | `03:05–09:45` | `21d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV735 / SV738` | 2 | **2** | `11:25–15:05` | `17:15–23:55` | `21d` (2) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV735 / SV732` | 2 | **1** | `11:25–15:15` | `10:05–16:45` | `21d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV735 / SV734` | 2 | **1** | `11:25–15:05` | `03:05–09:45` | `15d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV737 / SV738` | 2 | **3** | `20:35–00:15` / `21:15–00:55` | `17:15–23:55` | `15d` (1), `17d` (1), `20d` (1) | `46 / 46 KG` (2); **`23 / 46 KG`** (`AG-1230`) |
| `LHE-JED-LHE` | `SV737 / SV734` | 2 | **3** | `20:35–00:05/00:15` | `03:05–09:45` | `15d` (2), `21d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV737 / SV732` | 2 | **1** | `20:35–00:15` | `10:05–16:45` | `15d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV739 / SV734` | 2 | **2** | `01:35–05:15` | `03:05–09:45` | `14d` (1), `15d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV739 / SV738` | 2 | **2** | `01:35–05:15` | `17:15–23:55` | `12d` (1), `14d` (1) | `46 / 46 KG` |
| `LHE-JED-LHE` | `SV739 / SV732` | 2 | **1** | `01:35–05:15` | `09:50–16:30` | `21d` (1) | `46 / 46 KG` |
| **`LHE-JED-LHE` *(via `RUH`)*** | **`SV733 / SV1022 / SV736`** | **3** | **2** | `18:25–22:05` | `08:00–09:40` + `13:20–19:10` *(typo `18:55–18:45` on `AG-1284`!)* | `15d` (1), `28d` (1) | `46 / 46 / 46 KG` |
| **`LHE-JED-LHE` *(via `RUH`)*** | **`SV739 / SV1022 / SV736`** | **3** | **1** | `01:35–05:15` | `08:00–09:40` + `13:20–19:10` | `28d` (1) | `46 / 46 / 46 KG` |
| **`MUX-JED-MUX`** | **`SV801 / SV800`** | 2 | **3** | `16:35–19:55` | `08:35–14:55` | `21d` (1), `28d` (2) | `46 / 46 KG` |

---

## 5. Live Umrah Calculator Master Rates & Residual Hotel Artifacts

### 5.1 Live Calculator Rates (`/umrah_calculator.php`, `/transport.php`, `/trate.php`)
| Entity Type | DB ID | Name / Route (Verbatim) | Currency | Leaked Buy Rate | Selling Rate | Margin | Status |
| :--- | :-: | :--- | :-: | --: | --: | --: | :--- |
| **City** | `57` | `MAKKAH` | — | — | — | — | `0` Private & `0` Sharing hotels via `/ajax_index.php` |
| **City** | `58` | `MADINA` | — | — | — | — | `0` Private & `0` Sharing hotels via `/ajax_index.php` |
| **Visa** | `1` | `Umrah` (`1,Umrah` — Adult & Child identical) | `SAR` | **`485.00`** | **`500.00`** | `+15.00 SAR` | **Live** (wholesale leaked in DOM `AST-SEC-07`) |
| **Transport** | `1` | `Sharing Bus` → `jed mak med mak jed` | `SAR` | **`65.00`** | **`85.00`** | `+20.00 SAR` | **Live** (wholesale leaked by `/trate.php` `AST-SEC-07`) |

### 5.2 Residual Standalone Hotel Dropdown Artifacts (`0` Live Rate Rows)
| Page | Residual Hotel Option | Distance Options (m) | Rating Options | Live Rate Rows |
| :--- | :--- | :--- | :--- | :-: |
| `/makkah-hotels-rates.php` | `Badar Al Masa` | `600.00`, `200.00` | `1★`–`5★` | **`0`** *(confirmed via `POST` filter too)* |
| `/madina-hotels-rates.php` | `kayan al masi` | `600.00`, `200.00` | `1★`–`5★` | **`0`** |

---

## 6. Portal Enums, Registration Country Codes (`239`), Homepage Posters & White-Label Contamination

### 6.1 Back-Office Enums
- **Group Booking Categories (`/newusers/all-bookings.php` `group_cat`)**: `ONE WAY GROUP`, `UMRAH GROUP`, `UAE ONE WAY GROUP` (note `dep_date` renders `3×` broken `01 Thu Jan 1970` options).
- **Umrah Calculator Booking Types (`/newusers/all-umrah_booking.php` `type`)**: `private` (`Private`), `sharing` (`Sharing`).
- **Payment Receipt Statuses (`/newusers/pay_payments.php` `trash`)**: `2` (`Select Status`), `1` (`Un-Posted`), `0` (`Posted`).
- **Passenger Titles (`type[]` / `human_type[]`)**: Adult (`1`: `Mr`, `Mrs`, `Ms`) · Child (`2`: `Mstr`, `Miss`) · Infant (`3`: `INF`).
- **Agent Registration Dialing Codes (`/agent-registration-new.php` `country_code`)**: **`239` international dialing codes** (`AFGHANISTAN | 93` through `ZIMBABWE | 263`, including `PAKISTAN | 92`, `SAUDI ARABIA | 966`, `UNITED ARAB EMIRATES | 971`). **Data Quirk**: `6` territories map to invalid `value="+0"` (`ANTARCTICA`, `BOUVET ISLAND`, `FRENCH SOUTHERN TERRITORIES`, `HEARD ISLAND AND MCDONALD ISLANDS`, `PITCAIRN`, `SOUTH GEORGIA AND THE SOUTH SANDWICH ISLANDS`).

### 6.2 Homepage Static Marketing Posters (`/index.php` — `6` Cards)
1. `5 Star Umrah Group - 9 July - 18 July 2026 (Hilton Suites / Dar Al Eman Al Haram)` *(expired brochure graphic)*
2. `3 Months Umrah Visa (On Urgent Basis)`
3. **`All Airlines Discount (Upto 5% OFF)`** *(static image ONLY — zero structured commission slabs or automatic deductions anywhere on portal!)*
4. `Only Umrah Visa (Available On Urgent Basis)`
5. `Study in the UK (Free Consultation)`
6. `Bahrain 1 Year Multiple Entry Visa`

### 6.3 Seven-Agency White-Label Contamination Roster (`24` External Hosts Total)
`1. faizantravels.pk` (`113` hits — loader GIFs on `snrd.php`) · `2. agent1.pk` (`61` hits — live external JS on `/flights/*`, `/all-visas.php` title + `4` live redirects, `/compact_view.php` profile link) · `3. Fly Etimad` (`10` hits — entire `/about-us.php`) · `4. flypakistan.pk` (`4` hits — commented `/flights/*` footer) · `5. b2b-kpttravels.com` / `Kahror Pacca` (`3` hits — loader GIF & `alt`) · `6. razzartravel.com` (`1` hit — AirBlue RT JS redirect on `snrd.php`) · `7. aryantravelagency.com` (`1` hit — FlyDubai RT JS redirect on `snrd.php`), atop **Journey Online (`journeyonline.pk`, `84` hits across `41` pages)** and **`5` conflicting jQuery versions** loaded simultaneously on `/airline-groups.php`.

---

## 7. Corporate & Account Metadata (`amaarshoaibtoursportal.com`)

| Attribute | Verbatim Extracted Value |
| :--- | :--- |
| **Corporate Entity / Portal Title** | `Amaar Shoaib Tours & Travels (Pvt) Ltd` / `Amaar Shoaib Travels` *(misspelled `"Ammar Shoaib"` on `/flights/*`)* |
| **Head Office Address & Coords** | `UG 05-6, Eden Heights, Jail Road, Lahore, Pakistan` *(Google Maps embed: `31.534405, 74.343571`)* |
| **Corporate Landline & Email** | `042-35786835 / 042-35786834` · `amaarshoaib7860@gmail.com` |
| **Named Support Staff** | `Abdul Wahab`, `Umair`, `Tariq Anwar` *(all personal mobile numbers strictly `<REDACTED_MOBILE>`)* |
| **Hosting & Software Lineage** | Bluehost Shared Hosting (`Apache`, `shared.bluehost.com`) — Journey Online PHP/MySQL ERP + Agent1 Sabre GDS/NDC (`/flights/`) |
| **Account Under Audit** | `Al Ramlah Travels` (`Muhammad Ismail`, `ismail@alramlahtravels.com`, Agent Code `1010`, `0 Cr` balance, `0` credit limit, `0` bookings) |
