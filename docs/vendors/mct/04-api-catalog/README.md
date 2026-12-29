# 04 — MCT Travel & Tours Complete API Catalog Master Index (`mcttravels.com`)

> **Primary B2B Portal Origin**: `https://mcttravels.com` (**MCT Travel & Tours / Mian Channu Travels International**, G.T. Road Near UBL Bank, Mian Channu, Punjab — co-branded in the admin header with **Travel Store International**).
> **Platform Stack**: **Laravel (PHP `8.3.38`)** + **Spatie `laravel-permission`** + **Vue 2 (`2.7` / Webpack 5 Laravel Mix, `34` custom Vue SFCs compiled into `2.53 MB` `/js/app.js`)** + Bootstrap 4 + jQuery + Flatpickr + SweetAlert2 + Canvas 2D Umrah poster generator — authored by **Upheld Solutions** (`upheldsolutions.com`), sharing the **identical white-label codebase lineage** as [`travelnetwork.pk`](../../travelnetwork/04-api-catalog/INDEX.md) (extended with GMS multi-vendor ticket federation, eCRM Umrah sync, and a 10-endpoint Partner REST API). Hosted on **Hostinger hPanel / LiteSpeed** behind **Cloudflare** (`HTTP/3`, Brotli, `cf-cache-status: DYNAMIC`).
> **Reconciled Coverage**: **100 unique `METHOD + path` contracts** across **5 domain catalog files** (**26 live-verified** across **`33`** paced page/API calls + **`3`** static JS bundle fetches = **`36` total live HTTP requests on `mcttravels.com`** [`35` logged in `request-log.jsonl` + `1` initial pre-log `GET /login`], plus `2` external Postman Documenter fetches and `1` public TFC stream cross-check; **`0` `429/403/5xx`/WAF/CAPTCHA errors**, **`0` write mutations** + **74 statically extracted / officially documented contracts**: `64` from the `34` decompiled Vue SFCs & Blade HTML + `10` from MCT's official public Postman collection).
> **Critical Architectural & Security Findings**:
> 1. **Dual-Format Content-Negotiated Laravel Routes**: Three primary `GET` routes (`/admin/booking/groups?type=0`, `/admin/booking/groups?type=UMRAH%20PACKAGE`, and `/admin/booking/create/{groupId}[/{packageId}]`) serve **Blade HTML** on `Accept: text/html` and **structured JSON** on `Accept: application/json` + `X-Requested-With: XMLHttpRequest`.
> 2. **Un-Deduplicated JSON vs. Deduplicated HTML / Partner API (`220` vs. `191` / `193`)**: `GET /admin/booking/groups?type=0` (JSON) returns **all `220` raw rows** across all GMS providers (`20` MCT direct + `200` resold GMS rows), whereas the Blade HTML view (`191` rows) and the official Partner REST API `/api/available/groups` (`193` rows observed via TFC) deduplicate identical `(airline_id, sector, dept_date)` rows by keeping the cheapest GMS copy (`28` higher-priced/duplicate GMS rows dropped).
> 3. **CRITICAL `SEC-01` (BOLA / OWASP API3) & `SEC-02`/`SEC-03` Data Leaks**: `GET /admin/booking/groups?type=0` (JSON) serializes third-party **`bookings[]` + `passengers[]`** across **`61 / 220` groups** (`145` third-party bookings, `216` passengers, `108` passport numbers, `54` agencies), PLUS wholesale **`purchase_price`** and live **`pnr`** on **`220 / 220` tickets & `175 / 175` Umrah groups**.
> 4. **100% Count Parity Guarantee**: Every one of the **100** unique contracts has exactly **1 dedicated row** in Section 2 below, and all 5 domain files sum identically (`31 + 13 + 29 + 17 + 10 = 100` total; `14 + 4 + 2 + 6 + 0 = 26` live-verified; `17 + 9 + 27 + 11 + 10 = 74` static/documented; `15 + 9 + 3 + 6 + 0 = 33` live page/API calls + `3` static JS asset fetches = **`36` total live requests on `mcttravels.com`**).

---

## 1. Domain Catalog Summary

| Domain File | Total Contracts | Live Verified | Static / Doc | Live MCT Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[public-auth-and-webmcp.md](./public-auth-and-webmcp.md)** | **31** | **14** | **17** | **15** | Public storefront (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/terms`), agentic SEO & WebMCP (`/robots.txt` `Content-Signal`, `/sitemap.xml`, `/index.md`, `/js/webmcp.js`), Laravel CSRF auth (`GET/POST /login`, `/register`, `/password/reset`, `POST /logout`), `/admin` dashboard, feedback modal, and static admin user/role/site-settings/gallery CRUD. |
| **[group-tickets.md](./group-tickets.md)** | **13** | **4** | **9** | **9** | Internal Group Tickets web/AJAX engine: `/admin/booking/groups?type=0` (`220` raw JSON / `191` HTML, `20` direct MCT + `200` GMS resold, `SEC-01`–`SEC-03` leaks), `/admin/booking/create/{groupId}` (direct & GMS `1/2/3`), `POST /check/available_seats`, `GET /admin/get/airlines` (`404`), `POST /admin/booking/store`, and admin group/airline CRUD + visibility toggle. |
| **[umrah-packages.md](./umrah-packages.md)** | **29** | **2** | **27** | **3** | Internal Complete Umrah Packages engine: `/admin/booking/groups?type=UMRAH%20PACKAGE` (`175` eCRM groups / `2,625` live packages in `1` `4.21 MB` JSON GET; **99.43% UUIDv4 identical to SkyPass Tenant C**), `/admin/booking/create/{groupId}/{packageId}`, plus admin calculator, `umrah-package-templates` bulk generator, hotels/visas CRUD, and legacy `/admin/package/*` CMS. |
| **[bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md)** | **17** | **6** | **11** | **6** | Agent & admin booking archives (`GET/POST /admin/bookings`, `GET /admin/umrah_bookings`), booking detail/update/passport & visa media (`/admin/booking/show/{id}`, `/admin/booking-detail/{id}/visa-file`), e-ticket print (`/admin/ticket/{id}`), GMS rebook & import (`/admin/booking/rebook/{id}`, `/admin/booking/import_gms`), booking payments CRUD, `8` corporate banks (`/admin/bank_details`), and printable/XLSX agent ledger (`/admin/agents/ledger/report`). |
| **[partner-rest-api-v1.md](./partner-rest-api-v1.md)** | **10** | **0** | **10** | **0** | All **10 official Bearer-token REST API endpoints** under `/api/*` extracted from MCT's public Postman Documenter (`documenter.getpostman.com/view/7529188/2sB34oAc3m`), with **100% scrubbed demo credentials (`SEC-04`)**, `api_access` / `umrah_api_access` gating notes, and live parity verification against TFC's `mct` stream (`192/193` matches). |
| **Subtotal (Page & API Contracts)** | **100** | **26** | **74** | **33** | Plus **`3` static JS asset fetches** (Section 3 below) = **`36` total live requests on `mcttravels.com`** (`35` logged in `request-log.jsonl` + `1` pre-log `GET /login`). |

---

## 2. Complete Master Endpoint Matrix (All 100 Unique Contracts)

| # | Method | Path (`https://mcttravels.com`) | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/` | Public Home | Public | **200 Live (#11: 25,181 B, 500 ms; Postman link in footer)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 2 | `GET` | `/about` | Public About | Public | **200 Live (#21: 17,927 B, 488 ms; "Al-Marwa" template text)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 3 | `GET` | `/packages` | Public Packages | Public | **200 Live (#20: 14,942 B, 501 ms; empty B2C container)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 4 | `GET` | `/gallery` | Public Gallery | Public | **200 Live (#34: 15,733 B, 540 ms; 1 flyer: UK GROUPS)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 5 | `GET` | `/contact` | Public Contact | Public | **200 Live (#22: 20,056 B, 559 ms; Faisalabad map copy-paste)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 6 | `GET` | `/terms` | Public Terms | Public | **200 Live (#19: 15,323 B, 606 ms; airline rule deferral)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 7 | `GET` | `/robots.txt` | Crawler Policy | Public | **200 Live (#25: 109 B, 455 ms; `Content-Signal: ai-train=no`)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 8 | `GET` | `/sitemap.xml` | XML Sitemap | Public | **200 Live (#33: 754 B, 482 ms; 6 static URLs)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 9 | `GET` | `/index.md` | Markdown Guide | Public | **200 Live (#24: 1,346 B, 551 ms; `text/markdown` alternate)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 10 | `GET` | `/js/webmcp.js` | WebMCP Script | Public | **200 Live (#23: 1,198 B, 487 ms; `get_travel_site_guide`)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 11 | `GET` | `/login` | Portal Login UI | Public | **200 Live 2× (#0 pre-log + #1: 5,107 B, 566 ms; 0 2FA/CAPTCHA)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 12 | `POST` | `/login` | Session Login | Public | **302 Live (#2: 725 B, 545 ms -> `/admin`)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 13 | `GET` | `/register` | Agent Signup UI | Public | **200 Live (#35: 7,659 B, 482 ms; 6-field agent form)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 14 | `GET` | `/admin` | Agent Dashboard | Session | **200 Live (#3: 35,532 B, 569 ms; 2 flow cards + stats)** | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 15 | `POST` | `/register` | Agent Signup Submit | Public | Static (**WRITE — NEVER CALLED**; `35-public-register.html`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 16 | `GET` | `/password/reset` | Password Reset UI | Public | Static (Linked on `/login`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 17 | `POST` | `/contact` | Contact Inquiry | Public | Static (**WRITE — NEVER CALLED**; `22-public-contact.html`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 18 | `POST` | `/logout` | Session Logout | Session | Static (**NEVER CALLED**; `#logout-form` on all admin pages) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 19 | `POST` | `/admin/feedbacks/store` | Submit Feedback | Session | Static (**WRITE — NEVER CALLED**; global modal on admin pages) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 20 | `GET` | `/admin/user` | Current User JSON | Session | Static (`options-index.js` hardcoded `superadmin@mcttravels.com`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 21 | `GET` | `/admin/get/users` | Agent Search JSON | Admin | Static (`bookings-create.js` `?search=` book-on-behalf) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 22 | `GET` | `/admin/roles/{type}/options` | Spatie Roles JSON | Admin | Static (`users-create.js` & `users-edit.js` guard-scoped) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 23 | `GET` | `/admin/user/edit/{id}` | Edit User UI | Admin | Static (`users-index.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 24 | `POST` | `/admin/user/update_account/{id}` | Toggle User Status | Admin | Static (**WRITE — NEVER CALLED**; `{id, status}` `10`/`20`/`50`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 25 | `POST` | `/admin/user/delete/{id}` | Soft-Delete User | Admin | Static (**WRITE — NEVER CALLED**; `users-index.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 26 | `POST` | `/admin/user/restore/{id}` | Restore User | Admin | Static (**WRITE — NEVER CALLED**; `users-edit.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 27 | `GET` | `/admin/site_settings` | Site Settings JSON | Admin | Static (`options-index.js` & `umrah-main.js` `?type=`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 28 | `POST` | `/admin/site_settings/store` | Create Setting | Admin | Static (**WRITE — NEVER CALLED**; `options-index.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 29 | `POST` | `/admin/site_settings/update/{id}` | Update Setting | Admin | Static (**WRITE — NEVER CALLED**; `options-index.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 30 | `POST` | `/admin/upload/image` | Upload Gallery Img | Admin | Static (**WRITE — NEVER CALLED**; `gallery-create.js` multipart) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 31 | `POST` | `/admin/gallery/delete/{id}` | Delete Gallery Img | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index.js`) | [public-auth-and-webmcp.md](./public-auth-and-webmcp.md) |
| 32 | `GET` | `/admin/booking/groups?type=0` | Group Tickets Board | Session | **200 Live 2× (#5 HTML 636.8 KB [191]; #14 JSON 700.6 KB [220])** | [group-tickets.md](./group-tickets.md) |
| 33 | `GET` | `/admin/booking/create/{groupId}` | Ticket Detail / Form | Session | **200 Live 5× (#26 HTML; #27–#30 JSON: direct + GMS 1/2/3)** | [group-tickets.md](./group-tickets.md) |
| 34 | `POST` | `/check/available_seats` | Pre-Booking Seat Check | Session | **200 Live (#32: 12 B, 648 ms; `{"seats":17}`, read-only)** | [group-tickets.md](./group-tickets.md) |
| 35 | `GET` | `/admin/get/airlines` | Airlines Lookup | Session | **404 Live (#16: 21 B, 482 ms; dead/unmounted route from `new-booking.js`)** | [group-tickets.md](./group-tickets.md) |
| 36 | `POST` | `/admin/booking/store` | Commit Hold Booking | Session | Static (**WRITE — NEVER CALLED**; Blade prop on `<bookings-create>`) | [group-tickets.md](./group-tickets.md) |
| 37 | `POST` | `/admin/group/store` | Create Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-create.js`) | [group-tickets.md](./group-tickets.md) |
| 38 | `GET` | `/admin/group/edit/{id}` | Edit Group UI | Admin | Static (`groups-index.js`) | [group-tickets.md](./group-tickets.md) |
| 39 | `POST` | `/admin/group/edit/{id}` | Fetch Group Edit JSON | Admin | Static (`groups-edit.js`) | [group-tickets.md](./group-tickets.md) |
| 40 | `POST` | `/admin/group/update/{id}` | Update Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-edit.js`) | [group-tickets.md](./group-tickets.md) |
| 41 | `POST` | `/admin/group/delete/{id}` | Delete Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-index.js`) | [group-tickets.md](./group-tickets.md) |
| 42 | `POST` | `/admin/group/{id}/visibility` | Toggle `is_hidden` | Admin | Static (**WRITE — NEVER CALLED**; `groups-index.js`) | [group-tickets.md](./group-tickets.md) |
| 43 | `GET` | `/admin/airline/edit/{id}` | Edit Airline UI | Admin | Static (`airlines-index.js`) | [group-tickets.md](./group-tickets.md) |
| 44 | `POST` | `/admin/airline/delete/{id}` | Delete Airline | Admin | Static (**WRITE — NEVER CALLED**; `airlines-index.js`) | [group-tickets.md](./group-tickets.md) |
| 45 | `GET` | `/admin/booking/groups?type=UMRAH%20PACKAGE` | Umrah Packages Board | Session | **200 Live 2× (#6 HTML 24.6 KB; #15 JSON 4.21 MB [175/2,625])** | [umrah-packages.md](./umrah-packages.md) |
| 46 | `GET` | `/admin/booking/create/{groupId}/{packageId}` | Umrah Pkg Detail | Session | **200 Live (#31 JSON: 3,381 B, 501 ms; `13013/714` `UP-112634`)** | [umrah-packages.md](./umrah-packages.md) |
| 47 | `GET` | `/admin/get/umrah_groups` | Umrah Groups Lookup | Admin | Static (`create-umrah-package.js`) | [umrah-packages.md](./umrah-packages.md) |
| 48 | `GET` | `/admin/default/rates` | Default ROE/Comm JSON | Admin | Static (`create-umrah-package.js` & `umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 49 | `GET` | `/admin/lookups/hotels` | Hotels Lookup JSON | Admin | Static (`create-umrah-package.js`, `groups-edit.js`, `templates`) | [umrah-packages.md](./umrah-packages.md) |
| 50 | `GET` | `/admin/lookups/getVisaDetails` | Visas Lookup JSON | Admin | Static (`create-umrah-package.js`, `groups-edit.js`, `templates`) | [umrah-packages.md](./umrah-packages.md) |
| 51 | `GET` | `/admin/lookups/umrahPackageTemplates` | Templates Lookup | Admin | Static (`create-umrah-package.js` & `groups-edit.js`) | [umrah-packages.md](./umrah-packages.md) |
| 52 | `POST` | `/admin/store/umrah_package` | Create Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package.js`) | [umrah-packages.md](./umrah-packages.md) |
| 53 | `PUT` | `/admin/update/umrah_package/{id}` | Update Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package.js`) | [umrah-packages.md](./umrah-packages.md) |
| 54 | `DELETE` | `/admin/delete/umrah_package/{id}` | Delete Umrah Pkg | Admin | Static (**WRITE — NEVER CALLED**; `create-umrah-package.js`) | [umrah-packages.md](./umrah-packages.md) |
| 55 | `GET` | `/admin/hotels` | Hotels CRUD List | Admin | Static (`hotels-crud.js` `?page=`) | [umrah-packages.md](./umrah-packages.md) |
| 56 | `POST` | `/admin/hotels` | Create Hotel + Rates | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 57 | `PUT` | `/admin/hotels/{id}` | Update Hotel + Rates | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 58 | `DELETE` | `/admin/hotels/{id}` | Delete Hotel | Admin | Static (**WRITE — NEVER CALLED**; `hotels-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 59 | `GET` | `/admin/visas` | Visas CRUD List | Admin | Static (`visa-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 60 | `POST` | `/admin/visas` | Create Visa Rate | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 61 | `PUT` | `/admin/visas/{id}` | Update Visa Rate | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 62 | `DELETE` | `/admin/visas/{id}` | Delete Visa Rate | Admin | Static (**WRITE — NEVER CALLED**; `visa-crud.js`) | [umrah-packages.md](./umrah-packages.md) |
| 63 | `GET` | `/admin/umrah-package-templates` | Templates CRUD List | Admin | Static (`umrah-package-templates.js` `?page=` / `?all=1`) | [umrah-packages.md](./umrah-packages.md) |
| 64 | `POST` | `/admin/umrah-package-templates` | Create Template | Admin | Static (**WRITE — NEVER CALLED**; `umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 65 | `PUT` | `/admin/umrah-package-templates/{id}` | Update Template | Admin | Static (**WRITE — NEVER CALLED**; `umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 66 | `DELETE` | `/admin/umrah-package-templates/{id}` | Delete Template | Admin | Static (**WRITE — NEVER CALLED**; `umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 67 | `GET` | `/admin/umrah-package-templates/groups` | Eligible Bulk Groups | Admin | Static (`umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 68 | `POST` | `/admin/umrah-package-templates/bulk-packages` | Bulk Generate Pkgs | Admin | Static (**WRITE — NEVER CALLED**; `umrah-package-templates.js`) | [umrah-packages.md](./umrah-packages.md) |
| 69 | `POST` | `/admin/package/store` | Create Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-create.js` multipart) | [umrah-packages.md](./umrah-packages.md) |
| 70 | `GET` | `/admin/package/edit/{id}` | Edit Legacy Pkg UI | Admin | Static (`packages-index.js`) | [umrah-packages.md](./umrah-packages.md) |
| 71 | `POST` | `/admin/package/edit/{id}` | Fetch Legacy Pkg JSON | Admin | Static (`packages-edit.js`) | [umrah-packages.md](./umrah-packages.md) |
| 72 | `POST` | `/admin/package/update/{id}` | Update Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-edit.js` multipart) | [umrah-packages.md](./umrah-packages.md) |
| 73 | `POST` | `/admin/package/delete/{id}` | Delete Legacy Pkg | Admin | Static (**WRITE — NEVER CALLED**; `packages-index.js`) | [umrah-packages.md](./umrah-packages.md) |
| 74 | `GET` | `/admin/bookings` | Ticket Bookings UI | Session | **200 Live (#7: 24,563 B, 522 ms; `category="TICKET"`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 75 | `POST` | `/admin/bookings` | Filter Bookings JSON | Session | **200 Live (#18: 530 B, 904 ms; `?page=1`, `total: 0`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 76 | `GET` | `/admin/umrah_bookings` | Umrah Bookings UI | Session | **200 Live (#8: 24,570 B, 568 ms; `category="UMRAH PACKAGE"`)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 77 | `GET` | `/admin/bank_details` | Banks Directory UI | Session | **200 Live (#10: 32,329 B, 581 ms; 8 Mian Channu banks)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 78 | `GET` | `/admin/agents/ledger/report/from` | Agent Ledger Form | Session | **200 Live (#9: 25,713 B, 510 ms; date filter form)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 79 | `GET` | `/admin/agents/ledger/report` | Agent Ledger Output | Session | **200 Live (#17: 3,021 B, 918 ms; printable/XLSX, `0.00` bal)** | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 80 | `GET` | `/admin/booking/show/{id}` | Booking Detail UI | Session | Static (`agent-bookings-index.js` & `bookings-index.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 81 | `POST` | `/admin/booking/show/{id}` | Fetch Booking JSON | Session | Static (`agent-booking-show.js` & `bookings-show.js`; `refresh_provider`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 82 | `POST` | `/admin/booking/update/{id}` | Update Booking / Docs | Session/Admin | Static (**WRITE — NEVER CALLED**; pax/status/passport/visa/notify) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 83 | `GET` | `/admin/booking-detail/{id}/visa-file` | Download Visa PDF | Session/Admin | Static (`agent-booking-show.js` & `bookings-show.js`; `?download=1`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 84 | `GET` | `/admin/ticket/{id}` | Printable E-Ticket | Session | Static (`?print_with_fares=yes`; `agent-bookings-index.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 85 | `GET` | `/admin/get_filter_options` | Admin Filter Options | Admin | Static (`bookings-index.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 86 | `POST` | `/admin/booking/rebook/{id}` | Rebook Cancelled GMS | Admin | Static (**WRITE — NEVER CALLED**; `bookings-index.js` / `show`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 87 | `POST` | `/admin/booking/import_gms` | Import GMS Booking | Admin | Static (**WRITE — NEVER CALLED**; `{gms_preference_id, gms_booking_id}`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 88 | `GET` | `/admin/booking/payment/{id}` | Payment Receipt View | Admin | Static (`booking-payments-index.js` / `table.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 89 | `POST` | `/admin/booking/payment/store` | Record Payment Receipt | Admin | Static (**WRITE — NEVER CALLED**; `04-app-bundle.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 90 | `DELETE` | `/admin/booking/payment/delete/{id}` | Delete Payment Receipt | Admin | Static (**WRITE — NEVER CALLED**; `booking-payments-index.js`) | [bookings-banks-and-ledger.md](./bookings-banks-and-ledger.md) |
| 91 | `POST` | `/api/login` | Partner API Login | Public | Official Postman Doc (**NEVER CALLED**; `api_access=false`; `SEC-04` scrubbed) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 92 | `POST` | `/api/logout` | Partner API Logout | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 93 | `GET` | `/api/user` | Partner Profile | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 94 | `GET` | `/api/available/sectors` | Partner Sectors | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 95 | `GET` | `/api/available/airlines` | Partner Airlines | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 96 | `GET` | `/api/available/seats/{groupId}` | Partner Seat Check | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 97 | `GET` | `/api/available/groups` | Partner Group Feed | Bearer | Official Postman Doc (Verified via TFC stream: `193` deduped rows) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 98 | `GET` | `/api/group/detail/{groupId}` | Partner Group Detail | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 99 | `POST` | `/api/create/booking` | Partner Create Booking | Bearer | Official Postman Doc (**WRITE — NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |
| 100 | `GET` | `/api/show/booking/{bookingId}` | Partner Booking Detail | Bearer | Official Postman Doc (**NEVER CALLED**) | [partner-rest-api-v1.md](./partner-rest-api-v1.md) |

*(Note: `9` back-office Vue components in `/js/app.js` [`users-index/create/edit`, `airlines-index/create/edit`, `groups-index`, `packages-index`, `gallery-index`, `booking-payments-index`] also dispatch paginated/form `POST`/`GET` calls against Blade-injected `this.route` / `this.show_route` props rendered only on admin-role views inaccessible to `role_id: 3`; those prop-injected surfaces are noted in their respective domain docs without inventing unverified paths.)*

---

## 3. Captured Static JS Assets & External Reference Fetches (Reconciling All 39 Audit Requests)

| Req # | Host | Method | Path | Status | Bytes | Latency (ms) | Role |
| :-: | :--- | :---: | :--- | :---: | ---: | ---: | :--- |
| 4 | `mcttravels.com` | `GET` | `/js/app.js?id=c5cc968af62876e9cd92e0fe9d121b28` | `200` | 2,525,851 | 665 | Primary Webpack 5 / Laravel Mix Vue 2 bundle (`34` custom SFCs extracted) |
| 12 | `mcttravels.com` | `GET` | `/admin_assets/js/helpers.js` | `200` | 103,079 | 415 | Theme UI helpers (`cf-cache-status: HIT`) |
| 13 | `mcttravels.com` | `GET` | `/admin_assets/js/dashboard-custom.js?var=12321` | `200` | 2,657 | 652 | Dashboard script |
| Ext-1/2 | `documenter.getpostman.com` | `GET` | Public Postman collection `7529188/2sB34oAc3m` (HTML + JSON) | `200` | — | — | Official 10-endpoint Partner REST API documentation (`SEC-04` scrubbed on disk) |
| Ext-3 | `groups.tfctours.com` | `GET` | Public TFC `mct` stream cross-check (`193` rows) | `200` | — | — | Same-minute live comparison proving `192/193` exact ID parity & double-middleman penalty |

- **Exact Request Sum**: `33` live page/API calls on `mcttravels.com` (`32` in `request-log.jsonl` + `1` initial pre-log `GET /login`) + `3` static JS bundles (`#4`, `#12`, `#13`) = **`36` total requests on `mcttravels.com`** (`35` logged over `14.38 min`, `avg = 2.43 req/min`, `medianGap = 15.73s`, `minGap = 11.3s`, `8,508,245 B`, `0` `429/403/5xx`/WAF blocks) + `3` external reference fetches = **`39` total**.

---

## 4. Global Transport, Authentication & Security Header Summary

| Dimension | Observed Live Behavior (`2026-12-28 UTC`) |
| :--- | :--- |
| **Edge & Origin** | Cloudflare (`HTTP/3 alt-svc`, Brotli, `cf-cache-status: DYNAMIC`, SIN/NRT/MCT pops) -> Hostinger hPanel (`platform: hostinger`, `panel: hpanel`, `x-turbo-charged-by: LiteSpeed`, `x-powered-by: PHP/8.3.38`). |
| **Session Cookies** | `mct_travel_tours_session` (`HttpOnly; Secure; SameSite=Lax; Max-Age=7200; path=/`) + `XSRF-TOKEN` (`Secure; SameSite=Lax; Max-Age=7200; path=/`). Unlike `travelnetwork.pk` and `skypass.pk`, **both cookies set `Secure` properly**. |
| **CSRF & AJAX** | Blade `<form>` uses hidden `_token`; Axios sends `X-XSRF-TOKEN` / `X-CSRF-TOKEN`, `X-Requested-With: XMLHttpRequest`, and `Accept: application/json` (triggering JSON mode on dual-format `GET` routes). |
| **Partner REST API Auth** | `Authorization: Bearer <token>` minted by `POST /api/login` (gated by `users.api_access === true`; currently `false` on account `#1450`, `umrah_api_access === 0`). |
| **Security Headers** | **Grade F (`1/6` partial)**: `content-security-policy: upgrade-insecure-requests` ONLY; **missing** `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, while leaking PHP/LiteSpeed/Hostinger headers (`SEC-05`). |
