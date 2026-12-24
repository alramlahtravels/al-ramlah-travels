# 02 — Complete Sitemap, Dual-Portal Navigation & End-to-End UI Flows

> **Scope**: Exhaustive unauthenticated and authenticated route map, UBold + Vue 2 SPA shell architecture, all `11` agent sidebar links (including the cross-portal **`System Ticketing [NEW]` → `https://travelsnetwork.pk`** bridge), complete functional mapping of all **`55` unique Vue 2 global components** (`58` registrations in `bundles/app.js`), and Mermaid `flowchart TD` user-journey diagrams verified strictly offline from the `2026-12-24 UTC` captures.

---

## 1. Hybrid Laravel Blade + Vue 2 SPA Shell Architecture

Unlike pure Blade SSR portals (`skypass.pk`, `travelsnetwork.pk`), `https://travelnetwork.pk` runs a **hybrid Blade + Vue 2.7 multi-page SPA architecture**:

1. **Shell A — Unauthenticated Auth Layout (`/login`, `/register`, `/password/reset`)**:
   - Split-screen layout (`auth-fluid-pages`) authored by **`Muhammad Arslan Khalid`**, combining Bootstrap + UBold (`app.min.css`, `app.min.js`) + `login.css` (`538 KB`) + SweetAlert2 (`cdn.jsdelivr.net`) + `iconsax.gitlab.io`.
   - Right pane renders full-bleed promotional artwork (`/assets/images/right_img.png`); left card houses the CSRF-protected Blade form (`POST /login` with non-standard `autocomplete="email_address"` / `"password_to_login"` and submit button `name="logintyww"`). Zero CAPTCHA, zero 2FA.
2. **Shell B — Authenticated UBold + Vue 2 Agent/Admin Shell (`/admin/*`)**:
   - Authored by **`Upheld Solutions`**, wrapping every `/admin/*` view in a fixed UBold white topbar + `#238AED` royal-blue left sidebar (`#sidebar-menu`) + `#app` Vue mount point (`new Vue({ el: '#app' })`).
   - Each Blade template mounts **one page-level Vue component** inside `#app` (e.g., `<new-booking>`, `<available-groups>`, `<bookings-create>`, `<agent-bookings-index>`, `<payment-request-create>`, `<banks-index>`, `<contact-us>`, `<dashboard>`), while two pages (`/admin/settings` and `/admin/catalyst/ledger/report/from`) use hybrid Blade forms (with Vue `<flat-pickr>` / `v-mask` directives).
   - **Global Shared Modals**: Every authenticated page injects two hidden Bootstrap modals in the master layout — **`#feedbackModal`** (`POST /admin/feedbacks/store`, 1–5 star rating widget) and **`#modalInfo`** (*"PLEASE ONCE REFRESH YOUR PAGE BEFORE CREATING NEW BOOKING TO CHECK ANY CHANGE IN FARE."*, whose `displayPopup()` trigger is commented out in inline JS) — while `/admin/new/booking` additionally injects **`#galleryPopup`** (auto-opening 3-slide promotional flyer carousel).
3. **External Cross-Portal Bridge (`System Ticketing [NEW]` → `https://travelsnetwork.pk`)**:
   - Sidebar slot #2 explicitly opens `https://travelsnetwork.pk` (`target="_blank"`) with a red pill badge **`NEW`** (`.b2b-ticketing-badge`), handing agents off to Travel Network's separate **6-Provider Live GDS/NDC** portal (Hostinger LiteSpeed / Spruko Ynex / TheCubixSolution).

---

## 2. Complete Sitemap & Route Dictionary

### 2.1 Unauthenticated & Auth Routes (`https://travelnetwork.pk`)

| Route Path | Method | Observed Status | Bytes | `<title>` (Verbatim) | Functional Role & Observed Behavior |
| :--- | :---: | :---: | ---: | :--- | :--- |
| `/login` | `GET` | `200` | `7,192 B` | `Login \| Travel Network & Tours` | Standard Laravel email+password login (`_token`, `email`, `password`, `remember`). Zero CAPTCHA, zero 2FA. |
| `/login` | `POST` | `302` | `781 B` | `Redirecting to https://travelnetwork.pk/admin/new/booking` | Sets `travel_network_tours_session` + `XSRF-TOKEN` (`Max-Age=7200`, missing `Secure`) and redirects straight to `/admin/new/booking`. |
| `/register` | `GET` | *(linked)* | — | — | Agency sign-up link (`"Sign up here"`) from `/login` (never submitted during read-only audit). |
| `/password/reset` | `GET` | *(linked)* | — | — | Forgot Password link from `/login` (never invoked). |
| `/logout` | `POST` | *(linked)* | — | — | Hidden `#logout-form` (`_token`) triggered via topbar dropdown & sidebar `Logout` `onclick`. |

### 2.2 Authenticated Agent Portal Pages (`https://travelnetwork.pk/admin/*` — Live-Captured)

| Sidebar Slot | Route Path | Status | Bytes | `<title>` (Verbatim) | Mounted Vue Component / Form & Props |
| :-: | :--- | :---: | ---: | :--- | :--- |
| **1** | `/admin` | `200` | `30,134 B` | `Dashboard - Admin \| Travel Network & Tours` | `<dashboard auth_name="Al Ramlah Travels">` — KPI cards (`Total Sales`, `Confirmed`, `Hold`, `Canceled` + period filters) & 12-month **ApexCharts** area chart via `GET /admin/getDashboardData`. |
| **2** | **`https://travelsnetwork.pk`** | `200` *(Phase C)* | `53,730 B` | `Dashboard \| Travel-Network-Live` | **External link (`System Ticketing [NEW]`, `target="_blank"`)** to Travel Network's separate 6-provider Live GDS/NDC portal (confirmed unchanged on `2026-12-24`). |
| **3** | `/admin/new/booking` | `200` | `38,270 B` | `New Booking - Admin \| Travel Network & Tours` | `<new-booking auth_name="Al Ramlah Travels" booking_route=".../admin/booking/groups">` + **`#galleryPopup` 3-flyer carousel**. Renders airline quick-filter (`GET /admin/get/airlines`, `139` buckets) + **`7` category launch tiles**: `UMRAH PACKAGE`, `Umrah Tickets`, `KSA Oneway Groups`, `UAE Groups`, `Oman Oneway Groups`, `UK Oneway Groups`, `All Groups`. |
| **3a** | `/admin/booking/groups?type=0` | `200` | `30,886 B` | `Booking Groups - Admin \| Travel Network & Tours` | `<available-groups type="0" :sector_cities="[13 cities]" :poster_enabled="false" poster_account="6054">` — Interactive Group Tickets board (`GET /admin/booking/groups?type=0&sectors=true`, `233` tickets). |
| **3b** | `/admin/booking/groups?type=UMRAH_PACKAGE` | `200` | `30,898 B` | `Booking Groups - Admin \| Travel Network & Tours` | `<available-groups type="UMRAH_PACKAGE" ...>` — Dedicated **Umrah Packages browser** (`Available Umrah Packages`, carrier filter via `GET /admin/carrier/options?available_umrah_packages=1`, date Flatpickr, sector/keyword filters, `show-umrah-packages` cards with `100 PKR` rounding & `<canvas>` PNG flyer export). |
| **3c** | `/admin/booking/create/{groupId}?active_price=...` | `200` | `34,012 B` | `New Booking - Admin \| Travel Network & Tours` | `<bookings-create group_id="12443" package_id="" :user="{...}" :can="{...}" route=".../admin/booking/store">` — Group Ticket checkout (loads `GET /admin/booking/create/12443`, verifies seats via `POST /check/available_seats`, submits `POST /admin/booking/store`). |
| **3d** | `/admin/booking/create/{groupId}/{pkgId}?room_type=...&active_price=...` | `200` | `34,016 B` | `New Booking - Admin \| Travel Network & Tours` | `<bookings-create group_id="12634" package_id="1779" ...>` — Complete Umrah Package checkout (displays flights, Makkah/Madinah hotels, `child_without_bed_rate`, `infantRate`, room-type selector, passenger passport form). |
| **4** | `/admin/bookings` | `200` | `30,304 B` | `TICKET BOOKINGS - Admin \| Travel Network & Tours` | `<agent-bookings-index route=".../admin/bookings" category="TICKET">` — Ticket booking history table (`Hold`, `Partial Sold`, `Sold`, `Refunded`, `Canceled`) with countdown timers & detail links (`/admin/booking/show/{id}`, `/admin/ticket/{id}`). |
| **5** | `/admin/umrah_bookings` | `200` | `30,325 B` | `UMRAH PACKAGE BOOKINGS - Admin \| Travel Network & Tours` | `<agent-bookings-index route=".../admin/bookings" category="UMRAH PACKAGE">` — Filtered Umrah package booking ledger. |
| **6** | `/admin/bank_details` | `200` | `30,499 B` | `Banks - Admin \| Travel Network & Tours` | `<banks-index :can="{...}" create_route=".../admin/bank_details/create">` — Corporate bank list (`GET /admin/bank_details?page=1`: `6` active + `2` inactive `XYZ` rows). |
| **7a** | `/admin/payment/request/create` | `200` | `30,191 B` | `Create Payment Request - Admin \| Travel Network & Tours` | `<payment-request-create :on-behalf="false" :agents="[]">` — IBFT payment slip submission (`GET /admin/get/banks` → `POST /admin/payment/request/create` multipart/base64). |
| **7b** | `/admin/payment/requests` | `200` | `30,508 B` | `Payment Requests - Admin \| Travel Network & Tours` | `<payment-request-index :user_id="6054" :can-review="false" :can-create="true" ...>` — Payment request history, receipt preview modal, status tracking. |
| **8** | `/admin/catalyst/ledger/report/from` | `200` | `32,200 B` | `Catalyst Ledger From - Admin \| Travel Network & Tours` | Blade GET form (`action="/admin/catalyst/ledger/report"`, typo `"From"` instead of `"Form"` in both URL and `<title>`) with hidden `customer_id` and dual `<flat-pickr>` date pickers (`from_date`, `to_date`). |
| **9** | `#feedbackModal` *(Sidebar Modal)* | *(inline)* | — | — | Opens Bootstrap modal submitting `POST /admin/feedbacks/store` (`title` = star rating `1..5`, `message`). |
| **10** | `/admin/settings` | `200` | `45,625 B` | `Profile Settings - Admin \| Travel Network & Tours` | 2-tab Blade form: **User** (`POST /admin/update/settings`: read-only `name`/`email`, editable `mobile_no` with `v-mask`, `city`, Base64 logo upload) and **Password** (`POST /admin/update/password`). |
| **11** | `/admin/contact-us` | `200` | `30,303 B` | `Contact Us - Admin \| Travel Network & Tours` | `<contact-us is_super_admin="" ...>` — 2-tab contact page: **Live Chat / Call** (`GET /admin/site_settings?type=contacts` returning `9` desks + dead `#` WhatsApp button) and broken **Send Message** form (no submit handler). |

### 2.3 Phase C Sanity Check — Sister Portal (`https://travelsnetwork.pk`, `2026-12-24`)

| Route Path | Method | Status | Bytes | Verified Finding (`2026-12-24` vs `2026-12-22`) |
| :--- | :---: | :---: | ---: | :--- |
| `/Agent/login` | `GET` / `POST` | `200` / `302` | `26,920 B` / `370 B` | Unchanged; sets `b2_session` + `XSRF-TOKEN` (`Secure; Max-Age=3600`), redirects `302` → `/Agent`. |
| `/Agent/dashboard` | `GET` | `200` | `53,730 B` | **Byte-identical** to `2026-12-22`. Sidebar still hides `Search`, `Hotels`, and `Umrah Package` with `class="slide d-none"`. Zero mention of Group Tickets. |
| `/Agent/UmrahPackages/Bookings` | `GET` | `200` | `34,556 B` | Empty table (`"No Umrah Package bookings found"`), confirming zero Umrah inventory on `travelsnetwork.pk`. |

---

## 3. Complete Screen Taxonomy of All `55` Unique Vue 2 Components (`bundles/app.js`)

Because `bundles/app.js` ships the entire unsplit frontend bundle to every authenticated user, all **`55` unique global Vue components** (`58` `Vue.component()` calls; `hotels-crud`, `visa-crud`, and `umrah-main` are registered twice) are mapped across four tiers:

| Tier | Count | Registered Vue Component Tags (`bundles/app.js`) | Primary Functional Role |
| :--- | :---: | :--- | :--- |
| **A. Active Agent Screens** | **`12`** | `dashboard`, `new-booking`, `available-groups`, `bookings-create`, `show-umrah-packages`, `show-umrah-package`, `view-umrah-package`, `agent-bookings-index`, `agent-booking-show`, `banks-index`, `payment-request-create`, `payment-request-index`, `contact-us` *(Note: `show-umrah-packages` is nested inside `available-groups`; `13` total including nested display cards → `12` primary + `1` helper `select-dropdown`)* | Core agent workspace: KPI dashboard, 7-tile booking launcher, ticket & Umrah search/filter boards, seat-checked checkout, ticket/Umrah booking history & passport upload, corporate banks, IBFT slip upload & history, and support contacts. |
| **B. Legacy Agent Screens** | **`2`** | `available-groups-legacy`, `bookings-create-legacy` | Previous-generation group listing (`mod 1413`, `36.3 KB`) and booking checkout (`mod 4832`, `37.9 KB`) retained in production bundle alongside the refactored `available-groups` & `bookings-create`. |
| **C. Admin / Ops & Super-Admin Screens** | **`35`** | `users-create`, `users-edit`, `users-index`, `airlines-create`, `airlines-edit`, `airlines-index`, `carriers-index`, `carriers-form`, `packages-create`, `packages-edit`, `packages-index`, `groups-create`, `groups-edit`, `groups-index`, `groups-tier`, `gallery-create`, `gallery-index`, `bookings-followup`, `bookings-index`, `bookings-show`, `booking-payments-modal`, `booking-payments-index`, `payment-request-edit`, `payment-request-report`, `auto-cancel-policy`, `umrah-poster-page`, `create-umrah-package`, `hotels-crud` *(×2)*, `visa-crud` *(×2)*, `umrah-main` *(×2)*, `options-index`, `feedbacks-index`, `management-index`, `activity-timeline`, `select-dropdown` | Full internal operations back-office: agency/RBAC/`api_access` CRUD, Catalyst customer/supplier linking, airline & carrier management, 3-slab group allotment CRUD, Umrah package pricing calculator (`ROE`/`commission`/`profit`), hotel & visa rate CRUD, promo gallery popup manager, booking follow-up & discount overrides, payment verification & multi-booking allocation, auto-cancel policy editor, multi-package `<canvas>` poster generator (`62.6 KB`), and audit timeline. |
| **D. Third-Party UI Primitives** | **`5`** | `v-select`, `vue-loading`, `vue-typeahead`, `apexchart`, `pagination` *(lazy chunk `265.js`)* | Shared searchable selects, loading overlay, typeahead, ApexCharts wrapper, and `laravel-vue-pagination`. |
| **Total Unique Components** | **`55`** | *(Reconciled: `13` Agent + `2` Legacy + `35` Admin/Shared + `5` Library = **`55` unique**; `+3` duplicate registrations = `58` calls)* | Detailed module-by-module manifest in [07-frontend-and-devtools-forensics.md](./07-frontend-and-devtools-forensics.md). |

---

## 4. End-to-End UI Workflows & Mermaid Flowcharts

### 4.1 Portal Navigation & Dual-Domain Architecture

```mermaid
flowchart TD
    LOGIN["GET /login -> POST /login (No CAPTCHA, No 2FA)"] -->|"302 travel_network_tours_session"| NEWBK["/admin/new/booking (new-booking + #galleryPopup 3 Flyers)"]

    NEWBK -->|"Sidebar Slot 1"| DASH["/admin (dashboard + ApexCharts via /admin/getDashboardData)"]
    NEWBK -->|"Sidebar Slot 2 [NEW]"| TSN["EXTERNAL: https://travelsnetwork.pk (Live 6-Provider GDS/NDC)"]
    NEWBK -->|"Tile: All / Umrah / KSA / UAE / Oman / UK"| GRPS["/admin/booking/groups?type=0|UMRAH|KSA|UAE"]
    NEWBK -->|"Tile: UMRAH PACKAGE"| UGRPS["/admin/booking/groups?type=UMRAH_PACKAGE"]
    NEWBK -->|"Sidebar 4 & 5"| MYBK["/admin/bookings (TICKET) & /admin/umrah_bookings (UMRAH PACKAGE)"]
    NEWBK -->|"Sidebar 6 & 7"| FIN["/admin/bank_details -> /admin/payment/request/create -> /admin/payment/requests"]
    NEWBK -->|"Sidebar 8"| LEDG["/admin/catalyst/ledger/report/from -> /admin/catalyst/ledger/report"]
    NEWBK -->|"Sidebar 9-11"| SUPP["#feedbackModal | /admin/settings | /admin/contact-us"]
```

### 4.2 Group Ticket & Umrah Package Booking Flow (`available-groups` → `bookings-create`)

1. **Discovery (`available-groups`)**: Loads `GET /admin/booking/groups?type={0|UMRAH|KSA|UAE|UMRAH_PACKAGE}&sectors=true` (plus `GET /admin/carrier/options?available_umrah_packages=1` for Umrah). Agents filter by keyword, carrier, departure date (`flat-pickr`), and sector. On Umrah cards (`show-umrah-packages`), agents can also export a client-side `1080px` `<canvas>` PNG flyer (`umrah-package-{id}.png`).
2. **Checkout Hydration (`bookings-create`)**: Clicking a flight or room tier opens `/admin/booking/create/{groupId}?active_price={p}` (ticket) or `/admin/booking/create/{groupId}/{pkgId}?room_type={tier}&active_price={p}` (Umrah). The component fetches live JSON from `GET /admin/booking/create/{groupId}[/{pkgId}]` and runs `chackGroupPriceUpdate()` — popping a SweetAlert2 `"Fare changed!"` alert if live price drifted from URL `active_price`.
3. **Live Seat Check (`Confirm Seats`)**: Entering `Adults`, `Children`, and `Infants` and clicking **Confirm Seats** fires **`POST /check/available_seats`** (`{ group_id, umrah_package_id }`). The UI validates `adults + child <= seats` (**infants consume `0` seats**), updates `group.price`, and expands per-passenger passport forms (`surname`, `given_name`, `title` [`MR`/`MRS`/`MS` for Adult, readonly `CHD`/`INF`], `passport_no`, `dob`, `doe`).
4. **Reservation & Auto-Cancel Hold (`POST /admin/booking/store`)**: Submits `{ group_id, package_id, agency_info, booking_details, group_price_detail_id, umrah_package_price_plan }`.
   - If the active `group_price_detail_id` slab rolled over mid-checkout, the server returns `error: true` with `data.new_price` + `data.group_price_detail_id`; SweetAlert2 displays `"Fare changed warning!"` allowing one-click retry at the new slab price.
   - On success, the reservation enters **`HOLD` (`status = 0`)** with an explicit `auto_cancel_after` timestamp (`45m` / `180m` / `360m` slab) and redirects to `/admin/bookings` or `/admin/umrah_bookings`.
5. **Post-Booking Management (`agent-booking-show`)**: Agents view booking status (`0` On Hold, `10` Partial Sold, `1` Sold, `2` Refunded, `3` Canceled), edit passenger passport details while on hold (or while `enable_pax_update` is active before `auto_close_after`), upload passport/visa media (`POST /admin/booking/upload-media`), and print/download tickets (`/admin/ticket/{id}`).

```mermaid
flowchart TD
    LIST["available-groups: GET /admin/booking/groups?type=...&sectors=true"] -->|"Click Flight or Room Tier"| PAGE["GET /admin/booking/create/{groupId}[/{pkgId}]?active_price=..."]
    PAGE -->|"Mounted AJAX"| DETAIL["GET /admin/booking/create/{groupId}[/{pkgId}] (JSON)"]
    DETAIL -->|"chackGroupPriceUpdate()"| DIFF{"Live price == active_price?"}
    DIFF -->|"No"| ALERT1["Swal: Fare changed! Update local fare"]
    DIFF -->|"Yes"| PAX["Select Adults, Children, Infants -> Confirm Seats"]
    ALERT1 --> PAX
    PAX -->|"Verify Capacity"| CHECK["POST /check/available_seats (adults + child <= seats)"]
    CHECK -->|"Insufficient"| ERR1["Swal: Only N seats are available"]
    CHECK -->|"OK"| FORM["Fill Passenger Passport Details (surname, given_name, passport_no, dob, doe)"]
    FORM -->|"Submit"| STORE["POST /admin/booking/store (with group_price_detail_id)"]
    STORE -->|"Slab Rolled Over"| RETRY["Swal: Fare changed warning -> Retry with new_price & new gpd_id"]
    RETRY --> STORE
    STORE -->|"Success (status=0 HOLD)"| HOLD["HOLD Reserved + auto_cancel_after (45m / 180m / 360m)"]
    HOLD -->|"Redirect"| HIST["/admin/bookings or /admin/umrah_bookings -> agent-booking-show"]
```

### 4.3 IBFT Payment Request & Catalyst ERP Reconciliation Flow

```mermaid
flowchart TD
    BANKS["/admin/bank_details: GET /admin/bank_details?page=1 (6 Active + 2 XYZ)"] -->|"Transfer Funds via IBFT / Cash"| PAYFORM["/admin/payment/request/create (payment-request-create)"]
    PAYFORM -->|"GET /admin/get/banks"| SLIP["Fill Bank, Receipt #, From Account, Date, Int Amount + Slip < 2048 KB"]
    SLIP -->|"POST /admin/payment/request/create (FormData + Base64)"| REQ["Payment Request Created (Pending)"]
    REQ -->|"Agent Tracks"| PAYLIST["/admin/payment/requests (payment-request-index)"]
    REQ -->|"Travel Network Accounts Desk"| APPROVE["POST /admin/payment/request/status/{id} + POST .../booking (Allocations)"]
    APPROVE -->|"Booking Transitions"| SOLD["Booking: HOLD (0) -> Partial Sold (10) -> Sold (1)"]
    APPROVE -->|"Catalyst ERP Posting"| LEDGER["/admin/catalyst/ledger/report/from -> GET /admin/catalyst/ledger/report"]
```
