# 04 — Travel Network & Tours Complete API Catalog Master Index (`travelnetwork.pk` + Sister `travelsnetwork.pk`)

> **Primary B2B Portal Origin**: `https://travelnetwork.pk` (**Travel Network & Tours**, Regency Road, Civil Lines, Faisalabad — Laravel PHP + Vue 2 SPA components inside Blade + jQuery + Bootstrap 4 + Flatpickr + Select2 + SweetAlert2 + ApexCharts, authored by *Muhammad Arslan Khalid* [login] & *Upheld Solutions* [admin portal], behind **Cloudflare** HTTP/3 `alt-svc: h3=":443"` + Brotli + Rocket Loader; cookies `travel_network_tours_session` & `XSRF-TOKEN` **missing the `Secure` attribute** over HTTPS, `Max-Age=7200`, `SameSite=Lax`; integrated with **Catalyst ERP**).
> **Sister Live-Ticketing Portal Checked (Phase C Sanity)**: `https://travelsnetwork.pk` (**Travel-Network-Live**, Hostinger `hpanel` + `LiteSpeed` + `PHP/8.3.38`, Spruko/MudBlazor Blade admin theme, cookies `b2_session` & `XSRF-TOKEN` **with `Secure` flag**, `Max-Age=3600`, `/Agent/*` routing) — **100% confirmed sister division-of-labor portal** hosting 6-provider live GDS/NDC ticketing (`0` Group Tickets, `0` Umrah Packages; `travelnetwork.pk` sidebar explicitly links *"System Ticketing [NEW]"* → `https://travelsnetwork.pk`).
> **Reconciled Coverage**: **126 unique `METHOD + host + path` page/API contracts** across **5 domain catalog files** (**25 live-verified** across **`37`** read-only/login paced page/API HTTP calls + **`9`** static JS/CSS/gallery-image fetches = **`46` total live HTTP requests** logged verbatim in `request-log.jsonl`, zero bookings/holds/mutations/retries/WAF blocks + **101 statically extracted** from `bundles/app.js` `55` Vue components [`50` custom first-party + `5` UI library components], Blade HTML forms/links/props, and Phase C `travelsnetwork.pk` HTML).
> **Critical Architectural Findings**:
> 1. **Dual-Format Content-Negotiated Laravel Routes**: Four primary `GET` routes (`/admin/booking/groups`, `/admin/booking/create/{groupId}`, `/admin/booking/create/{groupId}/{packageId}`, `/admin/bank_details`) serve **HTML Blade shells** when requested with `Accept: text/html` and **structured JSON payloads** when requested with `Accept: application/json` / `X-Requested-With: XMLHttpRequest`.
> 2. **Type-Switched Inventory Schema on `/admin/booking/groups`**: Query discriminator `?type={0|UMRAH|KSA|UAE|OMAN|UK}` returns **nested Airline Route-Buckets** (`filteredRecords: [{ id, airline_name, groups: [...] }]`, `233` group tickets across `134` buckets), whereas `?type=UMRAH_PACKAGE` returns **flat Umrah Departure Groups** (`filteredRecords: [{ id, airline: {...}, umrah_packages: [...] }]`, `69` departure groups / `443` hotel-paired package variants). Both share one Laravel route and are tracked as two distinct schema-switched contracts (`#24` and `#38`) below.
> 3. **Full Back-Office Surface Exposed in Unsplit `app.js` (`3.15 MB`)**: Despite the audit account holding `Agent` (`role_id: 3`, `6` Spatie permissions), Laravel Mix compiles all **`50` first-party Vue components** (including super-admin CRUD for users, roles, groups, hotels, visas, Umrah packages, payment approvals, Catalyst ERP lookups, promo gallery carousels, and auto-cancel hold policies) into a single public `/js/app.js` bundle — plus `1` lazy chunk (`/js/265.js`, `laravel-vue-pagination`).
> 4. **100% Count Parity Guarantee**: Every single one of the **126** unique page/API contracts has exactly **1 dedicated row** in Section 2 below, and all 5 domain files sum identically (`21 + 15 + 27 + 27 + 36 = 126` total; `6 + 4 + 3 + 6 + 6 = 25` live-verified; `15 + 11 + 24 + 21 + 30 = 101` static-only; `6 + 13 + 5 + 7 + 6 = 37` live page/API HTTP calls + `9` static asset fetches = **`46` total live HTTP requests**).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[auth-and-agent.md](./auth-and-agent.md)** | **21** | **6** | **15** | **6** | Laravel session auth (`GET/POST /login`, `0` CAPTCHA/2FA, `302 -> /admin/new/booking`), `POST /logout`, `/register`, `/password/reset`, `/admin` dashboard & `/admin/getDashboardData`, `/admin/settings` (`update/settings`, `update/password`), `/admin/contact-us`, global feedback modal, and static user/role/permission admin CRUD (`/admin/user*`, `/admin/roles/options`, `/admin/permissions/options`, `/admin/feedbacks*`). |
| **[group-tickets.md](./group-tickets.md)** | **15** | **4** | **11** | **13** | **PROVEN SAER `portal_6a64a79de34569f29b78f454` ORIGIN**: `/admin/new/booking` 7-card launcher, `/admin/get/airlines` (`139` route-buckets), `/admin/booking/groups?type={0\|UMRAH\|KSA\|UAE\|OMAN\|UK}` (`233` live group tickets, `22` API sectors / `23` raw strings, `10` carriers), `/admin/booking/create/{groupId}` (exposing `price_details` 3-slab tiers + `pnr` + `purchase_price`), `POST /check/available_seats`, `POST /admin/booking/store`, and admin group/airline/carrier CRUD. |
| **[umrah-packages.md](./umrah-packages.md)** | **27** | **3** | **24** | **5** | **COMPLETE UMRAH PACKAGES ENGINE**: `/admin/carrier/options?available_umrah_packages=1` (`4` carriers: `SV`, `PK`, `FZ`, `XY`), `/admin/booking/groups?type=UMRAH_PACKAGE` (`69` departure groups [`52` shared + `17` exclusive] / `443` variants, `ROE 76`, `visa_rate 550 SAR`, `commission 30,000 PKR`), `/admin/booking/create/{groupId}/{packageId}`, `/admin/umrah/posters`, admin Umrah package/hotel/visa CRUD, and legacy `/admin/package*` CRUD. |
| **[bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md)** | **27** | **6** | **21** | **7** | Agent booking lists (`/admin/bookings` `TICKET`, `/admin/umrah_bookings` `UMRAH PACKAGE`), booking detail/update/media upload/e-ticket print (`/admin/booking/show/{id}`, `/admin/booking/update/{id}`, `/admin/booking/upload-media`, `/admin/ticket/{id}`), booking payments CRUD, corporate banks (`/admin/bank_details` & `/admin/get/banks`: `6` active + `2` `XYZ`), and IBFT payment requests workflow (`/admin/payment/request/*`). |
| **[catalyst-and-admin-static.md](./catalyst-and-admin-static.md)** | **36** | **6** | **30** | **6** | **Catalyst ERP** integration (`/admin/catalyst/ledger/report/from`, `/admin/catalyst/ledger/report`, `getCustomers`, `getSuppliers`), `/admin/site_settings` (`9` support contacts), promo gallery carousel CRUD (`/admin/upload/image`, `/admin/gallery/*`), `/admin/activity-logs/options`, `16` Blade-prop-injected admin Vue route descriptors (documented without inventing unverified paths), and **Phase C `travelsnetwork.pk`** (`4` live + `18` static routes). |
| **Subtotal (Page & API Contracts)** | **126** | **25** | **101** | **37** | Plus **`9` static asset fetches** (`6` JS/CSS bundles + `3` promo gallery banners in Section 3 below) = **`46` total live HTTP requests** (`request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 126 Unique Contracts)

| # | Method | Host / Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `travelnetwork.pk/login` | Portal Login UI | Public | **200 Live (#1: 7,192 B, 877 ms; CSRF, 0 CAPTCHA/2FA)** | [auth-and-agent.md](./auth-and-agent.md) |
| 2 | `POST` | `travelnetwork.pk/login` | Session Login | Public | **302 Live (#2: 781 B, 416 ms -> `/admin/new/booking`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 3 | `GET` | `travelnetwork.pk/admin` | Agent Dashboard UI | Session | **200 Live (#5: 30,134 B, 386 ms; `<dashboard>`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 4 | `GET` | `travelnetwork.pk/admin/getDashboardData` | Dashboard KPIs JSON | Session | **200 Live (#8: 304 B, 342 ms; `?option=today&chartData=true&year=2026`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 5 | `GET` | `travelnetwork.pk/admin/settings` | Profile Settings UI | Session | **200 Live (#24: 45,625 B, 592 ms; profile + password forms)** | [auth-and-agent.md](./auth-and-agent.md) |
| 6 | `GET` | `travelnetwork.pk/admin/contact-us` | Support & Contacts UI | Session | **200 Live (#25: 30,303 B, 309 ms; `<contact-us>`)** | [auth-and-agent.md](./auth-and-agent.md) |
| 7 | `GET` | `travelnetwork.pk/register` | Agent Signup UI | Public | Static (Linked on `/login`) | [auth-and-agent.md](./auth-and-agent.md) |
| 8 | `GET` | `travelnetwork.pk/password/reset` | Password Reset UI | Public | Static (Linked on `/login`) | [auth-and-agent.md](./auth-and-agent.md) |
| 9 | `POST` | `travelnetwork.pk/logout` | Session Logout | Session | Static (**NEVER CALLED**; `#logout-form` across all portal pages) | [auth-and-agent.md](./auth-and-agent.md) |
| 10 | `POST` | `travelnetwork.pk/admin/update/settings` | Update Profile | Session | Static (**WRITE — NEVER CALLED**; `admin-settings.html` form) | [auth-and-agent.md](./auth-and-agent.md) |
| 11 | `POST` | `travelnetwork.pk/admin/update/password` | Change Password | Session | Static (**WRITE — NEVER CALLED**; `admin-settings.html` form) | [auth-and-agent.md](./auth-and-agent.md) |
| 12 | `POST` | `travelnetwork.pk/admin/feedbacks/store` | Submit Feedback | Session | Static (**WRITE — NEVER CALLED**; global modal on all portal pages) | [auth-and-agent.md](./auth-and-agent.md) |
| 13 | `GET` | `travelnetwork.pk/admin/user` | Current User JSON | Session | Static (From `options-index` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 14 | `GET` | `travelnetwork.pk/admin/get/users` | User Search JSON | Admin | Static (From `bookings-create` `?search=` on-behalf selector) | [auth-and-agent.md](./auth-and-agent.md) |
| 15 | `GET` | `travelnetwork.pk/admin/roles/options` | Spatie Roles JSON | Admin | Static (From `users-create` & `users-edit` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 16 | `GET` | `travelnetwork.pk/admin/permissions/options` | Spatie Perms JSON | Admin | Static (From `users-edit` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 17 | `GET` | `travelnetwork.pk/admin/user/edit/{id}` | Edit User UI | Admin | Static (From `users-index` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 18 | `POST` | `travelnetwork.pk/admin/user/update_account/{id}` | Toggle User Status | Admin | Static (**WRITE — NEVER CALLED**; `{id, status}` in `users-index`) | [auth-and-agent.md](./auth-and-agent.md) |
| 19 | `POST` | `travelnetwork.pk/admin/user/delete/{id}` | Delete User | Admin | Static (**WRITE — NEVER CALLED**; `users-index` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 20 | `GET` | `travelnetwork.pk/admin/feedbacks` | Feedbacks List JSON | Admin | Static (From `feedbacks-index` / `contact-us` `?page=`) | [auth-and-agent.md](./auth-and-agent.md) |
| 21 | `POST` | `travelnetwork.pk/admin/feedbacks/update/{id}` | Update Feedback | Admin | Static (**WRITE — NEVER CALLED**; `feedbacks-index` in `app.js`) | [auth-and-agent.md](./auth-and-agent.md) |
| 22 | `GET` | `travelnetwork.pk/admin/new/booking` | New Booking Hub | Session | **200 Live (#3: 38,270 B, 535 ms; 7 cards + 3-slide promo modal)** | [group-tickets.md](./group-tickets.md) |
| 23 | `GET` | `travelnetwork.pk/admin/get/airlines` | 139 Airlines JSON | Session | **200 Live (#6: 76,432 B, 539 ms; 139 route-bucket records)** | [group-tickets.md](./group-tickets.md) |
| 24 | `GET` | `travelnetwork.pk/admin/booking/groups?type={0\|UMRAH\|KSA\|UAE\|OMAN\|UK}` | Group Tickets Board | Session | **200 Live 7× (#9,#11–#16: 30.9–463.2 KB; 233 tickets, dual HTML/JSON)** | [group-tickets.md](./group-tickets.md) |
| 25 | `GET` | `travelnetwork.pk/admin/booking/create/{groupId}` | Ticket Detail / Slabs | Session | **200 Live 4× (#29,#30,#41,#42: 1.9–34.0 KB; dual HTML/JSON + `price_details`)** | [group-tickets.md](./group-tickets.md) |
| 26 | `POST` | `travelnetwork.pk/check/available_seats` | Live Seat/Price Check | Session | Static (**NEVER CALLED**; `{group_id, umrah_package_id}` in `bookings-create`) | [group-tickets.md](./group-tickets.md) |
| 27 | `POST` | `travelnetwork.pk/admin/booking/store` | Booking Hold Commit | Session | Static (**WRITE — NEVER CALLED**; Ticket & Umrah booking commit) | [group-tickets.md](./group-tickets.md) |
| 28 | `POST` | `travelnetwork.pk/admin/group/store` | Create Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-create` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 29 | `GET` | `travelnetwork.pk/admin/group/edit/{id}` | Edit Group UI | Admin | Static (From `groups-index` & `groups-tier` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 30 | `POST` | `travelnetwork.pk/admin/group/edit/{id}` | Fetch Group Edit JSON | Admin | Static (From `groups-edit` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 31 | `POST` | `travelnetwork.pk/admin/group/update/{id}` | Update Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-edit` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 32 | `POST` | `travelnetwork.pk/admin/group/delete/{id}` | Delete Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-index` & `groups-tier`) | [group-tickets.md](./group-tickets.md) |
| 33 | `GET` | `travelnetwork.pk/admin/groups/{id}/activity` | Group Audit Log | Admin | Static (From `groups-edit` `<activity-timeline>` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 34 | `GET` | `travelnetwork.pk/admin/airline/edit/{id}` | Edit Airline Bucket UI | Admin | Static (From `airlines-index` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 35 | `POST` | `travelnetwork.pk/admin/airline/delete/{id}` | Delete Airline Bucket | Admin | Static (**WRITE — NEVER CALLED**; `airlines-index` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 36 | `GET` | `travelnetwork.pk/admin/carriers/{id}/edit` | Edit Carrier UI | Admin | Static (From `carriers-index` in `app.js`) | [group-tickets.md](./group-tickets.md) |
| 37 | `GET` | `travelnetwork.pk/admin/carrier/options?available_umrah_packages=1` | Umrah Carriers JSON | Session | **200 Live (#7: 243 B, 294 ms; 4 carriers: FZ, XY, PK, SV)** | [umrah-packages.md](./umrah-packages.md) |
| 38 | `GET` | `travelnetwork.pk/admin/booking/groups?type=UMRAH_PACKAGE` | Umrah Packages Board | Session | **200 Live 2× (#10 JSON 1,089,426 B; #17 HTML 30,898 B; 69 grps / 443 pkgs)** | [umrah-packages.md](./umrah-packages.md) |
| 39 | `GET` | `travelnetwork.pk/admin/booking/create/{groupId}/{packageId}` | Umrah Booking Detail | Session | **200 Live 2× (#31 HTML 34,016 B; #32 JSON 3,231 B; `12634/1779`)** | [umrah-packages.md](./umrah-packages.md) |
| 40 | `GET` | `travelnetwork.pk/admin/umrah/posters` | Umrah Poster Builder | Session | Static (Linked from `available-groups` when `:poster_enabled` true) | [umrah-packages.md](./umrah-packages.md) |
| 41 | `GET` | `travelnetwork.pk/admin/get/umrah_groups` | Umrah Groups Selector | Admin | Static (From `create-umrah-package` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 42 | `GET` | `travelnetwork.pk/admin/group/{id}/accommodation-schedule` | Stay Schedule JSON | Admin | Static (From `create-umrah-package` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 43 | `GET` | `travelnetwork.pk/admin/default/rates` | Default ROE/Comm JSON | Admin | Static (From `groups-edit` & `create-umrah-package` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 44 | `GET` | `travelnetwork.pk/admin/lookups/hotels` | Hotels Lookup JSON | Admin | Static (From `groups-edit` & `create-umrah-package` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 45 | `GET` | `travelnetwork.pk/admin/lookups/getVisaDetails` | Visa Lookup JSON | Admin | Static (From `create-umrah-package` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 46 | `POST` | `travelnetwork.pk/admin/store/umrah_package` | Create Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package`) | [umrah-packages.md](./umrah-packages.md) |
| 47 | `PUT` | `travelnetwork.pk/admin/update/umrah_package/{id}` | Update Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package`) | [umrah-packages.md](./umrah-packages.md) |
| 48 | `POST` | `travelnetwork.pk/admin/toggle/umrah_package/{id}` | Toggle Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package`) | [umrah-packages.md](./umrah-packages.md) |
| 49 | `DELETE` | `travelnetwork.pk/admin/delete/umrah_package/{id}` | Delete Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package`) | [umrah-packages.md](./umrah-packages.md) |
| 50 | `GET` | `travelnetwork.pk/admin/hotels` | Hotels CRUD List | Admin | Static (From `hotels-crud` `?page=` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 51 | `POST` | `travelnetwork.pk/admin/hotels` | Create Hotel + Slabs | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 52 | `PUT` | `travelnetwork.pk/admin/hotels/{id}` | Update Hotel + Slabs | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 53 | `DELETE` | `travelnetwork.pk/admin/hotels/{id}` | Delete Hotel | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 54 | `GET` | `travelnetwork.pk/admin/visas` | Visas CRUD List | Admin | Static (From `visa-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 55 | `POST` | `travelnetwork.pk/admin/visas` | Create Visa Provider | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 56 | `PUT` | `travelnetwork.pk/admin/visas/{id}` | Update Visa Provider | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 57 | `DELETE` | `travelnetwork.pk/admin/visas/{id}` | Delete Visa Provider | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 58 | `GET` | `travelnetwork.pk/admin/packages` | Legacy Packages UI | Admin | Static (From `packages-create` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 59 | `POST` | `travelnetwork.pk/admin/package/store` | Create Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-create` multipart) | [umrah-packages.md](./umrah-packages.md) |
| 60 | `GET` | `travelnetwork.pk/admin/package/edit/{id}` | Edit Legacy Pkg UI | Admin | Static (From `packages-index` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 61 | `POST` | `travelnetwork.pk/admin/package/edit/{id}` | Fetch Legacy Pkg JSON | Admin | Static (From `packages-edit` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 62 | `POST` | `travelnetwork.pk/admin/package/update/{id}` | Update Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-edit` multipart) | [umrah-packages.md](./umrah-packages.md) |
| 63 | `POST` | `travelnetwork.pk/admin/package/delete/{id}` | Delete Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-index` in `app.js`) | [umrah-packages.md](./umrah-packages.md) |
| 64 | `GET` | `travelnetwork.pk/admin/bookings` | Ticket Bookings UI | Session | **200 Live (#18: 30,304 B, 343 ms; `category="TICKET"`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 65 | `GET` | `travelnetwork.pk/admin/umrah_bookings` | Umrah Bookings UI | Session | **200 Live (#19: 30,325 B, 519 ms; `category="UMRAH PACKAGE"`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 66 | `GET` | `travelnetwork.pk/admin/bank_details` | Banks Directory | Session | **200 Live 2× (#20 HTML 30,499 B; #26 JSON `?page=1` 3,328 B; 8 rows)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 67 | `GET` | `travelnetwork.pk/admin/get/banks` | Active Banks JSON | Session | **200 Live (#27: 2,795 B, 277 ms; 6 active + 2 `XYZ` rows)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 68 | `GET` | `travelnetwork.pk/admin/payment/request/create` | Create IBFT UI | Session | **200 Live (#21: 30,191 B, 300 ms; `<payment-request-create>`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 69 | `GET` | `travelnetwork.pk/admin/payment/requests` | Payment Requests UI | Session | **200 Live (#22: 30,508 B, 276 ms; `<payment-request-index>`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 70 | `POST` | `travelnetwork.pk/admin/bookings` | Filter Bookings JSON | Session | Static (`agent-bookings-index` `?page=` POST filter) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 71 | `GET` | `travelnetwork.pk/admin/booking/show/{id}` | Booking Detail UI | Session | Static (From `agent-bookings-index` & `bookings-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 72 | `POST` | `travelnetwork.pk/admin/booking/show/{id}` | Fetch Booking JSON | Session | Static (From `agent-booking-show` & `bookings-show`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 73 | `POST` | `travelnetwork.pk/admin/booking/update/{id}` | Update Booking | Session/Admin | Static (**WRITE — NEVER CALLED**; status/pax/discount/notify) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 74 | `POST` | `travelnetwork.pk/admin/booking/upload-media` | Upload Pax Media | Session/Admin | Static (**WRITE — NEVER CALLED**; `passport_file`/`visa_file`/`hotel_voucher_file`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 75 | `GET` | `travelnetwork.pk/admin/ticket/{id}` | E-Ticket / Invoice | Session | Static (Supports `?print_with_fares=yes`; linked from booking rows) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 76 | `GET` | `travelnetwork.pk/admin/bookings/{id}/activity` | Booking Audit Log | Admin | Static (From `bookings-show` `<activity-timeline>`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 77 | `GET` | `travelnetwork.pk/admin/get_filter_options` | Filter Options JSON | Admin | Static (From `bookings-index` & `booking-payments-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 78 | `PUT` | `travelnetwork.pk/admin/booking/payment/update/{id}` | Edit Payment Amount | Admin | Static (**WRITE — NEVER CALLED**; `booking-payments-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 79 | `DELETE` | `travelnetwork.pk/admin/booking/payment/delete/{id}` | Delete Payment | Admin | Static (**WRITE — NEVER CALLED**; `booking-payments-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 80 | `GET` | `travelnetwork.pk/admin/bank_details/create` | Create Bank UI | Admin | Static (Blade `create_route` prop on `<banks-index>`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 81 | `GET` | `travelnetwork.pk/admin/bank_details/edit/{id}` | Edit Bank UI | Admin | Static (From `banks-index` in `app.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 82 | `POST` | `travelnetwork.pk/admin/payment/request/create` | Submit IBFT Receipt | Session | Static (**WRITE — NEVER CALLED**; `multipart/form-data` receipt upload) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 83 | `POST` | `travelnetwork.pk/admin/payment/requests` | Filter Payments JSON | Session | Static (`payment-request-index` `?page=` POST filter) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 84 | `GET` | `travelnetwork.pk/admin/payment/request/edit/{id}` | Edit IBFT UI | Session/Admin | Static (From `payment-request-index` in `app.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 85 | `POST` | `travelnetwork.pk/admin/payment/request/edit/{id}` | Fetch IBFT Edit JSON | Session/Admin | Static (From `payment-request-edit` in `app.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 86 | `POST` | `travelnetwork.pk/admin/payment/request/update/{id}` | Update IBFT Receipt | Session/Admin | Static (**WRITE — NEVER CALLED**; `payment-request-edit` multipart) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 87 | `POST` | `travelnetwork.pk/admin/payment/request/status/{id}` | Approve/Decline IBFT | Admin | Static (**WRITE — NEVER CALLED**; `payment-request-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 88 | `GET` | `travelnetwork.pk/admin/payment/request/{id}/bookings` | Allocatable Bookings | Admin | Static (From `payment-request-index` allocation modal) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 89 | `POST` | `travelnetwork.pk/admin/payment/request/{id}/booking` | Allocate IBFT Funds | Admin | Static (**WRITE — NEVER CALLED**; `{allocations: [...]}`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 90 | `POST` | `travelnetwork.pk/admin/payment/request/delete/{id}` | Delete IBFT Request | Admin | Static (**WRITE — NEVER CALLED**; `payment-request-index`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 91 | `GET` | `travelnetwork.pk/admin/catalyst/ledger/report/from` | Catalyst Ledger Form | Session | **200 Live (#23: 32,200 B, 474 ms; `from_date`/`to_date` form)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 92 | `GET` | `travelnetwork.pk/admin/site_settings?type=contacts` | Support Contacts JSON | Session | **200 Live (#28: 1,593 B, 301 ms; 9 official phone/mobile rows)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 93 | `GET` | `travelsnetwork.pk/Agent/login` | Sister Login UI | Public | **200 Live (#43: 26,920 B, 649 ms; Hostinger LiteSpeed PHP 8.3)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 94 | `POST` | `travelsnetwork.pk/Agent/login` | Sister Session Login | Public | **302 Live (#44: 370 B, 708 ms -> `/Agent`; sets `b2_session`)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 95 | `GET` | `travelsnetwork.pk/Agent/dashboard` | Sister Dashboard | Session | **200 Live (#45: 53,730 B, 600 ms; 6-provider GDS/NDC, 0 groups)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 96 | `GET` | `travelsnetwork.pk/Agent/UmrahPackages/Bookings` | Sister Umrah Bookings | Session | **200 Live (#46: 34,556 B, 585 ms; 0 rows sanity proof)** | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 97 | `GET` | `travelnetwork.pk/admin/catalyst/ledger/report` | Catalyst Report Output | Session | Static (Form target on `#23`: `from_date`, `to_date`, `customer_id`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 98 | `GET` | `travelnetwork.pk/admin/catalyst/getCustomers` | Catalyst Customers | Admin | Static (From `users-create` & `users-edit` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 99 | `GET` | `travelnetwork.pk/admin/catalyst/getSuppliers` | Catalyst Suppliers | Admin | Static (From `groups-create` & `groups-edit` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 100 | `POST` | `travelnetwork.pk/admin/site_settings/store` | Create Site Setting | Admin | Static (**WRITE — NEVER CALLED**; `options-index` & `contact-us`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 101 | `POST` | `travelnetwork.pk/admin/site_settings/update/{id}` | Update Site Setting | Admin | Static (**WRITE — NEVER CALLED**; `options-index` & `contact-us`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 102 | `DELETE` | `travelnetwork.pk/admin/site_settings/delete/{id}` | Delete Site Setting | Admin | Static (**WRITE — NEVER CALLED**; `contact-us` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 103 | `POST` | `travelnetwork.pk/admin/upload/image` | Upload Promo Banner | Admin | Static (**WRITE — NEVER CALLED**; `gallery-create` multipart) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 104 | `POST` | `travelnetwork.pk/admin/gallery/{id}/caption` | Edit Banner Caption | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 105 | `POST` | `travelnetwork.pk/admin/gallery/{id}/popup` | Toggle Popup Banner | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 106 | `POST` | `travelnetwork.pk/admin/gallery/popup/order` | Reorder Popup Slides | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index` `{ids: [...]}`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 107 | `POST` | `travelnetwork.pk/admin/gallery/delete/{id}` | Delete Promo Banner | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 108 | `GET` | `travelnetwork.pk/admin/activity-logs/options` | Audit Filter Options | Admin | Static (From `activity-timeline` `?kind=&search=` in `app.js`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 109 | `GET` | `travelsnetwork.pk/` | Sister Public Home | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 110 | `GET` | `travelsnetwork.pk/flights` | Sister Public Flights | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 111 | `GET` | `travelsnetwork.pk/visa` | Sister Public Visa | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 112 | `GET` | `travelsnetwork.pk/hotels` | Sister Public Hotels | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 113 | `GET` | `travelsnetwork.pk/groups` | Sister Public Groups | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 114 | `GET` | `travelsnetwork.pk/aboutUs` | Sister Public About | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 115 | `GET` | `travelsnetwork.pk/ourTeam` | Sister Public Team | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 116 | `GET` | `travelsnetwork.pk/contactUs` | Sister Public Contact | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 117 | `GET` | `travelsnetwork.pk/Agent/register` | Sister Agent Signup | Public | Static (Linked on `travelsnetwork.pk/Agent/login`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 118 | `GET` | `travelsnetwork.pk/Agent` | Sister Login Target | Session | Static (`302 Location` target on `#44` + sidebar home link) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 119 | `POST` | `travelsnetwork.pk/Agent/logout` | Sister Logout | Session | Static (**NEVER CALLED**; `#logout-form` on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 120 | `GET` | `travelsnetwork.pk/Agent/Profile/profile` | Sister Profile | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 121 | `GET` | `travelsnetwork.pk/Agent/Flights/index` | Sister GDS/NDC Flights | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 122 | `GET` | `travelsnetwork.pk/Agent/Hotels/getHotelBookings` | Sister Hotel Bookings | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 123 | `GET` | `travelsnetwork.pk/Agent/Banks/allBanks` | Sister Corporate Banks | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 124 | `GET` | `travelsnetwork.pk/Agent/Banks/addPayment` | Sister Add Payment | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 125 | `GET` | `travelsnetwork.pk/Agent/Banks/viewPayment` | Sister View Payments | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |
| 126 | `GET` | `travelsnetwork.pk/Agent/Accounts/ledger` | Sister Ledger | Session | Static (Sidebar link on `#45`/`#46`) | [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) |

*(Note: `16` additional back-office admin Vue components in `app.js` consume Blade-injected route props [`this.route`, `this.store_route`, `this.get_route`, `this.carriers_route`, `this.show_route`, `this.submit_route`] whose literal URL paths are only rendered on super-admin HTML views inaccessible to `role_id: 3`. Those `16` prop-injected contracts are documented verbatim in [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) Section 4 without inventing unverified paths.)*

---

## 3. Captured Static JS, CSS & Promo Media Fetches (All 9 Assets)

To reconcile the **`37`** live page/API HTTP calls above to the **`46`** total live HTTP requests in `request-log.jsonl`:

| Req # | Method | Path (`travelnetwork.pk`) | Status | Size (B) | Latency (ms) | Asset Role & Static Extraction Yield |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 4 | `GET` | `/js/app.js?id=8fe9e6b961cde136fd4ca72eda57888a` | `200` | 3,153,655 | 772 | **Primary Webpack 5 / Laravel Mix Vue 2 SPA bundle** (`55` unique `.component()` registrations: `50` custom first-party + `5` UI libraries; `75` `/admin/*` literals + `/check/available_seats`) |
| 33 | `GET` | `/storage/gallery/1795703765.jpeg` | `200` | 451,175 | 500 | Login popup promo slide 1: **"UMRAH PACKAGE — DISCOUNT PKR 30,000"** (independent commercial confirmation of `commission = 30000`) |
| 34 | `GET` | `/storage/gallery/1795703739.jpeg` | `200` | 410,724 | 498 | Login popup promo slide 2: **"EXCLUSIVE AIRLINE DISCOUNTS"** (live GDS/NDC rates: Saudia `-5%`, PIA `-3%`, Airblue/AirSial/flydubai/AirArabia Face Value) |
| 35 | `GET` | `/storage/gallery/1796985657.png` | `200` | 2,029,374 | 464 | Login popup promo slide 3: **SAFEER SAKNI-2** (`700m Opp Top Ten, Madinah` promo `28 SAR` sharing / `140 SAR` room, `19–27 DEC`) |
| 36 | `GET` | `/assets/css/custom_style.css?var=1.1` | `200` | 671 | 319 | Portal custom CSS overrides (`0` route hints) |
| 37 | `GET` | `/assets/css/css/style.css?var=1.2.0` | `200` | 550,616 | 283 | Main admin Bootstrap 4 theme CSS (`0` route hints) |
| 38 | `GET` | `/assets/css/css/login.css` | `200` | 538,111 | 260 | Login view stylesheet (`0` route hints) |
| 39 | `GET` | `/assets/js/app.min.js` | `200` | 16,300 | 223 | Admin sidebar/layout helper script (`0` route hints) |
| 40 | `GET` | `/js/265.js` | `200` | 6,958 | 191 | Lazy-loaded Webpack chunk `265` (`laravel-vue-pagination`, `0` route hints) |

---

## 4. Global Transport, Authentication & CSRF Conventions

| Dimension | `travelnetwork.pk` (Primary Audited Portal) | `travelsnetwork.pk` (Phase C Sister Live-Ticketing Portal) |
| :--- | :--- | :--- |
| **Edge / Server** | **Cloudflare** (`server: cloudflare`, `cf-cache-status: DYNAMIC`, `cf-ray: ...-MCT`), HTTP/3 `alt-svc: h3=":443"; ma=86400`, Brotli (`br`), Rocket Loader | **Hostinger LiteSpeed** (`server: LiteSpeed`, `platform: hostinger`, `panel: hpanel`, `x-powered-by: PHP/8.3.38`), HTTP/3, Brotli (`br`) |
| **Session Cookie** | `travel_network_tours_session` (`HttpOnly; SameSite=Lax; Max-Age=7200; path=/` — **MISSING `Secure` flag**) | `b2_session` (`HttpOnly; Secure; SameSite=Lax; Max-Age=3600; path=/`) |
| **CSRF Cookie** | `XSRF-TOKEN` (`SameSite=Lax; Max-Age=7200; path=/` — **MISSING `Secure` flag**) | `XSRF-TOKEN` (`Secure; SameSite=Lax; Max-Age=3600; path=/`) |
| **CSRF & JSON Negotiation** | Blade `<form>` submits `_token`; Axios sends `X-XSRF-TOKEN` / `X-CSRF-TOKEN` + `X-Requested-With: XMLHttpRequest` + `Accept: application/json` (triggers JSON mode on dual-format `GET` routes) | Blade `<form>` submits hidden `_token` (`#form-login`, `#logout-form`) |
| **Security Headers** | **`0 / 6` standard security headers** (missing HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) | `content-security-policy: upgrade-insecure-requests` only (missing HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy) |
| **Pacing Compliance** | `42` requests over `17.56 min`, `minGapSec = 15.66s`, `median = 19.42s`, `avg = 2.39 req/min`, peak `4 req/60s`, **`0` 403/429/5xx/CF challenges** | `4` requests over `0.94 min`, `minGapSec = 16.21s`, `median = 21.27s`, **`0` blocks** |
