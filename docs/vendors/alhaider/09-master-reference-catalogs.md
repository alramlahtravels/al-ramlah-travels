# 09 — Verbatim Master Reference Catalogs (`alhaidertravel.pk`)

> **Purpose**: Single-source verbatim extraction of every master reference catalog from live read-only forensic capture (`2026-12-28`): all **`5` active airlines** with exact per-airline passenger validation flags, all **`9` active sectors** & `4` ticket categories, all **`8` corporate bank accounts** (strictly redacted), **auto-cancel hold slabs**, **all system status/type/title enums**, **Spatie RBAC roles & permissions**, the **`196`-entry nationality master** (`mod 7604`), official Faisalabad HQ contacts, Trade Partner notice modal, and official Postman API Bearer token tariff rules. Zero live passwords, cookies, CSRF/Bearer tokens, third-party PII, live PNRs, or bank account numbers appear anywhere in this file.

---

## 1. Active Airlines Master & Per-Airline Passenger Validation Matrix (`5` Carriers)

Extracted verbatim from `10-groups-all.json` (`filteredRecords[]`) and validated against `airlines-create` (`mod 4015`), `airlines-edit` (`mod 2346`), and `bookings-create` (`mod 3022`):

| `airline.id` | Verbatim `airline_name` | `short_name` (IATA) | `passenger_name_sequence` | Passport # | Issue Date (`DOI`) | Expiry Date (`DOE`) | Birth Date (`DOB`) | Nationality | Live Blocks | Orig Tranche (`no_of_pax`) | Live Avail Seats | `logo_url` (`https://www.alhaidertravel.pk/storage/...`) | `updated_at` (UTC) |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | ---: | ---: | ---: | :--- | :--- |
| `8` | `SALAM AIR` | **`OV`** | `given_name` | **No** | **No** | **No** | **Yes** | **Yes** | **8** | 58 | **27** | `airlines/1721135342.png` | `2026-04-20T07:52:26Z` |
| `6` | `AIR SIAL` | **`PF`** | `given_name` | **Yes** | No | **Yes** | **Yes** | **Yes** | **7** | 39 | **19** | `airlines/1711450750.png` | `2026-04-20T07:50:33Z` |
| `10` | `FLYNAS` | **`XY`** | `given_name` | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **4** | 19 | **8** | `airlines/1723630058.png` | `2026-04-20T07:51:46Z` |
| `5` | `FLY JINNAH` | **`9P`** | `given_name` | **Yes** | No | **Yes** | **Yes** | **Yes** | **2** | 6 | **6** | `airlines/1707774733.png` | `2026-04-20T07:47:52Z` |
| `11` | `flyadeal` | **`F3`** | `given_name` | **Yes** | No | **Yes** | **Yes** | **Yes** | **1** | 17 | **2** | `airlines/1766917902.jpeg` | `2026-04-20T07:51:19Z` |
| **Total** | **`5` Active Carriers** | — | `5/5 given_name` | `4/5` | `1/5` (`XY`) | `4/5` | `5/5` | `5/5` | **22** | **139** | **62** | All `path_type: "upload"`, `status: 1` | Batch updated `2026-04-20` |

- **UI Field-Visibility Rule (`bookings-create` `mod 3022`, `agent-booking-show` `mod 831`)**:
  - `passport_no`, `dob`, and `doe` inputs are **always rendered**, with red `*` required indicator controlled by `require_passport_number`, `require_birth_date`, and `require_passport_expiry_date`.
  - `doi` (Passport Issue Date) and `nationality` inputs are **conditionally rendered** (`showField`) ONLY when `require_passport_issue_date` (currently **Flynas `XY` ONLY**) or `require_nationality` (all `5` live carriers) is `true`.
  - `airlines-create` default `passenger_name_sequence` is `"last_name"` (`Last Name - Given Name`), though all `5` live carriers were explicitly configured to `"given_name"` (`Given Name - Surname`) on `2026-04-20`.

---

## 2. Complete Sector & Category Master Catalog (`9` Active Sectors / `4` Categories)

### 2.1 Active Sectors (`sectors[]` in `10-groups-all.json`)

| # | Verbatim `sector` | Category (`type`) | Legs | Via Hub | Blocks | Orig Seats (`no_of_pax`) | Live Avail Seats | Carriers | Baggage Options | Meal (`Yes/No`) | Fare Min–Max (Med) PKR |
| :-: | :--- | :--- | :---: | :---: | ---: | ---: | ---: | :--- | :--- | :---: | :--- |
| 1 | `ISB-RUH` | `KSA ONEWAY` | 1 | Direct | **6** | 34 | **11** | `PF` (4), `XY` (2) | `20+7` | `3 Yes / 3 No` | 106,000–110,000 (108,500) |
| 2 | `ISB-MCT-RUH` | `KSA ONEWAY` | 2 | `MCT` | **3** | 21 | **8** | `OV` (3) | `20+5` | `0 Yes / 3 No` | 92,000–98,000 (94,000) |
| 3 | `ISB-MCT-JED` | `KSA ONEWAY` | 2 | `MCT` | **3** | 22 | **12** | `OV` (3) | `20+5` | `0 Yes / 3 No` | 106,000–110,000 (110,000) |
| 4 | `LHE-DMM` | `KSA ONEWAY` | 1 | Direct | **2** | 10 | **8** | `PF` (2) | `20+7` | `1 Yes / 1 No` | 95,000–98,000 (96,500) |
| 5 | `ISB-DMM` | `KSA ONEWAY` | 1 | Direct | **2** | 6 | **6** | `9P` (2) | `20+10` | `0 Yes / 2 No` | 95,000–98,000 (96,500) |
| 6 | `LHE-RUH` | `KSA ONEWAY` | 1 | Direct | **2** | 11 | **4** | `XY` (2) | `20+7` | `0 Yes / 2 No` | 110,000–110,000 (110,000) |
| 7 | `LHE-MCT-JED` | `KSA ONEWAY` | 2 | `MCT` | **2** | 15 | **7** | `OV` (2) | `20+5` | `0 Yes / 2 No` | 108,000–108,000 (108,000) |
| 8 | `PEW-RUH` | `KSA ONEWAY` | 1 | Direct | **1** | 17 | **2** | `F3` (1) | `25+7` | `0 Yes / 1 No` | 112,000 (112,000) |
| 9 | `ISB-DXB` | `UAE` | 1 | Direct | **1** | 3 | **3** | `PF` (1) | `20+7` | `0 Yes / 1 No` | 84,000 (84,000) |
| **Total** | **`9` Active Sectors** | `21 KSA + 1 UAE` | `14×1L, 8×2L` | `8× MCT` | **22** | **139** | **62** | `5` Carriers | `4` Tiers | `4 Yes / 18 No` | **84,000–112,000 (108,000)** |

### 2.2 Portal Group Categories (`types[]` in `available-groups` & `groups-create`)

| Verbatim `type` | Dashboard Card Label | Live Blocks (`2026-12-28`) | Live Verification Artifact |
| :--- | :--- | :---: | :--- |
| `0` | `ALL GROUPS` | **22** | `10-groups-all.json` (`697,861 B`) |
| `KSA ONEWAY` | `KSA (SAUDI ARABIA)` | **21** | Contained in `10-groups-all.json` |
| `UAE` | `UAE (UNITED ARAB EMIRATES)` | **1** | Contained in `10-groups-all.json` (`id: 3840`) |
| `UMRAH` | `UMRAH (MAKKAH & MADINA)` | **0** | `18-groups-umrah.json` (`{"sectors":[],"filteredRecords":[]}`) |
| `MUSCAT` | `MUSCAT (OMAN)` | **0** | `19-groups-muscat.json` (`{"sectors":[],"filteredRecords":[]}`) |

---

## 3. Corporate Settlement Bank Accounts (`8` Accounts — Strictly Redacted)

Extracted verbatim from `GET /admin/bank_details` (`13-bank-details.html`, `2026-12-28`):

| Sr # | Bank Name | Logo Asset (`www.alhaidertravel.pk/...`) | Verbatim Account Title | Account No / IBAN | Verbatim Faisalabad Branch Address |
| :-: | :--- | :--- | :--- | :---: | :--- |
| 1 | `United Bank Limited (UBL)` | `/images/banks/ubl.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `0472- Railway Road Faisalabad` |
| 2 | `Meezan Bank Limited (MZB)` | `/images/banks/mezan.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Faisalabad` |
| 3 | `Habib Bank Limited (HBL)` | `/images/banks/hbl.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Lyallpurr Regency Branch 7/8 Civil Line Regency Road Faisalabad` *(verbatim typo `Lyallpurr`)* |
| 4 | `United Bank Limited (UBL)` | `/images/banks/ubl.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `2902 - D Ground, Faisalabad.` |
| 5 | `Meezan Bank Limited (MZB)` | `/images/banks/mezan.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `SERENA HOTEL BR-FSD` |
| 6 | `Bank Al-Falah Limited (BAFL)` | `/images/banks/bank_alfalah.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Faisalabad` |
| 7 | `Habib Bank Limited (HBL)` | `/images/banks/hbl.png` | `AL HAIDER INTERNATIONAL TRAVEL` | `<REDACTED_ACCOUNT>` | `Lyallpur Regency Branch 7/8 Civil Line Regency Road Faisalabad` |
| 8 | `Allied Bank Limited (ABL)` | `/images/banks/allied_bank.png` | **`TABARUK MANPOWER`** *(sister manpower entity!)* | `<REDACTED_ACCOUNT>` | `0665-15 Club Rd Faisalabad` |

---

## 4. Auto-Cancel Seat Hold Slabs (`auto-cancel-policy` `mod 8250`)

Extracted verbatim from `09-key-components-readable.txt` (`auto-cancel-policy`, identical default policy matrix to sibling Upheld Solutions portal `travelnetwork.pk`):

| Policy Slab | `from_time` (Hours Before Dept) | `to_time` (Hours Before Dept) | `auto_cancel_time` (Minutes) | Operational Hold Window |
| :---: | :---: | :---: | :---: | :--- |
| **Slab 1 (Urgent)** | `0` h | `48` h | **`45` min** | 45-minute hold within 48 hours of departure |
| **Slab 2 (Near-Term)** | `49` h | `120` h | **`180` min** | 3-hour hold between 2 and 5 days before departure |
| **Slab 3 (Advance)** | `121` h | `0` *(unbounded)* | **`360` min** | 6-hour hold for flights >5 days out |
| **Slab 4 (Unconfigured)** | `1` | `0` | `0` | Placeholder slot in Vue state initializer |

- **Per-Group Override**: `group.cancel_after_hour` (`0` on `22 / 22` live blocks = inherit global slab above). Admin can also override a specific booking's `auto_cancel_after` datetime while `status === 0` via `bookings-show`.

---

## 5. Complete System Status, Type & Enum Registries

| Enum / Column | Value | Meaning / UI Label | Source Component / Capture |
| :--- | :---: | :--- | :--- |
| **`bookings.status`** | `0` | `Hold` (with live countdown timer to `auto_cancel_after`) | `agent-bookings-index`, `bookings-show` |
| | `10` | `Partially Sold` / `Partially Confirmed` | `bookings-index`, `agent-booking-show` |
| | `1` | `Confirmed` (Agent UI) / `Sold` (Admin UI) — locks agent pax edits | `agent-bookings-index`, `bookings-show` |
| | `2` | `Refunded` (Admin UI / terminal state) | `bookings-index`, `bookings-show` |
| | `3` | `Canceled` (restores `available_no_of_pax`) | `agent-bookings-index`, `bookings-show` |
| **`groups.status`** | `-1` | Filter only: `All Groups` | `groups-index` (`mod 5644`) |
| | `0` | `Not Published` | `groups-create`, `groups-edit`, `groups-index` |
| | `1` | `Published` (`22/22` live blocks) | `10-groups-all.json`, `groups-index` |
| | `2` | `Partially Sold` | `groups-edit`, `groups-index` |
| | `3` | `Sold` (or auto-labeled when `available_no_of_pax === 0`) | `groups-index` |
| | `4` | `UnSold` (filter status) | `groups-index` |
| | `5` | `All Closed` (filter status) | `groups-index` |
| **`users.status`** | `10` | `Active` (`#3668` = `10`) | `users-create`, `users-edit`, `users-index` |
| | `20` | `Inactive` | `users-create`, `users-edit`, `users-index` |
| | `40` | `Declined` (`account_requests` rejection) | `users-index` (`updateStatus`) |
| | `50` | Filter only: `Deleted` (`deleted_at IS NOT NULL`) | `users-index` |
| **`payment_requests.status`** | `0` | `Pending` / `Not Approved` / `Un-approved` | `payment-index`, `payment-report` |
| | `1` | `Approved` | `payment-index`, `payment-report` |
| | `2` | `Declined` (displays `admin_remarks` tooltip) | `payment-index`, `payment-edit` |
| **`bookings.source`** | `"direct"` | Web portal booking (`74 / 166 = 44.6%` live history) | `10-groups-all.json` |
| | `"api"` | Official REST API booking (`92 / 166 = 55.4%` live history) | `10-groups-all.json` |
| **`booking_details.type`** | `"Adult"` / `"Child"` / `"Infant"` | Passenger class (`193` Adult, `1` Child, `2` Infant observed) | `bookings-create`, `10-groups-all.json` |
| **`booking_details.title`** | `"MR"`, `"MRS"`, `"MS"`, `"CHD"`, `"INF"` | Honorific / pax title (`7` API rows also sent mixed-case `"Mr"`) | `bookings-create`, `10-groups-all.json` |
| **`airlines.passenger_name_sequence`** | `"last_name"` / `"given_name"` | Surname-first vs Given-name-first (`5/5` live = `"given_name"`) | `airlines-create`, `airlines-edit` |

---

## 6. Spatie RBAC Roles & Permissions Registry (`guard_name: "web"`)

### 6.1 Verified Live Agent Role (`role_id: 4`, `name: "Agent"` — Account `#3668`)

Extracted verbatim from `:auth` JSON prop on `20-booking-create-3840.html`:

| `permission.id` | Permission Name | Granted to Agent (`role_id: 4`) | Operational Scope |
| :---: | :--- | :---: | :--- |
| `6` | `create_bookings` | **Yes** | View `/admin/booking/groups`, `/admin/booking/create/{id}`, `POST /check/available_seats`, `POST /admin/booking/store` |
| `9` | `manage_bookings` | **Yes** | View `/admin/bookings`, `/admin/booking/show/{id}`, edit/cancel own Hold bookings, print `/admin/ticket/{id}` |
| `11` | `view_bank_detail` | **Yes** | View `/admin/bank_details` (`8` accounts) |

*(Note: Unlike `travelnetwork.pk`'s Agent role [`6` permissions including IBFT `payment_request` creation], Al-Haider's default `Agent` role has only **`3` permissions** and omits online payment-request submission from the sidebar; `api_access` and `skip_follow_up` are boolean flags on `users`, both `false` on `#3668`.)*

### 6.2 Statically Extracted Admin Authorities & Feature Flags (`09-vue-components-source.txt`)
- **Booking Management (`bookings-show` `authorities` prop)**: `is_super_admin`, `can_confirm`, `can_partial_sold_bookings`, `can_cancel`, `can_refund`, `can_discount_in_bookings`.
- **Inventory & Payments Props**: `manage_groups` (`groups-index`), `edit_booking_payment` & `delete_booking_payment` (`booking-payments-index`), `edit_payment` & `delete_payment` (`payment-index`), `is_super_admin` (`payment-edit`, `booking-payments-modal`).
- **API Permission-Gated Endpoints**: `PATCH /api/cancel/booking/{id}` and `PATCH /api/confirm/booking/{id}` explicitly marked *"Permission Based"* in official Postman documentation.

---

## 7. Nationality Dropdown Catalog (`mod 7604`, `196` Entries)

- **Default Top Entry**: `{ "value": "Pakistani", "label": "Pakistan / Pakistani" }`.
- **Remaining `195` Entries**: Alphabetical sovereign states from `"Afghanistan"` through `"Zimbabwe"` (`value === label`), including `"Saudi Arabia"`, `"United Arab Emirates"`, `"Oman"`, `"United Kingdom"`, `"United States"`, `"India"`, `"Bangladesh"`, etc.
- **Client Normalization Rule (`agent-booking-show` & `bookings-show`)**: `normalizeNationality(t)` automatically coerces `null`, `""`, or `"Pakistan"` → `"Pakistani"` whenever `airline.require_nationality === true`.

---

## 8. Official Corporate Identity, Trade Partner Notice & API Token Tariff

| Attribute | Verbatim Ground Truth (`2026-12-28`) |
| :--- | :--- |
| **Legal Name / Branch Label** | `AL-HAIDER INTERNATIONAL TRAVELS & TOURS` / `AL-HAIDER TRAVELS LYP` |
| **HQ Address** | `7/8 New Civil Lines Regency Road Faisalabad.` |
| **Official Group Sales Phones** | `0322 8665452`, `0300 7205751` |
| **Official Group Sales Email** | `groupsalhaider@gmail.com` (Cloudflare-obfuscated on public pages) |
| **Sister Entity on Bank List** | `TABARUK MANPOWER` (Allied Bank Limited, `0665-15 Club Rd Faisalabad`) |
| **Software Developer** | `Upheld Solutions` (`https://upheldsolutions.com`) |
| **Trade Partner Welcome Modal (`#modalInfo`, verbatim)** | *"1) Make the payment on time if the USD Increase The fare will be Increase. 2) Make the payment to Company accounts only which is mentioned on ticket Invoice. If you need any help tool free to contact 0322 8665452 .--0300 7205751 Our Group Sale Team will assist you Thank you for selecting AL-HAIDER TRAVELS LYP."* |
| **Official Postman REST API Docs** | `https://documenter.getpostman.com/view/7529188/2sAYdioVWw` (Published `2025-03-03T18:43:42Z`; Base URL `https://alhaidertravel.pk`) |
| **API Bearer Token Tariff** | Validity: **1 year** · Free Active Token Cap: **`10` active tokens** · Limit Upgrade (`10 -> 50` active tokens): **PKR 20,000 one-time fee** · Post-limit reset/revocation: **subject to administrative charges** |
