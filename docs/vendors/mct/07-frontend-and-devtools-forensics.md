# 07 — Frontend Architecture, Webpack/Vue `2.7.16` Dissection, Dual Canvas Engines & Bug Forensics (`mcttravels.com`)

> **Evidence Basis**: 100% offline static dissection of all captured first-party JS bundles (`04-app-bundle.js` `2.53 MB`, `12-helpers.js` `103 KB`, `13-dashboard-custom.js` `2.66 KB`, `23-webmcp.js` `1.20 KB`), all `34` decompiled custom Vue SFCs (`decompiled/*.js`, `decompiled/_index.json`, `decompiled-summary.json`, `decompiled-policies.json`), all `14` captured public/auth/admin HTML views, and `04-app-bundle-analysis.json`.

---

## 1. Captured Asset Manifest & Upheld Solutions Theme Divergence

### 1.1 Authorship & Theme DNA vs Sibling `travelnetwork.pk`

- **Shared Application Author**: **Upheld Solutions** (`https://upheldsolutions.com`, `+971 56 6040776`) — identical Laravel + **Webpack 5 Laravel Mix + Vue `2.7.16`** monolith lineage to [`travelnetwork.pk`](../travelnetwork/07-frontend-and-devtools-forensics.md) (sharing verbatim helper methods like `chackGroupPriceUpdate()`, `calculateTotals()`, `flatpickrConfig`, and copy-pasted HTML copy).
- **Distinct Visual Shell**: Whereas `travelnetwork.pk` uses the blue **UBold** admin template, `mcttravels.com` pairs the **Travele** travel marketing template (`/assets/style.css`) with a Travele/emerald-green dashboard shell (`/admin_assets/style.css` + `/css/app.css` + `jquery.slicknav.js` + `dashboard-custom.js`), co-branded in the topbar with **Travel Store International** (`/admin_assets/images/travel-store.png`), plus an unminified **Sneat** theme `Helpers` bundle (`12-helpers.js`) loaded exclusively to call `window.Helpers.initPasswordToggle()`.

### 1.2 First-Party Captured JavaScript & Discovery Assets

| # | Captured File | Origin URL | Bytes | CF Cache | Technical Role & Forensic Findings |
| :-: | :--- | :--- | ---: | :---: | :--- |
| **1** | **`04-app-bundle.js`** | `/js/app.js?id=c5cc968af62876e9cd92e0fe9d121b28` | **`2,525,851`** (`2.53 MB`) | `DYNAMIC` | Unsplit **Webpack 5 + Vue `2.7.16`** monolith registering **`39` unique global components** (`34` custom SFCs + `5` third-party primitives, `0` duplicates), `Moment 2.29.4`, `Lodash 4.17.21`, `Axios`, `SweetAlert2`, `Flatpickr`, `vue-multiselect`, `vue2-timepicker`, `vuejs-countdown`, `v-mask`, `vue-toast-notification`, and **two HTML5 `<canvas>` 2D Umrah poster engines** (`1080×1350` & `1600px`). |
| **2** | **`12-helpers.js`** | `/admin_assets/js/helpers.js` | **`103,079`** (`103.1 KB`) | `HIT` | Unminified **Webpack 4 `eval(...)` development build** of the Sneat Bootstrap template's `Helpers` class — **includes a complete inline Base64 Source Map** (`//# sourceMappingURL=data:application/json;charset=utf-8;base64,...`)! Loaded on every `/admin/*` page solely to call `window.Helpers.initPasswordToggle()`. |
| **3** | **`13-dashboard-custom.js`** | `/admin_assets/js/dashboard-custom.js?var=12321` | `2,657` | `DYNAMIC` | Computes exact/query-aware sidebar active link scoring (`aria-current="page"`), initializes `jquery.slicknav.js` mobile drawer, and enables Bootstrap `[data-toggle="tooltip"]`. |
| **4** | **`23-webmcp.js`** | `/js/webmcp.js` | `1,198` | `HIT` | Registers read-only WebMCP tool `get_travel_site_guide` via `navigator.modelContext.registerTool`, fetching `/index.md`. |
| **5** | **`24-index.md`** | `/index.md` | `1,346` | `DYNAMIC` | Markdown agent guide (`text/markdown; charset=utf-8`) linked via `<link rel="alternate" type="text/markdown" href="/index.md">`. |

*(Additional uncaptured stylesheets/scripts referenced in HTML: `/css/app.css?id=57f0057496c9cc0a2e89d341ae5d5e0a`, `/admin_assets/style.css?id=b0781e975a3c9090de233e7da752acf6`, `/assets/style.css?id=f6085d1ceece4e777cd45a09a173c1af`, `/admin_assets/js/canvasjs.min.js`, `/admin_assets/js/jquery.slicknav.js`, `/admin_assets/js/jquery-3.2.1.min.js` + `bootstrap.min.js` on auth pages.)*

---

## 2. Complete Registry of All `34` Custom Vue `2.7.16` Components + `5` Primitives (`39` Unique, `0` Duplicates)

Every single custom SFC extracted into `decompiled/*.js` (`decompiled/_index.json` + `decompiled-summary.json`) reconciled 1:1 with `04-app-bundle.js`:

### 2.1 Active & Legacy Agent-Facing Components (`10` Components)

| # | Tag Name | Root Mod ID | Decompiled Bytes | Key Props | Axios / API Routes Invoked |
| :-: | :--- | :---: | ---: | :--- | :--- |
| **1** | **`available-groups`** | `5836` | **`52,899`** | `type`, `dept_date`, `sector_name`, `airline_id`, `canViewProvider` | `GET /admin/booking/groups?...&sectors=true` · `1600px` full-group `<canvas>` PNG poster + WhatsApp/Web Share. |
| **2** | **`bookings-create`** | `4641` | **`54,515`** | `route`, `user`, `group_id`, `can`, `package_id` | `GET /admin/booking/create/{g}/{p?}`, `POST /check/available_seats`, `POST /admin/booking/store`, `GET /admin/get/users`. |
| **3** | **`show-umrah-packages`** | `6835` | **`41,870`** | `type`, `umrahPackage`, `selectedType`, `showProvider` | Renders collapsible 15-row hotel matrix, links `/admin/booking/create/{g}/{p}?room_type=...&active_price=...`, `1080×1350` `<canvas>` PNG flyer. |
| **4** | **`show-umrah-package`** | `4972` | `6,761` | `type` | Compact single-package card linking `/admin/booking/create/`. |
| **5** | **`view-umrah-package`** | `619` | `9,237` | `umrah_package` | Read-only package detail viewer. |
| **6** | **`booking-travel-details`** | `6339` | `16,518` | `group`, `packageData`, `isUmrah`, `roomType`, `fare`, `showProvider`, `packageCode` | Flight segment & Makkah/Madinah hotel summary card inside checkout & booking view. |
| **7** | **`booking-status-bar`** | `9733` | `15,589` | `booking` | Live `vuejs-countdown` hold expiry bar (`auto_cancel_after`). |
| **8** | **`agent-bookings-index`** | `3644` | `22,452` | `route`, `group_id`, `category` (`TICKET` / `UMRAH PACKAGE`) | `POST {route}?page={p}` (filters: `All`/`Hold`/`Confirmed`/`Canceled`, payment status), links `/admin/booking/show/`, `/admin/ticket/`. |
| **9** | **`agent-booking-show`** | `5815` | `39,959` | `id`, `ticket_route`, `voucher_route` | `POST /admin/booking/show/{id}`, `POST /admin/booking/update/{id}` (multipart passport upload), `/admin/booking-detail/`, `/visa-file`. |
| **10** | **`new-booking`** *(Dormant)* | `7674` | `7,384` | `auth_name`, `booking_route` | Calls **`GET /admin/get/airlines`** (live **`404 Not Found`**!) and `console.log(t)`; replaced on `/admin` by Blade SSR 2-card dashboard. |

### 2.2 Admin Catalog, Users & Booking Operations Components (`18` Components)

| # | Tag Name | Root Mod ID | Decompiled Bytes | Primary Admin/Ops Role & Endpoints |
| :-: | :--- | :---: | ---: | :--- |
| **11–13** | `users-create`, `users-edit`, `users-index` | `6326`, `4250`, `9552` | `29,100` | Agency/staff & Spatie RBAC CRUD (`GET /admin/roles/{type}/options`, `POST /admin/user/{delete,restore,update_account}/`). |
| **14–16** | `airlines-create`, `airlines-edit`, `airlines-index` | `3376`, `7651`, `5237` | `19,382` | Master airline CRUD (`path_type: "upload" | "logo_url"`, `doi_required` toggle, `POST /admin/airline/delete/{id}`). |
| **17–19** | `packages-create`, `packages-edit`, `packages-index` | `1902`, `9947`, `9369` | `20,421` | Public brochure packages CRUD (`POST /admin/package/{store,edit,update,delete}`). |
| **20–22** | `groups-create`, `groups-edit`, `groups-index` | `3347`, `1003`, `5348` | **`105,640`** | Group allotment CRUD (`groups-edit.js` **`67.4 KB` = largest SFC in bundle!**; `7` categories, `60`-min cancel policy multiples, shared accommodation schedule, `POST /admin/group/{id}/visibility`, `/admin/group/{store,edit,update,delete}`). |
| **23–24** | `gallery-create`, `gallery-index` | `4784`, `5963` | `9,006` | Public gallery image upload (`POST /admin/upload/image`, `POST /admin/gallery/delete/{id}`). |
| **25–26** | `bookings-index`, `bookings-show` | `9114`, `8445` | `72,163` | Admin booking desk (`POST /admin/booking/import_gms`, `POST /admin/booking/rebook/{id}`, `POST /admin/booking/show/{id}` `{refresh_provider}`, `POST /admin/booking/update/{id}` `{type:"notify"}`, `GET /admin/get_filter_options`, min-fare guard `"You can not sell below PKR "`). |
| **27–28** | `booking-payments-table`, `booking-payments-index` | `9669`, `5682` | `7,117` | Payment receipt listing & deletion (`DELETE /admin/booking/payment/delete/{id}`). |

### 2.3 Admin Umrah Builder, Master Data & Settings Components (`6` Components)

| # | Tag Name | Root Mod ID | Decompiled Bytes | Primary Admin Role & Endpoints |
| :-: | :--- | :---: | ---: | :--- |
| **29** | **`create-umrah-package`** | `8611` | **`62,951`** | Native Umrah builder & `calculateTotals()` pricing calculator (`GET /admin/default/rates`, `/admin/get/umrah_groups`, `/admin/lookups/{hotels,getVisaDetails,umrahPackageTemplates}`, `POST /admin/store/umrah_package`, `PUT /admin/update/umrah_package/{id}`, `DELETE /admin/delete/umrah_package/{id}`). |
| **30** | **`umrah-package-templates`** | `57` | `49,551` | Saved Makkah+Madinah hotel combination templates & bulk package generator (`POST /admin/umrah-package-templates/bulk-packages`, `GET /admin/umrah-package-templates/groups`). |
| **31–33** | `hotels-crud`, `visa-crud`, `umrah-main` | `1850`, `3516`, `5559` | `50,521` | Makkah/Madinah SAR date-range hotel pricing CRUD (`/admin/hotels`), visa SAR CRUD (`/admin/visas`), and tabbed Umrah setup shell (`GET /admin/site_settings?type=umrah_setting`). |
| **34** | **`options-index`** | `1376` | `15,025` | Utility settings editor (`GET /admin/user`, `GET/POST /admin/site_settings/*`) — contains **hardcoded `user.email == "superadmin@mcttravels.com"` check (`SEC-06`)**. |

### 2.4 Third-Party Registered UI Primitives (`5` Components)

| # | Tag Name | Library / Role |
| :-: | :--- | :--- |
| **35–39** | `flat-pickr`, `multiSelect`, `loading`, `vue-typeahead`, `pagination` | Date picker (`DD-MM-YYYY`), `vue-multiselect`, `vue-loading-overlay`, typeahead input, and `laravel-vue-pagination`. |

---

## 3. Decompiled Client-Side Engines & Bundled Libraries

1. **Dual Pure-HTML5 `<canvas>` 2D Umrah Poster Engines**:
   - **Single-Package Vertical Poster (`show-umrah-packages.js`, `mod 6835`)**: Dynamically draws a **`1080 × 1350` PNG** (`umrah-package-{id}.png`) in `#f7f3ea` cream / `#06412f` emerald / `#f4c542` gold painting `FULL UMRAH PACKAGE`, sector, `UP-xxxxxx`, duration & airline, Makkah & Madinah hotel boxes, an **`INCLUDED`** box explicitly printing **`"Visa | sharing transport"` + `"Ziarat | Return ticket | Seats N"`** whenever `t.ziarat` is truthy (`2,625 / 2,625` live rows!), and `PRICE PER PERSON (PKR)` room rows.
   - **Full-Group Tabular Poster (`available-groups.js`, `mod 5836`)**: Dynamically draws a **`1600px`-wide PNG** (`height = 48 + sum(338 + 92 * pkgCount + 24)`) embedding fetched airline logos (`crossOrigin = "anonymous"`), flight timeline chips, and a 7-column compact pricing table (`PACKAGE | MAKKAH HOTEL | MADINAH HOTEL | SHARING | QUAD | TRIPLE | DOUBLE`), copying directly to clipboard via `ClipboardItem` or sharing via `navigator.share({ files })` with `https://wa.me/?text=` fallback.
   - **No `100 PKR` Display Rounding**: Unlike `travelnetwork.pk` (which rounds catalog Umrah prices to nearest `100 PKR`), MCT's `money()` formats exact integers via `Number(t || 0).toLocaleString()`, avoiding catalog-to-checkout rounding drift (`500 PKR` eCRM steps display verbatim).
2. **Checkout Pricing, Seat Policy & eCRM Guards (`bookings-create.js`, `mod 4641`)**:
   - `estimatedBookingTotal`: For Umrah packages (`package_id` set), sums `adults * selectedRoomPrice + child * selectedChildPrice + infant * selectedInfantPrice`; for Group Tickets, computes **`adults * price + child * price`** (ignoring infants completely and rendering a static `<strong>0 PKR</strong>` Infant pill!).
   - `doiRequired`: Returns `true` whenever `umrahPackage.supplier` is truthy (`100%` of eCRM packages) OR `airline.doi_required` is truthy (`XY` Flynas on Group Tickets).
   - `confirmPassengers()`: Posts `{ group_id, umrah_package_id }` to `POST /check/available_seats`, gracefully reading HTTP `Retry-After` headers on rate-limit errors (`"Seat checks are temporarily unavailable. Try again in {n} seconds."`).
3. **Global Vue Mixin & Axios Interceptor (`04-app-bundle.js`)**:
   - Injects `flatpickrConfig` (`altFormat: "d-m-Y"`, `dateFormat: "Y-m-d"`), `moment()`, and `addBookingPayment()` (SweetAlert2 invoice/received/due receipt dialog posting to `POST /admin/booking/payment/store`).
   - Axios sets `X-Requested-With: XMLHttpRequest` + `X-CSRF-TOKEN` and redirects `[401, 403, 419]` responses to `/login`.
4. **External CDN & Third-Party Host Inventory**:
   - `fonts.googleapis.com` (`Open Sans` + `Raleway`), `cdn.jsdelivr.net` (`bootstrap-select@1.13.14` CSS/JS, `popper.js@1.16.0` on `/login` & `/register` — **no SRI**), `cdnjs.cloudflare.com` (`waypoints@2.0.3` on public pages — **no SRI**), **`unpkg.com/xlsx@0.15.1/dist/xlsx.full.min.js`** on `/admin/agents/ledger/report` (**2019 vulnerable version, no SRI**), `static.cloudflareinsights.com` (`beacon.min.js`, with SRI), `maps.google.com` (Faisalabad iframe on `/contact`), plus hotlinked airline images from **`travelnetwork.pk`** and **`skypass.pk`** (`SEC-07`).

---

## 4. Verified Frontend, Template & Upstream Data Bug Registry (`MCT-BUG-01` – `MCT-BUG-16`)

| Bug ID | Severity | Surface | Forensic Root Cause & Operational / Sync Impact |
| :--- | :---: | :--- | :--- |
| **`MCT-BUG-01`** | **High** | `bookings-create.js` (`mod 4641`) | **Hardcoded `0 PKR` Infant Fare on All Group Tickets**: Ticket checkout renders a static `<strong>0 PKR</strong>` Infant pill and omits infants from `estimatedBookingTotal = adults * price + child * price`, misleading sub-agents about carrier infant ticket charges. |
| **`MCT-BUG-02`** | **High** | `new-booking.js` (`mod 7674`) & `GET /admin/get/airlines` | **Dead `404` Endpoint in Production Bundle**: `new-booking` calls `GET /admin/get/airlines` on `created()`, which returns `404 Not Found` (`21 B`) in production (replaced by Blade SSR dashboard without removing the component). |
| **`MCT-BUG-03`** | **High** | Public `/contact` (`22-public-contact.html`) | **Missing `@csrf` `_token` on Contact Form**: `<form class="contact-from" method="POST" action="https://mcttravels.com/contact">` omits Laravel's CSRF token input — guaranteeing an HTTP `419 Page Expired` failure on every public inquiry submission. |
| **`MCT-BUG-04`** | **High** | `14-groups-tickets.json` (`groupId 13496`) | **`purchase_price = 25` Data-Entry Typo on Direct Saudia Block**: Operator entered seat count (`25`) into `purchase_price` instead of `185,000` (`price: 180,000`), inflating raw computed margin to `+179,975 PKR`. |
| **`MCT-BUG-05`** | **Medium** | `14-groups-tickets.json` (`15` Direct `SV` Blocks + `12321`) | **`baggage: "1"` Placeholder & `20` Inconsistent Baggage Strings**: All `15 / 15` MCT direct Saudia Umrah blocks store `"1"` in `baggage` instead of `"23+23+7"` or `"46+7"`; `id 12321` declares `"20+7"` on group vs `"20+5"` on legs; `20` unnormalized baggage strings appear across `220` rows. |
| **`MCT-BUG-06`** | **Medium** | `/contact`, `/about`, `/register`, `#modal-feedback`, `/admin/bank_details`, `/admin/agents/ledger/report/from` | **Pervasive Upheld Solutions / Travel Network Copy-Paste Leaks**: Faisalabad Regency Rd Google Map on `/contact`, `"Al-Marwa Trade Partner"` on `/about`, `"e.g Faisalabad"` on `/register`, `"you like over service."` in `#modal-feedback`, `/images/banks/mezan.png` bank icon typo, and `/admin/agents/ledger/report/from` (`"From"` vs `"Form"`). |
| **`MCT-BUG-07`** | **Medium** | `/register` (`35-public-register.html`) | **Orphan Vue `v-mask` Directive Without Vue Loaded**: Mobile input declares `v-mask="'03#########'"` on a Blade page that never loads `app.js` / Vue, leaving mobile input completely unmasked. |
| **`MCT-BUG-08`** | **Medium** | Authenticated Blade Layout & `/admin/agents/ledger/report/from` | **Duplicate `id="app"` Nesting & Duplicate `id="date_range"`**: Master layout wraps `<div class="db-info-wrap" id="app">` around a second nested `<div id="app">`; ledger form assigns `id="date_range"` identically to BOTH `from_date` and `to_date` `<input type="date">` elements. |
| **`MCT-BUG-09`** | **Medium** | `12-helpers.js` (`103,079 B`) | **Unminified Webpack 4 `eval()` Dev Build + Inline Base64 Source Map in Production**: Ships a `103 KB` unminified Sneat template helper with full embedded source map solely to invoke `Helpers.initPasswordToggle()` on pages with no password toggle. |
| **`MCT-BUG-10`** | **Medium** | `/admin/agents/ledger/report` (`17-ledger-report.html`) | **Unused Vulnerable SheetJS `xlsx@0.15.1` CDN Script**: Loads a 2019 `unpkg.com/xlsx@0.15.1/dist/xlsx.full.min.js` build without SRI on the printable ledger view despite rendering no Excel export button. |
| **`MCT-BUG-11`** | **Medium** | `15-groups-umrah-packages.json` (`175 / 175` Groups) | **eCRM Sync Defaults `meal: "No"` on `100%` of Full-Service Umrah Flights & `group.purchase_price > group.price`**: All `175` eCRM Umrah groups (including `76` Saudia and `21` PIA blocks) emit `meal: "No"`, and `165 / 175` emit `purchase_price > price` (an upstream reference rate, not airfare cost). |
| **`MCT-BUG-12`** | **Low** | `14-groups-tickets.json` (`gms_id=2` & `gms_id=3`) | **`1`-Seat Mirror Cap & `seats_policy = 0` Child Block**: All `74` `gms_id=2` (TN) and `10` `gms_id=3` (Al-Haider) rows hard-cap `no_of_pax = 1, available_no_of_pax = 1`, while all `116` `gms_id=1` (SkyPass) rows set `seats_policy = 0`, completely hiding the Child counter in `bookings-create.js`. |
| **`MCT-BUG-13`** | **Low** | `14-groups-tickets.json` vs `05-groups-tickets.html` | **`28` Un-Deduplicated GMS Duplicate Rows in JSON Endpoint**: `GET /admin/booking/groups?type=0` JSON returns `28` duplicate `(airline_id, sector, dept_date)` rows (`14` SkyPass + `14` TN) that are silently dropped by both the HTML view and `/api/available/groups`. |
| **`MCT-BUG-14`** | **Low** | Catalog & Master Airlines Data Hygiene | **Catalog Typos**: `PEW-DUBAI.` trailing period (`7` rows from TN), `"MULTAN 9MUX)"` on direct SV block `id 12905`, `"Fly Jinah"` misspelled airline, `"40. FLY JINNAH ISB-SHJ-JED"` inactive route-bucket leftover, and trailing spaces on `"WEDAM SIX "` & `"QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN "`. |
| **`MCT-BUG-15`** | **Low** | `bookings-create.js`, `new-booking.js`, Login/Contact/Admin HTML | **Code & Markup Typos**: Method `chackGroupPriceUpdate()`, CSS classes `.login-from` / `.contact-from`, untriggered `#modal-info` displaying `"Your message will display here"`, `new-booking.js` `console.log(t)`, and `commission_amount: 2000` additive outlier on `id 13374`. |
| **`MCT-BUG-16`** | **Low** | Public `/packages`, `/gallery` & Dashboard `/admin` | **Stale Public Marketing & Competing Dashboard `<style>` Blocks**: Public `/packages` is empty (`0` cards), `/gallery` advertises `UK GROUPS` (`0` live UK flights), and `/admin` (`03-hop1-page.html`) injects two competing inline `.home-dashboard` / `.choice-card` `<style>` blocks back-to-back overriding each other's color tokens. |
