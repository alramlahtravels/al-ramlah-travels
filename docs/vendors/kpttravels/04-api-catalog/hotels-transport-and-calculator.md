# 04.3 — Hotels, Transport, Visa & Umrah Calculator API Catalog

> **Scope**: Live SAR hotel tariff sheets (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`), hotel deals (`/hotel-details.php`), ground transport tariffs (`/transport-rates.php`), visa deals (`/all-visas.php`), agent Umrah Calculator (`/umrah_calculator.php` + `ajax_index.php`, `transport.php`, `trate.php`), and the split Manual Voucher subsystem (`/users/umrah-calculator/add-umrah-booking-split.php`) including its `6` cross-directory `/admins/umrah-calculator/*` AJAX endpoints.
> **Reconciled Count**: **25 unique contracts** (**10 live-verified** across **`16`** live HTTP requests + **15 static-only**). Zero voucher or calculator write submissions were executed.

---

## 1. Live-Verified Contracts (10 Contracts / 16 Live Requests)

### 1.1 `GET /makkah-hotels-rates.php` (#39) & `GET /madina-hotels-rates.php` (#40)
- **Observed**:
  - Makkah: `HTTP 200`, `65,154 B`, `5,577 ms` -> **`24`** live contracted SAR tariff rows (`Sharing`, `Double`, `Triple`, `Quad`, `Quint`) + **`91`** hotels in filter dropdown.
  - Madinah: `HTTP 200`, `56,449 B`, `3,112 ms` -> **`13`** live contracted SAR tariff rows + **`80`** hotels in filter dropdown.
- **Commercial Significance**: Unlike `upsky.pk` (`0` active hotel_rates rows) and Rahimia CRM (`0` tariffs), KPT maintains **`37` live contracted SAR hotel tariff rows** valid through `2027–2029` at `75.00 PKR/SAR` — directly usable as Custom Umrah Builder wholesale benchmarks.
- **Data Hygiene Flags (`KPT-BUG-05`)**: `HADAYA TOWER` distance reads `8.00 Meters` (800m typo); `NAJMA KHALEEJ` splits across `2` rows; dropdowns include `TEST HOTEL NAME`, `MAKKAH CASH HOTEL OUT SOURCE`, `Makkah Hotel on Cash`, `MADINA HOTELS ON CASH`, `TRANSPORT`, `MAKKAH ZIARAT`.

### 1.2 `GET /hotel-details.php` (#41)
- **Observed**: `HTTP 200`, `59,082 B`, `1,215 ms`.
- **Forensic Artifact (`KPT-BUG-06`)**: `<title>` still reads **`Fly Etimad Travels And Tours Pakistan`**, and inline JS points to `https://flyetimad.pk/hotel-details.php`. Renders **`0`** active deals.

### 1.3 `GET /transport-rates.php` (#42)
- **Observed**: `HTTP 200`, `54,143 B`, `974 ms`.
- **Payload**: Renders **`6`** live SAR route tariffs across `3` active vehicle categories (`ECONOMY BY BUSS`: `JED TO MAK 380 SAR`, `MAK TO JED 920 SAR`; `Car`: `Jed-Mak 290 SAR`, `MED(A)-MED(H) 200 SAR`; `Staria`: `JED-MAK 340 SAR`, `MED(A)-MED(H) 260 SAR`) plus `2` empty vehicle groups (`NUKABA FINE JED MAK`, `SHARING BUS`).
- **Template Bug (`KPT-BUG-06`)**: `<title>` reads `Madina Hotel Rates for Umrah package 2022 Pakistan - KPTk` and the left sidebar erroneously renders Madinah hotel rating/distance/hotel dropdowns.

### 1.4 `GET /all-visas.php` (#43)
- **Observed**: `HTTP 200`, `67,623 B`, `1,222 ms`.
- **Forensic Artifact (`KPT-BUG-06`)**: `<title>` still reads **`All Visas Suppliers Rates at Agent1 | Best B2b Marketplace for Travel Agents`**; renders **`0`** live visa rows.

### 1.5 `GET /umrah_calculator.php` (#44)
- **Observed**: `HTTP 200`, `77,870 B`, `1,078 ms` (contains 1 of 2 hardcoded Google Maps keys `<REDACTED_GMAPS_KEY>`).
- **Leaked Visa Buy vs Sell Rates in `<select id="visa_type">`**:
  - `1,UMRAH VISA WITH ACOMMODATION`: Adult/Child Buy **`680 SAR`**, Sell **`850 SAR`** (`+170 SAR` margin).
  - `2,ONLY VISA (Without Transport)`: Adult Buy **`520 SAR`**, Sell **`585 SAR`** (`+65 SAR`); Child Buy **`520 SAR`**, Sell **`530 SAR`** (`+10 SAR`).
  - `3,3 MONTH VISA`: Adult Buy **`520 SAR`**, Sell **`600 SAR`** (`+80 SAR`); Child Buy **`520 SAR`**, Sell **`550 SAR`** (`+30 SAR`).
- **City & Vehicle Enumerations**: Cities `57 = MAKKAH`, `58 = MADINA` (identical to `upsky.pk` Journey Online schema!); Vehicles `1-Staria`, `2-SHARING BUS`, `3-Car`, `4-NUKABA FINE JED MAK `, `5-ECONOMY BY BUSS `.

### 1.6 `POST /ajax_index.php` (#45)
- **Observed (3 live calls)**:
  1. `city_id=57&test=for+hotels&type=private` -> `HTTP 200`, `1,068 B`, `2,247 ms` -> returns `<option>` list of **`23`** distinct Makkah hotel IDs (`86`, `115`, `136`, `138`, `140`, `142`, `144`, `145`, `147`, `148`, `149`, `150`, `151`, `154`, `156`, `157`, `158`, `162`, `164`, `165`, `167`, `168`, `171` — `23` unique IDs matching the `24` rows on `makkah-hotels-rates.php` because `NAJMA KHALEEJ` ID `149` has `2` date-split rows!).
  2. `city_id=58&test=for+hotels&type=private` -> `HTTP 200`, `612 B`, `2,439 ms` -> returns **`13`** Madinah hotel IDs (`67`, `139`, `141`, `146`, `152`, `155`, `160`, `161`, `163`, `166`, `169`, `170`, `172`).
  3. `hotel_id=86&test=for+rooms&type=private` (`HADAYA TOWER`) -> `HTTP 200`, `213 B`, `1,081 ms` -> returns `<option value='451'>Double</option><option value='452'>Triple</option><option value='453'>Quad</option><option value='454'>Quint</option><option value='825'>Hexa</option>` — proving **`Hexa`** (`825`) exists in MySQL even though `/makkah-hotels-rates.php` only renders Sharing..Quint!

### 1.7 `POST /transport.php` (#46)
- **Observed (3 live calls, payload `vehicle={id}`)**:
  1. `vehicle=1` (Staria) -> `HTTP 200`, `135 B`, `724 ms`: `'  JED-MAK'` (2 leading spaces!), `'MED(A)-MED(H)'`.
  2. `vehicle=2` (Sharing Bus) -> `HTTP 200`, `39 B`, `748 ms`: empty (`Select Route` only).
  3. `vehicle=5` (Economy Bus) -> `HTTP 200`, `133 B`, `847 ms`: `'JED TO MAK '` (trailing space!), `'MAK TO JED'`.

### 1.8 `POST /trate.php` (#47)
- **Observed (2 live calls, payload `vehicle={id}&route={exact_option_value}`)**:
  1. `vehicle=1&route=  JED-MAK` -> `HTTP 200`, `39 B`, `764 ms`: `{"rate":"300.00","selling_rate":"340"}` (wholesale buy `300 SAR` vs B2B sell `340 SAR`, `+40 SAR`).
  2. `vehicle=5&route=JED TO MAK ` -> `HTTP 200`, `39 B`, `757 ms`: `{"rate":"360.00","selling_rate":"380"}` (wholesale buy `360 SAR` vs B2B sell `380 SAR`, `+20 SAR`).
- **Content-Type Quirks**: Responds with `Content-Type: text/html; charset=UTF-8` and a leading `\n` before the JSON object.

### 1.9 `GET /users/umrah-calculator/add-umrah-booking-split.php` (#48)
- **Observed (2 live calls)**:
  1. `?vtype=2` (`Full Voucher`) -> `HTTP 200`, `132,057 B`, `1,014 ms`.
  2. `?vtype=454` (`Add Visa Booking`) -> `HTTP 200`, `122,291 B`, `1,090 ms`.
- **All `6` `vtype` Modes Discovered in Sidebar**: `2` (`Full Voucher`), `444` (`Add Accomodation`), `454` (`Add Visa Booking`), `654` (`Add Transport Boooking`), `365` (`Add Visa + Transport Boooking`), `466` (`Add Visa + Hotel Boooking`).
- **Security Finding (`SEC-05`)**: Both forms invoke **`6` cross-directory `/admins/umrah-calculator/*.php` AJAX endpoints** directly from the agent portal (`#58`–`#63`).

---

## 2. Static-Only Contracts (15 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Purpose |
| :-: | :---: | :--- | :--- | :--- |
| 49 | `POST` | `/makkah-hotels-rates.php` | `auth/makkah-hotels-rates.html` | Filter Makkah tariff sheet by rating, distance, or hotel name. |
| 50 | `POST` | `/madina-hotels-rates.php` | `auth/madina-hotels-rates.html` | Filter Madinah tariff sheet by rating, distance, or hotel name. |
| 51 | `POST` | `/hotel-details.php` | `auth/hotel-details.html` | **WRITE**: Hotel deal booking/inquiry self-POST. |
| 52 | `POST` | `/ajax-table.php` | `auth/hotel-details.html` | AJAX room-rate loader (`{now_hotel_id: id}`) returning `<option data-rate data-curr data-meal>`. |
| 53 | `POST` | `/transport-rates.php` | `auth/transport-rates.html` | Copy-pasted Madinah hotel sidebar filter self-POST. |
| 54 | `POST` | `/all-visas.php` | `auth/all-visas.html` | **WRITE**: Standalone visa order/filter self-POST. |
| 55 | `POST` | `/confirm-package.php` | `auth/umrah-calculator.html` | **WRITE**: Custom Umrah Calculator checkout submission (`visa_type`, hotels, rooms, transport). |
| 56 | `POST` | `/users/umrah-calculator/confirm-package-split.php` | `auth/users-manual-voucher-{full,visa}-form.html` | **WRITE**: Manual voucher booking submit (`?vtype=` in `2, 444, 454, 654, 365, 466`). |
| 57 | `GET` | `/users/add-umrah-booking.php` | All 14 `/users/*` pages | Commented legacy manual voucher form (`?type=1` for Client vs default Agent). |
| 58 | `POST` | `/admins/umrah-calculator/ajax_index.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{city_id, test: 'for hotels', type}` -> HTML `<option>`s. |
| 59 | `POST` | `/admins/umrah-calculator/ajax_get_floors.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{hotel_id}` -> JSON `{success, floors: [{id, ...}]}`. |
| 60 | `POST` | `/admins/umrah-calculator/ajax_get_room_types.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{hotel_id, floor_no, room_type_mode}` -> JSON `{success, room_types}`. |
| 61 | `POST` | `/admins/umrah-calculator/ajax_check_availability.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{hotel_id, floor_no, room_type_id, checkin, checkout, num_rooms}` -> JSON `{success, available_rooms}`. |
| 62 | `POST` | `/admins/umrah-calculator/transport.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{vehicle}` -> HTML `<option>` routes. |
| 63 | `POST` | `/admins/umrah-calculator/trate.php` | `users-manual-voucher-*.html` | Cross-dir admin AJAX: `{route, vehicle}` -> JSON buy/sell SAR rate. |
