# 07 — Frontend Architecture, Webpack/Vue 2 Dissection, Canvas Engines & Bug Forensics

> **Evidence Basis**: 100% offline static dissection of all **`6` captured first-party JS & CSS bundles** (`4,266,311 B` / `4.27 MB`: `bundles/app.js`, `265.js`, `app.min.js`, `custom_style.css`, `style.css`, `login.css`), all **`15` authenticated & unauthenticated Blade HTML captures**, all **`3` promo gallery binaries** (`promo-fit.jpeg`, `promo-umrah-discount.jpeg`, `promo-safeer-sakni.png`), and the complete **`55`-component Vue 2.7 registry** (`58` `Vue.component()` registrations) compiled inside `bundles/app.js`.

---

## 1. Captured Bundle Manifest (`6 / 6` Assets = `4.27 MB`) & Authorship Forensics

### 1.1 Dual Author Lineage & Theme DNA

- **Purchased Admin Theme**: **UBold** Bootstrap 4 Admin Template — proven verbatim inside `bundles/app.min.js` via `sessionStorage.getItem("_UBOLD_VISITED_")`, `LayoutThemeApp`, `LeftSidebar`, `Topbar`, `RightBar`, `Waves.init()`, and `feather.replace()`.
- **Custom Application Developers**:
  - Authenticated `/admin/*` layout: `<meta content="Upheld Solutions" name="author"/>` (`<meta content="Easy. Fast. Reliable." name="description"/>`), building a Laravel Mix / **Webpack 5** + **Vue 2.7** monolith (`bundles/app.js`).
  - Unauthenticated `/login` layout: `<meta content="Muhammad Arslan Khalid" name="author" />`, using a standalone `login.css` split-screen auth card (`copyright © 2026, ` truncated after comma!).

### 1.2 Complete First-Party Bundle Table (`captures/bundles/*`)

| # | Captured File | Origin URL | Bytes | `Last-Modified` (GMT) | `ETag` & CF Cache | Technical Role & Key Findings |
| :-: | :--- | :--- | ---: | :---: | :---: | :--- |
| **1** | **`app.js`** | `/js/app.js?id=8fe9e6b961cde136fd4ca72eda57888a` | **`3,153,655`** (`3.15 MB`) | `2026-12-09 11:31:57` | `W/"6b193c2d-301ef7"` (`HIT`) | Unsplit **Webpack 5 + Vue 2.7** monolith containing all **`55` unique Vue components** (`58` registrations — `3` duplicated!), `Axios 1.11.0`, `jQuery 3.7.1`, `Lodash 4.17.21`, `Moment 2.30.1`, `SweetAlert2 11.15.10`, `JSZip 3.6.5`, `ApexCharts`, `html2canvas`, `flatpickr`, `vue-select`, `v-mask`, `vue-toast-notification`, and two HTML5 `<canvas>` 2D Umrah poster engines. |
| **2** | **`265.js`** | `/js/265.js` | `6,958` | `2026-07-09 21:13:27` | `W/"6a500ef7-1b2e"` (`HIT`) | Sole async Webpack dynamic chunk (`i.e(265)`), exporting `laravel-vue-pagination` (`RenderlessLaravelVuePagination`) for the global `<pagination>` component. |
| **3** | **`app.min.js`** | `/assets/js/app.min.js` | `16,300` | `2026-07-09 21:13:27` | `W/"6a500ef7-3fac"` (`HIT`) | Unmodified **UBold** sidebar/topbar/rightbar/portlet jQuery controller (`_UBOLD_VISITED_`, `Waves.init()`, `feather.replace()`, trailing `//# sourceMappingURL=app.min.js.map`). |
| **4** | **`style.css`** | `/assets/css/css/style.css?var=1.2.0` | **`550,616`** (`550.6 KB`) | `2026-12-09 11:31:57` | `W/"6b193c2d-866d8"` (`HIT`) | Custom authenticated portal stylesheet (`Work Sans`, `#238AED` royal blue theme, comment `/*my sttyleing start from here*/`) — **bloated to `550 KB` by embedding all `7,541` `.isax-*` Iconsax glyph rules** even though pages also load `iconsax.gitlab.io/i/icons.css`! |
| **5** | **`login.css`** | `/assets/css/css/login.css` | **`538,111`** (`538.1 KB`) | `2026-07-09 21:13:27` | `W/"6a500ef7-835ff"` (`HIT`) | Unauth login stylesheet (`Montserrat`, `#06aed5` right split pane, comment `/*My styling satrt from here*/`) — **again embeds the exact same `7,541` `.isax-*` Iconsax rules (`~525 KB` duplicated!)**. |
| **6** | **`custom_style.css`** | `/assets/css/custom_style.css?var=1.1` | `671` | `2026-07-09 21:13:27` | `W/"6a500ef7-29f"` (`HIT`) | Minimal `40`-line override forcing `#sidebar-menu > ul { background-color: #238AED!important; }`, `.ellipsis` (`max-width: 100px`), `.req-data { color: red; }`, and mobile `#fin-year` hiding. |

*(Additional uncaptured static vendor files referenced in HTML: `/assets/css/bootstrap.min.css`, `/assets/css/app.min.css?var=1.1`, `/assets/css/icons.min.css`, `/select2/css/select2.min.css`, `/assets/js/vendor.min.js?var=1.1`, `/assets/libs/moment/min/moment.min.js`, `/assets/libs/jquery.scrollto/jquery.scrollTo.min.js`, `/assets/libs/sweetalert2/sweetalert2.min.js`, `/select2/js/select2.min.js` — note **Moment.js and SweetAlert2 are loaded BOTH inside `app.js` AND again as standalone `<script>` tags**!)*

---

## 2. Complete Registry of All `55` Unique Vue 2.7 Global Components (`bundles/app.js`)

Webpack entry bootstrap (`mod 1747`, `mod 8740`, and root entry tail) executes **`58` `Vue.component()` calls** yielding **`55` unique global components** — because **`hotels-crud` (`8289`), `visa-crud` (`25`), and `umrah-main` (`1446`) are copy-paste registered twice consecutively in `mod 1747` (`TN2-BUG-01`)**:

### 2.1 Active Agent-Facing Components (`13` Components)

| # | Tag Name | Mod ID | Bytes | Scoped CSS | Key Props | Axios / API Routes Invoked |
| :-: | :--- | :---: | ---: | :---: | :--- | :--- |
| **1** | `dashboard` | `3528` | `18,749` | No | `auth_name` | `GET /admin/getDashboardData` (`option`, `chartData`, `year`) |
| **2** | `new-booking` | `9885` | `5,766` | No | `auth_name`, `booking_route` | `GET /admin/get/airlines` (renders `7` category tiles) |
| **3** | `available-groups` | `3165` | `28,676` | Yes | `type`, `sector_cities`, `poster_enabled`, `poster_account`, filters | `GET /admin/booking/groups`, `GET /admin/carrier/options?available_umrah_packages=1` |
| **4** | `bookings-create` | `6677` | `34,320` | Yes | `route`, `sector_cities`, `group_id`, `package_id`, `user`, `can` | `GET /admin/booking/create/{g}[/{p}]`, `POST /check/available_seats`, `POST /admin/booking/store`, `GET /admin/get/users` |
| **5** | `show-umrah-packages` | `6389` | `33,819` | Yes | `flight` (`umrahPackage`) | Renders hotel cards (`100 PKR` rounding), links `/admin/booking/create/{g}/{p}`, `<canvas>` PNG export (`mod 2666`) |
| **6** | `show-umrah-package` | `4284` | `5,443` | No | `type` | Compact single-package card linking `/admin/booking/create/` |
| **7** | `view-umrah-package` | `8120` | `8,433` | Yes | `umrah_package` | Read-only package detail viewer |
| **8** | `agent-bookings-index` | `4229` | `9,152` | Yes | `route`, `group_id`, `category` | `POST {route}?page={p}` (`TICKET` / `UMRAH PACKAGE`), links `/admin/booking/show/`, `/admin/ticket/` |
| **9** | `agent-booking-show` | `9357` | `17,030` | No | `id`, `ticket_route`, `auth` | `POST /admin/booking/show/{id}`, `POST /admin/booking/update/{id}`, `POST /admin/booking/upload-media` |
| **10** | `banks-index` | `8747` | `2,729` | No | `can`, `create_route` | `GET /admin/bank_details?page={p}` |
| **11** | `payment-request-create` | `3516` | `11,140` | Yes | `onBehalf`, `agents` | `GET /admin/get/banks`, `POST /admin/payment/request/create` (multipart + Base64) |
| **12** | `payment-request-index` | `9649` | `34,146` | Yes | `route`, `user_id`, `canReview`, `canCreate`, `asset_path` | `POST {route}?page={p}`, `GET /admin/get/banks`, admin `status`/`bookings`/`booking`/`delete` |
| **13** | `contact-us` | `6331` | `18,138` | No | `is_super_admin`, `store_route`, `get_route` | `GET /admin/site_settings?type=contacts` + admin `store`/`update`/`delete` |

### 2.2 Legacy Agent Components Retained in Production (`2` Components)

| # | Tag Name | Mod ID | Bytes | Scoped CSS | Notes |
| :-: | :--- | :---: | ---: | :---: | :--- |
| **14** | `available-groups-legacy` | `1413` | `36,313` | Yes | Previous-generation group listing board (dead weight on modern `/admin/booking/groups` pages). |
| **15** | `bookings-create-legacy` | `4832` | `37,915` | No | Previous-generation booking checkout form (`74.2 KB` combined legacy dead code shipped to every agent). |

### 2.3 Admin, Operations & Internal Utility Components (`35` Unique Components; `38` Registrations)

| # | Tag Name | Mod ID | Bytes | Primary Admin/Ops Role & Endpoints |
| :-: | :--- | :---: | ---: | :--- |
| **16–18** | `users-create`, `users-edit`, `users-index` | `4935`, `5622`, `3013` | `46,901` | Agency & role CRUD (`api_access`, `umrah_api_access`, `skip_follow_up`, `catalyst_customer_id`), `/admin/roles/options`, `/admin/permissions/options`, `/admin/catalyst/getCustomers`, `/admin/user/{delete,update_account}/`. |
| **19–21** | `airlines-create`, `airlines-edit`, `airlines-index` | `539`, `534`, `234` | `27,119` | Airline route-bucket CRUD (`139` buckets) & logo uploads, `/admin/airline/delete/`. |
| **22–23** | `carriers-index`, `carriers-form` | `535`, `6748` | `11,435` | Master IATA carrier CRUD (`/admin/carriers/`). |
| **24–26** | `packages-create`, `packages-edit`, `packages-index` | `9837`, `6915`, `8774` | `20,223` | Legacy brochure packages CRUD (`/admin/package/{store,edit,update,delete}`). |
| **27–30** | `groups-create`, `groups-edit`, `groups-index`, `groups-tier` | `6600`, `5497`, `6312`, `2585` | `106,811` | Group allotment CRUD (`3`-slab `priceDetails`, `catalyst_supplier_id` via `/admin/catalyst/getSuppliers`, `/admin/default/rates`, `/admin/lookups/hotels`, `/admin/group/{store,edit,update,delete}`). `groups-tier` contains hardcoded `allowedEmail` bypass. |
| **31–32** | `gallery-create`, `gallery-index` | `171`, `8020` | `17,041` | Promo flyer upload (`/admin/upload/image`), caption, `popup_featured` toggle & slide ordering (`/admin/gallery/popup/order`). |
| **33–35** | `bookings-followup`, `bookings-index`, `bookings-show` | `542`, `6485`, `1260` | `70,119` | Admin booking desk (`Countdown` `mod 8994`, status transitions `0/10/1/2/3`, discount overrides via hardcoded `allowedEmail`, `downloadPassports()` JSZip batch export, `/admin/get_filter_options`). |
| **36–37** | `booking-payments-modal`, `booking-payments-index` | `6428`, `7585` | `18,095` | Booking payment ledger CRUD (`PUT/DELETE /admin/booking/payment/{update,delete}/`). |
| **38–39** | `payment-request-edit`, `payment-request-report` | `4483`, `2880` | `34,444` | Payment slip edit & multi-status financial reporting. |
| **40** | `auto-cancel-policy` | `350` | `4,474` | Hold auto-cancellation slab editor (`0–48h -> 45m`, `49–120h -> 180m`, `121+h -> 360m`). |
| **41** | **`umrah-poster-page`** | `9135` | **`62,559`** | **Largest component in `app.js`**: Multi-package `<canvas>` marketing poster builder (`/admin/umrah/posters`, `Full-width rows` & 2-col grid layouts, custom company/contact branding). |
| **42** | **`create-umrah-package`** | `4150` | `42,722` | Admin Umrah package builder & `calculateTotals()` engine (`/admin/group/{id}/accommodation-schedule`, `/admin/default/rates`, `/admin/lookups/{hotels,getVisaDetails}`, `/admin/{store,update,toggle,delete}/umrah_package`, `/admin/get/umrah_groups`). |
| **43–45** | `hotels-crud` *(×2)*, `visa-crud` *(×2)*, `umrah-main` *(×2)* | `8289`, `25`, `1446` | `36,726` | Umrah master-data CRUD (`/admin/hotels`, `/admin/visas`); **all 3 registered twice in `mod 1747`**. |
| **46–48** | `options-index`, `feedbacks-index`, `management-index` | `7720`, `3859`, `3211` | `24,282` | Site settings (`/admin/site_settings`, `/admin/user`), star-rating feedback review (`/admin/feedbacks`), and tabbed management shell. |
| **49–50** | `activity-timeline`, `select-dropdown` | `6543`, `9863` | `18,421` | Audit log viewer (`/admin/activity-logs/options`) and reusable searchable select wrapper. |

### 2.4 Third-Party Registered UI Primitives (`5` Components)

| # | Tag Name | Source Library & Registration Mode |
| :-: | :--- | :--- |
| **51–55** | `v-select`, `vue-loading`, `vue-typeahead`, `apexchart`, `pagination` | Synchronous (`vue-select`, `vue-loading-overlay`, `vue-typeahead`, `vue-apexcharts`) + async dynamic import `i.e(265)` (`laravel-vue-pagination` in `bundles/265.js`). |

---

## 3. Decompiled Client-Side Formulas, Canvas Flyer Engine & Inline Blade Logic

### 3.1 Core Business Logic Extracted from `bundles/app.js`

1. **Umrah Package Pricing (`create-umrah-package`, `mod 4150`)**:
   - Sums night-by-night hotel date-range tariffs across `makkah_stays` and `madina_stays` (`calculateHotelCost(stays, pricing, tier + "_rate")`), adds `visa.rate` (`550 SAR`) and optional `ziarat.rate`, converts by `rate_of_exchange` (`76`), and adds `commission` (`30,000`) + `profit` (`0` or `2,000`) + `localTicketRate`, rounded via `Math.round()`. Infant = `infant_ticket_fare + infant_package_fare`.
2. **Catalog `100 PKR` Rounding vs Exact Checkout (`show-umrah-packages` `mod 6389` vs `bookings-create` `mod 6677`)**:
   - Catalog display applies `100 * Math.round(Number(t) / 100)` (`428 / 443` packages visibly rounded, e.g., `284,632 → 284,600`), while checkout links carry exact `active_price=284632` and `bookings-create` formats `Number(t).toLocaleString("en-PK")` without rounding.
3. **Hold Auto-Cancel Slabs (`auto-cancel-policy`, `mod 350`) & `Countdown` (`mod 8994`)**:
   - Hardcoded initial policy array: `[{0,48,45}, {49,120,180}, {121,0,360}, {1,0,0}]`; `Countdown` computes `days/hours/minutes/seconds` from `booking.auto_cancel_after`.
4. **Pure HTML5 `<canvas>` 2D Flyer Generator (`mod 2666` & `umrah-poster-page` `mod 9135`)**:
   - Generates `1080px`-wide downloadable PNG posters (`umrah-package-{id}.png`) natively via 2D Canvas API (`createElement("canvas")`, `toBlob("image/png", 1)`) painting airline logo, sector, departure/return cards, flight itinerary + baggage pills, Makkah/Madinah hotel rows, transport/Ziarat badges, and 4-column per-person PKR room cards — zero server PDF overhead!
5. **Global Vue Mixin & Filters (Entry Tail)**:
   - Shared `flatpickrConfig` (`altFormat: "d-m-Y"`, `dateFormat: "Y-m-d"`), `downloadAsZip(urls, filename)` (fetches passport files and zips client-side via `JSZip 3.6.5` + `FileSaver.saveAs`), `getDays(start, end)` (inclusive `+1`), `cancelDateTime()`, and `moment` / `moment_custom` / `human_data_time` / `moment_time` filters.
6. **13-City IATA Lookup Table (`:sector_cities` + `mod 2854`)**:
   - Hardcoded Blade prop maps `13` cities (`DMM`, `DXB`, `LYP`, `ISB`, `JED`, `LHE`, `MED`, `MUX`, `MCT`, `PEW`, `RUH`, `SHJ`, `SKT`) for `FlightSegment` (`mod 6244`).

### 3.2 Bundled Libraries & External Host Inventory

- **Verified Libraries Inside `bundles/app.js`**: **Webpack 5**, **Vue `2.7.x`** (Composition API backport), **Axios `1.11.0`**, **jQuery `3.7.1`**, **Lodash `4.17.21`**, **Moment.js `2.30.1`**, **SweetAlert2 `11.15.10`**, **JSZip `3.6.5`** + **FileSaver**, **ApexCharts**, **html2canvas**, **Flatpickr**, **vue-select**, **vue-loading-overlay**, **vue-typeahead**, **v-mask**, **vue-toast-notification**, and async `laravel-vue-pagination` (`265.js`).
- **All `6` Observed External / Page Hosts (HTML Captures)**: `travelnetwork.pk` (self), `travelsnetwork.pk` (sidebar `System Ticketing [NEW]`), `iconsax.gitlab.io` (GitLab Pages Iconsax CSS — redundant!), `use.fontawesome.com` (`v5.15.4`), `cdn.jsdelivr.net` (`sweetalert2@11` on `/login`), and `static.cloudflareinsights.com` (Cloudflare Web Analytics beacon `"spa":2`).

### 3.3 Inline Blade Scripts & Promo Flyer Visual Forensics

- **`#galleryPopup` Responsive Carousel (`/admin/new/booking`)**: Runs a custom 3-pass caption-height reflow loop (`fitImage`) resizing the modal dynamically to `window.visualViewport`; HTML specifies `data-interval="5000"`, but inline JS overrides it on `shown.bs.modal` to **`interval: 3000` (3s)**.
- **Promo Flyer Visual Audit (`captures/portal/promo-*.{jpeg,png}`)**:
  - `promo-fit.jpeg` (`410.7 KB`, `2026-11-26`): Misprints **`https://travelnetwork.pk/agent/login`** (**missing the `s`** in `travelsnetwork.pk` — broken URL!).
  - `promo-umrah-discount.jpeg` (`451.2 KB`, `2026-11-26`): Clean artwork confirming `DISCOUNT PKR 30,000`.
  - `promo-safeer-sakni.png` (`2.03 MB` uncompressed PNG, `2026-12-11`): Advertises `28 SAR` Sharing / `140 SAR` Room (`19-Dec`–`27-Dec`); hotel exterior facade photo exhibits AI-generated gibberish signage (`REK100BL...`).
- **Dead `#modalInfo` Code & 1-Second Clock**: Every authenticated page renders `#modalInfo` plus `getCookie`/`setCookie`/`has24HoursPassed` helpers, yet `//displayPopup();` is **commented out**. Meanwhile `#clock` comments `// Update the clock every minute` while running `setInterval(updateTime, 1000)` every second without displaying seconds.

---

## 4. Verified Frontend & Upstream Data Bug Registry (`TN2-BUG-01` – `TN2-BUG-16`)

| Bug ID | Severity | Surface | Forensic Root Cause & Operational / Sync Impact |
| :--- | :---: | :--- | :--- |
| **`TN2-BUG-01`** | **Medium** | `bundles/app.js` (`mod 1747`) | **3 Copy-Paste Duplicate Global Vue Registrations**: `hotels-crud`, `visa-crud`, and `umrah-main` are registered twice back-to-back (`58` `Vue.component()` calls for `55` unique components). |
| **`TN2-BUG-02`** | **Critical** | `GET /admin/booking/groups?type=UMRAH_PACKAGE` (`groupId 10919`) | **`10×` Child Without Bed Rate Typo (`PKR 2,050,000`)**: `8` Umrah packages (`pkgId 1688`–`1693`, `1716`, `1996`) carry `child_without_bed_rate = "2050000.00"` (vs normal `200k–230k`). Sync ingestion **MUST** quarantine `> 500,000`. |
| **`TN2-BUG-03`** | **Medium** | `show-umrah-packages` (`6389`) vs `bookings-create` (`6677`) | **Catalog-to-Checkout Rounding Drift (`±50 PKR`)**: Catalog UI rounds `428/443` (`96.6%`) Umrah prices to nearest `100 PKR` (`284,600`), while checkout displays exact API integers (`284,632`). |
| **`TN2-BUG-04`** | **Medium** | `contact-us` (`mod 6331`) | **Completely Non-Functional `Send Message` Tab & Dead WhatsApp Button**: `<form>` has zero `@submit` handler and zero `action`; `fileHandler` only executes `console.log(t)`; `Live Whats App Chat` links to `href="#"`; duplicate `id="name"`; working hours misprint **`01:00 AM - 7:00 PM`** + typo `"what’s or phone numbers"`. |
| **`TN2-BUG-05`** | **Medium** | `payment-request-create` (`mod 3516`) | **`bank.name` vs `bank_name` Property Mismatch & Typo**: `setBankID()` assigns `this.bank_name = this.bank.name`, but `/admin/get/banks` returns `bank_name` (not `name`), sending `undefined` unless patched server-side; size error misspells **`"less then 2 MP."`** (megapixels vs MB). |
| **`TN2-BUG-06`** | **Medium** | All Authenticated Blade Pages | **Duplicate `id="app"` Nesting & Repeated Form/Input IDs**: Master layout wraps `<div class="container-fluid pt-3" id="app">` around a second nested `<div id="app">` on `11` captured pages; `/admin/settings` also duplicates `id="userInfoTab"` and `id="profileSettings"` (both User & Password forms); `/admin/catalyst/ledger/report/from` duplicates `id="date_range"` with copy-pasted `aria-label="Date of Expiry"`. |
| **`TN2-BUG-07`** | **Medium** | `GET /admin/booking/groups?type={OMAN,UK}&sectors=true` | **`52.8 KB` Empty-Bucket Payload Waste**: When `0` flights match `OMAN` or `UK`, the API still serializes all `134` airline route-bucket shells with `"groups": []` (`52,807 B` each). |
| **`TN2-BUG-08`** | **Medium** | `style.css` (`550 KB`) + `login.css` (`538 KB`) + HTML `<head>` | **`3×` Triplicated Iconsax CSS (`~1.05 MB` Waste) & Duplicate JS Libraries**: Both `style.css` and `login.css` inline `7,541` `.isax-*` rules while HTML also loads `iconsax.gitlab.io/i/icons.css`; Moment.js and SweetAlert2 are loaded both inside `app.js` and via standalone `<script>` tags; `74.2 KB` of `*-legacy` Vue components remain bundled. |
| **`TN2-BUG-09`** | **Medium** | `GET /admin/booking/groups?type=0` vs `type=UMRAH_PACKAGE` | **`52/52` Shared-Group `ticket_price` Divergence & `3` Stale Over-Priced Rows**: All `52` shared departure groups embed a different `ticket_price` inside Umrah packages than their live ticket price (`49` lower by `2k–6k`; `3` stale `+2k` higher on `10975`, `12650`, `10979`). |
| **`TN2-BUG-10`** | **Low** | `portal/promo-fit.jpeg` (`FIT PROMO`) | **Broken Portal URL on Promotional Flyer**: Prints `https://travelnetwork.pk/agent/login` (**omits `s`** from `travelsnetwork.pk/Agent/login` — `/agent/login` returns 404 on `travelnetwork.pk`). |
| **`TN2-BUG-11`** | **Low** | `GET /admin/booking/groups` (Catalog Data Hygiene) | **Systematic Catalog Typos**: `100%` of hotel names end in **`"OR SIMILER"`**; `6` UAE groups (`12485`–`12490`) have trailing-period **`"PESHAWAR-DUBAI."`**; `groupId 12133` has lowercase **`type: "ksa"`**; bank row #8 misspells **`"REENCY ROAD"`**; bank #3 icon path misspells **`"mezan.png"`**. |
| **`TN2-BUG-12`** | **Low** | Master Layout CSS (All `/admin/*` Pages) | **Global `.form-control { text-transform: uppercase !important; }` & Invalid CSS Property**: Forces visual uppercase on password and email inputs across `/admin/settings` and booking forms; `button > i.iconsax` declares invalid CSS property `min-font-size: 14px;`. |
| **`TN2-BUG-13`** | **Low** | `/admin/catalyst/ledger/report/from` & `/admin/settings` | **Route, Title & Label Typos**: Ledger URL, `<title>`, and `<h4>` misspell `"Form"` as **`"From"`** (`Catalyst Ledger From`); `/admin/settings` prints **`"Chose Logo"`**; Feedback modal placeholder writes **`"you like over service"`**. |
| **`TN2-BUG-14`** | **Low** | `bookings-create` (`6677`), `auto-cancel-policy` (`350`), `new-booking` (`9885`) | **Method/DOM Typos & Production Console Noise**: Method misspelled **`chackGroupPriceUpdate()`**; `auto-cancel-policy` inputs reuse copy-pasted `id="accountNumber"`; `new-booking` logs `console.log(t)` on every airline change. |
| **`TN2-BUG-15`** | **Low** | `/login` (`login-get.html`) | **Truncated Copyright, Gibberish Submit Name & Orphan Confirm Listener**: Footer outputs `"Copyright © 2026, "` with empty brand name; submit button has `name="logintyww"`; inline JS binds `#togglePasswordConfirm` on a page with no confirm field. |
| **`TN2-BUG-16`** | **Low** | Master Layout Inline JS (`/admin/new/booking` & all `/admin/*`) | **Carousel Interval Override, Dead Notice Modal & 1-Second Minute Clock**: `#galleryPopupSlider` declares `data-interval="5000"` in HTML but overrides to `3000ms` in JS; `#modalInfo` trigger `//displayPopup();` is dead code; `#clock` fires every `1000ms` despite comment `"every minute"` and minute-only output. |
