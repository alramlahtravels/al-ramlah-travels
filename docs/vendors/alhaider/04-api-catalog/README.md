# 04 — Al-Haider International Travels & Tours Complete API Catalog Master Index (`alhaidertravel.pk`)

> **Primary B2B Portal Origin**: `https://www.alhaidertravel.pk` (apex `https://alhaidertravel.pk` serves the exact same Laravel application and is the documented base URL for the official REST API).
> **Platform & Stack**: **Laravel PHP** (`PHP/8.2.27` on `LiteSpeed` origin behind **Cloudflare** HTTP/3 `alt-svc: h3=":443"` + Brotli `br`, `cf-cache-status: DYNAMIC`) + **Vue 2** (`32` registered SFC components compiled into `/js/app.js` `2,010,522 B`) + **Sneat Bootstrap 5** (`vertical-menu-template-free`) + **Spatie `laravel-permission`** (`guard_name: "web"`, Agent `role_id: 4` with `3` permissions) + **Laravel Passport** OAuth Bearer API tokens (`1`-year expiry, max `10` active tokens). Developed by **Upheld Solutions** (`https://upheldsolutions.com`), sharing the same core white-label architecture as sibling Upheld portals (`travelnetwork.pk` and `mcttravels.com`), scoped exclusively to **Group Airline Tickets** (zero Umrah package builder, zero Catalyst ERP, zero live GDS/NDC).
> **Official Public REST API Documentation**: Linked directly in the public homepage footer (`https://www.alhaidertravel.pk/` → `https://documenter.getpostman.com/view/7529188/2sAYdioVWw`, Postman collection `6dd2bef1-44f6-4334-8aa0-638cfe2e18aa`, published `2025-03-03T18:43:42.000Z`) covering **12 official Bearer-authenticated `/api/*` endpoints**.
> **Reconciled Coverage**: **71 unique `METHOD + host + path` page/API contracts** across **4 grouped domain catalogs** (**19 live-verified** across **`28`** read-only/login paced page & API HTTP calls + **`1`** static JS bundle fetch = **`29` total live HTTP requests** to target [`26×200`, `1×302`, `2×401`; `0` `429`/`403`/`5xx`/CF challenges/CAPTCHA/2FA; `0` write mutations] + **52 statically extracted** from the official Postman collection, `09-app.js` `32` Vue SFCs, and Blade HTML forms/links) — plus **11 Blade-prop-injected admin Vue route descriptors** documented without inventing unverified literal paths.

---

## 1. Domain Catalog Summary & 100% Count Parity

| Domain File | Total Contracts | Live Verified | Static Only | Live HTTP Calls | Primary Functional Scope |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **[official-rest-api.md](./official-rest-api.md)** | **12** | **1** | **11** | **1** | Official **12-endpoint Bearer REST API** (`https://alhaidertravel.pk/api/*`) from Postman docs: `/api/login`, `/api/logout`, `/api/user`, `/api/available/{sectors,airlines,seats/{id},groups}`, `/api/group/detail/{id}`, `/api/create/booking`, `/api/show/booking/{id}`, `/api/cancel/booking/{id}`, `/api/confirm/booking/{id}`. Includes 1-yr token policy, **10-token hard cap** (PKR 20,000 upgrade to 50), `60 req/min` rate limit headers, and wildcard `CORS: *`. |
| **[public-and-auth.md](./public-and-auth.md)** | **20** | **10** | **10** | **11** | Public B2C site (`/`, `/about`, `/packages` [empty], `/gallery` [empty], `/contact`, `/robots.txt`), Laravel session auth (`GET/POST /login`, `GET/POST /register`, `/password/reset`, `POST /logout`), Agent dashboard (`/admin`), global feedback modal (`/admin/feedbacks/store`), and admin user/role CRUD (`/admin/roles/options`, `/admin/user/{edit,delete,restore,update_account}/{id}`). |
| **[groups-and-bookings.md](./groups-and-bookings.md)** | **19** | **5** | **14** | **13** | **Core Inventory & Booking Engine**: Dual HTML/JSON `GET /admin/booking/groups` (`22` live blocks, `9` sectors, `5` carriers — **CRITICAL OWASP API3/BOLA `697.9 KB` payload leaking `166` third-party bookings / `96.5%` bloat!**), `GET /admin/booking/create/{id}`, `POST /check/available_seats`, `GET/POST /admin/bookings`, booking show/update/cancel/ticket print, and admin group/airline CRUD. |
| **[ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md)** | **20** | **3** | **17** | **3** | Agent ledger (`/admin/agents/ledger/report/from` & `/admin/party/ledger/report`), corporate banks (`/admin/bank_details`: `8` accounts & `/admin/get/banks`), IBFT payment requests workflow (`/admin/payment/request/*`, `/admin/payment/delete/{id}`), booking payments CRUD (`/admin/booking/payment/*`), B2C brochure packages/gallery CMS CRUD, plus **11 Blade-prop-injected admin Vue routes**. |
| **Subtotal (Page & API Contracts)** | **71** | **19** | **52** | **28** | Plus **`1` captured static JS bundle fetch** (`/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c`, `2,010,522 B`, `200 OK`) = **`29` total live HTTP requests to target** (1 initial `/login` probe at `07:43:53Z` + 28 sequential requests in `request-log.jsonl`). |

---

## 2. Complete Master Endpoint Matrix (All 71 Unique Contracts)

| # | Method | Host / Path | Surface | Auth | Observed Status / Mode | Domain File |
| :-: | :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `POST` | `alhaidertravel.pk/api/login` | Official API Login | Public (`api_access`) | Static (Postman — issues 1-yr Bearer JWT; counts toward 10-token cap) | [official-rest-api.md](./official-rest-api.md) |
| 2 | `POST` | `alhaidertravel.pk/api/logout` | Official API Logout | Bearer | Static (Postman — revokes active token) | [official-rest-api.md](./official-rest-api.md) |
| 3 | `GET` | `alhaidertravel.pk/api/user` | Official API Profile | Bearer | Static (Postman — user profile JSON) | [official-rest-api.md](./official-rest-api.md) |
| 4 | `GET` | `alhaidertravel.pk/api/available/sectors` | Official API Sectors | Bearer | Static (Postman — `{ sectors: string[] }`) | [official-rest-api.md](./official-rest-api.md) |
| 5 | `GET` | `alhaidertravel.pk/api/available/airlines` | Official API Airlines | Bearer | Static (Postman — `{ airlines: [...] }`) | [official-rest-api.md](./official-rest-api.md) |
| 6 | `GET` | `alhaidertravel.pk/api/available/seats/{group_id}` | Official API Live Seats | Bearer | Static (Postman saved `200 OK` example with `x-ratelimit-limit: 60`) | [official-rest-api.md](./official-rest-api.md) |
| 7 | `GET` | `alhaidertravel.pk/api/available/groups` | Official API Groups Feed | Bearer | **401 Live Unauth (#29: `50 B`, `587 ms`, `CORS: *`; confirms Bearer gate)** | [official-rest-api.md](./official-rest-api.md) |
| 8 | `GET` | `alhaidertravel.pk/api/group/detail/{group_id}` | Official API Group Detail | Bearer | Static (Postman — single group + `details[]` + `airline`) | [official-rest-api.md](./official-rest-api.md) |
| 9 | `POST` | `alhaidertravel.pk/api/create/booking` | Official API Create Hold | Bearer | Static (**WRITE — NEVER CALLED**; JSON body `{group_id, agency_info, booking_details}`) | [official-rest-api.md](./official-rest-api.md) |
| 10 | `GET` | `alhaidertravel.pk/api/show/booking/{booking_id}` | Official API Show Booking | Bearer | Static (Postman — full booking + duplicate `passengers[]` & `booking_details[]`) | [official-rest-api.md](./official-rest-api.md) |
| 11 | `PATCH` | `alhaidertravel.pk/api/cancel/booking/{booking_id}` | Official API Cancel | Bearer + Perm | Static (**WRITE — NEVER CALLED**; permission-based hold cancellation) | [official-rest-api.md](./official-rest-api.md) |
| 12 | `PATCH` | `alhaidertravel.pk/api/confirm/booking/{booking_id}` | Official API Confirm | Bearer + Perm | Static (**WRITE — NEVER CALLED**; permission-based confirm; doc `status:3` typo) | [official-rest-api.md](./official-rest-api.md) |
| 13 | `GET` | `www.alhaidertravel.pk/` | Public Homepage | Public | **200 Live (#14: `21,729 B`, `383 ms`; footer links Postman API Docs)** | [public-and-auth.md](./public-and-auth.md) |
| 14 | `GET` | `www.alhaidertravel.pk/about` | Public About Us | Public | **200 Live (#23: `17,301 B`, `474 ms`; static Mission & Vision)** | [public-and-auth.md](./public-and-auth.md) |
| 15 | `GET` | `www.alhaidertravel.pk/packages` | Public Packages Page | Public | **200 Live (#22: `15,225 B`, `569 ms`; `0` published brochure packages)** | [public-and-auth.md](./public-and-auth.md) |
| 16 | `GET` | `www.alhaidertravel.pk/gallery` | Public Gallery Page | Public | **200 Live (#25: `15,281 B`, `566 ms`; `0` published photos)** | [public-and-auth.md](./public-and-auth.md) |
| 17 | `GET` | `www.alhaidertravel.pk/contact` | Public Contact Page | Public | **200 Live (#24: `20,375 B`, `610 ms`; Faisalabad HQ + contact form)** | [public-and-auth.md](./public-and-auth.md) |
| 18 | `POST` | `www.alhaidertravel.pk/contact` | Public Contact Submit | Public | Static (**WRITE — NEVER CALLED**; `name`, `email`, `message`) | [public-and-auth.md](./public-and-auth.md) |
| 19 | `GET` | `www.alhaidertravel.pk/robots.txt` | Crawler Rules | Public | **200 Live (#16: `24 B`, `512 ms`; `User-agent: * / Disallow:`)** | [public-and-auth.md](./public-and-auth.md) |
| 20 | `GET` | `www.alhaidertravel.pk/login` | Portal Login UI | Public | **200 Live 2× (Pre-log `6,872 B` + #1 `6,874 B`, `713 ms`; 0 CAPTCHA/2FA)** | [public-and-auth.md](./public-and-auth.md) |
| 21 | `POST` | `www.alhaidertravel.pk/login` | Session Login | Public | **302 Live (#2: `753 B`, `585 ms` -> `/admin`; sets 3 non-`Secure` cookies)** | [public-and-auth.md](./public-and-auth.md) |
| 22 | `GET` | `www.alhaidertravel.pk/register` | Agency Signup UI | Public | **200 Live (#15: `7,561 B`, `383 ms`; `Request Account` form)** | [public-and-auth.md](./public-and-auth.md) |
| 23 | `POST` | `www.alhaidertravel.pk/register` | Agency Signup Submit | Public | Static (**WRITE — NEVER CALLED**; `name`, `mobile_no`, `city`, `email`, `password`) | [public-and-auth.md](./public-and-auth.md) |
| 24 | `GET` | `www.alhaidertravel.pk/password/reset` | Password Reset UI | Public | Static (Linked on `/login`) | [public-and-auth.md](./public-and-auth.md) |
| 25 | `POST` | `www.alhaidertravel.pk/logout` | Session Logout | Session | Static (**NEVER CALLED**; `#logout-form` across all portal pages) | [public-and-auth.md](./public-and-auth.md) |
| 26 | `GET` | `www.alhaidertravel.pk/admin` | Agent Dashboard UI | Session | **200 Live (#3: `30,094 B`, `527 ms`; 3 KPI cards + 5 group cards + FX modal)** | [public-and-auth.md](./public-and-auth.md) |
| 27 | `POST` | `www.alhaidertravel.pk/admin/feedbacks/store` | Submit Feedback | Session | Static (**WRITE — NEVER CALLED**; `#modal-feedback` on all portal pages) | [public-and-auth.md](./public-and-auth.md) |
| 28 | `GET` | `www.alhaidertravel.pk/admin/roles/options` | Spatie Roles JSON | Admin | Static (`users-create`, `users-edit`, `users-index`) | [public-and-auth.md](./public-and-auth.md) |
| 29 | `GET` | `www.alhaidertravel.pk/admin/user/edit/{id}` | Edit User UI | Admin | Static (`users-index` action + `tokens_count` badge link) | [public-and-auth.md](./public-and-auth.md) |
| 30 | `POST` | `www.alhaidertravel.pk/admin/user/delete/{id}` | Soft-Delete User | Admin | Static (**WRITE — NEVER CALLED**; `{ id }` in `users-index`) | [public-and-auth.md](./public-and-auth.md) |
| 31 | `POST` | `www.alhaidertravel.pk/admin/user/restore/{id}` | Restore User | Admin | Static (**WRITE — NEVER CALLED**; `users-edit`) | [public-and-auth.md](./public-and-auth.md) |
| 32 | `POST` | `www.alhaidertravel.pk/admin/user/update_account/{id}` | Approve/Decline User | Admin | Static (**WRITE — NEVER CALLED**; `{ id, status: 10|40 }` in `users-index`) | [public-and-auth.md](./public-and-auth.md) |
| 33 | `GET` | `www.alhaidertravel.pk/admin/booking/groups` | Group Tickets Board | Session | **200 Live 8× + 401 Live 1× (#4–#8 HTML, #10/#17/#18 JSON, #27 Unauth `401`)** | [groups-and-bookings.md](./groups-and-bookings.md) |
| 34 | `GET` | `www.alhaidertravel.pk/admin/booking/create/{group_id}` | Create Booking UI | Session | **200 Live (#19: `29,571 B`, `502 ms`; embeds `:group`, `:auth`, `:agencies`)** | [groups-and-bookings.md](./groups-and-bookings.md) |
| 35 | `POST` | `www.alhaidertravel.pk/check/available_seats` | Live Seat Check JSON | Session | **200 Live (#26: `11 B`, `614 ms`; `{group_id:3840}` -> `{"seats":3}`)** | [groups-and-bookings.md](./groups-and-bookings.md) |
| 36 | `POST` | `www.alhaidertravel.pk/admin/booking/store` | Create Hold Booking | Session | Static (**WRITE — NEVER CALLED**; `bookings-create` `route` prop) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 37 | `GET` | `www.alhaidertravel.pk/admin/bookings` | Agent Bookings UI | Session | **200 Live (#11: `24,890 B`, `376 ms`; `<agent-bookings-index>`)** | [groups-and-bookings.md](./groups-and-bookings.md) |
| 38 | `POST` | `www.alhaidertravel.pk/admin/bookings` | Search Bookings JSON | Session | **200 Live (#20: `?page=1`, `558 B`, `431 ms`; `per_page: 15`, `total: 0`)** | [groups-and-bookings.md](./groups-and-bookings.md) |
| 39 | `GET` | `www.alhaidertravel.pk/admin/booking/show/{id}` | Booking Detail UI | Session | Static (`agent-bookings-index` & `bookings-index` action button) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 40 | `POST` | `www.alhaidertravel.pk/admin/booking/show/{id}` | Booking Detail JSON | Session | Static (`agent-booking-show` & `bookings-show` data loader) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 41 | `POST` | `www.alhaidertravel.pk/admin/booking/update/{id}` | Update Booking/Pax | Session/Admin | Static (**WRITE — NEVER CALLED**; 6 mutation modes: `status`, `auto_cancel_after`, `follower_admin`, `notify`, `booking_details`, `single_detail`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 42 | `PATCH` | `www.alhaidertravel.pk/admin/booking/cancel/{id}` | Agent Cancel Hold | Session | Static (**WRITE — NEVER CALLED**; `agent-booking-show` when `status === 0`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 43 | `GET` | `www.alhaidertravel.pk/admin/ticket/{id}` | Printable E-Ticket | Session | Static (Supports `?print_with_fares=yes` for invoice mode) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 44 | `GET` | `www.alhaidertravel.pk/admin/get_filter_options` | Filter Admins/Sectors | Admin | Static (`bookings-index` & `booking-payments-index`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 45 | `POST` | `www.alhaidertravel.pk/admin/group/store` | Create Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-create`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 46 | `GET` | `www.alhaidertravel.pk/admin/group/edit/{id}` | Edit Group UI | Admin | Static (`groups-index`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 47 | `POST` | `www.alhaidertravel.pk/admin/group/edit/{id}` | Fetch Group Edit JSON | Admin | Static (`groups-edit` `{ id }`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 48 | `POST` | `www.alhaidertravel.pk/admin/group/update/{id}` | Update Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-edit`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 49 | `POST` | `www.alhaidertravel.pk/admin/group/delete/{id}` | Delete Group Block | Admin | Static (**WRITE — NEVER CALLED**; `groups-index` `{ id }`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 50 | `GET` | `www.alhaidertravel.pk/admin/airline/edit/{id}` | Edit Airline UI | Admin | Static (`airlines-index`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 51 | `POST` | `www.alhaidertravel.pk/admin/airline/delete/{id}` | Delete Airline | Admin | Static (**WRITE — NEVER CALLED**; `airlines-index` `{ id }`) | [groups-and-bookings.md](./groups-and-bookings.md) |
| 52 | `GET` | `www.alhaidertravel.pk/admin/agents/ledger/report/from` | Agent Ledger Filter UI | Session | **200 Live (#12: `26,312 B`, `483 ms`; hidden `agent_id=3668`)** | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 53 | `GET` | `www.alhaidertravel.pk/admin/party/ledger/report` | Printable A4 Ledger | Session | **200 Live (#21: `4,923 B`, `445 ms`; `Opening Balance: 0.00`)** | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 54 | `GET` | `www.alhaidertravel.pk/admin/bank_details` | Company Banks Table | Session | **200 Live (#13: `31,779 B`, `418 ms`; `8` Faisalabad accounts)** | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 55 | `GET` | `www.alhaidertravel.pk/admin/get/banks` | Banks Lookup JSON | Session/Admin | Static (`payment-create`, `payment-index`, `payment-edit`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 56 | `GET` | `www.alhaidertravel.pk/admin/payment/requests` | Payment Requests UI | Session/Admin | Static (`payment-edit` cancel/redirect target) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 57 | `POST` | `www.alhaidertravel.pk/admin/payment/request/create` | Submit IBFT Receipt | Session/Admin | Static (**WRITE — NEVER CALLED**; `multipart/form-data`, `<2 MB`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 58 | `GET` | `www.alhaidertravel.pk/admin/payment/request/edit/{id}` | Edit IBFT Receipt UI | Session/Admin | Static (`payment-index` link when `status` in `0, 2`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 59 | `POST` | `www.alhaidertravel.pk/admin/payment/request/edit/{id}` | Fetch IBFT Edit JSON | Session/Admin | Static (`payment-edit` `{ id }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 60 | `POST` | `www.alhaidertravel.pk/admin/payment/request/update/{id}` | Update IBFT Receipt | Session/Admin | Static (**WRITE — NEVER CALLED**; `payment-edit` `multipart/form-data`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 61 | `POST` | `www.alhaidertravel.pk/admin/payment/request/status/{id}` | Approve/Decline IBFT | Admin | Static (**WRITE — NEVER CALLED**; `{ id, status: 0|1|2, remarks? }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 62 | `POST` | `www.alhaidertravel.pk/admin/payment/delete/{id}` | Delete Pending IBFT | Admin | Static (**WRITE — NEVER CALLED**; `{ id }` when `status === 0`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 63 | `PUT` | `www.alhaidertravel.pk/admin/booking/payment/update/{id}` | Edit Booking Payment | Admin | Static (**WRITE — NEVER CALLED**; `{ booking_id, amount }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 64 | `DELETE` | `www.alhaidertravel.pk/admin/booking/payment/delete/{id}` | Delete Booking Payment | Admin | Static (**WRITE — NEVER CALLED**; `booking-payments-index`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 65 | `POST` | `www.alhaidertravel.pk/admin/package/store` | Create B2C Brochure | Admin | Static (**WRITE — NEVER CALLED**; `packages-create` multipart) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 66 | `GET` | `www.alhaidertravel.pk/admin/package/edit/{id}` | Edit B2C Brochure UI | Admin | Static (`packages-index`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 67 | `POST` | `www.alhaidertravel.pk/admin/package/edit/{id}` | Fetch B2C Brochure | Admin | Static (`packages-edit` `{ id }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 68 | `POST` | `www.alhaidertravel.pk/admin/package/update/{id}` | Update B2C Brochure | Admin | Static (**WRITE — NEVER CALLED**; `packages-edit` multipart) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 69 | `POST` | `www.alhaidertravel.pk/admin/package/delete/{id}` | Delete B2C Brochure | Admin | Static (**WRITE — NEVER CALLED**; `packages-index` `{ id }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 70 | `POST` | `www.alhaidertravel.pk/admin/upload/image` | Upload Gallery Photo | Admin | Static (**WRITE — NEVER CALLED**; `gallery-create` multipart) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |
| 71 | `POST` | `www.alhaidertravel.pk/admin/gallery/delete/{id}` | Delete Gallery Photo | Admin | Static (**WRITE — NEVER CALLED**; `gallery-index` `{ id }`) | [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) |

*(Note: `11` additional back-office admin Vue components in `/js/app.js` consume Blade-injected route props [`this.route`, `this.store_route`, `this.get_route`, `this.show_route`, `this.create_route`, `this.booking_route`] whose literal URL paths are only rendered on admin Blade views inaccessible to `role_id: 4` Agents. All `11` prop-injected route descriptors are cataloged verbatim in [ledger-banks-payments-and-cms.md](./ledger-banks-payments-and-cms.md) Section 4 without inventing unverified paths.)*

---

## 3. Captured Static Bundle Asset Fetch (1 Request)

Reconciling the **`28`** live page/API HTTP calls above to the **`29`** total live HTTP requests executed against `alhaidertravel.pk`:

| Req # | Method | Path (`www.alhaidertravel.pk`) | Status | Size (B) | Latency (ms) | Asset Role & Static Extraction Yield |
| :-: | :---: | :--- | :---: | ---: | ---: | :--- |
| 9 | `GET` | `/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c` | `200` | 2,010,522 | 404 | **Primary Webpack / Laravel Mix Vue 2 SPA bundle** (`cf-cache-status: HIT`; contains all **`32`** registered Vue SFCs including unsplit back-office admin CRUD, `auto-cancel-policy`, `196`-entry `countryOptions` module `7604`, and `33` hardcoded `/admin/*` + `/check/available_seats` URLs). |

---

## 4. Global Transport, Authentication, Cookie & Security Conventions

| Dimension | Web Portal (`https://www.alhaidertravel.pk/*`) | Official REST API (`https://alhaidertravel.pk/api/*`) |
| :--- | :--- | :--- |
| **Edge / Origin Stack** | **Cloudflare** (`server: cloudflare`, `cf-cache-status: DYNAMIC`, PoPs `SIN`/`MCT`, HTTP/3 `alt-svc: h3=":443"`, Brotli `br`) -> Laravel PHP + LiteSpeed | **Cloudflare** (`DYNAMIC`, HTTP/3) -> **LiteSpeed** (`x-turbo-charged-by: LiteSpeed`) + **`PHP/8.2.27`** (`x-powered-by` leaked in Postman sample) |
| **Authentication Mechanism** | Laravel Web Guard session cookie (`al_haider_international_travels_tours_session`, `Max-Age=7200`, `HttpOnly`, `SameSite=Lax`) + 5-year remember cookie (`remember_web_*`, `Max-Age=157680000`, `HttpOnly`, `SameSite=Lax`) | **Bearer Token** (`Authorization: Bearer <REDACTED_TOKEN>`) minted by `POST /api/login` (requires `users.api_access === true`; valid **1 year**; **hard cap 10 active tokens**; PKR 20,000 upgrade to 50) |
| **CSRF & Content Negotiation** | Blade `<form>` submits `_token`; Axios sends `X-XSRF-TOKEN` (from `XSRF-TOKEN` cookie, `Max-Age=7200`) + `X-Requested-With: XMLHttpRequest` + `Accept: application/json` (switches `GET /admin/booking/groups` from HTML shell to JSON payload) | Stateless Bearer auth (no CSRF); `Accept: application/json` required |
| **Cookie Security Defect** | **ALL 3 cookies (`XSRF-TOKEN`, session, `remember_web_*`) OMIT the `Secure` attribute over HTTPS!** | Stateless (no cookies set) |
| **HTTP Security Headers** | `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`; **missing `HSTS`, `CSP`, `Referrer-Policy`, `Permissions-Policy`** | **`Access-Control-Allow-Origin: *`** wildcard CORS verified live on `401` and Postman `200`; **missing `HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`** |
| **Rate-Limit Headers** | None observed on web routes (`0` rate-limit headers across `28` web requests) | **`x-ratelimit-limit: 60`**, **`x-ratelimit-remaining: 59`** (standard Laravel `throttle:60,1` per minute per token/IP) |
| **Unauthenticated Response** | `401 Unauthorized` JSON `{"message":"Unauthenticated. Please login again."}` when `Accept: application/json` / XHR (HTML routes `302 -> /login`) | `401 Unauthorized` JSON `{"message":"Unauthenticated. Please login again."}` |
| **Pacing Proof (`2026-12-28`)** | `29` total requests (`concurrency = 1`, `minGap = 11.25s`, `medianGap = 15.35s`, `0` 429/403/5xx/CF challenges/CAPTCHA/OTP) | Tested via 1 unauthenticated `401` probe (`#29`, `587 ms`) + offline inspection of full Postman v2.0 collection JSON |
