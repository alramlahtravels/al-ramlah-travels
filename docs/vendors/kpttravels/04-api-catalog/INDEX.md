# 04 — KPT Travels Complete API Catalog Master Index (`b2b-kpttravels.com` + `kpttravels.com`)

> **Primary B2B Portal Origin**: `https://b2b-kpttravels.com` (**Journey Online / Agent1.pk PHP + MySQL ERP** on Hostinger `hws`, `platform: hostinger`, HTTP/3 `alt-svc: h3=":443"`, Brotli, cookie `PHPSESSID` missing `HttpOnly`/`Secure`/`SameSite`, `0/6` HTTP security headers = **Grade F**), overlaid with custom KPT UI modules (`/agent-login.php`, `/package2/index.php`, `/flights/index.php`).
> **Sister Corporate Origin**: `https://kpttravels.com` (Single-file static HTML SPA built by `relymasolutions.com`, `136,173 B`, `0/6` HTTP security headers, `404` on `/robots.txt` & `/sitemap.xml`, linking directly to `b2b-kpttravels.com/package2/index.php` and `/agent-registration-new.php`).
> **Reconciled Coverage**: **109 unique `METHOD + host + path` page/API contracts** across **5 domain catalog files** (**52 live-verified** across **`65`** read-only/login paced requests + **`11`** static JS/CSS bundle fetches = **`76` total live HTTP requests** logged in `request-log.jsonl`, zero bookings/holds/mutations/retries/WAF blocks + **57 statically extracted** from HTML `<form>` elements, `<a href>` links, inline `<script>` AJAX calls, and all `11` captured JS/CSS bundles).
> **Critical Architectural Findings**:
> 1. **Inline PHP + jQuery AJAX Architecture**: Of the `6` captured JS bundles (`5× 200` + `1× 404`), only `flights/fare_calendar.js` contains an active backend route (`ajax_fare_calendar.php`); `js/scripts.js` contains a generic `$.post(action, ...)` contact helper; all other application AJAX endpoints (`ajax_index.php`, `transport.php`, `trate.php`, `ajax_view_detail.php`, `ajax-book1.php`, `ajax-table.php`, `../../admins/umrah-calculator/*`) reside inside inline PHP-rendered `<script>` blocks.
> 2. **No Server-Side `poster.php` or `confirm-package-tkt-visa.php`**: Poster generation on `/package2/index.php` runs 100% client-side via `html2canvas` (`makePoster()`), WhatsApp sharing invokes `https://wa.me/923041111326?text=...`, and Ticket+Visa+Transport checkout routes to `/quick-package/confirm-package-old.php` (not `confirm-package-tkt-visa.php`).
> 3. **100% Count Parity Guarantee**: Every single one of the **109** unique page/API contracts has exactly **1 dedicated row** in the Master Endpoint Matrix below, and every domain file's total, live-verified, static-only, and live-request counts sum identically (`18 + 20 + 25 + 25 + 21 = 109`; `8 + 12 + 10 + 11 + 11 = 52` live; `10 + 8 + 15 + 14 + 10 = 57` static; `10 + 17 + 16 + 11 + 11 = 65` page/API calls + `11` static bundle calls = **`76` total live HTTP requests**).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[auth-and-agent.md](./auth-and-agent.md)** | **18** | **8** | **10** | **10** | 2-step `agent-login.php` (credentials + mandatory Google Authenticator TOTP `2fa_code` + 24h `trust_device=1`), HTTP `500` crash on `/index.php`, `/users/index.php` dashboard, profile, password change, `update_query.php` hidden user modal, agency registration, logout (`logout.php`/`log_out.php`), circulars, contract PDF, and broken `/newusers/` legacy links. |
| **[packages-and-tickets.md](./packages-and-tickets.md)** | **20** | **12** | **8** | **17** | **CORE INVENTORY ENGINE**: `/package2/index.php` (`4.57 MB`, `66` MUX flights / `594` combos / `2,241` cells / `1,022` seats), `/package/index.php` (`4.09 MB` legacy duplicate), `confirm-package-old.php` (`137` hidden inputs), `confirm-ticket-only.php` (`101` hidden inputs), `/quick-package/confirm-package-old.php` (`104` hidden inputs), `/all-departure*.php` (`1` live row `AG-915`), `/ajax_view_detail.php`, `/ajax-book1.php`, empty `/umrah-packages.php`, and `404` `/all-packages-new.php`. |
| **[hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md)** | **25** | **10** | **15** | **16** | Live SAR hotel rate tables (`24` Makkah + `13` Madinah), `hotel-details.php` (`ajax-table.php`), `transport-rates.php` (`6` SAR routes), `all-visas.php`, `/umrah_calculator.php` (`ajax_index.php`, `transport.php`, `trate.php` buy/sell leak, `confirm-package.php`), and `/users/umrah-calculator/add-umrah-booking-split.php` (`vtype` in `2, 444, 454, 654, 365, 466`) calling `6` cross-directory `/admins/umrah-calculator/*` endpoints. |
| **[bookings-and-ledger.md](./bookings-and-ledger.md)** | **25** | **11** | **14** | **11** | `/my-bookings.php` (`302` loop), all `7` authenticated booking/voucher tables under `/users/*` & `/users/umrah-calculator/*` (`0` rows each), `/users/pay_payments.php` (`4` corporate banks + deposit slip upload), `/users/user_ledger.php` (`0.00 Dr`), `/users/ledpdf.php?acc_id=<REDACTED_ACC_ID>` IDOR surface (unexploited), `404` `/bank-details.php`, and `10` static legacy booking/payment sidebar links. |
| **[flights-and-sister-public.md](./flights-and-sister-public.md)** | **21** | **11** | **10** | **11** | `/flights/index.php` Travelport GDS flight search (`537 KB`), `/flights/flights_booking.php` (`138 KB`), `ajax_airlines.php`, `ajax_fare_calendar.php`, `loading.php`, `new-destination.php`/`city_srch2.php`/`get-hotels.php`, `b2b-kpttravels.com` public pages (`/`, `/about-us.php`, `/contact-us.php`, `/faqs.php`, `/robots.txt`), and sister `kpttravels.com` (`/`, `/robots.txt`, `/sitemap.xml`). |
| **Subtotal (Page & API Contracts)** | **109** | **52** | **57** | **65** | Plus **`11` static JS/CSS bundle fetches** (`10× 200` + `1× 404` listed in Section 3 below) = **`76` total live HTTP requests** (`request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 109 Unique Contracts)

| # | Method | Host / Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/agent-login.php` | Portal Auth | Public | **200 Live (63,238 B, 1,567 ms; sets `PHPSESSID`, 0 CSRF/CAPTCHA)** | [auth-and-agent.md](./auth-and-agent.md) |
| 2 | `POST` | `/agent-login.php` | Portal Auth / 2FA | Public / Pre-2FA | **Live 3× (Step 1: 200 63,576 B; Step 2: 200 63,775 B; Step 2 OK: 302 -> `index.php`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 3 | `GET` | `/index.php` | Post-Login Home | Session | **500 Live (16,782 B, 1,033 ms; crashes at `<!-- Payment Alert Modal -->`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 4 | `GET` | `/users/index.php` | Agent Dashboard | Session | **200 Live (32,698 B, 1,123 ms; 4 KPI cards, 0.00 Dr closing balance)** | [auth-and-agent.md](./auth-and-agent.md) |
| 5 | `GET` | `/users/my-profile.php` | Agent Profile | Session | **200 Live (26,122 B, 1,694 ms; agency contact + logo upload form)** | [auth-and-agent.md](./auth-and-agent.md) |
| 6 | `GET` | `/users/change-password.php` | Agent Security | Session | **200 Live (23,061 B, 869 ms; `oldpass`/`newpass`/`repass` form)** | [auth-and-agent.md](./auth-and-agent.md) |
| 7 | `GET` | `/newusers/index.php` | Legacy Dashboard | Session | **404 Live (25 B, 730 ms; broken Journey Online `/newusers/` link)** | [auth-and-agent.md](./auth-and-agent.md) |
| 8 | `GET` | `/agent-registration-new.php` | Agency Signup | Public | **200 Live (62,982 B, 724 ms; 10-field signup + CAPTCHA + forgot pw)** | [auth-and-agent.md](./auth-and-agent.md) |
| 9 | `POST` | `/agent-registration-new.php` | Agency Signup | Public | Static (**WRITE — NEVER CALLED**; `registration_btn` & `sendpassword`) | [auth-and-agent.md](./auth-and-agent.md) |
| 10 | `POST` | `/users/index.php` | Profile Update | Session | Static (**WRITE — NEVER CALLED**; inline dashboard profile form) | [auth-and-agent.md](./auth-and-agent.md) |
| 11 | `POST` | `/users/my-profile.php` | Profile Update | Session | Static (**WRITE — NEVER CALLED**; `multipart/form-data` logo/contact) | [auth-and-agent.md](./auth-and-agent.md) |
| 12 | `POST` | `/users/change-password.php` | Password Update | Session | Static (**WRITE — NEVER CALLED**; `oldpass`, `newpass`, `repass`) | [auth-and-agent.md](./auth-and-agent.md) |
| 13 | `POST` | `/users/update_query.php` | Hidden User Modal | Session | Static (**WRITE — NEVER CALLED**; `user_id`, `user_roles`, `ntn`, `stn`, `activation`) | [auth-and-agent.md](./auth-and-agent.md) |
| 14 | `GET` | `/logout.php` | Session Logout | Session | Static (**NEVER CALLED**; terminates `PHPSESSID`) | [auth-and-agent.md](./auth-and-agent.md) |
| 15 | `GET` | `/log_out.php` | 2FA Cancel Logout | Pre-2FA | Static (**NEVER CALLED**; linked on Step 2 2FA card) | [auth-and-agent.md](./auth-and-agent.md) |
| 16 | `GET` | `/newusers/change-password.php` | Legacy Security | Session | Static (Broken legacy Journey Online link in `/package2/` topbar) | [auth-and-agent.md](./auth-and-agent.md) |
| 17 | `GET` | `/users/all-airline_circular.php` | Announcements | Session | Static (Commented-out Airline Circular card in `/users/index.php`) | [auth-and-agent.md](./auth-and-agent.md) |
| 18 | `GET` | `/users/contract-pdf.php` | Agency Contract | Session | Static (Linked in `/users/*` sidebar navigation) | [auth-and-agent.md](./auth-and-agent.md) |
| 19 | `GET` | `/package2/index.php` | Umrah Matrix v2 | Session | **200 Live (4,576,227 B, 3,090 ms; 66 flights, 594 combos, 2,241 cells)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 20 | `GET` | `/package/index.php` | Umrah Matrix v1 | Session | **200 Live (4,095,204 B, 4,548 ms; legacy duplicate of `package2`)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 21 | `GET` | `/package2/confirm-package-old.php` | Full Pkg Detail | Session | **200 Live 2× (51,846 B / 51,798 B; 137 hidden inputs, `?price=`)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 22 | `GET` | `/package2/confirm-ticket-only.php` | Ticket-Only Detail | Session | **200 Live 3× (54,882–54,932 B; 101 hidden inputs, `is_ticket_only=1`)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 23 | `GET` | `/quick-package/confirm-package-old.php` | Tkt+Visa Detail | Session | **200 Live 3× (52,331–52,373 B; 104 hidden inputs, `room_type=package`)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 24 | `GET` | `/all-departure.php` | One-Way Groups | Session | **200 Live (127,928 B, 1,037 ms; 1 row `AG-915` LHE-SHJ, corrupted)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 25 | `GET` | `/all-departure-b2c.php` | OW Groups B2C | Session | **200 Live (129,403 B, 2,023 ms; B2C mirror of `AG-915`)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 26 | `GET` | `/all-departure-umrah.php` | Umrah Groups | Session | **200 Live (99,942 B, 1,292 ms; 0 live rows)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 27 | `GET` | `/all-departure-umrah-b2c.php` | Umrah Groups B2C | Session | **200 Live (104,837 B, 1,115 ms; 0 live rows)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 28 | `GET` | `/umrah-packages.php` | Economy Umrah | Session | **200 Live (75,495 B, 1,029 ms; 0 live packages)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 29 | `GET` | `/all-packages-new.php` | Legacy Packages | Session | **404 Live (25 B, 1,165 ms; broken `/package2/` navbar link)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 30 | `POST` | `/ajax_view_detail.php` | Group Detail AJAX | Session | **200 Live (3,554 B, 737 ms; `fixid=915` HTML card fragment)** | [packages-and-tickets.md](./packages-and-tickets.md) |
| 31 | `POST` | `/package2/confirm-package-old.php` | Full Pkg Commit | Session | Static (**WRITE — NEVER CALLED**; `multipart/form-data`, self-POST) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 32 | `POST` | `/package2/confirm-ticket-only.php` | Tkt-Only Commit | Session | Static (**WRITE — NEVER CALLED**; `multipart/form-data`, self-POST) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 33 | `POST` | `/quick-package/confirm-package-old.php` | Tkt+Visa Commit | Session | Static (**WRITE — NEVER CALLED**; `multipart/form-data`, self-POST) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 34 | `GET` | `/package/confirm-package-old.php` | Legacy Pkg Detail | Session | Static (JS `selectPackage()` target in `/package/index.php`) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 35 | `POST` | `/ajax-book1.php` | Seat Hold AJAX | Session | Static (**WRITE — NEVER CALLED**; reserves group ticket seats) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 36 | `POST` | `/all-departure.php` | OW Group Commit | Session | Static (**WRITE — NEVER CALLED**; passenger details self-POST) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 37 | `POST` | `/all-departure-umrah.php` | Umrah Grp Commit | Session | Static (**WRITE — NEVER CALLED**; passenger details self-POST) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 38 | `POST` | `/umrah-packages.php` | Economy Filter | Session | Static (Filter/search self-POST form on `/umrah-packages.php`) | [packages-and-tickets.md](./packages-and-tickets.md) |
| 39 | `GET` | `/makkah-hotels-rates.php` | Makkah Tariffs | Session | **200 Live (65,154 B, 5,577 ms; 24 live SAR rows, 91 dropdown hotels)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 40 | `GET` | `/madina-hotels-rates.php` | Madinah Tariffs | Session | **200 Live (56,449 B, 3,112 ms; 13 live SAR rows, 80 dropdown hotels)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 41 | `GET` | `/hotel-details.php` | Hotel Deals | Session | **200 Live (59,082 B, 1,215 ms; `Fly Etimad` title, 0 live deals)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 42 | `GET` | `/transport-rates.php` | Transport Tariffs | Session | **200 Live (54,143 B, 974 ms; 6 live SAR routes across 3 vehicles)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 43 | `GET` | `/all-visas.php` | Visa Deals | Session | **200 Live (67,623 B, 1,222 ms; `Agent1` title, 0 live rows)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 44 | `GET` | `/umrah_calculator.php` | Umrah Calculator | Session | **200 Live (77,870 B, 1,078 ms; 3 visa tiers w/ buy/sell SAR leak)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 45 | `POST` | `/ajax_index.php` | Hotel/Room AJAX | Session | **200 Live 3× (`city_id=57`: 1,068 B; `58`: 612 B; `hotel_id=86`: 213 B)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 46 | `POST` | `/transport.php` | Vehicle Routes | Session | **200 Live 3× (`vehicle=1`: 135 B; `2`: 39 B; `5`: 133 B)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 47 | `POST` | `/trate.php` | Transport Tariff | Session | **200 Live 2× (39 B each; JSON `{rate, selling_rate}` buy/sell leak)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 48 | `GET` | `/users/umrah-calculator/add-umrah-booking-split.php` | Manual Voucher UI | Session | **200 Live 2× (`?vtype=2`: 132,057 B; `?vtype=454`: 122,291 B)** | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 49 | `POST` | `/makkah-hotels-rates.php` | Makkah Filter | Session | Static (Sidebar filter self-POST: rating, distance, hotel) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 50 | `POST` | `/madina-hotels-rates.php` | Madinah Filter | Session | Static (Sidebar filter self-POST: rating, distance, hotel) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 51 | `POST` | `/hotel-details.php` | Hotel Deal Submit | Session | Static (**WRITE — NEVER CALLED**; deal booking/filter self-POST) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 52 | `POST` | `/ajax-table.php` | Hotel Rooms AJAX | Session | Static (`now_hotel_id` room-rate option HTML loader) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 53 | `POST` | `/transport-rates.php` | Transport Filter | Session | Static (Copy-pasted Madina hotel sidebar filter self-POST) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 54 | `POST` | `/all-visas.php` | Visa Order/Filter | Session | Static (**WRITE — NEVER CALLED**; visa deal inquiry self-POST) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 55 | `POST` | `/confirm-package.php` | Calc Checkout | Session | Static (**WRITE — NEVER CALLED**; `/umrah_calculator.php` form action) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 56 | `POST` | `/users/umrah-calculator/confirm-package-split.php` | Voucher Commit | Session | Static (**WRITE — NEVER CALLED**; `?vtype=` in `2, 444, 454, 654, 365, 466`) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 57 | `GET` | `/users/add-umrah-booking.php` | Legacy Manual Form | Session | Static (Commented Agent/Client manual form `?type=1` in `/users/`) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 58 | `POST` | `/admins/umrah-calculator/ajax_index.php` | Admin Hotel AJAX | Session | Static (`../../admins/umrah-calculator/ajax_index.php` cross-dir call) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 59 | `POST` | `/admins/umrah-calculator/ajax_get_floors.php` | Admin Floors AJAX | Session | Static (`../../admins/umrah-calculator/ajax_get_floors.php` JSON) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 60 | `POST` | `/admins/umrah-calculator/ajax_get_room_types.php` | Admin Rooms AJAX | Session | Static (`../../admins/umrah-calculator/ajax_get_room_types.php` JSON) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 61 | `POST` | `/admins/umrah-calculator/ajax_check_availability.php` | Admin Avail AJAX | Session | Static (`../../admins/umrah-calculator/ajax_check_availability.php` JSON) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 62 | `POST` | `/admins/umrah-calculator/transport.php` | Admin Routes AJAX | Session | Static (`../../admins/umrah-calculator/transport.php` HTML options) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 63 | `POST` | `/admins/umrah-calculator/trate.php` | Admin Tariff AJAX | Session | Static (`../../admins/umrah-calculator/trate.php` JSON) | [hotels-transport-and-calculator.md](./hotels-transport-and-calculator.md) |
| 64 | `GET` | `/my-bookings.php` | Root Bookings | Session | **302 Live -> `agent-login.php` (1 B, 990 ms; broken auth redirect)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 65 | `GET` | `/users/all-airline_booking.php` | OW Bookings | Session | **200 Live (29,076 B, 767 ms; 8-col DataTable, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 66 | `GET` | `/users/all-airline_booking-umrah.php` | Umrah Grp Books | Session | **200 Live (29,067 B, 1,065 ms; 8-col DataTable, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 67 | `GET` | `/users/package-booking.php` | Full Pkg Books | Session | **200 Live (28,052 B, 990 ms; 9-col DataTable, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 68 | `GET` | `/users/quick-package-booking.php` | Quick Pkg Books | Session | **200 Live (28,052 B, 953 ms; 9-col DataTable, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 69 | `GET` | `/users/all-umrah_booking.php` | Calc Bookings | Session | **200 Live (29,772 B, 1,190 ms; 8-col DataTable, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 70 | `GET` | `/users/umrah-calculator/all-mofa-vouchers-new.php` | MOFA Vouchers | Session | **200 Live (25,276 B, 1,104 ms; 9-col table, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 71 | `GET` | `/users/umrah-calculator/list-orders.php` | Manual Orders | Session | **200 Live (27,111 B, 894 ms; 9-col table, 0 rows)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 72 | `GET` | `/users/pay_payments.php` | Banks & Top-Up | Session | **200 Live (32,823 B, 833 ms; 4 corporate banks, PKR 0 total)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 73 | `GET` | `/users/user_ledger.php` | Account Ledger | Session | **200 Live (30,203 B, 759 ms; 0.00 Dr balance, PDF link)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 74 | `GET` | `/bank-details.php` | Legacy Banks | Session | **404 Live (25 B, 915 ms; broken `/package2/` navbar link)** | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 75 | `GET` | `/users/ledpdf.php` | Ledger PDF Export | Session | Static (`?acc_id=<REDACTED_ACC_ID>&from=&to=` — IDOR surface; **NOT EXPLOITED**) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 76 | `POST` | `/users/user_ledger.php` | Ledger Filter/Pay | Session | Static (Date filter `date_from`/`date_to` + modal voucher form) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 77 | `POST` | `/users/pay_payments.php` | Payment Submit | Session | Static (**WRITE — NEVER CALLED**; deposit slip upload + filter) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 78 | `GET` | `/users/view_received.php` | Received Payments | Session | Static (Commented-out Accounts sidebar link in `/users/`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 79 | `GET` | `/users/all-flight-booking.php` | GDS Flight Books | Session | Static (Linked in `/users/` sidebar) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 80 | `GET` | `/users/all-hotelbooking.php` | Hotel Bookings | Session | Static (Commented-out sidebar link in `/users/`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 81 | `GET` | `/users/all-visabooking.php` | Visa Bookings | Session | Static (Commented-out sidebar link in `/users/`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 82 | `GET` | `/users/all-mofa-vouchers.php` | Legacy MOFA | Session | Static (Linked from `/flights/flights_booking.php`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 83 | `GET` | `/users/new-all-umrah.php` | Economy Bookings | Session | Static (Commented-out sidebar link in `/users/`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 84 | `GET` | `/users/umrah-calculator/umrah-orders-list.php` | Orders Alt View | Session | Static (Linked from `list-orders.php`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 85 | `GET` | `/users/all-tours.php` | Tour Bookings | Session | Static (Commented-out card in `/users/index.php`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 86 | `GET` | `/users/all-excrusion.php` | Excursion Books | Session | Static (Commented-out card in `/users/index.php`, misspelled) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 87 | `GET` | `/newusers/all-airline_booking.php` | Legacy OW Books | Session | Static (Broken legacy link in `/package/index.php`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 88 | `GET` | `/newusers/all-airline_booking-umrah.php` | Legacy Umrah Bks | Session | Static (Broken legacy link in `/package/index.php`) | [bookings-and-ledger.md](./bookings-and-ledger.md) |
| 89 | `GET` | `/flights/index.php` | GDS Flight Search | Session | **200 Live (537,133 B, 1,512 ms; Travelport multi-city search UI)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 90 | `GET` | `/flights/flights_booking.php` | GDS Requests List | Session | **200 Live (138,540 B, 1,024 ms; `0` rows, hardcoded GMaps key)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 91 | `GET` | `/flights/ajax_airlines.php` | Airport Lookup | Session | **200 Live (98 B, 749 ms; `?term=JED` JSON array)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 92 | `GET` | `/` (`b2b-kpttravels.com`) | B2B Public Root | Public | **500 Live (14,859 B, 957 ms; crashes at `<!-- Payment Alert Modal -->`)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 93 | `GET` | `/about-us.php` | B2B Public About | Public | **200 Live (14,961 B, 718 ms; static corporate copy)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 94 | `GET` | `/contact-us.php` | B2B Public Contact | Public | **200 Live (18,961 B, 727 ms; KPT + leftover `Agent1.pk` block)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 95 | `GET` | `/faqs.php` | B2B Public FAQs | Public | **200 Live (15,149 B, 751 ms; leftover `Fly-Etimad` title)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 96 | `GET` | `/robots.txt` (`b2b-kpttravels.com`) | B2B SEO | Public | **404 Live (546 B, 943 ms; missing robots policy)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 97 | `GET` | `https://kpttravels.com/` | Sister Public SPA | Public | **200 Live (136,173 B, 1,120 ms; Relyma Solutions static SPA)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 98 | `GET` | `https://kpttravels.com/robots.txt` | Sister SEO | Public | **404 Live (796 B, 472 ms; missing robots policy)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 99 | `GET` | `https://kpttravels.com/sitemap.xml` | Sister SEO | Public | **404 Live (796 B, 493 ms; missing XML sitemap)** | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 100 | `POST` | `/flights/loading.php` | GDS Search Submit | Session | Static (**NEVER CALLED**; 11-field Travelport search form action) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 101 | `GET` | `/flights/ajax_fare_calendar.php` | GDS Fare Calendar | Session | Static (From `flights/fare_calendar.js`: Travelport monthly lowest fares) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 102 | `GET` | `/flights/new-destination.php` | Dest Autocomplete | Session | Static (`setupAutocomplete("#region-title", "new-destination.php", 3)`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 103 | `GET` | `/flights/city_srch2.php` | Legacy City Auto | Session | Static (Commented-out predecessor to `new-destination.php`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 104 | `GET` | `/flights/get-hotels.php` | Hotel Autocomplete | Session | Static (`fetch("get-hotels.php?keyword=${kw}&region=${reg}")`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 105 | `GET` | `/flights/flightBookingDashboard.php` | GDS Dashboard | Session | Static (Linked from `/flights/flights_booking.php`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 106 | `GET` | `/flights/requests.php` | GDS Requests | Session | Static (Linked from `/flights/flights_booking.php`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 107 | `GET` | `/flights/comingsoon.php` | Flights Stub | Session | Static (Placeholder tab link in `/flights/index.php`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 108 | `POST` | `/api/newsletter` | Newsletter Stub | Public | Static (Commented-out example `$.post('/api/newsletter', ...)` in `/flights/`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |
| 109 | `POST` | `/contact-us.php` | Newsletter/Contact | Public | Static (Self-POST form on `/contact-us.php` & `/agent-registration-new.php`) | [flights-and-sister-public.md](./flights-and-sister-public.md) |

---

## 3. Captured Static JS/CSS Asset Fetches (11 Live Requests)

To reconcile the **`65`** live page/API requests above to the **`76`** total live HTTP requests in `request-log.jsonl`:

| # | Method | Path (`b2b-kpttravels.com`) | Status | Bytes | Latency | API Routes Found Inside Bundle |
| :-: | :---: | :--- | :-: | --: | --: | :--- |
| S1 | `GET` | `/js/scripts.js` | `200` | 5,299 | 729 ms | Generic `$.post(action, ...)` contact form helper |
| S2 | `GET` | `/js/search.js` | `200` | 824 | 707 ms | `0` routes (client-side filter UI helper) |
| S3 | `GET` | `/jquery/calender.js?v=18` | `200` | 8,862 | 730 ms | `0` routes (jQuery UI datepicker config) |
| S4 | `GET` | `/homepage-inc/region_list_new_1.js?version=14` | `404` | 546 | 731 ms | `404 Not Found` (broken template `<script>` include) |
| S5 | `GET` | `/flights/fare_calendar.js?v=1` | `200` | 12,623 | 721 ms | **`GET /flights/ajax_fare_calendar.php`** (Contract #101) |
| S6 | `GET` | `/flights/js/main.js?v=1.0.1` | `200` | 61,091 | 983 ms | `0` routes (theme UI library only) |
| S7 | `GET` | `/css/style.css` | `200` | 78,564 | 954 ms | CSS stylesheet |
| S8 | `GET` | `/css/custom.css` | `200` | 2,417 | 729 ms | CSS stylesheet |
| S9 | `GET` | `/css/theme-blue.css` | `200` | 3,022 | 710 ms | CSS stylesheet |
| S10 | `GET` | `/assets/assets-new/css/style.css` | `200` | 34,915 | 704 ms | CSS stylesheet |
| S11 | `GET` | `/flights/css/main.css?v=1.0.0` | `200` | 225,905 | 949 ms | CSS stylesheet |

### Non-KPT White-Label Template Artifact Links (Excluded from KPT Contract Count)

Because `b2b-kpttravels.com` runs the Pakistani **Journey Online / Agent1.pk** white-label PHP template, `8` hardcoded third-party/corrupted URLs appear verbatim in HTML footers/headers and were **never contacted**:
- `https://agent1.pk/all-excursiontours.php`, `https://agent1.pk/all-visas.php`, `https://agent1.pk/alltours.php`, `https://agent1.pk/international.php`, `https://agent1.pk/my-profile.php`, `https://agent1.pk/umrah.php`
- `https://flyetimad.pk/hotel-details.php`
- Broken string-concatenated link `Kahror Paccaall-visas.php` (missing `/` separator after brand variable in legacy footer).
