# 02 — Complete Sitemap, Sneat + Vue 2 Shell & End-to-End UI Flows

> **Scope**: Complete unauthenticated B2C marketing sitemap (`9` routes), authenticated **Sneat Bootstrap 5 + Vue 2.7.16** agent workspace sitemap (`16` web/AJAX routes), sidebar & modal architecture, full functional taxonomy of all **`32` registered Vue 2 components** (`4` agent + `24` admin/ops + `4` third-party UI primitives in `09-app.js`), and Mermaid `flowchart TD` user-journey diagrams verified strictly offline from the `2026-12-28 UTC` captures.

---

## 1. Three-Shell Application Architecture (`www.alhaidertravel.pk`)

Unlike dual-domain Travel Network (`travelnetwork.pk` + `travelsnetwork.pk`), Al-Haider serves **three distinct Blade visual shells from one Laravel application** (`https://www.alhaidertravel.pk` & apex `https://alhaidertravel.pk`):

1. **Shell A — Public B2C Marketing Brochure (`/` , `/about`, `/packages`, `/gallery`, `/contact`)**:
   - Built on a classic Bootstrap 4 + jQuery travel brochure template (`assets/style.css?var=3q13asd12366`, `Open Sans` + `Raleway`, `slick.js`, `lightbox`, `masonry`, `jquery.slicknav.js`).
   - Top bar displays Faisalabad HQ (`7/8 New Civil Lines Regency Road Faisalabad.`), phone (`0322 8665452`), Cloudflare-obfuscated email (`groupsalhaider@gmail.com`), and `5` dead social placeholders (`https://www.facebook.com/#`, `https://twitter.com/#`, `https://www.instagram.com/#`, `#` YouTube, `#` LinkedIn).
   - Header CTA `BOOK NOW` routes directly to `/admin` (redirecting unauthenticated guests to `/login`); footer contains the public **`API Docs`** link pointing directly to **`https://documenter.getpostman.com/view/7529188/2sAYdioVWw`**.
   - `/packages` and `/gallery` render empty containers (`0` published items); `/contact` renders a broken `POST /contact` form **missing a Laravel `@csrf` `_token` input** plus an embedded Google Maps iframe (`40/8 6-b ground floor new civil line, Regency Rd, Faisalabad`).
2. **Shell B — Unauthenticated Sneat Auth Shell (`/login`, `/register`, `/password/reset`)**:
   - Built on **ThemeSelection Sneat** Bootstrap 5 free template (`data-template="vertical-menu-template-free"`, `Public Sans` + `Boxicons`, `admin_assets/vendor/css/pages/page-auth.css`).
   - Centered card (`.authentication-wrapper.authentication-basic`) with Al-Haider logo (`/images/logo/logo.png`, `100px`), standard Laravel `_token` CSRF input, zero CAPTCHA, and zero 2FA. Unnecessarily loads `apexcharts.js` and `dashboards-analytics.js` on both `/login` and `/register`.
3. **Shell C — Authenticated Sneat + Vue 2 Agent/Admin Workspace (`/admin/*`)**:
   - Fixed left Sneat vertical sidebar (`#layout-menu`, `bg-menu-theme`), mobile-only detached topbar (`d-xl-none`, with leftover Sneat `github-button` class on the globe link!), `#app` Vue mount point (`new Vue({ el: '#app' })`), and footer crediting **`Upheld Solutions`** (`https://upheldsolutions.com`).
   - **Two Global Shared Bootstrap 5 Modals** injected on every `/admin/*` view:
     - **`#modalInfo`** (*"WELCOME TO AL-HAIDER TRAVELS LYP."*): Auto-triggers **once every 24 hours on `/admin` only** (`popupClosed` + `lastHiddenTime` client cookies, `{ backdrop: 'static', keyboard: false }`), displaying the USD fare escalation notice, company-accounts-only warning, and Group Sale Team numbers (`0322 8665452` / `0300 7205751`).
     - **`#modal-feedback`** (*"Submit your feedback!"*): Triggered via sidebar `Give Feedback!`, posting `{ _token, title, message }` to `POST /admin/feedbacks/store`. (Note: its Close button uses Bootstrap 4 `data-dismiss="modal"` instead of Bootstrap 5 `data-bs-dismiss="modal"` — non-functional!)
   - **Standalone Printable Document Shell (`/admin/party/ledger/report` & `/admin/ticket/{id}`)**: Minimal XHTML 1.0 A4 portrait print layout (`22-ledger-report.html`, `4,923 B`) invoking `window.print()` twice on `DOMContentLoaded` and loading unused `xlsx@0.15.1` from `unpkg.com`.

---

## 2. Complete Sitemap & Route Dictionary

### 2.1 Public Unauthenticated & Auth Routes (`9` Routes)

| Route Path | Method | Status | Bytes | `<title>` (Verbatim) | Functional Role & Observed Behavior |
| :--- | :---: | :---: | ---: | :--- | :--- |
| `/` | `GET` | `200` | `21,729 B` | `Home \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | B2C marketing homepage with 2-slide hero, boilerplate travel copy, `BOOK NOW` → `/admin`, and footer **`API Docs`** Postman link. |
| `/about` | `GET` | `200` | `17,301 B` | `About \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | Static Mission & Vision page (*"THE BEST WAY TO FLY"*); empty Team section. |
| `/packages` | `GET` | `200` | `15,225 B` | `Packages \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | B2C brochure showcase backed by `packages` CRUD — currently **`0` packages** (empty `.row`). |
| `/gallery` | `GET` | `200` | `15,281 B` | `Gallery \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | Photo gallery backed by `gallery` CRUD — currently **`0` photos** (empty `.gallery-container`). |
| `/contact` | `GET` | `200` | `20,375 B` | `Contact Us \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | Faisalabad address/phone/CF-obfuscated email, Google Maps embed, and `POST /contact` form **missing `@csrf` `_token`**. |
| `/login` | `GET` | `200` | `6,874 B` | `Login \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | Sneat login form (`_token`, `email`, `password`, `remember`). Zero CAPTCHA, zero 2FA. |
| `/login` | `POST` | `302` | `753 B` | `Redirecting to https://www.alhaidertravel.pk/admin` | Issues `al_haider_international_travels_tours_session` (`2h`), `XSRF-TOKEN` (`2h`), and `remember_web_*` (`5y`, if checked) — all missing `Secure` — and redirects `302` → `/admin`. |
| `/register` | `GET` | `200` | `7,561 B` | `Register \| AL-HAIDER INTERNATIONAL TRAVELS & TOURS` | Self-service `Request Account` form (`name`, `mobile_no` [inert `v-mask` without Vue], `city`, `email`, `password`, `password_confirmation`) submitting `POST /register` (never submitted). |
| `/password/reset` | `GET` | *(linked)* | — | — | Standard Laravel forgot-password link from `/login` (never invoked). |
| `/robots.txt` | `GET` | `200` | `24 B` | *(plain text)* | `User-agent: *` / `Disallow:` (unrestricted crawl, zero `Sitemap:`). |

### 2.2 Authenticated Agent Portal Routes (`/admin/*` & `/check/*` — `16` Routes)

Role `Agent` (`id = 4`) exposes a lean **6-item left sidebar** (`Dashboard`, `Bookings`, `My Ledger`, `Banks → View Banks`, `Give Feedback!`, `Logout` — notably **omitting** `Payment Requests` and `Profile Settings`, unlike `travelnetwork.pk`):

| Sidebar / Entry | Route Path | Method | Status | Bytes | Mounted Vue Component / Behavior |
| :-: | :--- | :---: | :---: | ---: | :--- |
| **1** | `/admin` | `GET` | `200` | `30,094 B` | **Blade SSR Dashboard** (no Vue mounted): `3` KPI cards (`Sold Tickets: 0`, `Hold Tickets: 0`, `Canceled Tickets: 0`), **`5` Group Category launch cards** (`ALL GROUPS`, `MUSCAT (OMAN)`, `UAE (UNITED ARAB EMIRATES)`, `KSA (SAUDI ARABIA)`, `UMRAH (MAKKAH & MADINA)`), and auto-opening `#modalInfo` Trade Partners notice. |
| **1a** | `/admin/booking/groups?type={0\|UMRAH\|KSA ONEWAY\|UAE\|MUSCAT}&airline_id=0` | `GET` *(HTML)* | `200` | `25,361–25,370 B` | `<available-groups type="..." airline_id="0" dept_date="" sector_name="">` — Group ticket board shell (`5` category views tested). |
| **1b** | `/admin/booking/groups?type={...}&airline_id=0&dept_date=&sector_name=&sectors=true` | `GET` *(AJAX)* | `200` | `697,861 B` (`0`) / `35 B` (`UMRAH`, `MUSCAT`) | Returns live JSON `{ sectors, filteredRecords }` (with `X-Requested-With: XMLHttpRequest`). **CRITICAL BOLA**: `type=0` embeds `673.5 KB` of third-party `bookings[]`! |
| **1c** | `/admin/booking/create/{group_id}` | `GET` | `200` | `29,571 B` | `<bookings-create route=".../admin/booking/store" :group="{...}" :agencies="[...]" :auth="{...}" group_id="3840">` — Ticket checkout form (`bootstrap-table@1.22.1` loaded from `unpkg.com`). |
| **1d** | `/check/available_seats` | `POST` | `200` | `11 B` | Read-only live seat probe (`{ group_id: 3840 }` → `{"seats":3}`) fired on clicking **Confirm Seats**. |
| **1e** | `/admin/booking/store` | `POST` | *(mutation — NOT called)* | — | Creates `HOLD` (`status = 0`) booking with `{ group_id, agency_info, booking_details }`, returns `auto_cancel_after` + `id`, opens `/admin/ticket/{id}`. |
| **2** | `/admin/bookings` | `GET` | `200` | `24,890 B` | `<agent-bookings-index :route="'.../admin/bookings'" group_id="">` — Paginated booking history table (`Keyword`, `Dept Date`, `Status` filter, `Countdown` hold expiry timer). |
| **2a** | `/admin/bookings?page=1` | `POST` | `200` | `558 B` | Read-only Laravel paginator (`per_page: 15`, `total: 0` for `#3668`). |
| **2b** | `/admin/booking/show/{id}` | `GET` / `POST` | *(static)* | — | `<agent-booking-show>` detail page (`POST` fetches JSON booking; allows passenger edits while `status === 0 && dept_date >= today`). |
| **2c** | `/admin/booking/update/{id}` | `POST` | *(mutation — NOT called)* | — | Updates passenger fields (`type: "single_detail"` or bulk `updatable_details`). |
| **2d** | `/admin/booking/cancel/{id}` | `PATCH` | *(mutation — NOT called)* | — | Cancels an active `HOLD` booking after `window.confirm()`. |
| **2e** | `/admin/ticket/{id}[?print_with_fares=yes]` | `GET` | *(static)* | — | Printable e-ticket (without fares) or printable ticket invoice (`?print_with_fares=yes`) when `status === 0 || status === 1`. |
| **3** | `/admin/agents/ledger/report/from` | `GET` | `200` | `26,312 B` | Blade GET filter form (*note URL typo **`from`** vs `form`*!) with hidden `agent_id=3668` and dual `<input type="date" id="date_range">` (`from_date`, `to_date`) opening `target="_blank"`. |
| **3a** | `/admin/party/ledger/report?agent_id=3668&from_date=...&to_date=...` | `GET` | `200` | `4,923 B` | Printable A4 Agent Ledger statement (`Opening Balance: 0.00`, `Debit`, `Credit`, `Balance`, `Grand Total: 0.00`). |
| **4** | `/admin/bank_details` | `GET` | `200` | `31,779 B` | Blade SSR table listing all **`8` corporate bank accounts** (`7×` Al-Haider + `1×` Tabaruk Manpower; account numbers redacted). |
| **5–6** | `#modal-feedback` (`POST /admin/feedbacks/store`) & `POST /logout` | `POST` | *(mutation — NOT called)* | — | Feedback submission modal & CSRF-protected logout (`confirm('Are you sure to logout your account?')` submitting `#logout-form`). |

---

## 3. Complete Screen Taxonomy of All `32` Registered Vue 2 Components (`09-app.js`)

Al-Haider compiles its entire frontend into a single **`2,010,522 B` (`2.01 MB`)** bundle (`/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c`) shipped to every authenticated user, registering **`32` unique Vue 2.7.16 components** (`0` duplicates — leaner than `travelnetwork.pk`'s `55` components because Umrah packages, hotels, visas, Catalyst ERP, and Canvas posters do not exist here):

| Tier | Count | Registered Vue Component Tags (`09-app.js`) | Primary Functional Role |
| :--- | :---: | :--- | :--- |
| **A. Active Agent Screens** | **`4`** | `available-groups` (`3519`), `bookings-create` (`3022`), `agent-bookings-index` (`1671`), `agent-booking-show` (`831`) | Group ticket search & filtering, live seat-checked booking checkout with per-airline passport/DOI/DOE/DOB/nationality rules, paginated booking ledger with hold countdowns, and hold-only passenger editing/cancellation. |
| **B. Admin / Back-Office Ops Screens** | **`24`** | `users-create` (`3298`), `users-edit` (`8008`), `users-index` (`9550`), `airlines-create` (`4015`), `airlines-edit` (`2346`), `airlines-index` (`1767`), `packages-create` (`6714`), `packages-edit` (`1281`), `packages-index` (`1262`), `groups-create` (`1601`), `groups-edit` (`7817`), `groups-index` (`5644`), `gallery-create` (`9199`), `gallery-index` (`503`), `bookings-followup` (`8371`), `bookings-index` (`9698`), `bookings-show` (`7525`), `auto-cancel-policy` (`8250`), `booking-payments-modal` (`9155`), `booking-payments-index` (`6914`), `payment-create` (`3456`), `payment-index` (`7914`), `payment-edit` (`6323`), `payment-report` (`1017`) | Full internal operations back-office: user/RBAC/`api_access`/merged-ledger/`tokens_count` CRUD, per-airline passport/DOI/DOE/DOB/nationality flag config, empty B2C brochure `packages` & `gallery` CRUD, group seat-block CRUD (`purchase_price`, `price_on_call`, `pnr`, multi-leg flight builder), admin booking desk (`authorities.can_discount_in_bookings` overrides, status changes `0/10/1/2/3`), `auto-cancel-policy` editor, and bank payment-slip verification/reporting. |
| **C. Third-Party UI Primitives** | **`4`** | `multiSelect` (`vue-multiselect`), `loading` (`vue-loading-overlay`), `vue-typeahead` (`vue-typeahead-bootstrap`), `pagination` (async chunk `265`, `laravel-vue-pagination`) | Shared searchable multi-select, fullscreen spinner overlay, agency/sector typeahead, and async Laravel pagination bar. |
| **Total Unique Components** | **`32`** | **`4` Agent + `24` Admin/Ops + `4` Third-Party = `32` unique** | Full module-by-module manifest in [07-frontend-and-devtools-forensics.md](./07-frontend-and-devtools-forensics.md). |

---

## 4. End-to-End UI Workflows & Mermaid Flowcharts

### 4.1 Portal Navigation Architecture (Public B2C + Authenticated Sneat Agent Shell)

```mermaid
flowchart TD
    PUB["Public B2C Site: / | /about | /packages (0) | /gallery (0) | /contact"] -->|"Footer: API Docs"| POSTMAN["Postman REST API Docs (12 /api/* endpoints)"]
    PUB -->|"Header: BOOK NOW"| LOGIN["GET /login -> POST /login (No CAPTCHA, No 2FA)"]
    LOGIN -->|"302 session + remember_web (5y)"| DASH["/admin Dashboard (KPI Cards + 5 Category Tiles + #modalInfo)"]

    DASH -->|"Tile: ALL / KSA / UAE / UMRAH (0) / MUSCAT (0)"| GRPS["/admin/booking/groups?type=... (<available-groups>)"]
    DASH -->|"Sidebar: Bookings"| MYBK["/admin/bookings (<agent-bookings-index>)"]
    DASH -->|"Sidebar: My Ledger"| LEDGFORM["/admin/agents/ledger/report/from (hidden agent_id=3668)"]
    LEDGFORM -->|"GET target=_blank"| LEDGREP["/admin/party/ledger/report (A4 Print + auto window.print)"]
    DASH -->|"Sidebar: Banks -> View Banks"| BANKS["/admin/bank_details (8 Corporate Bank Accounts)"]
    DASH -->|"Sidebar: Give Feedback!"| FB["#modal-feedback -> POST /admin/feedbacks/store"]
    DASH -->|"Sidebar / Topbar: Logout"| OUT["POST /logout (#logout-form)"]
```

### 4.2 Group Ticket Booking, Dynamic Airline Validation & Hold Expiry Flow

1. **Board Discovery (`available-groups`, `mod 3519`)**: Mounts on `/admin/booking/groups?type=...&airline_id=0` and fires `GET /admin/booking/groups?type={cType}&airline_id={airlineId}&dept_date={deptDate}&sector_name={sectorName}&sectors=true`. Groups are grouped by airline bucket, sorted by `dept_date`, and sub-grouped by `sector` (`_.groupBy(_.sortBy(t, "dept_date"), "sector")`).
2. **Checkout Hydration (`bookings-create`, `mod 3022`)**: Clicking **Book Now** navigates to `/admin/booking/create/{group_id}`, where Blade embeds `:group` (including live `<REDACTED_PNR>` and airline field-requirement flags), `:agencies`, and `:auth` directly as HTML attributes — no second detail XHR required.
3. **Live Seat Capacity Check (`Confirm Seats`)**: Agent enters `Adults`, `Child`, and `Infant` counts and clicks **Confirm Seats**, firing **`POST /check/available_seats`** (`{ group_id }`). The client validates `adults + child <= seats` (**infants consume `0` seats**). If insufficient, SweetAlert2 alerts `"Seats not available!"`; otherwise passenger forms dynamically expand with carrier-specific required indicators:
   - `doi` and `nationality` fields are **hidden unless required by the airline** (`XY` requires `doi`; all `5` airlines require `nationality`, defaulting to `"Pakistani"`).
   - `passport_no`, `dob`, and `doe` always render with red `*` asterisks driven by `airline.require_*` flags (`OV` Salam Air makes `passport_no` and `doe` optional!).
4. **Hold Creation (`POST /admin/booking/store`)**: Submits `{ group_id, agency_info, booking_details }`. On success, the booking enters **`HOLD` (`status = 0`)**, SweetAlert2 displays the exact `auto_cancel_after` deadline (*"We Request you to make the payment before {deadline} to avoid any cancellation."*), and `window.open("/admin/ticket/" + id, "_blank")` opens the printable e-ticket.
5. **Post-Booking Lifecycle (`agent-bookings-index` → `agent-booking-show`)**: Agents monitor hold countdowns (`<Countdown :deadline="auto_cancel_after">`), open `/admin/booking/show/{id}` to edit passenger details (strictly locked once `status !== 0` or `dept_date < today`) or cancel (`PATCH /admin/booking/cancel/{id}`), print tickets (`/admin/ticket/{id}` or `?print_with_fares=yes`), and settle offline via one of the `8` corporate bank accounts on `/admin/bank_details`.

```mermaid
flowchart TD
    BOARD["available-groups: GET /admin/booking/groups?type=0&...&sectors=true"] -->|"Click Book Now"| CREATE["GET /admin/booking/create/{group_id} (Blade embeds :group, :auth, :agencies)"]
    CREATE -->|"Enter Adults / Child / Infant -> Confirm Seats"| SEATS["POST /check/available_seats ({ group_id } -> { seats })"]
    SEATS -->|"adults + child > seats"| NOSEAT["Swal: Seats not available!"]
    SEATS -->|"adults + child <= seats"| FORM["Render Dynamic Per-Airline Passenger Form (PF/9P/F3/XY/OV flags)"]
    FORM -->|"Click Book Now"| STORE["POST /admin/booking/store (status=0 HOLD)"]
    STORE -->|"Success"| TICKET["Swal: HOLD + auto_cancel_after -> window.open(/admin/ticket/{id})"]
    TICKET -->|"Manage Hold"| SHOW["/admin/bookings -> /admin/booking/show/{id} (agent-booking-show)"]
    SHOW -->|"status==0 AND dept_date>=today"| EDIT["POST /admin/booking/update/{id} OR PATCH /admin/booking/cancel/{id}"]
    SHOW -->|"Offline IBFT to 1 of 8 Banks"| CONFIRM["Al-Haider Admin Confirms (status=1) & Optional Partner Discount -> Ledger Updated"]
```
