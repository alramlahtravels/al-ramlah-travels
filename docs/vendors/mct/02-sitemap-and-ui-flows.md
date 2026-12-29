# 02 — Complete Sitemap, Three-Shell Navigation & End-to-End UI Flows (`mcttravels.com`)

> **Scope**: Exhaustive public, unauthenticated, authenticated Agent, static-Admin, and official Postman Partner REST API route map; three-shell UI architecture (Public Travele site + WebMCP, Auth shell, and Co-Branded Emerald-Green Dashboard + Vue `2.7.16` SPA); complete taxonomy of all **`34` custom Vue components** (`39` unique global registrations including `5` third-party primitives); and `3` Mermaid `flowchart TD` user-journey diagrams verified strictly offline from the `2026-12-28 UTC` captures.

---

## 1. Three-Shell Frontend Architecture

Although `mcttravels.com` shares its Laravel + Vue 2.7 Upheld Solutions backend codebase with [`travelnetwork.pk`](../travelnetwork/README.md), it wraps that application in a completely distinct visual shell (the **Travele** travel agency HTML/Bootstrap 4 template instead of `travelnetwork.pk`'s UBold blue shell):

1. **Shell A — Public Marketing Site + Agentic SEO / WebMCP (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/terms`)**:
   - Standard Travele marketing layout (`assets/style.css`, jQuery + Bootstrap 4 + Slick Slider + Lightbox + Masonry + Cloudflare Email Obfuscation + Web Analytics beacon).
   - Header CTA button links to `/admin` (`BOOK NOW`); footer exposes **`API Docs`** (`https://documenter.getpostman.com/view/7529188/2sB34oAc3m`) and **`Terms and Conditions`** (`/terms`).
   - Homepage (`/`) ships modern **Agentic SEO & WebMCP instrumentation**: Schema.org `@graph` JSON-LD (`TravelAgency`/`LocalBusiness`, `WebSite`, `WebPage`, `Service`), `<link rel="alternate" type="text/markdown" href="/index.md">`, and `<script src="/js/webmcp.js" defer>` registering a read-only `get_travel_site_guide` tool on `navigator.modelContext`.
   - Public `/packages` is an **empty B2C container** (`14,942 B`, `0` cards listed despite `2,625` live B2B Umrah packages behind login); `/gallery` displays **1 stale flyer** (`UK GROUPS`, `/storage/gallery/1754586788.jpeg`) despite `0` live UK flights.
2. **Shell B — Unauthenticated Auth Layout (`/login`, `/register`, `/password/reset`)**:
   - Centered white card (`.login-from-wrap`, `480px`) over a full-bleed Saudi Arabia background (`/admin_assets/images/saudi_arabia.jpg`), loading Bootstrap 4 + `jquery-3.2.1.min.js` + `/admin_assets/style.css` (**Vue `app.js` is NOT loaded** — leaving `v-mask="'03#########'"` inert on `/register`). Zero CAPTCHA, zero 2FA.
3. **Shell C — Co-Branded Emerald-Green Agent/Admin Shell (`/admin/*`)**:
   - Sticky white topbar (`.dashboard-header`) pairing **`MCT Travel & Tours`** (`/images/logo/mct_logo.png`) + vertical divider + **`Travel Store International`** (`/admin_assets/images/travel-store.png`), paired with an **emerald forest-green gradient sidebar** (`linear-gradient(155deg, #105d49, #004332 65%, #00382d)`) with gold active pills (`#efa916` → `#ffc400`) managed by `jquery.slicknav.js` + `dashboard-custom.js`.
   - **Hybrid Rendering Split**:
     - `/admin` (Dashboard), `/admin/booking/groups?type=0&airline_id=0` (Available Tickets HTML — `636.8 KB` Blade SSR table with `191` deduplicated rows!), `/admin/agents/ledger/report/from`, and `/admin/bank_details` render via **Blade SSR**.
     - `/admin/booking/groups?type=UMRAH%20PACKAGE` (`<available-groups>`), `/admin/booking/create/{groupId}[/{pkgId}]` (`<bookings-create>`), `/admin/bookings` (`<agent-bookings-index category="TICKET">`), and `/admin/umrah_bookings` (`<agent-bookings-index category="UMRAH PACKAGE">`) mount **Vue `2.7.16` SPAs** inside `<div class="db-info-wrap" id="app">` (which wraps a duplicate inner `<div id="app">`).
   - **Global Layout Modals**: Every `/admin/*` page injects `#modal-info` (untriggered placeholder: `<p>Your message will display here</p>`) and `#modal-feedback` (`POST /admin/feedbacks/store`, `"e.g We are facing some issue or you like over service."`).

---

## 2. Complete Sitemap & Route Dictionary

### 2.1 Public, Auth & Agentic Discovery Routes (`13` Live-Verified / Linked Routes)

| Route Path | Method | Status | Bytes | `<title>` (Verbatim) | Functional Role & Observed Behavior |
| :--- | :---: | :---: | ---: | :--- | :--- |
| `/` | `GET` | `200` | `25,181 B` | `Home \| MCT Travel & Tours` | Marketing homepage with 3-slide carousel (`Airline Tickets`, `Tours and Transports`, `Hajj & Umrah`), JSON-LD `@graph`, WebMCP `<script>`, and footer `API Docs` link. |
| `/about` | `GET` | `200` | `17,927 B` | `About \| MCT Travel & Tours` | Mission & Vision copy containing Upheld template leftover: *"Enable **Al-Marwa Trade Partner**..."*. |
| `/packages` | `GET` | `200` | `14,942 B` | `Packages \| MCT Travel & Tours` | Empty B2C package shell (`0` packages displayed publicly). |
| `/gallery` | `GET` | `200` | `15,733 B` | `Gallery \| MCT Travel & Tours` | Renders `1` Lightbox flyer: **`UK GROUPS`** (`/storage/gallery/1754586788.jpeg`). |
| `/contact` | `GET` | `200` | `20,056 B` | `Contact Us \| MCT Travel & Tours` | Contact form (`POST /contact` **missing `@csrf` `_token`!**), Mian Channu phone `065-2660411`, and copy-pasted **Faisalabad Regency Rd** Google Maps iframe! |
| `/terms` | `GET` | `200` | `15,323 B` | `Terms and Conditions \| MCT Travel & Tours` | Brief terms deferring flight/Umrah cancellation & refund policies to airline rules & desk confirmation. |
| `/login` | `GET` / `POST` | `200` / `302` | `5,107 B` / `725 B` | `MCT Travel & Tours` | Standard Laravel CSRF login (`_token`, `email`, `password`, `remember`); `302` → `/admin`. Zero CAPTCHA, zero 2FA. |
| `/register` | `GET` | `200` | `7,659 B` | `MCT Travel & Tours` | Agency self-registration request (`Agency Name`, `Mobile No` [broken `v-mask`], `City` [`"e.g Faisalabad"`], `E-Mail`, `Password`). |
| `/password/reset` | `GET` | *(linked)* | — | — | Laravel password reset request link from `/login` (never invoked). |
| `/robots.txt` | `GET` | `200` | `109 B` | *(text/plain)* | `User-agent: *`, **`Content-Signal: search=yes, ai-train=no`**, `Disallow:`, `Sitemap: https://mcttravels.com/sitemap.xml`. |
| `/sitemap.xml` | `GET` | `200` | `754 B` | *(application/xml)* | Lists `6` public URLs (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/terms`; all `lastmod: 2026-11-17`). |
| `/index.md` | `GET` | `200` | `1,346 B` | *(text/markdown)* | Machine-readable Markdown site guide fetched dynamically by `/js/webmcp.js`. |
| `/js/webmcp.js` | `GET` | `200` | `1,198 B` | *(application/x-javascript)* | Registers read-only `get_travel_site_guide` tool via `navigator.modelContext.registerTool`. |

### 2.2 Authenticated Agent Sidebar & Portal Pages (`10` Core Agent Routes)

| Sidebar Slot | Route Path | Status | Bytes | `<title>` (Verbatim) | Rendering Mode & Mounted Vue Component / Props |
| :-: | :--- | :---: | ---: | :--- | :--- |
| **1** | `/admin` | `200` | `35,532 B` | `Dashboard - Admin \| MCT Travel & Tours` | **Blade SSR** — Welcome panel (`Welcome back, Al Ramlah Travels`), `3` stat cards (`Sold Tickets: 0`, `Hold Tickets: 0`, `Cancelled Tickets: 0`), and `2` primary launch cards: **`Available Tickets`** & **`Umrah Packages`**. |
| **1a** | `/admin/booking/groups?type=0&airline_id=0` | `200` | `636,816 B` (HTML) / `700,611 B` (JSON) | `Groups - Admin \| MCT Travel & Tours` | **Dual-Mode**: HTML returns Blade SSR table (**`191` deduplicated ticket rows** grouped by airline+sector with filter form); `Accept: application/json` returns **`220` un-deduplicated rows** (+ `SEC-01` leaked `bookings[]`!). |
| **1b** | `/admin/booking/groups?type=UMRAH%20PACKAGE` | `200` | `24,606 B` (HTML) / `4,206,191 B` (JSON) | `UMRAH PACKAGE Booking - Admin \| MCT Travel & Tours` | **Vue SPA**: `<available-groups type="UMRAH PACKAGE" airline_id="0" dept_date="" sector_name="" :can-view-provider="false">` → AJAX JSON loads **`175` groups / `2,625` packages** into `<show-umrah-packages>` cards with dual `<canvas>` PNG exporters. |
| **1c** | `/admin/booking/create/{groupId}[/{pkgId}]` | `200` | `26,522 B` (HTML) / `1.4–3.4 KB` (JSON) | `New Booking - Admin \| MCT Travel & Tours` | **Vue SPA**: `<bookings-create route=".../admin/booking/store" package_id="" group_id="12321" :user="{...}" :can="{is_super_admin:false,can_view_provider:false}">` → loads JSON detail + `POST /check/available_seats`. |
| **2** | `/admin/bookings` | `200` | `24,563 B` | `Bookings - Admin \| MCT Travel & Tours` | **Vue SPA**: `<agent-bookings-index category="TICKET" route=".../admin/bookings" group_id="">` → `POST /admin/bookings?page=1` (`0` rows for `#1450`). |
| **3** | `/admin/umrah_bookings` | `200` | `24,570 B` | `Bookings - Admin \| MCT Travel & Tours` | **Vue SPA**: `<agent-bookings-index category="UMRAH PACKAGE" route=".../admin/bookings" group_id="">` → `POST /admin/bookings?page=1`. |
| **3a** | `/admin/booking/show/{id}` & `/admin/ticket/{id}` | *(linked)* | — | — | **Vue SPA**: `<agent-booking-show>` (booking detail, passenger passport upload, visa file download `/visa-file`, `Print Ticket` / `Print Voucher` `[?print_with_fares=yes]`). |
| **4** | `/admin/agents/ledger/report/from` → `/admin/agents/ledger/report` | `200` / `200` | `25,713 B` / `3,021 B` | `Agent Ledger Report From - Admin \| MCT Travel & Tours` | **Blade SSR** filter form (`agent_id=1450`, `from_date`, `to_date` with duplicate `id="date_range"`) opening printable HTML ledger (`Opening Balance: 0.00`, loads `unpkg.com/xlsx@0.15.1`). |
| **5** | `/admin/bank_details` *(under `Banks -> View Banks`)* | `200` | `32,329 B` | `Banks - Admin \| MCT Travel & Tours` | **Blade SSR** table listing `8` Mian Channu corporate banks under `MIAN CHANNU TRAVELS INTERNATIONAL`. |
| **Global** | `POST /logout` & `POST /admin/feedbacks/store` | *(layout)* | — | — | Topbar profile menu triggers hidden CSRF `#logout-form`; `#modal-feedback` posts feedback. |

### 2.3 Static Admin Routes Discovered in `04-app-bundle.js` (`58` Internal Endpoints — Admin-Only)

Although inaccessible to the `Agent` role, `04-app-bundle.js` exposes the full internal back-office route topology across `6` administrative modules (detailed schemas in [04-api-catalog/README.md](./04-api-catalog/README.md)):

- **Users & RBAC (`6`)**: `/admin/user`, `/admin/get/users`, `/admin/user/{edit,delete,restore,update_account}/`, `/admin/roles/{type}/options`.
- **Airlines, Gallery & Brochure Packages (`10`)**: `/admin/get/airlines` *(confirmed `404` live!)*, `/admin/airline/{edit,delete}/`, `/admin/gallery/delete/`, `/admin/upload/image`, `/admin/package/{store,edit,update,delete}/`.
- **Group Allotments & GMS Operations (`9`)**: `/admin/group/{store,edit,update,delete}/`, `/admin/group/{id}/visibility`, `/admin/booking/import_gms`, `/admin/booking/rebook/{id}`, `/admin/get_filter_options`, `/admin/get/umrah_groups`.
- **Bookings, Payments & Media (`8`)**: `/admin/booking/show/{id}`, `/admin/booking/update/{id}`, `/admin/booking-detail/{id}`, `/admin/booking/payment/`, `/admin/booking/payment/store`, `/admin/booking/payment/delete/{id}`, `/admin/umrah_bookings/?group_id=`, `/visa-file`.
- **Umrah Master Data, Templates & Native Calculator (`19`)**: `/admin/hotels`, `/admin/hotels/{id}`, `/admin/hotels?page=`, `/admin/visas`, `/admin/visas/{id}`, `/admin/umrah-package-templates`, `/admin/umrah-package-templates/{id}`, `/admin/umrah-package-templates/groups`, `/admin/umrah-package-templates/bulk-packages`, `/admin/umrah-package-templates?all=1`, `/admin/umrah-package-templates?page=`, `/admin/lookups/{hotels,getVisaDetails,umrahPackageTemplates}`, `/admin/store/umrah_package`, `/admin/update/umrah_package/{id}`, `/admin/delete/umrah_package/{id}`, `/admin/default/rates`, `/admin/site_settings?type=umrah_setting`.
- **Site Settings (`3`)**: `/admin/site_settings?type=`, `/admin/site_settings/store`, `/admin/site_settings/update/{id}`.

### 2.4 Official Public Partner REST API (`postman-collection.json` — `10` Endpoints)

Linked directly from the public homepage footer (`https://documenter.getpostman.com/view/7529188/2sB34oAc3m`), exposing **10 Bearer-authenticated JSON endpoints** (requires `api_access = true`): `POST /api/login`, `POST /api/logout`, `GET /api/user`, `GET /api/available/sectors`, `GET /api/available/airlines`, `GET /api/available/seats/{groupId}`, `GET /api/available/groups?type&airline_id&sector=&dept_date`, `GET /api/group/detail/{groupId}`, `POST /api/create/booking`, and `GET /api/show/booking/{bookingId}`.

---

## 3. Complete Screen Taxonomy of All `34` Custom Vue `2.7.16` Components (`39` Total Registrations)

Unlike `travelnetwork.pk` (which ships `55` unique components with `3` duplicate registrations), `mcttravels.com` registers **`39` unique global Vue components with `0` duplicate registrations**: **`34` custom Upheld Solutions SFCs** + **`5` third-party UI primitives** (full module IDs and byte sizes in [07-frontend-and-devtools-forensics.md](./07-frontend-and-devtools-forensics.md)):

| Tier | Count | Registered Vue Component Tags (`04-app-bundle.js`) | Primary Functional Role |
| :--- | :---: | :--- | :--- |
| **A. Active Agent-Facing Components** | **`9`** | `available-groups`, `show-umrah-packages`, `show-umrah-package`, `view-umrah-package`, `bookings-create`, `booking-travel-details`, `booking-status-bar`, `agent-bookings-index`, `agent-booking-show` | Complete agent shopping, filtering, dual `<canvas>` poster export, seat-checked checkout, live hold countdowns, booking ledger, passport upload, and ticket/voucher print flows. |
| **B. Dormant / Legacy Agent Component** | **`1`** | `new-booking` | Old airline-dropdown tile launcher calling `GET /admin/get/airlines` (now **`404`**; replaced on `/admin` by Blade SSR 2-card dashboard!). |
| **C. Admin Catalog, Users & Booking Desk** | **`18`** | `users-create`, `users-edit`, `users-index`, `airlines-create`, `airlines-edit`, `airlines-index`, `packages-create`, `packages-edit`, `packages-index`, `groups-create`, `groups-edit`, `groups-index`, `gallery-create`, `gallery-index`, `bookings-index`, `bookings-show`, `booking-payments-table`, `booking-payments-index` | Full admin operations: user/RBAC management, airline/logo & `doi_required` CRUD, group allotment & visibility CRUD, GMS booking import (`/admin/booking/import_gms`), cancelled GMS rebook, booking confirmation/payment receipts, gallery/brochure CRUD. |
| **D. Admin Umrah Builder & Settings** | **`6`** | `umrah-main`, `hotels-crud`, `visa-crud`, `umrah-package-templates`, `create-umrah-package`, `options-index` | Internal Makkah/Madinah hotel SAR tariff CRUD, visa SAR CRUD, saved hotel-combination templates & bulk generator, native Umrah pricing calculator (`ROE`/`commission`/`profit`), and utility settings (`superadmin@mcttravels.com` check). |
| **E. Third-Party UI Primitives** | **`5`** | `flat-pickr`, `multiSelect`, `loading`, `vue-typeahead`, `pagination` | Date picker, searchable multiselect, full-screen spinner, typeahead, and `laravel-vue-pagination`. |
| **Reconciled Total** | **`39`** | **`9` Agent + `1` Legacy (`new-booking`) + `18` Admin Ops + `6` Admin Umrah/Settings = `34` Custom SFCs + `5` Primitives = `39` Unique (`0` Duplicates)** | Verified directly against `decompiled/_index.json` (`34` extracted SFCs) and `04-app-bundle.js` `.component()` scan (`39` unique calls). |

---

## 4. End-to-End UI Workflows & Mermaid Diagrams

### 4.1 Portal Navigation & Dual-Channel Architecture

```mermaid
flowchart TD
    PUB["Public Site: /, /about, /packages (empty), /gallery (1 flyer), /contact (no CSRF), /terms"] -->|"BOOK NOW / GET /login"| LOGIN["POST /login (CSRF only, Zero 2FA/CAPTCHA)"]
    PUB -.->|"Footer Link"| DOCS["Public Postman REST API Docs (10 /api/* Bearer endpoints)"]
    PUB -.->|"Agentic SEO"| WEBMCP["/js/webmcp.js -> get_travel_site_guide -> /index.md"]

    LOGIN -->|"302 mct_travel_tours_session (Secure, 7200s)"| DASH["/admin (Blade SSR Dashboard: Sold/Hold/Cancelled + 2 Flow Cards)"]
    DASH -->|"Flow 1: Ticket Only"| TKT["/admin/booking/groups?type=0&airline_id=0 (Blade SSR: 191 dedup rows | JSON: 220 raw rows)"]
    DASH -->|"Flow 2: Complete Umrah"| UMR["/admin/booking/groups?type=UMRAH%20PACKAGE (Vue available-groups: 175 groups / 2,625 eCRM pkgs)"]
    DASH -->|"Sidebar 2 & 3"| BKS["/admin/bookings (TICKET) & /admin/umrah_bookings (UMRAH PACKAGE)"]
    DASH -->|"Sidebar 4"| LEDG["/admin/agents/ledger/report/from -> /admin/agents/ledger/report?agent_id=1450"]
    DASH -->|"Sidebar 5"| BANK["/admin/bank_details (8 Mian Channu Banks — Redacted)"]
```

### 4.2 Group Ticket & eCRM Umrah Package Checkout Flow (`available-groups` → `bookings-create`)

1. **Inventory Discovery**:
   - **Group Tickets**: Agents browse the Blade SSR table (`/admin/booking/groups?type=0&airline_id=0`, `191` deduplicated rows) and click a fare row to navigate to `/admin/booking/create/{groupId}?active_price={price}`.
   - **Umrah Packages**: `<available-groups type="UMRAH PACKAGE">` fetches `GET /admin/booking/groups?type=UMRAH%20PACKAGE&...&sectors=true` (`4.21 MB`, `175` groups / `2,625` eCRM packages), lets agents filter client-side by keyword, departure date, sector, airline, Makkah hotel, Madinah hotel, and duration, export PNG flyers (`1080×1350` per package or `1600px` per group), and click any room cell (`Sharing`/`Quad`/`Triple`/`Double`) to open `/admin/booking/create/{groupId}/{pkgId}?room_type={tier}&active_price={adult}`.
2. **Checkout Hydration & Price-Drift Guard (`bookings-create`, `mod 4641`)**:
   - Calls `GET /admin/booking/create/{groupId}/{pkgId?}` (`Accept: application/json`) to load live group/package data, then runs `chackGroupPriceUpdate()` — verifying the selected `room_type` is available (redirecting back on missing Sharing for Markazia combos!) and alerting via SweetAlert2 if live price drifted from URL `active_price`.
3. **Passenger Counts & Live Seat Check (`POST /check/available_seats`)**:
   - Enforces `childSeatsPolicy()`: if `group.seats_policy === 0` (all `116` SkyPass rows), the Child counter is hidden; if `seats_policy > 0`, `child <= Math.floor(adults / seats_policy)`.
   - Clicking **Confirm Seats** posts `{ group_id, umrah_package_id }` to `POST /check/available_seats` (supporting HTTP `429` `Retry-After` toast handling!). Verifies `adults + child <= seats` (**infants consume `0` seats**), updates `group.price` if returned, and generates passenger cards.
4. **Passenger Form & eCRM Extra Fields**:
   - Standard tickets require `surname`, `given_name`, `title` (`MR`/`MRS`/`MS` or locked `CHD`/`INF`), `passport_no`, `dob`, `doe`, plus `doi` when `airline.doi_required === true` (**`XY` Flynas**).
   - **eCRM Umrah Packages (`umrahPackage.supplier === "ecrm"`)** additionally require: editable agency **`mobile`**, **`family_head`** selection, mandatory passenger **`gender`** (`Male`/`Female`), and mandatory passport **`doi`** (`doiRequired` forced `true`).
5. **Booking Submission & Hold Lifecycle (`POST /admin/booking/store`)**:
   - Submits `{ group_id, umrah_package_id, hotel_type, agency_info, booking_details }`. On `price_changed` (supplier) or `new_price` (group), SweetAlert2 prompts reload or one-click re-submission; on success, displays `HOLD` confirmation (showing `supplier_reservation_no` for eCRM or `auto_cancel_after` deadline for direct blocks) and redirects to `/admin/umrah_bookings` or `/admin/bookings`.

```mermaid
flowchart TD
    DISC["Ticket Blade Table (191 rows) OR Vue available-groups (2,625 eCRM pkgs)"] -->|"Click Fare / Room Tier"| CREATE["GET /admin/booking/create/{groupId}[/{pkgId}]?room_type=...&active_price=..."]
    CREATE -->|"Mounted JSON Fetch"| DETAIL["GET /admin/booking/create/{groupId}/{pkgId?} (JSON)"]
    DETAIL -->|"chackGroupPriceUpdate()"| GUARD{"Room valid & price == active_price?"}
    GUARD -->|"Invalid Room"| BACK["Swal Error -> Redirect to Umrah Packages"]
    GUARD -->|"Fare Drifted"| WARN["Swal: Fare changed! Update fare"]
    GUARD -->|"OK"| COUNTS["Enter Adults / Child (gated by seats_policy) / Infants (0 PKR on tickets!)"]
    WARN --> COUNTS
    COUNTS -->|"Confirm Seats"| SEATS["POST /check/available_seats (adults + child <= seats)"]
    SEATS -->|"Insufficient"| NOSEAT["Swal: Only N seats are available"]
    SEATS -->|"OK"| PAX["Fill Passenger Cards (+ eCRM: mobile, family_head, gender, mandatory DOI)"]
    PAX -->|"Book Now"| STORE["POST /admin/booking/store"]
    STORE -->|"Price Drift"| RETRY["Swal: Supplier price changed / Book with new fare"]
    RETRY --> STORE
    STORE -->|"Success (status=0 HOLD)"| DONE["HOLD Confirmed (eCRM supplier_reservation_no OR 1h-2h auto_cancel_after) -> /admin/bookings or /admin/umrah_bookings"]
```

### 4.3 Post-Booking, Offline Bank Settlement & Agent Ledger Flow

```mermaid
flowchart TD
    HOLD["Booking on HOLD (/admin/bookings or /admin/umrah_bookings)"] -->|"View & Upload Passport"| SHOW["/admin/booking/show/{id} (agent-booking-show: POST /admin/booking/show/{id})"]
    HOLD -->|"Consult Corporate Banks"| BANKS["/admin/bank_details (8 Mian Channu Banks: UBL, MZB, HBL, MCB, AKBL, BAHL, BAFL, FBL)"]
    BANKS -->|"Offline IBFT + WhatsApp/Call Desk"| ADMIN["MCT Accounts Desk: POST /admin/booking/payment/store & Confirm (status=1 Sold)"]
    ADMIN -->|"Unlock Ticket / Voucher / Visa File"| DOCS["/admin/ticket/{id}[?print_with_fares=yes] & /visa-file"]
    ADMIN -->|"Running Statement"| LEDGER["/admin/agents/ledger/report/from -> GET /admin/agents/ledger/report?agent_id=1450"]
```
