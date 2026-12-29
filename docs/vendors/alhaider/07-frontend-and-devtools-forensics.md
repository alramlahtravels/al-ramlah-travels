# 07 — Frontend Architecture, Webpack/Vue 2 Dissection, Upheld Solutions DNA & Bug Forensics

> **Evidence Basis**: 100% offline static dissection of **`09-app.js`** (`2,010,522 B` / `2.01 MB`, Webpack 5 + Vue `2.7.16` monolith), `09-vue-components-source.txt` (`326,991 B`), `09-key-components-readable.txt` (`79,406 B`), `09-app-js-forensics.json`, `09-app-js-endpoints-context.json`, all **`16` captured public & authenticated Blade HTML pages**, and `27-postman-api-docs.json` (`2026-12-28 UTC`).

---

## 1. Upheld Solutions Shared Codebase DNA & Dual-Theme Lineage

Forensic comparison between **`alhaidertravel.pk`** and **[`travelnetwork.pk`](../travelnetwork/07-frontend-and-devtools-forensics.md)** proves both portals were built by **Upheld Solutions** (`https://upheldsolutions.com` / sample developer `Arslan Khalid`, `upheldtravels@gmail.com` in Postman docs) from the **exact same Laravel + Webpack 5 + Vue 2.7 boilerplate repository** — with `alhaidertravel.pk` representing the **earlier/leaner Sneat Bootstrap 5 generation** (Tickets-only, `32` Vue components) and `travelnetwork.pk` representing a later UBold + Umrah Packages + Catalyst ERP fork (`55` components):

| Shared Codebase Fingerprint | `alhaidertravel.pk` *(This Encyclopedia)* | `travelnetwork.pk` *(Sister Upheld Solutions Build)* |
| :--- | :--- | :--- |
| **Webpack Entry Module IDs** | `mod 1747` (Admin comps), `mod 8740` (Agent booking comps), `mod 8290` (Axios + CSRF + 401/419), **async chunk `265`** (`js/265.js?id=b6855ad28fcc46f3`, `laravel-vue-pagination`) | **Identical module IDs**: `mod 1747`, `mod 8740`, `mod 8290`, and **async chunk `265`** (`js/265.js`)! |
| **Verbatim Code & Copy Typos** | Feedback placeholder: **`"you like over service."`** · Image size check: **`"less then 2 MP."`** · Ledger URL: **`/agents/ledger/report/from`** (duplicate `id="date_range"`) · Meezan logo: **`mezan.png`** · `auto-cancel-policy` slabs `45m/180m/360m` + duplicate **`id="accountNumber"`** · `payment-create` `setBankID()` **`this.bank.name`** bug | **100% IDENTICAL** across every single typo and bug (`over service`, `less then 2 MP.`, `/ledger/report/from`, duplicate `id="date_range"`, `mezan.png`, `45m/180m/360m` + `id="accountNumber"`, `this.bank.name`)! |
| **Admin Theme Wrapper** | **ThemeSelection Sneat** Bootstrap 5 Free (`data-template="vertical-menu-template-free"`, `Public Sans` + `Boxicons`, leftover `github-button` navbar class) | **UBold** Bootstrap 4 Admin Template (`_UBOLD_VISITED_`, `Work Sans` + `Iconsax`) |
| **Public B2C Theme** | Bootstrap 4 travel brochure template (`assets/style.css?var=3q13asd12366`, `Open Sans` + `Raleway`, `slick.js`, `lightbox`, `masonry`, `jquery.slicknav.js`) | None (`/login` split-screen only) |
| **Bundle Footprint & Scope** | **`2.01 MB`** (`32` Vue components, `0` duplicates, `0` Umrah packages, `0` Canvas posters, `0` `allowedEmail` bypasses) | `3.15 MB` (`55` unique / `58` registered components, Umrah packages, Catalyst ERP, Canvas posters, hardcoded `allowedEmail` bypass) |

---

## 2. Asset, Bundle & Bundled Library Inventory

### 2.1 First-Party & Vendor Assets Referenced Across Captured Shells

| Surface | Key First-Party & Vendor Assets | Notes & Forensic Observations |
| :--- | :--- | :--- |
| **Authenticated `/admin/*` Vue Monolith** | **`/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c`** (**`2,010,522 B`**, `cf-cache-status: HIT`) + async chunk `/js/265.js?id=b6855ad28fcc46f3` (`laravel-vue-pagination`) | Single unsplit Webpack 5 bundle shipping all `28` first-party Vue SFCs (`4` agent + `24` admin/ops) + `4` third-party UI primitives to every authenticated agent. |
| **Sneat Bootstrap 5 Shell (`/admin/*`, `/login`, `/register`)** | `/admin_assets/vendor/css/{core,theme-default}.css`, `/admin_assets/css/demo.css`, `/admin_assets/vendor/fonts/boxicons.css`, `perfect-scrollbar.{css,js}`, `apex-charts.{css,js}`, `/admin_assets/vendor/js/{helpers,bootstrap,menu}.js`, `/admin_assets/js/{config,main,ui-toasts}.js` | `/login` & `/register` unnecessarily load `apexcharts.js` + `dashboards-analytics.js` alongside `/admin_assets/vendor/css/pages/page-auth.css`. |
| **Public B2C Site (`/`, `/about`, `/packages`, `/gallery`, `/contact`)** | `/assets/style.css?var=3q13asd12366`, `/assets/vendors/{bootstrap,fontawesome,jquery-ui,modal-video,lightbox,slick,masonry,countdown-date-loop-counter}/*`, `/assets/js/{jquery,jquery.counterup,jquery.slicknav,custom.min}.js` | Uses relative `<img src="images/logo/logo.png">` in header; loads `waypoints/2.0.3` from `cdnjs.cloudflare.com`. |
| **External Third-Party CDNs** | `fonts.googleapis.com` (`Public Sans`, `Open Sans`, `Raleway`), `cdnjs.cloudflare.com` (`bootstrap-select@1.14.0-beta3`, `waypoints@2.0.3`), `unpkg.com` (**`bootstrap-table@1.22.1`** on `/admin/booking/create/*`, unused **`xlsx@0.15.1`** on `/admin/party/ledger/report`), `maps.google.com` (iframe on `/contact`), `static.cloudflareinsights.com` (CF Web Analytics beacon with SRI) | **Zero SRI** on `cdnjs` and `unpkg` scripts; `xlsx@0.15.1` on the A4 ledger print view is completely unused and carries known high-severity Prototype Pollution/ReDoS CVEs. |

### 2.2 Exact Bundled JS Library Versions Inside `09-app.js` (Static String Forensics)

| Bundled Library | Extracted Version / Proof | Forensic Notes |
| :--- | :---: | :--- |
| **Vue.js** | **`2.7.16`** (`version="2.7.16"`) | Final Vue 2 LTS release (EOL Dec 2023). |
| **jQuery** | **`3.7.1`** (`var v="3.7.1"`) | Bound globally (`window.$ = window.jQuery = n(4692)` in `mod 8290`). |
| **Lodash** | **`4.17.21`** (`VERSION="4.17.21"`) | Bound globally (`window._ = n(2543)`), used for `_.groupBy(_.sortBy(...))`. |
| **Moment.js** | **`2.30.1`** (`version="2.30.1"`) | Bound as `Vue.prototype.$moment` + global `moment` filter (ships **all Moment locales** inside `09-app.js`, bloating bundle size!). |
| **SweetAlert2** | **`9.17.2`** (`version="9.17.2"`) | **CRITICAL SUPPLY-CHAIN FINDING (`SEC-05`)**: Contains the **SweetAlert2 protestware payload** at byte offset `1,853,684` (`if (/^ru\b/.test(navigator.language) && location.host.match(/\.(ru|su|xn--p1ai)$/))` → locks `document.body.style.pointerEvents="none"` after 3 days via `localStorage["swal-initiation"]` and auto-plays `https://flag-gimn.ru/wp-content/uploads/2021/09/Ukraina.mp3`!). |
| **JSZip** | **`3.6.5`** (`version:"3.6.5"`) | Bundled inside `09-app.js` (carried over from Upheld Solutions template). |
| **core-js** | **`3.26.1`** (`version:"3.26.1"`) | Polyfill runtime. |
| **Axios + UI Plugins** | `axios` (`mod 6425`), `vue-multiselect`, `vue-loading-overlay`, `vue-typeahead-bootstrap`, `vue-toast-notification` (`top-right`, `3000ms`), `vue-the-mask`, `vue2-timepicker`, `laravel-vue-pagination` (`chunk 265`) | Global `mod 8290` registers Axios CSRF header & `401`/`419` redirect to `/login`. |

---

## 3. Complete Registry of All `32` Registered Vue 2.7.16 Components (`09-app.js`)

Webpack entry modules `5370`, `1747`, and `8740` execute **`32` `Vue.component()` registrations** (`0` duplicates):

### 3.1 Active Agent-Facing SFCs (`4` Components)

| # | Tag Name | Mod ID | Chars | Key Props | Axios / API Routes Invoked |
| :-: | :--- | :---: | ---: | :--- | :--- |
| **1** | **`available-groups`** | `3519` | `5,990` | `type`, `dept_date`, `sector_name`, `airline_id` | `GET /admin/booking/groups?...&sectors=true`, links `/admin/booking/create/{id}` |
| **2** | **`bookings-create`** | `3022` | `24,968` | `route`, `group_id`, `group`, `agencies`, `auth` | `POST /check/available_seats`, `POST {route}` (`/admin/booking/store`), `window.open("/admin/ticket/{id}")` |
| **3** | **`agent-bookings-index`** | `1671` | `6,871` | `route`, `group_id` | `POST {route}?page={p}` (`/admin/bookings`), links `/admin/booking/show/{id}`, `/admin/ticket/{id}[?print_with_fares=yes]` |
| **4** | **`agent-booking-show`** | `831` | `14,957` | `id`, `ticket_route` | `POST /admin/booking/show/{id}`, `POST /admin/booking/update/{id}`, `PATCH /admin/booking/cancel/{id}` |

### 3.2 Admin / Back-Office Ops SFCs (`24` Components — Registered in `mod 1747`)

| # | Tag Name | Mod ID | Chars | Primary Back-Office Role & Routes |
| :-: | :--- | :---: | ---: | :--- |
| **5–7** | `users-create`, `users-edit`, `users-index` | `3298`, `8008`, `9550` | `33,416` | Agency/RBAC CRUD, **`api_access` toggle**, merged-ledger `account_title` + `account_number` (`##-##-###`), API `tokens_count` & `Active`/`Expired`/`Revoked` token inspection (`/admin/roles/options`, `/admin/user/{edit,delete,restore,update_account}/`). |
| **8–10** | `airlines-create`, `airlines-edit`, `airlines-index` | `4015`, `2346`, `1767` | `27,030` | Master airline CRUD & per-airline passenger field flags (`require_passport_number`, `doi`, `doe`, `dob`, `nationality`, `passenger_name_sequence`; `/admin/airline/{edit,delete}/`). |
| **11–13** | `packages-create`, `packages-edit`, `packages-index` | `6714`, `1281`, `1262` | `18,609` | Empty B2C brochure card CRUD (`/admin/package/{store,edit,update,delete}` — `0` live rows on `/packages`). |
| **14–16** | `groups-create`, `groups-edit`, `groups-index` | `1601`, `7817`, `5644` | `50,142` | Group seat-block CRUD (`types: ["UAE","KSA ONEWAY","UMRAH","MUSCAT"]`, `purchase_price`, `price`, `price_on_call`, `pnr`, multi-leg flight builder with `vue2-timepicker`; `/admin/group/{store,edit,update,delete}`). |
| **17–18** | `gallery-create`, `gallery-index` | `9199`, `503` | `7,468` | Empty public photo gallery CRUD (`/admin/upload/image`, `/admin/gallery/delete/` — `0` live photos on `/gallery`). |
| **19–21** | `bookings-followup`, `bookings-index`, `bookings-show` | `8371`, `9698`, `7525` | `48,031` | Admin booking desk (`bookings-show` `31.7 KB` is the **largest component in `09-app.js`**): status transitions (`0`/`10`/`1`/`2`/`3`), **`authorities.can_discount_in_bookings`** discount editor, `Countdown` (`mod 199`), follower assignment, notify action (`/admin/get_filter_options`, `/admin/booking/{show,update}/`). |
| **22** | **`auto-cancel-policy`** | `8250` | `3,810` | Global hold auto-cancel slab editor (`0–48h → 45m`, `49–120h → 180m`, `121+h → 360m`, plus 4th slot `{1, 0, 0}`). |
| **23–24** | `booking-payments-modal`, `booking-payments-index` | `9155`, `6914` | `16,218` | Booking payment allocation CRUD (`PUT/DELETE /admin/booking/payment/{update,delete}/`). |
| **25–28** | `payment-create`, `payment-index`, `payment-edit`, `payment-report` | `3456`, `7914`, `6323`, `1017` | `49,367` | Bank transfer slip upload & review workflow (`/admin/get/banks`, `/admin/payment/request/{create,edit,update,status}`, `/admin/payment/delete/` — not exposed to `Agent` role `4`). |

### 3.3 Third-Party Registered UI Primitives (`4` Components — Registered in `mod 5370`)

| # | Tag Name | Source Library & Registration Mode |
| :-: | :--- | :--- |
| **29–32** | `multiSelect`, `loading`, `vue-typeahead`, `pagination` | `vue-multiselect`, `vue-loading-overlay`, `vue-typeahead-bootstrap` (synchronous) + `laravel-vue-pagination` (async `n.e(265)` → `/js/265.js?id=b6855ad28fcc46f3`). |

---

## 4. Decompiled Client-Side Business Logic (`09-app.js` & Inline Blade JS)

1. **Dynamic Seat Math & Per-Airline Form Gating (`bookings-create`, `mod 3022`)**:
   - Seat count check: `r = parseInt(adults || 0) + parseInt(child || 0)` vs `POST /check/available_seats` → `seats` (**infants excluded = `0` seats**).
   - Field visibility: `showField(t)` hides `doi` and `nationality` unless the airline's `require_*` boolean is `true`; `passport_no`, `dob`, and `doe` always render with red `*` asterisks when required. Nationality defaults to `"Pakistani"` using embedded country catalog `mod 7604` (`3,123` chars).
2. **Hold-Only Passenger Edit Cutoff (`agent-booking-show`, `mod 831`)**:
   - `editable(status)` returns `this.$moment(this.booking.group.dept_date).format("YYYYMMDD").valueOf() >= this.$moment().format("YYYYMMDD").valueOf() && 0 == status` — locking edits once `status !== 0` (confirmed/canceled/refunded) or past `dept_date`.
3. **24-Hour Trade Partners Modal Cookie Gate (Master Blade Layout)**:
   - On `DOMContentLoaded`, checks `['/admin'].includes(window.location.pathname) && (!getCookie("popupClosed") || has24HoursPassed())` and shows `#modalInfo` (`backdrop: 'static', keyboard: false`). Clicking `OK` persists `popupClosed=true` and `lastHiddenTime` for 24 hours.
4. **Global Axios Error Interceptor (`mod 8290`)**:
   - Intercepts HTTP `401` and `419` → immediate `window.location.href = "/login"`; intercepts `400`, `403`, `422` → toasts validation errors.

---

## 5. Verified Frontend, API-Doc & Upstream Data Bug Registry (`ALH-BUG-01` – `ALH-BUG-16`)

| Bug ID | Severity | Affected Surface | Forensic Root Cause & Operational / Sync Impact |
| :--- | :---: | :--- | :--- |
| **`ALH-BUG-01`** | **CRITICAL** | `GET /admin/booking/groups?type=0&...&sectors=true` | **`96.5%` BOLA Payload Bloat (`673.5 KB` / `697.9 KB`)**: Unfiltered eager-loading of `bookings[]` bloats a `~24 KB` inventory list by **`29×`** while leaking `166` third-party bookings & `196` passenger PII records (`SEC-01`). |
| **`ALH-BUG-02`** | **HIGH** | `group 3826` (`F3-658` `PEW-RUH` `2026-12-30`) | **Parent vs Leg `dept_time` Schedule Desync**: `group.dept_time = "11:45:00"` was never updated after flight leg `details[0].dept_time` changed to `"16:00:00"` (`arv_time: "19:00:00"`). Sync parsers MUST ignore `group.dept_time` and read `details[].dept_time`. |
| **`ALH-BUG-03`** | **HIGH** | `bookings-create` (`mod 3022`) `confirmPassengers()` | **`self.$toast` Crash on 422 Error**: Error callback calls `self.$toast.error(...)` instead of `t.$toast.error(...)` (`self` resolves to `window`, throwing `TypeError: Cannot read properties of undefined` whenever `/check/available_seats` fails validation!). |
| **`ALH-BUG-04`** | **MEDIUM** | `available-groups` (`mod 3519`) Search Button | **`MouseEvent` Passed Into `filterGroups(e)`**: Binding `on: { click: t.filterGroups }` passes the DOM `MouseEvent` as argument `e`, serializing `sectors=[object MouseEvent]` in the query string on every manual search click! |
| **`ALH-BUG-05`** | **MEDIUM** | `/contact` (`25-public-contact.html`) | **Missing Laravel `@csrf` `_token` on Public Contact Form**: `<form class="contact-from" method="POST" action=".../contact">` omits `_token`, causing every submission to fail with HTTP `419 Page Expired`. |
| **`ALH-BUG-06`** | **MEDIUM** | `#modal-feedback` (All `/admin/*` Pages) | **Broken Bootstrap 4 Close Button in Bootstrap 5 Shell**: Modal footer Close button uses `data-dismiss="modal"` instead of Bootstrap 5 `data-bs-dismiss="modal"`, rendering the Close button completely non-functional. |
| **`ALH-BUG-07`** | **MEDIUM** | `09-app.js` (`sweetalert2@9.17.2`) | **Bundled Protestware & Unpruned Moment Locales**: Ships `sweetalert2@9.17.2` protestware (`flag-gimn.ru/.../Ukraina.mp3`, `SEC-05`) and every Moment.js locale (`tzm`, `en-ca`, etc.), inflating `09-app.js` to `2.01 MB`. |
| **`ALH-BUG-08`** | **MEDIUM** | `/admin/party/ledger/report` (`22-ledger-report.html`) | **Duplicate `window.print()` Calls, Unused Vulnerable `xlsx@0.15.1` & Invalid CSS**: Fires `window.print()` via BOTH `addEventListener('DOMContentLoaded')` (`console.log('here')`) AND `onDOMContentLoaded = ...` (`console.log('ok')`), loads unused `unpkg.com/xlsx@0.15.1`, and outputs broken CSS `margin: 2.1cm 0.6cm 1cm 0.6cm; !important;`. |
| **`ALH-BUG-09`** | **MEDIUM** | `payment-create` (`mod 3456`) `setBankID()` | **`this.bank.name` vs `bank_name` Property Mismatch**: Identical to `travelnetwork.pk` (`TN2-BUG-05`), `setBankID()` assigns `this.bank_name = this.bank.name` while `/admin/get/banks` uses `bank_name`. |
| **`ALH-BUG-10`** | **LOW** | `/register` (`16-register.html`) & `/login` (`01-login-initial.html`) | **Inert `v-mask` Without Vue, Trailing-Space Email & Unused ApexCharts**: `/register` puts `v-mask="'03#########'"` on `#mobile_no` without loading Vue/`app.js`; `/login` pre-fills `value="  "` (two spaces) in `#email` and writes `"Not have an account?"`; both pages load unused `apexcharts.js` + `dashboards-analytics.js`. |
| **`ALH-BUG-11`** | **LOW** | All `/admin/*` Pages & `/admin/agents/ledger/report/from` | **Duplicate DOM IDs & Dead Dashboard JS**: Every `/admin/*` page duplicates `id="logout-form"` (sidebar + topbar); ledger page duplicates `id="date_range"` on both date inputs and misspells route `/from` instead of `/form`; `/admin` inline `updateUrl()` targets nonexistent `#airline_id` & `#new_booking`. |
| **`ALH-BUG-12`** | **LOW** | `27-postman-api-docs.json` (Official API Docs) | **Postman Docs Schema Bugs & Typos**: `Cancel Booking` & `Confirm Booking` misspell `"sucess": true` and `"Booking have been..."`; `Confirm Booking` example erroneously outputs `"status": 3` (Canceled!) alongside `"sold_at"`; `Login` docs append a conflicting boilerplate `username`/`password` section. |
| **`ALH-BUG-13`** | **LOW** | `agent-bookings-index` (`1671`) & `available-groups` (`3519`) | **Dead Code & WordPress Copy-Paste Remnants**: `agent-bookings-index`'s `updated()` hook mutates WordPress Download Manager anchors (`a.wpdm-download-link.btn.btn-primary`) and mis-associates `<label for="agent_name">` with `#dept_date`; `available-groups` binds every row to empty no-op `showDetails(t){}`. |
| **`ALH-BUG-14`** | **LOW** | `bookings-create` (`3022`), `groups-edit` (`7817`), `bookings-show` (`7525`), `gallery-create` (`9199`), `booking-payments-modal` (`9155`) | **Production `console.log` Noise**: `5` production Vue SFCs (`fieldIsRequired` logging on every render in `bookings-create`, etc.) flood browser consoles. |
| **`ALH-BUG-15`** | **LOW** | `groups-create` (`1601`), `packages-create` (`6714`), `auto-cancel-policy` (`8250`) | **Copy-Paste Placeholders & Template Typos**: `"Choose some roles"` appears `5×` across non-role selects (incl. Airline select in `groups-create`); `groups-create` has `value="ture"` & `"Pleas refresh"`; `packages-create` has `"3 DAYS $ NIGHTS"`, `"20,0000"`, `"less then 2 MP."`, and literal `"@" + message`; `auto-cancel-policy` duplicates `id="FromTime"` & `id="accountNumber"`. |
| **`ALH-BUG-16`** | **LOW** | Public Site (`/`, `/contact`), `/admin/bank_details`, `#modalInfo` | **Broken Social Links, Address Drift & UI Copy Typos**: All `5` header/contact social icons point to `#`; `/contact` map address (`40/8 6-b ground floor`) differs from header (`7/8 New Civil Lines`); bank #3 misspells `Lyallpurr` & banks #2/#5 use `mezan.png`; `#modalInfo` prints `"tool free to contact 0322 8665452 .--0300 7205751"`; feedback modal prints `"you like over service."`. |
