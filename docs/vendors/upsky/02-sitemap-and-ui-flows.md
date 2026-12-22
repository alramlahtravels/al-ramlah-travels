# 02 — Complete Sitemap & UI Flows

UpSky (`https://upsky.pk`) is a multi-generation PHP portal consisting of **four distinct web-app layers** stitched together under one domain:
1. **Root Portal (`/*.php`)**: Authenticated landing dashboard, Group Tickets (V1, V2 AJAX, Compact Print View, One-Way), Umrah Calculator, and Hotel Rate Directories.
2. **Legacy Packages (`package/*.php`)**: Older V1 (`package/index.php`) and V2 (`package/index-v2.php`) Umrah package boards (currently empty / superseded by `package2/`).
3. **Active Full Umrah Packages (`package2/*.php`)**: Current production package catalog (`package2/index.php`), checkout confirmation (`package2/confirm-package-old.php`), and interactive poster studio (`package2/poster.php`).
4. **Agent Back-Office (`newusers/*.php`)**: Journey Online *Accounting World* dashboard, booking lists, top-ups, bank details, double-entry ledger, and legacy hidden modules.

---

## 1. Master Sitemap Table (34 Verified Routes)

| Route / URL | HTTP | Auth Required | Purpose & Live Status |
| :--- | :-: | :-: | :--- |
| `/` | `302` | Redirect | Unauthenticated → `302 /agent-login.php?red=1`. Authenticated → `/index.php`. |
| `/agent-login.php` | `200` | Public | Agent 3-field login form (`ag_code`, `csemail`, `cspass`) + Forgot Password modal (`sendpassword`) + corporate landing sections & Google Maps embed. |
| `/logout.php` | `302` | Session | Destroys PHP session and redirects to login *(not invoked during audit)*. |
| `/index.php` | `200` | Session | Authenticated home dashboard: sticky navbar, hero quick-launch cards (`V1`, `V2`, `Full Umrah Packages`, `UAE`, `KSA`), 3 featured deal placeholders, office contact footer. |
| `/all-departure-umrah.php` | `200` | Session | **Group Tickets V1** (722 KB SSR HTML): 46 Umrah group flights (92 buttons = desktop + mobile views), copy-text helper (`copySpans`), View Detail modal (`ajax_view_detail.php`), Book Seats modal. |
| `/groups-by-filter-new.php?top_filters=Umrah&fam_type=UMRAH&tn_type=UMRAH&db_type=Umrah` | `200` | Session | **Group Tickets V2** (AJAX hydrated via `ajax-groups-new.php`): 47 live Umrah group flights (incl. 1 unarchived `18 Dec 2026` flight `fixid=3769`), client-side Date/Airline/Sector Select2 filters, Book Seats modal (`#ModalCenterOne`) supporting both native (`api=0`) and external (`api=2`) slots. *(Warning: clicking the in-page `"Umrah"` tab passes `db_type=UMRAH GROUP`, which returns `0` rows due to an UpSky string-matching bug!)* |
| `/groups-by-filter-new.php?groups=all` | `200` | Session | **All Types Group Tickets V2** (`All Types` sub-tab): returns the exact same `47` Umrah flights (`298.4 KB`, `3.37s`), proving `0` non-Umrah tickets exist across the entire DB. |
| `/groups-by-filter-new.php?top_filters=KSA-One-Way&tn_type=KSA%20ONEWAY&fam_type=KSA%20ONEWAY&db_type=KSA-One-Way` | `200` | Session | KSA One-Way Group Tickets V2 (also mobile variant `db_type=ONE WAY GROUP`; both return `0` live rows, `54.1 KB` empty shell). |
| `/groups-by-filter-new.php?top_filters=UAE-One-Way&tn_type=UAE&fam_type=UAE&db_type=UAE-One-Way` | `200` | Session | UAE One-Way Group Tickets V2 (also mobile variant `db_type=UAE ONE WAY GROUP`; both return `0` live rows). |
| `/groups-by-filter-new.php?top_filters=OM-One-Way&db_type=OMAN%20ONE%20WAY%20GROUP` | `200` | Session | **Oman One-Way Group Tickets V2** (active in `.mob-view` mobile sub-navbar; commented `db_type=OM-One-Way` on desktop; both return `0` live rows). |
| `/groups-by-filter-new.php?top_filters=UK-One-Way&db_type=UK%20ONE%20WAY%20GROUP` | `200` | Session | **UK One-Way Group Tickets V2** (active in `.mob-view` mobile sub-navbar; commented `db_type=UK-One-Way` on desktop; both return `0` live rows). |
| `/groups-by-filter-new.php?top_filters=` | `200` | Session | Legacy commented **`Bahrain One Way`** sub-tab inside `ajax-groups-new.php` (`href="?top_filters="`; returns `0` live rows, `54.1 KB` empty shell). |
| `/compact_view.php` | `200` | Session | Printable compact tabular overview (`window.print()`) of 46 future Umrah group flights (`Airline \| Flights \| Sector \| OB \| IB \| Dept. time \| Days \| Seats`). |
| `/all-departure.php` | `200` | Session | Legacy One-Way Group Tickets V1 (navbar/footer link; currently `0` live rows; `.close` JS references dead `404` `uaeoneway-group-booking.php`). |
| `/package2/index.php` | `200` | Session | **Primary Full Umrah Packages** (1.51 MB SSR HTML): 123 packages / 299 hotel combos / 1,196 room cells split into `Non-Commission (49)` & `Commission (74)` tabs, markup tool, card/row layout switch, copy-as-image (`html-to-image` / `html2canvas`), and Poster launcher. |
| `/package2/confirm-package-old.php` | `200` | Session | Package booking review & passenger entry page (GET params: `package_id`, `hotel_id`, `room_type`, `price`, `entry_no`). Shows flight legs, split-stay hotels, inclusion badges, pax/child/infant/CWB steppers, SweetAlert2 confirm dialog. |
| `/package2/poster.php` | `200` | Session | Interactive **Umrah Package Poster Editor** (`?id=<pkgId>&mt=<fixed\|percent>&mv=<val>`): 4 themes (`Classic`, `Royal Gold`, `Modern Dark`, `Clean Minimal`), custom agency logo/contact injection, row/column toggles, canvas drag-edit & PNG download. |
| `/package/index.php` | `200` | Session | Legacy Complete Umrah Packages V1 (currently `0` live package items rendered). |
| `/package/index-v2.php` | `200` | Session | Legacy Complete Umrah Packages V2 with Canvas-rendered share card (currently `0` live package items rendered). |
| `/umrah_calculator.php` | `200` | Session | Custom Umrah package builder: Visa selector (5 types), dynamic multi-city hotel rows (`city_id` `57` Makkah / `58` Madinah via `ajax_index.php`), room mode (`private`/`sharing`), 30-night cap, Transport (`transport.php`/`trate.php`), submits to `POST confirm-package.php`. |
| `/makkah-hotels-rates.php` | `200` | Session | Makkah Hotel Rate Directory (`POST` filter by `rating`, `distance`, `hotel`; columns `Hotel \| Date \| Distance \| Sharing \| Double \| Triple \| Quad \| Quint`; currently `0` active rate rows). |
| `/madina-hotels-rates.php` | `200` | Session | Madinah Hotel Rate Directory (same filter/table structure + `window.print()`; currently `0` active rate rows). |
| `/newusers/index.php` | `200` | Session | Agent Portal Home: quick KPI cards (`One Way Groups`, `Umrah Groups`, `Umrah Calculator`, `Account Closing: Balance Dr/Cr`), inline profile update form, sidebar nav. |
| `/newusers/all-bookings.php` | `200` | Session | All Airline Group Bookings with date range, `group_name`, and `bk_status` (`All`, `On Request`, `Partial`, `Confirm`, `Cancel`) filters (DataTables). |
| `/newusers/all-airline_booking.php` | `200` | Session | One-Way Airline Group Bookings (`date_from`/`date_to` filter). |
| `/newusers/all-airline_booking-umrah.php` | `200` | Session | Umrah Airline Group Bookings (`date_from`/`date_to` filter). |
| `/newusers/package-booking.php` | `200` | Session | Legacy Umrah Package Bookings (`package/` bookings, DataTables). |
| `/newusers/package-booking-full.php` | `200` | Session | Full Umrah Package Bookings (`package2/` bookings, DataTables). |
| `/newusers/all-umrah_booking.php` | `200` | Session | Custom Umrah Calculator Bookings (`date_from`/`date_to`/`type` filter; columns `Booking No \| Dates \| Lead Pax \| Rooms/Beds/Nights \| Detail \| Status \| Action`). |
| `/newusers/bank-details.php` | `200` | Session | Company bank accounts (`Habib Bank Limited`, `Meezan Bank Ltd`) for agent deposit transfers. |
| `/newusers/pay_payments.php` | `200` | Session | Submit Top-Up payment form (`c_date`, `desc`, `bank`, `amount`, `attach`) + payment history table (`Un-Posted`/`Posted`) + receipt upload modal (`#editBrand`). |
| `/newusers/user_ledger.php` | `200` | Session | Double-entry agent ledger (`V#. \| Dated \| Description \| Debit \| Credit \| Balance`) with date filter, Print Ledger link (`ledpdf.php`), and leftover admin payment-status modal (`#exampleModal`). |
| `/newusers/ledpdf.php` | `200` | Session | Printable HTML ledger statement (`?acc_id=<ID>&from=<date>&to=<date>`). |
| `/newusers/my-profile.php` | `200` | Session | Agent profile editor (`name`, `email`, `first_name`, `now_phone`, `now_city`, `now_country`, avatar `image`). |
| `/newusers/change-password.php` | `200` | Session | Password update form (`oldpass`, `newpass`, `repass`; residual title `"Kahror Pacca Travels Pakistan"`). |
| `/newusers/view_received.php` | `200` | Session | *Hidden/commented sidebar route* (live `200`): Received payments table (`# \| Voucher Id \| Date \| Agent Name \| Description \| Amount \| Status \| Receipt`). |
| `/newusers/all-hotelbooking.php` | `200` | Session | *Hidden/commented sidebar route* (live `200`, title `"Fly-Etimad"`): Standalone hotel bookings list. |
| `/newusers/all-visabooking.php` | `200` | Session | *Hidden/commented sidebar route* (live `200`, title `"Fly-Etimad"`): Standalone visa bookings list. |
| `/newusers/all-tours.php` & `/newusers/all-airline_circular.php` | `200` | Session | *Hidden/commented dashboard cards* (live `200`, 25.4 KB each): Legacy Journey Online tour & airline circular shells. |
| `/newusers/all-excrusion.php` | `302→200` | Session | *Hidden/commented dashboard card* (`"Sightseeing"`): Redirects to `/newusers/index.php`. |
| `/contact-us.php` | `200` | Session/Public | Legacy orange-theme Contact Us & *"TRAVEL AGENCY ACCOUNTS SOFTWARE"* page (`44.6 KB`, linked from `package/` & `package2/`). |
| `/agent-registration-new.php` & `/my-bookings.php` | `302→200` | Public/Session | Linked from `agent-login.php` (`"Register Now"` / `"Sign Up"`) and legacy ribbon (`my-bookings.php`); when authenticated, both redirect to `/index.php`. |
| `/uaeoneway-group-booking.php` | `404` | Dead Link | Referenced in `all-departure.php` `.close` click handler; returns `404 Not Found` (`25 B`). |
| `/robots.txt` & `/sitemap.xml` | `404` / `200*` | Public | `robots.txt` returns `404`. `sitemap.xml` returns `200` with the HTML homepage (catch-all fallback, `0` XML `<loc>` entries). |

---

## 2. Core User Flows (Mermaid State & Navigation Flow)

```mermaid
flowchart TD
  LOGIN["GET /agent-login.php\nPOST ag_code + csemail + cspass"] --> HOME["GET /index.php\nAgent Dashboard"]

  HOME --> PKG2["GET /package2/index.php\nFull Umrah Packages (123 cards)"]
  PKG2 -->|"Toggle Tab"| COMTABS["Non-Commission (49) | Commission (74)"]
  PKG2 -->|"Apply Markup + Copy"| IMG["Client PNG via html-to-image / html2canvas"]
  PKG2 -->|"Click Make Poster"| POSTER["GET /package2/poster.php?id&mt&mv\n4 Themes + White-Label Agency Footer"]
  PKG2 -->|"Click Room Cell (Sharing/Quad/Triple/Double)"| CONF["GET /package2/confirm-package-old.php\n?package_id&hotel_id&room_type&price&entry_no"]
  CONF -->|"Steppers + Passport Upload + Swal Confirm"| POSTPKG["POST confirm-package-old.php\n(Mutation - Not Triggered)"]

  HOME --> TKT1["GET /all-departure-umrah.php (V1 SSR)\nOR /groups-by-filter-new.php (V2 AJAX)"]
  TKT1 -->|"V2 Hydrates"| AJAXGRP["GET /ajax-groups-new.php"]
  TKT1 -->|"Click Book Now"| MODAL["#exampleModal / #ModalCenterOne"]
  MODAL -->|"api=0: Fetch Legs"| VIEWDET["POST /ajax_view_detail.php (testing=tabel)"]
  MODAL -->|"api=2: Fetch Slot"| APICALL["POST /ajax_api_call.php (for seats slot / hold)"]
  MODAL -->|"Submit Pax + Passport"| POSTTKT["POST Self Form (Mutation - Not Triggered)"]

  HOME --> CALC["GET /umrah_calculator.php"]
  CALC -->|"Select City 57/58"| AJAXHOT["POST /ajax_index.php (for hotels / for rooms)"]
  CALC -->|"Select Vehicle"| AJAXTR["POST /transport.php -> POST /trate.php"]
  CALC -->|"Submit Quote"| CONFCALC["POST /confirm-package.php (Mutation - Not Triggered)"]

  HOME --> PORTAL["GET /newusers/index.php\nJourney Online Agent Back-Office"]
  PORTAL --> BKS["Bookings: all-bookings / package-booking-full / all-umrah_booking"]
  PORTAL --> PAY["Finance: bank-details -> pay_payments (Upload Slip)"]
  PORTAL --> LED["Ledger: user_ledger.php -> ledpdf.php?acc_id&from&to"]
```

---

## 3. Navigation & Filter Architecture Details

### 3.1 `package2/index.php` Client-Side Filter Engine
All 123 cards are server-rendered in a single 1.51 MB HTML document; **every filter and sort runs 100% client-side in vanilla JS** against `.pkg` `data-*` attributes:
- **Commission Tab**: `data-comtype` (`0` default active vs `1`)
- **Duration**: `data-duration` (`15`, `21`, `28` days)
- **Airline**: `data-airline` (`saudi arabian airlines`, `air sial`)
- **Sector**: `data-sector` (`lhe-jed-lhe`, `isb-jed-isb`, `mux-jed-mux`)
- **Room Availability**: `data-roomtypes` (`shared,quad,triple,double`)
- **Price Range Slider & Inputs**: `data-minprice` (PKR)
- **Minimum Seats**: `data-seats`
- **Max Hotel Distance**: `data-distance` (meters — note: card-level attribute holds the minimum/nearest hotel distance, e.g. `400` or `500`, NOT separate Makkah vs Madinah filters)
- **Transport Route Substring**: `data-transport`
- **Sorting**: `date` (default ascending), `price-asc`, `price-desc`, `duration`
- **Layouts**: `card-layout` (default) vs `row-layout` (`setLayout('card'|'row')`)

### 3.2 `groups-by-filter-new.php` V2 Ticket Board & Sub-Tab Discrepancy
- Initial page shell displays `#loader_skeliton` and calls jQuery `$('#groups-data').load('ajax-groups-new.php?...')`, forwarding **only** `groups`, `top_filters`, `tn_type`, `fam_type`, and `db_type` (silently dropping `select_option` and `api_type` from the parent URL!).
- **Three Different Category Sub-Navbars Coexist in HTML**:
  1. **Desktop Bar (`.desk-view`)**: 4 active tabs (`All Types` `?groups=all`, `Umrah` `db_type=Umrah GROUP&select_option=1&api_type=amaar`, `UAE One Way` `db_type=UAE-One-Way`, `KSA One Way` `db_type=KSA-One-Way`) + 2 commented tabs (`Oman One Way` `db_type=OM-One-Way`, `UK One Way` `db_type=UK-One-Way`).
  2. **Mobile Bar (`.mob-view`)**: **6 active (uncommented) tabs** (`All Types`, `Umrah`, `UAE One Way` `db_type=UAE ONE WAY GROUP`, `KSA One Way` `db_type=ONE WAY GROUP`, **`Oman One Way` `db_type=OMAN ONE WAY GROUP`**, **`UK One Way` `db_type=UK ONE WAY GROUP`**).
  3. **Commented Legacy Bar inside `ajax-groups-new.php`**: 7 items including **`Bahrain One Way`** with an unfinished empty `href="?top_filters="` *(zero Qatar or Kuwait links exist anywhere in the portal)*.
- **Critical In-Page `"Umrah"` Tab Bug**: Clicking `"V2"` from `index.php` uses `db_type=Umrah` (`47` flights), whereas clicking the blue `"Umrah"` pill inside `groups-by-filter-new.php` passes `db_type=Umrah GROUP` / `UMRAH GROUP`, which fails `ajax-groups-new.php`'s exact `goup_type` filter and renders **0 flights**!
- Three Select2 dropdown filters (`#departure_date`, `#airline`, `#sector`) hide/show `.groups-container` and `tr.single-group` rows in-DOM without network roundtrips.
- Clicking `.booknow` copies 25+ `data-*` attributes from the button into hidden inputs of `#ModalCenterOne`, then after a `500ms` timeout calls either `ajax_view_detail.php` (for `data-api="0"`) or `ajax_api_call.php` (for `data-api="2"`).

---

## 4. Complete Navigation Matrix Across All 4 Portal UI Shells (104 Unique `href`s)

Because UpSky evolved across four template generations, different pages render different navigation headers and footers:

| UI Shell Generation | Pages Using This Shell | Header / Navbar Links | Account / Sidebar / Footer Links |
| :--- | :--- | :--- | :--- |
| **1. Modern `upsky-navbar`** | `agent-login.php`, `index.php`, `groups-by-filter-new.php` | Logo (`index.php`), **Group Tickets** (`all-departure-umrah.php`, `KSA Oneway`, `UAE Oneway`, `compact_view.php`), **Full Umrah Packages** (`package2/index.php`), **Complete Umrah Packages** (`package/index.php`, `package/index-v2.php`), **Umrah Calculator** (`umrah_calculator.php`), **Hotels** (`makkah-hotels-rates.php`, `madina-hotels-rates.php`), **Banks** (`newusers/bank-details.php`), **Make TopUp** (`newusers/pay_payments.php`), **WhatsApp 24/7** (`wa.me/923007075085`). *(Note: mobile hamburger `.mobile-nav-section` omits `Full Umrah Packages` `package2/` and `compact_view.php`!)* | **Guest**: `agent-registration-new.php`, `agent-login.php`. **Logged-in Dropdown**: `newusers/all-airline_booking.php`, `newusers/package-booking.php` *(links to legacy V1 bookings, NOT `package-booking-full.php`!)*, `newusers/index.php`, `newusers/change-password.php`, `logout.php`. **Hero Cards (`index.php`)**: Umrah Tickets `V1` / `V2`, `Full Umrah Packages`, `UAE Group Tickets`, `KSA Group Tickets` (+ commented `package/` V1/V2 card). **Footer**: `umrah_calculator.php`, `makkah-hotels-rates.php`, `madina-hotels-rates.php`, `all-departure.php`, `all-departure-umrah.php`, social links, commented `agent1.pk/international.php` & `flypakistan.pk`. |
| **2. `package2/` & `package/` `navbar-container`** | `package2/index.php`, `package2/confirm-package-old.php`, `package/index.php`, `package/index-v2.php` | Logo (`../index.php`), **Group Tickets** (`../all-departure-umrah.php`, `../all-departure.php`), **Full Umrah Packages** (`../package2/index.php`), **Umrah Packages** (`../package/index-v2.php`), **Umrah Calculator** (`../umrah_calculator.php`), **Hotels** (`../makkah-hotels-rates.php`), **Banks** (`../newusers/bank-details.php`), **Make TopUp** (`../newusers/pay_payments.php`), **WhatsApp 24/7**. | **User Pill**: `../newusers/`, `../newusers/bank-details.php`, `../newusers/my-profile.php`, `../newusers/change-password.php`, `../logout.php` (plus `../contact-us.php` on `package/`). |
| **3. Legacy Orange `slimmenu`** | `all-departure-umrah.php`, `all-departure.php`, `compact_view.php`, `umrah_calculator.php`, `makkah-hotels-rates.php`, `madina-hotels-rates.php`, `contact-us.php` | Top ribbon: `newusers/index.php`, hidden `newusers/change-password.php` & `logout.php` (plus commented `agent1.pk/my-profile.php`, `my-bookings.php`, and `agent1.pk` language/currency menus). Black `slimmenu` bar: `all-departure.php` (`One Way Groups`), `all-departure-umrah.php` (`Umrah Groups`), `umrah_calculator.php` (`Umrah Packages`), `makkah-hotels-rates.php` (`Hotel Rates`), commented `madina-hotels-rates.php`. | In-page residual links on V1 tickets: `agent-login.php?location=...`, `agent-registration-new.php`, `ticket-print.php?booking_id=&demo=1&cust=1`. Footer: `all-departure.php`, `all-departure-umrah.php`, `umrah_calculator.php`, `journeyonline.pk`, commented `contact.html`. |
| **4. AdminLTE 3.1.0 `newusers/`** | All `16` `/newusers/*.php` pages | Top bar: `index.php` (`Home`), profile dropdown (`my-profile.php`, `change-password.php`, `../../logout.php`), AdminLTE theme customizer control sidebar. | **Left `main-sidebar`**: `../index.php` (`Go Back To Upsky`), `index.php` (`Dashboard`), `all-bookings.php`, `all-airline_booking-umrah.php` (plus dashboard card `all-airline_booking.php`), `package-booking.php`, `package-booking-full.php`, `all-umrah_booking.php`, `bank-details.php`, `pay_payments.php`, `user_ledger.php` (`ledpdf.php`), `my-profile.php`, `change-password.php` + commented `all-hotelbooking.php`, `all-visabooking.php`, `view_received.php`, `all-tours.php`, `all-excrusion.php`, `all-airline_circular.php`. |
