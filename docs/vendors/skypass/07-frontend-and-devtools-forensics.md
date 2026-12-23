# 07 — Frontend Architecture, Bundle Dissection, Cubix DNA & Bug Forensics

> **Evidence Basis**: 100% offline dissection of **all `15` captured first-party JS & CSS bundles** under `captures/bundles/` (`1,241,888 B` / `1.24 MB` [`1.18 MiB`]), all inline `<script>` & `<style>` engines across `/agents/book-group-tickets` (`900.6 KB`), `/agents/book-umrah-packages-api` (**`20.95 MB`**), `/agents/book-tickets/booking-details/<encryptedId>` (`43.15 KB` inline JS engine), `/agents/book-umrah-packages-api/booking-details/*` (`10.55 KB` inline JS), the `dompdf 2.0.3` PDF generator, all `25` external hostnames, `www.skypassair.com`'s **Cubix Solution** frontend compared against `travelsnetwork.pk`, and **`12` verified frontend/upstream data bugs (`SKY-BUG-01`–`SKY-BUG-12`)**.

---

## 1. Complete Custom Bundle Manifest (`15 / 15` Captured Assets on `skypass.pk`)

`skypass.pk` uses **zero modern SPA bundler** (no Vite/Webpack/Next.js); all UI styling and behavior is delivered via classic **Laravel Blade SSR + jQuery `3.7` + Bootstrap `5.1/5.3`** stitching together two ThemeForest templates (**GoTrip** for `/admin-assets/*` and **AndTour** by `andit.co` for `/assets/*` and mixed admin overrides):

| # | Captured Bundle | Origin Path | Bytes | Lines | CSS Vars | Fns | Template / Library Lineage & Decompiled Role |
| :-: | :--- | :--- | ---: | ---: | :---: | :---: | :--- |
| **1** | `admin-assets__css__main.css` | `/admin-assets/css/main.css` | `254,199` | `13,905` | `52` | `0` | **GoTrip Admin Template CSS** (`/* text/css main.css (ASCII text) waheed*/` — developer signature `waheed`!). Declares `--font-primary`, `--text-4`..`--text-80`, `--color-dark-1`/`--color-dark-2` (same GoTrip base seen in KPT's `/flights/css/main.css`). |
| **2** | `admin-assets__css__style.css` | `/admin-assets/css/style.css` | `111,852` | `6,081` | `7` | `0` | **AndTour Template CSS (Admin Copy)**: `/* @File: AndTour - Travel Agency HTML Template */` (`--main-color`, `--white-color`, `--black-color`, `--paragraph-color`, `--bg-color`, `--transition`). Loaded alongside GoTrip CSS inside the agent dashboard! |
| **3** | `admin-assets__css__vendors.css` | `/admin-assets/css/vendors.css` | `96,966` | `14` | `53` | `0` | **Bootstrap Reboot v5.1.3** + bundled GoTrip vendor CSS (`--bs-blue`..`--bs-success`). |
| **4** | `admin-assets__js__chart.min.js` | `/admin-assets/js/chart.min.js` | `195,090` | `14` | `0` | `259` | **Chart.js v3.7.1** (loaded in GoTrip admin layout even though `/agent-dashboard` renders zero charts — only 2 launch tiles!). |
| **5** | `admin-assets__js__main.js` | `/admin-assets/js/main.js` | `51,813` | `1,244` | `0` | `4` | **GoTrip `window.App` UI Controller**: Initializes `ScrollMagic.Controller()`, preloader, sidebar collapse, header dropdowns, and font-ready reveal. |
| **6** | `admin-assets__js__timer.js` | `/admin-assets/js/timer.js` | `14,799` | `411` | `0` | `13` | **SyoTimer v3.1.0** (jQuery countdown plugin by John Syomochkin, shipping Russian/English pluralization handlers; customized `eng` labels shortened to `D/H/M/S`). |
| **7** | `admin-assets__js__vendors.js` | `/admin-assets/js/vendors.js` | `318,840` | `1` | `0` | `109` | **Concatenated GoTrip Vendor Bundle**: Minified **Swiper** + **GSAP** + **ScrollMagic** + **Plyr `3.6.3`** bundled in one line. |
| **8** | `assets__css__navber.css` | `/assets/css/navber.css` | `37,730` | `1,422` | `0` | `0` | **AndTour Navbar CSS** (note filename typo `navber.css` carried verbatim from AndTour; `.topbar-area`, `.topbar-list`). |
| **9** | `assets__css__responsive.css` | `/assets/css/responsive.css` | `11,932` | `662` | `0` | `0` | **AndTour Responsive Breakpoints** (`@media (min-width: 1400px)` down to mobile `.flight_categories_search`). |
| **10** | `assets__css__style.css` | `/assets/css/style.css` | `122,958` | `6,830` | `7` | `0` | **AndTour Public Master CSS** (slightly newer/larger `6,830`-line variant vs `admin-assets/css/style.css` `6,081` lines). |
| **11** | `assets__js__add-form.js` | `/assets/js/add-form.js` | `10,587` | `219` | `0` | `0` | **AndTour Unedited Multi-City Flight Widget**: Appends up to 5 `.multi_city_form` rows with typo `alert("Max Citry Limit Reached!!")` and hardcoded Bangladeshi template defaults (`"New York"`, `"DAC, Hazrat Shahajalal International..."`, `"CXB, London Airport"`). |
| **12** | `assets__js__custom.js` | `/assets/js/custom.js` | `10,137` | `391` | `0` | `1` | **AndTour Public UI Helper**: Sticky `.navbar-area`, `.go-top` scroll button, `meanmenu` (`1199px`), `.search-overlay` toggle, and dummy `.language-option` switcher. |
| **13** | `assets__js__form-dropdown.js` | `/assets/js/form-dropdown.js` | `2,182` | `101` | `0` | `1` | **AndTour Passenger Counter Widget**: Buggy global counter `var i = 0` shared across Adults/Children/Infants (`btn-add`, `btn-add-c`, `btn-add-in`) + non-standard implicit `event.stopPropagation()`. |
| **14** | `toast__css__sh_toaster.css` | `/toast/css/sh_toaster.css` | `841` | `62` | `0` | `0` | Lightweight fixed-position toast notification CSS (`.sh-toast-container`, `z-index: 9999`). |
| **15** | `toast__js__sh_toaster.js` | `/toast/js/sh_toaster.js` | `1,962` | `65` | `0` | `1` | Custom `Toast` singleton (`success`/`danger`/`warning`/`info`, optional progress bar via `updateProgressBar`, `duration = 3000ms`), invoked on `cancel_booking` AJAX callbacks. |

---

## 2. Deep Dissection of Inline JavaScript & SSR Engines (`skypass.pk`)

Because SkyPass has no frontend build pipeline, **100% of business-critical interactivity resides in inline `<script>` blocks** embedded directly inside Blade views:

### 2.1 Engine B — The `20.95 MB` Single-GET `/agents/book-umrah-packages-api` DOM Architecture

- **Massive Server-Side Render Payload**: `GET /agents/book-umrah-packages-api` streams **`20,950,255 B` (`20.95 MB` uncompressed HTML)** in a single response (`elapsedMs = 1,277 ms` over Brotli) containing all **`195` `<section class="api-package-card">` blocks × `15` `<tr>` hotel rows = `2,925` rows** and **`11,700` clickable tier links** (`2,925 × 4` tiers: `sharing`, `quad`, `triple`, `double`), with zero pagination or virtual scrolling.
- **Custom Theme Tokens**: Declares an inline `:root` palette overriding GoTrip/AndTour (`--portal-primary: #225d86`, `--portal-secondary: #e5772c`, `--portal-primary-dark: #11213f`, `--portal-accent: #009bb2`, `--portal-accent-soft: #f1fbfd`).
- **Client-Side Filter & Filtered-PDF Engine (`inline script #0`, `7,411 B`)**:
  - Hydrates a Flatpickr date picker (`#apiDepartureDateFilter`, `dateFormat: 'Y-m-d'`, `altFormat: 'D, d M'`) plus `5` client filters (`#apiKeywordFilter`, `#apiSectorFilter`, `#apiAirlineFilter`, `#apiMakkahHotelFilter`, `#apiMadinahHotelFilter`).
  - `filterPackageCards()` loops over all `195` `.api-package-card` DOM nodes reading `card.dataset.departureDate`, `data-sector`, `data-airline`, and `data-group-oid`.
  - **Batch Filtered PDF Export (`#apiFilteredPdfForm`)**: Serializes currently visible card IDs into hidden `#apiFilteredPdfSelection` and POSTs to `https://skypass.pk/agents/book-umrah-packages-api/filtered/pdf` (`target="_blank"`), complementing per-card `dompdf 2.0.3 + CPDF` flyers at `GET /agents/book-umrah-packages-api/group/{group_oid}-{32hex}/pdf` (`UP-110183-12849992.pdf`, `909.6 KB`).
- **Umrah Detail Page (`umrah-api-detail-{1,2}.html`, `10,550 B` inline JS)**:
  - Dynamically renders passenger rows (`passengers[i][family_name]`, `first_name`, `passport_no`, `gender`, etc.) using `rowTemplate(type, index, passengerIndex)` and enforces `adults + children <= Number(totalSeatsInput.value)` client-side (`#apiSeatLimitAlert`), before opening a confirmation modal. **Never displays package price, hotel names, or flight itinerary on the booking form (`SKY-BUG-04`).**

### 2.2 Engine A — `/agents/book-group-tickets` & `POST /agents/filter-groups` AJAX Mechanics (`7,612 B` inline JS)

- **Category Switching (`POST /agents/filter-groups`)**:
  ```js
  $('.top-filter-btn').on('change', function(){
      var top_filters = $(this).val();
      $.ajax({
          type: 'POST', url: 'https://skypass.pk/agents/filter-groups',
          data: { top_filters: top_filters },
          headers: { 'X-CSRF-TOKEN': '<REDACTED_CSRF>' },
          dataType: 'json',
          success: function (response) {
              $('.flight_search_result_wrapper').html(response.view);
          }
      });
  });
  ```
  The JSON response carries `3` keys (`view` [server-rendered HTML table fragment], `top_filters` [tokenized array e.g. `["KSA","One","Way"]` or string `"Umrah"`], `airlines_list`).
- **Client-Side Sidebar Filters & Sticky Header (`1,102 B` + `7,612 B` scripts)**:
  - `.airline-checkbox` toggles `.airline` wrappers by slug class; `.sector-checkbox` runs `new RegExp(targetValue, 'i')` against `.group_name` `innerText` and toggles `.d-none-sector` (also leaving a stray `console.log(subElement);` in production!).
  - `#searchDatePicker` initializes Flatpickr (`d M Y`), paired with a custom `.clearable` mouse-position `X` clear button.
  - `#flexSwitchCheckChecked` toggles the collapsible `#colfilter` (`15%`) / `#colcontent` (`85%` vs `100%`) layout.

### 2.3 Group Ticket Detail Page — `var av = Number(N)`, `check-seats-available` & `release-seats` (`43,150 B` inline JS)

The `43.15 KB` inline script inside `booking-details/<encryptedId>` drives SkyPass's entire Group Ticket checkout:

1. **Server-Injected Seat & Policy Globals**:
   ```js
   var seats_policy = Number(0);
   var agent_overbooking = Number(0);
   var av = Number(35);          // <-- Exact live seat count scraped by SAER!
   var max_child = Number(0);
   if (!agent_overbooking) agent_overbooking = av;
   ```
2. **Hardcoded Adult-Only Pricing & 1-Country Autocomplete**:
   - `var adultPriceInput = '182000';` while `// var childPriceInput = '184000';` and `// var infantsPriceInput = '35000';` are commented out; `total_price` calculates `(numAdults * adultPriceInput).toLocaleString()`.
   - Nationality autocomplete (`autocomplete(inp)`) searches a **1-element array** `var arr = ["Pakistan", ];`!
   - Checkbox confirmation ID is misspelled `#confirm-cehckbox` throughout the handler.
3. **Seat Soft-Hold Countdown & `onbeforeunload` Auto-Release**:
   - Initial `var timeToRefresh = 10;` (minutes).
   - On `$('#adults').on('blur', ...)`: overwrites `timeToRefresh = 2 * Number($(this).val());` and fires `POST /agents/check-seats-available` (`{ group_id, open_seats_slot, quantity }`).
   - On success, `setRefreshTimeout()` schedules `POST /agents/release-seats` (`{ group_id, open_seats_slot }`) after `timeToRefresh * 60 * 1000` ms followed by `location.reload()`.
   - `window.onbeforeunload` also fires `POST /agents/release-seats` when the tab closes or navigates away.
   - **Zero-Adult Edge Case (`SKY-BUG-10`)**: Blurring `#adults` while its value is `0` sets `timeToRefresh = 0` and arms a `0 ms` timeout that immediately triggers `release-seats` and `location.reload()`.

### 2.4 Global Layout Scripts Across All `24` Authenticated Pages

- **Synchronous XHR Notification Poller (`2,084 B`, `SKY-BUG-08`)**: Defines `getNotificationCounts()` (`GET /agents/count-notification`), `getNotifications()` (`GET /agents/get-notification`), and `#notification-btn` click (`GET /agents/update-notification-view`), **all using deprecated main-thread-blocking `async: false`**. (The `setInterval(..., 15000)` auto-poller is commented out.)
- **Broken DevTools Blocker (`544 B`, `SKY-BUG-05`)**: `if (e.key == 123)` (always false in modern browsers where `e.key === "F12"`) + case-sensitive `e.key == 'U'` + `<body oncontextmenu="return false;">`.
- **Unused Google Maps Script Tag**: Loaded globally on all `24/24` authenticated pages.

---

## 3. External CDN & Third-Party Host Audit (`25` Unique Hosts)

Across all `65` captures (`skypass.pk` + `www.skypassair.com`), **`25` distinct hostnames** appear:

| Category | Observed Hostnames | Usage & Notes |
| :--- | :--- | :--- |
| **Core JS/CSS CDNs** | `code.jquery.com`, `cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `cdn.datatables.net`, `cdn.plyr.io` | jQuery `3.7`, Select2 `4.0.13`, DataTables `1.13.6`, Flatpickr, SweetAlert2, Font Awesome `7.0.0` (on `skypassair.com`), Plyr `3.6.3` ref in `vendors.js`. |
| **Fonts & Maps** | `fonts.googleapis.com`, `fonts.gstatic.com`, `fontlibrary.org`, `maps.googleapis.com` | Google Fonts + global unused Google Maps JS API key on all `24` `skypass.pk` auth pages. |
| **Chat & Messaging** | `wati-integration-prod-service.clare.ai`, `wa.me`, `web.whatsapp.com` | WATI floating WhatsApp widget on `skypass.pk` public pages; broken `web.whatsapp.com/send?phone=` & `wa.me/0932-411653` on `skypassair.com`. |
| **First-Party & Vendor Links** | `skypass.pk`, `skypassair.com`, `www.skypassair.com`, `thecubixsolutions.com`, `andit.co` | `andit.co` leftover contact form action on `skypass.pk/contact`; `thecubixsolutions.com` developer credit on `skypassair.com`. |
| **OSS License / Comment URLs** | `getbootstrap.com`, `github.com`, `greensock.com`, `mrfratello.github.io`, `www.chartjs.org`, `www.w3.org`, `www.google.com`, `i.stack.imgur.com` | OSS headers inside bundled CSS/JS (`Bootstrap`, `GSAP`, `SyoTimer`, `Chart.js`) and inline SVG namespaces. |

---

## 4. `skypassair.com` Cubix Solution DNA Comparison vs `travelsnetwork.pk`

Offline inspection of `captures/skypassair/{home,aboutUs,contactUs}.html` confirms **`www.skypassair.com` shares the exact same agency developer DNA (`TheCubixSolution` / `thecubixsolutions.com`) as `travelsnetwork.pk`**, while sharing **zero** code or hosting DNA with `skypass.pk`:

| Architectural Marker | `www.skypassair.com` (*Skypass Air Travels*, Batkhela) | `travelsnetwork.pk` (*Travels Network*, Lahore) | `skypass.pk` (*SkyPass Travel & Tours*, Islamabad) |
| :--- | :--- | :--- | :--- |
| **Agency / Author Fingerprint** | **`<meta name="author" content="Cubix">`** + footer `https://thecubixsolutions.com/` | Footer **TheCubixSolution** (`https://thecubixsolutions.com`) | **Independent** (`AndTour` + `GoTrip` signed `waheed`) |
| **Hosting & PHP Runtime** | **Hostinger `hcdn`** (`hpanel`), `PHP/8.3.38` | Laravel + Nginx/Cloudflare | **`Sucuri/Cloudproxy`** (`x-sucuri-id: 18012`) |
| **Laravel Session Cookie** | **`b2_session`** (`HttpOnly; Secure; SameSite=Lax`) | `laravel_session` / custom Laravel | `skypass_travel_tours_session` (**missing `Secure`**) |
| **Agent Auth Route Prefix** | **`/Agent/login`**, `/Agent/register`, `/Agent/forgot-password` (capitalized `/Agent/`) | **`/Agent/login`**, `/Agent/dashboard`, `/Agent/Flights/*` (capitalized `/Agent/`) | `/login`, `/register`, `/agent-dashboard`, `/agents/*` (lowercase) |
| **Public Asset Directory** | `/public/front/assets/{css,js}/*` (`style.css?v=2.4`, `style1.css?v=2.4`, `jquery-3.6.0`, `slick`, `aos`, `isotope`) | `/public/front/assets/css/style.css?v=2.21` + `/public/newfront/*` | `/assets/*` (public) & `/admin-assets/*` (auth) |
| **Unique Public Template Defects** | Uncompiled Blade `callto:+{){ \App\Helpers\SiteHelper::website(`, `tell:+0932-411653`, empty `web.whatsapp.com/send?phone=` | `HTTrack` Ynex 404 comment, hidden `tesseract.js` MRZ button | `andit.co` `/contact` action, `slick-theme.html` CSS link, `524 KB` PNR HTML comment leak |

---

## 5. Comprehensive Frontend & Upstream Data Bug Registry (`SKY-BUG-01` – `SKY-BUG-12`)

| Bug ID | Severity | Surface | Forensic Root Cause & Sync / UX Impact |
| :--- | :---: | :--- | :--- |
| **`SKY-BUG-01`** | **Critical** | All `7` booking status pages (`/agents/agent-all-pending`, etc.) | **HTML-Commented `524 KB` Unscoped PNR Dump (`11,574` PNRs)**: Wrapping `<select name="pnr_num">` in HTML `<!-- ... -->` instead of Blade `{{-- ... --}}` bloats every empty booking page from `46.5 KB` to `571.2 KB` (`12.3×` bloat) while leaking `11,574` platform-wide PNRs (`SEC-01`). |
| **`SKY-BUG-02`** | **High** | `/agents/book-umrah-packages-api` (Tiers 14 & 15 on all `195` cards) | **`390 / 2,925` Clickable `0 PKR` Sharing Links**: Every `Madinah Markazia / Similar` tier (`195 × 2 = 390` rows) renders `<a href=".../booking-details/sharing/...">0 Book Now</a>` instead of hiding/disabling unavailable 5-bed Sharing rooms. Sync parsers **MUST** coerce `0` → `null`. |
| **`SKY-BUG-03`** | **High** | `/agents/book-umrah-packages-api` | **`20.95 MB` Single-GET Unpaginated DOM**: Renders all `195` departure cards × `15` rows (`2,925` rows / `11,700` links) in a single HTML payload with zero pagination or lazy loading, causing severe browser memory/layout thrash on low-end agent machines and heavy bandwidth per scrape. |
| **`SKY-BUG-04`** | **Medium** | `/agents/book-umrah-packages-api/booking-details/{tier}/{pkgOid}/{grpOid}/{seats}` | **Blind Checkout Form (Zero Price/Flight/Hotel Summary)**: Both captured Umrah API booking detail pages omit the selected package price, room tier label, hotel names, and flight dates from the page body, leaving agents submitting passports blind against URL UUIDs. |
| **`SKY-BUG-05`** | **Medium** | All `24` authenticated pages (`skypass.pk`) | **Broken F12/Ctrl+U Blocker**: Inline `document.onkeydown` checks `e.key == 123` (never matches `"F12"` in modern browsers) and uppercase `e.key == 'U'` (bypassed whenever CapsLock is off), failing its intended anti-inspect behavior while breaking right-click UX via `oncontextmenu="return false;"`. |
| **`SKY-BUG-06`** | **Medium** | `/agents/makkah-hotels` (`6`), `/agents/madinah-hotels` (`3`), `/agents/bank_details?type=umrah` | **Miscategorized Hotel City, Missing Images & Empty Umrah Banks**: `Hamouda al masi` is listed under **Makkah Hotels** despite appearing exclusively in the **Madinah** column (`650 M`) of all `195` Umrah API cards; `HAMOUDA NEBRAS 182` misspells `1&2`; all `9/9` hotel cards display `"No image"`; and `bank_details?type=umrah` has `0` banks. |
| **`SKY-BUG-07`** | **Medium** | `/contact` & all `6` public pages (`skypass.pk`) | **Broken AndTour Template Leftovers**: `/contact` points `#contact_form_content` to external demo URL `https://andit.co/projects/html/and-tour/demo/!#` (plus stray `child_discount` input); every public page loads `<link rel="stylesheet" href="/assets/css/slick-theme.html" />` (`.html` stylesheet typo); `add-form.js` alerts `"Max Citry Limit Reached!!"` with Dhaka `DAC` defaults; `form-dropdown.js` shares one global `var i = 0` across Adult/Child/Infant counters. |
| **`SKY-BUG-08`** | **Medium** | All `24` authenticated pages (`skypass.pk`) | **Main-Thread-Blocking Synchronous XHR (`async: false`)**: `getNotificationCounts()`, `getNotifications()`, and `#notification-btn` click handler all execute deprecated synchronous `jQuery.ajax({ async: false })`, freezing browser UI during network latency. |
| **`SKY-BUG-09`** | **Medium** | `/agents/book-group-tickets`, `POST /agents/filter-groups` & `/agents/book-umrah-packages-api` | **Double `"kg KG"` Baggage Unit, Duplicate Rows & Unlabeled Trailing URL Seat Int**: `12` Group Ticket flights concatenate duplicate units (`"20+07 kg KG"` [`11`], `"20+10 kg KG"` [`1`]); `Umrah` & `KSA-One-Way` each emit `1` duplicate `legSig` (`238` raw vs `236` unique); and Engine B passes `total_seats` (`1`–`51`) as an unlabeled trailing URL integer separate from the `.package-nights` badge (`15`–`29` days). |
| **`SKY-BUG-10`** | **Low** | `/agents/book-tickets/booking-details/<encryptedId>` | **Zero-Seat `blur` Instant Reload + Typo & 1-Country Array**: Blurring `#adults` with `0` sets `timeToRefresh = 2 * 0 = 0`, immediately firing `release-seats` and `location.reload()`; confirmation checkbox ID is misspelled `#confirm-cehckbox`; nationality autocomplete array contains only `["Pakistan"]`; and `book-group-tickets` logs every sector match via `console.log(subElement)`. |
| **`SKY-BUG-11`** | **Low** | `/agents/ledger`, `/packages`, `/robots.txt`, `/sitemap.xml` | **UI Typos, `"7- Seven Star"` Marketing & Missing Crawler Files**: `/agents/ledger` misspells `"Opning Balance"`; `/packages` advertises a non-existent `"7- Seven Star Umrah Package"`; `Cache-Control` and `Pragma` headers duplicate tokens (`private, private`, `no-cache, no-cache`); and `/robots.txt` + `/sitemap.xml` return `404` on both domains. |
| **`SKY-BUG-12`** | **Low** | `www.skypassair.com` (`/`, `/aboutUs`, `/contactUs`) | **Uncompiled Blade Expression & Broken Contact Links**: Footer outputs raw `callto:+{){ \App\Helpers\SiteHelper::website(`; `/contactUs` uses invalid URI scheme `tell:+0932-411653`; homepage links empty `https://web.whatsapp.com/send?phone=`. |
