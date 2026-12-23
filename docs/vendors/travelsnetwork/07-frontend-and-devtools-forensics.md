# 07 — Frontend Bundles, 3-Theme Lineage, Inline JS Engine & Quirks Forensics

> **Evidence Basis**: 100% offline dissection of **all `13` captured custom first-party JS & CSS bundles** under `captures/bundles/` (`1,981,352 B` / `1.98 MB`), sister-domain `captures/sister/travelnetwork-main.js` (`5,896 B`), plus full static analysis of the massive server-inlined JavaScript applications inside `/flight_listing` (`104,583 B`, `90` functions), `/Agent` (`57,902 B`, `41` functions), `/traveller-details` (`43,516 B`, `40` functions), `/Agent/Banks/addPayment` (`18,872 B`), `/Agent/dashboard` (`8,374 B`), and `/Agent/Flights/allFlight` (`6,263 B`). Zero Vite/Webpack SPA bundler is used — the entire portal is classic **server-rendered Laravel Blade + jQuery `3.7.1`** stitching together **3 distinct frontend themes**.

---

## 1. Complete Static Asset & Custom Bundle Manifest (`13` + `1` Files)

### 1.1 `travelsnetwork.pk` First-Party CSS & JS Bundles (`captures/bundles/` — `13/13` Decompiled)

| Captured File | Origin Path | Exact Bytes | Lines | Theme / Vendor Lineage & Decompiled Role |
| :--- | :--- | ---: | ---: | :--- |
| **`front-style.css`** | `/public/front/assets/css/style.css?v=2.21` | `1,038,170 B` | `38,966` | **Purchased ThemeForest Template**: **`Gofly - Tour & Travel Booking Website`** by **Egens Lab** (`egenslab.com`, dev `Abid Hossain Chowdhury`, v1.0). `23` CSS custom properties (`--primary-color1: #08325e`). Used on legacy `/Agent/Flights/index` & static pages. |
| **`portal-styles.min.css`** | `/public/assets/css/styles.min.css?v=32` | `685,394 B` | `69` | **Purchased ThemeForest Template**: **Spruko `Ynex` Bootstrap 5 Admin Dashboard** (`Inter` + `Montserrat`, `461` CSS var declarations / `115` unique `--*` tokens, default purple `--primary-rgb: 132,90,223`). Powers `/Agent/dashboard`, `/allFlight`, `/Banks/*`, `/ledger`, `/Profile`, `/Announcements`, and `/UmrahPackages/Bookings`. |
| **`newfront-app.css`** | `/public/newfront/app.css` | `85,591 B` | `3,009` | **Custom "Travel Network — Combined Master Stylesheet"** (built by **TheCubixSolution**). `29` var decls / `22` unique tokens (`--brand: #08325e`, `--accent: #F4A62A`, `Plus Jakarta Sans`). Powers `/Agent/login`, `/Agent`, `/flight_listing`, and `/traveller-details`. |
| **`newfront-result.css`** | `/public/newfront/result.css?v2.1` | `22,504 B` | `291` | Custom `280px 1fr` CSS Grid results & filter sidebar stylesheet for `/flight_listing` and `/traveller-details` (paired with `newfront-app.css`). |
| **`newfront-footer.css`** | `/public/newfront/footer.css?v=22` | `9,135 B` | `395` | Custom deep-navy (`#08325e`) footer layout for all `newfront` pages (carrying *"Copyright ... Travel Network ... Developed by TheCubixSolution"*). |
| **`custom-switcher.min.js`** | `/public/assets/js/custom-switcher.min.js` | `47,650 B` | `1,124` | Unmodified **Ynex** theme-switcher engine (`11` functions: `switcherClick`, `ltrFn`, `rtlFn`, `lightFn`, `darkFn`, `verticalFn`, `horizontalClickFn`, `ResetAllFn`, `updateColors`, `localStorageBackup2`). |
| **`defaultmenu.min.js`** | `/public/assets/js/defaultmenu.min.js` | `46,742 B` | `1,346` | Unmodified **Ynex** responsive sidebar/submenu controller (`27` functions: `ResizeMenu`, `toggleSidemenu`, `closedSidemenuFn`, `iconOverayFn`, `doubletFn`, `setNavActive`, `slideClick`, etc.). |
| **`custom.js`** | `/public/assets/js/custom.js` | `17,645 B` | `537` | **Ynex** base UI behaviors (`hideLoader`, `toggleTheme`, `openFullscreen`, Bootstrap tooltips/popovers, Choices/Pickr bindings). |
| **`crm-dashboard.js`** | `/public/assets/js/crm-dashboard.js` | `17,227 B` | `711` | **Unmodified Ynex CRM demo charts** (`crmtotalCustomers`, `revenueAnalytics`, `crmProfitsearned`, `leads` — ApexCharts radialBar `series: [48]` loaded globally on `/Agent/dashboard` even though real charts come from inline `script[1]`!). |
| **`main.js`** | `/public/assets/js/main.js` | `10,787 B` | `278` | **Ynex** pre-paint `localStorageBackup()` restoring `ynexdarktheme`, `ynexrtl`, `ynexlayout`, `primaryRGB`, and `bodyBgRGB` into `<html data-theme-mode>`. |
| **`select2.js`** | `/public/assets/js/select2.js` | `6,574 B` | `212` | **Ynex** Select2 initializer (`formatState`, `selectClient` — notice duplicate function declarations in the same file!). |
| **`datatables.js`** | `/public/assets/js/datatables.js` | `3,485 B` | `134` | **Ynex** jQuery DataTables initializer (`#datatable-basic`, `pageLength: 10`, responsive/export configs). |
| **`sticky.js`** | `/public/assets/js/sticky.js` | `448 B` | `18` | **Ynex** scroll listener adding `.sticky-pin` to `#sidebar` at `window.scrollY >= 75`. |

### 1.2 `travelnetwork.pk` Sister-Domain Script (`captures/sister/travelnetwork-main.js`)
- **`/js/main.js`** (`5,896 B`, `221` lines): Classic jQuery `1.12.0` + Bootstrap `3.3.7` template script initializing `meanmenu` (`767px`), `WOW.js`, `imagesLoaded` + `Isotope` masonry gallery filtering (`.htc__portfolio__container`), sticky header (`scrollTop >= 245`), `scrollUp`, `counterUp`, two `owlCarousel` sliders (`.slider-activetion-wrap` & `.testimonial__carousel__active`), and `[data-countdown]` special tour timers. Zero API calls.

### 1.3 Vendor & Template Fingerprint Summary
- **Agency / Developer Fingerprint**: Footer credits **TheCubixSolution** (`https://thecubixsolutions.com`).
- **Four-Layer Template Archeology**:
  1. **Custom `newfront`** (`app.css`, `result.css`, `footer.css`, `booking-timer.js`) — modern custom search & booking frontend (note code comment in `/flight_listing`: `/* NDC / GDS CHANNEL DETECTION (ported from TNT) */`).
  2. **Spruko `Ynex`** — commercial Laravel/Bootstrap 5 admin template; `404` page even preserves an **HTTrack mirror comment**: `<!-- Mirrored from preview.sprukomarket.com/blazor/webapp/server/mudblazor/ynex/dist/html/401-error.html by HTTrack Website Copier/3.x [XR&CO'2014], Tue, 14 Apr 2026 01:28:46 GMT -->`!
  3. **Egens Lab `Gofly`** — commercial tour template (`1.04 MB` CSS) left behind on `/Agent/Flights/index` (`dFlight Search Engine`).
  4. **Legacy `travelnetwork.pk`** — 2017-era Bootstrap `3.3.7` + jQuery `1.12.0` + Modernizr `2.8.3` brochure template (`has-theme` / `htc__*` classes).

---

## 2. CSS Custom Properties & Design Token Systems

### 2.1 Active Storefront Tokens (`newfront-app.css` — `22` Unique Variables)
```css
:root {
  --brand: #08325e;          /* Primary deep Travel Network navy */
  --brand-dark: #06274b;     --brand-light: #0d4480;
  --accent: #F4A62A;         /* Amber/gold CTA & highlight */
  --accent-dark: #C97F0B;    --accent-soft: #FFF4DC;
  --success: #1A7F43;        --danger: #C0392B;
  --ink: #16213E;            --muted: #6B7794;
  --line: #E4E9F2;           --bg: #F5F8FC;          --white: #fff;
  --shadow: 0 18px 50px rgba(11, 61, 145, .16);
  --shadow-lg: 0 30px 80px rgba(8, 50, 94, .28);
  --font: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --radius: 16px;  --radius-lg: 24px;  --wrap: 1680px;  --wrap-head: 1680px;
}
```

### 2.2 Back-Office Admin Tokens (`portal-styles.min.css` — `461` Declarations / `115` Unique)
- Default Ynex purple theme (`--primary-rgb: 132,90,223`, `--secondary-rgb: 35,183,229`, `--body-bg-rgb: 240,241,247`, `--default-font-family: "Inter", sans-serif`), overridden inline on SweetAlert buttons to `rgb(0, 24, 61)` to roughly match `#08325e`.

### 2.3 Legacy Gofly Tokens (`front-style.css` — `23` Unique)
- `--primary-color1: #08325e`, `--primary-color2: #0EA9D0`, `--primary-color3: #285340`, `--primary-color4: #1B2072`, `--font-poppins`, `--font-roboto`, `--font-courgette`, `--font-billy-ohio`.

---

## 3. Deep Inline JavaScript Engine Dissection

Because `travelsnetwork.pk` has no JS build step, **all core business logic lives inside large inline `<script>` blocks** embedded directly in Blade views:

### 3.1 `/flight_listing` Search Aggregator Engine (`104,583 B` Inline JS — `90` Functions)

1. **Bootstrap Globals**:
   - `window.REVIEW_URL_TPL = 'https://travelsnetwork.pk/traveller-details/__ITR__/__ITID__/__SRC__/__FARE_TYPE__'`
   - `window.TP_URL` (`/travelPortSearch`), `AB_URL` (`/airBlueSearch`), `PIA_URL` (`/piaSearch`), `AIRSIAL_URL` (`/airSialSearch`), `ONEAPI_URL` (`/oneapiSearch`), `FLYDUBAI_URL` (`/flyDubaiSearch`), `ONEAPI_EXPAND_TPL` (`/oneapiExpandFares/__ITID__`), `STATUS_URL` (`/search/status`), `window.ITR`, `window.SEARCH_TOKEN`, `window.TOKEN_VALID`.
2. **Parallel 6-Provider AJAX Orchestrator (`fetchAllSourcesParallel()` & `fetchSource()`)**:
   - Fires `Promise.all` across all `6` provider endpoints simultaneously via `$.ajax({ url: withToken(url), type: 'GET', dataType: 'json', timeout: 120000, headers: { 'X-Search-Token': token, 'X-Requested-With': 'XMLHttpRequest' } })`.
   - Marks fake progress milestones at `800 ms` (`step1`), `2,200 ms` (`step2`), and `3,800 ms` (`step3`).
   - As each provider resolves, appends `r.response.itineraries` (tagging `it.source = r.name`) into `merged`, copies to `ITIN`, and calls **`renderResultsPartial()`** progressively so faster feeds (e.g., AirSial `1.9s`, PIA `2.3s`) appear before slower Travelport (`4.4–5.4s`) finishes.
   - Detects token expiry on `HTTP 409`, `HTTP 410`, or `responseJSON.expired === true` (if all `6` expire, renders *"Search expired — Please start a new search"*).
3. **Channel Classifier (`channelOf(it)` — `"ported from TNT"`)**:
   - Hardcodes `airblue` and `pia` -> `'GDS'`, `oneapi` -> `'NDC'`, and inspects `it.ContentSource || it.contentSource || it.content_source` (case-insensitive) for Travelport (`'GDS'` vs `'NDC'`).
4. **Fare Normalization, Filtering, Sorting & Pagination (`ST`)**:
   - **`normalizeFares(it)`**: Unifies `it.fares` (Travelport/PIA) and `it.matchedFares` (AirBlue/AirSial) and sorts ascending by `a.total - b.total`.
   - **Sort Modes (`sortItineraries`)**: `price` (cheapest), `fast` (shortest total duration), `dep` (earliest departure ISO), `arr` (earliest arrival ISO).
   - **Faceted Filters (`buildFilters` / `passes`)**: Max price slider (`ST.filters.maxPrice`), Stops (`0`, `1`, `2+`), Departure/Return time-of-day buckets (`bucketOf`), Airlines (`carrierName` + logos from `https://pics.avs.io/120/120/{IATA}.png`), Branded fare names, **GDS vs NDC channel**, and `6` amenity checkboxes (`hasBaggageOnly`, `refundableOnly`, `changeableOnly`, `hasMealsOnly`, `hasSeatOnly`, `hasWifiOnly`).
   - **Lazy OneAPI Fare Expansion (`expandOneapiFares($card)`)**: When `isOneapiNotExpanded(it)` is true, opening the card fetches `GET /oneapiExpandFares/{itineraryId}?token=` and hydrates its fare cards dynamically.
   - **Fare-to-Booking URL Builder (`fareCardHTML` & `makeReviewUrl`)**:
     ```js
     var index2 = index;
     if (it.source === 'airblue' || it.source === 'airsial' || it.source === 'flydubai' || it.source === 'oneapi')
       index2 = fare.raw.combinabilityCode;
     bookUrl = makeReviewUrl(it.itineraryId, it.source, index2);
     ```
     *(Crucially: Travelport & PIA use numeric `index` `0..N`, while AirBlue/AirSial/FlyDubai/OneAPI use `combinabilityCode`!)*

### 3.2 `/Agent` Flight Search Home (`57,902 B` Inline JS — `41` Functions)
- Airport autocomplete with `220 ms` debounce (`serverSearch` -> `GET /ajax/airports?q=`) + country flags from `https://flagcdn.com/w40/{cc}.png`.
- Date-picker lowest-fare overlay calling `GET /calendarFares?from=&to=&start_date=&end_date=`.
- **Automatic Geolocation Route Pre-Fill (`detectUserCity`)**: Calls external `https://api.bigdatacloud.net/data/reverse-geocode-client` to detect the agent's city and pre-populate the departure airport.
- Submits `#flightForm` via `POST /loading` and redirects to `response.redirect` (`/flight_listing?token=<32hex>`).

### 3.3 `/traveller-details` Booking Form Engine (`43,516 B` Inline JS — `40` Functions)
- **Hidden Form Fields (`8` total)**: Two `_token` inputs (logout form + `#travellerForm`), `action_type = "continue_hold"`, `ticketType = "SITO"`, `agent_phone` (`#agentPhoneFull`), `agent_sim_operator` (`#agentSimOperator`), `client_phone` (`#clientPhoneFull`), `client_sim_operator` (`#clientSimOperator`).
- **10-Minute Session Timer**: `window.TOKEN_EXPIRES_AT` (PKT ISO `+05:00`) driven by `/public/newfront/booking-timer.js`.
- **Passport Expiry Enforcement**: `window.PASSPORT_EXPIRY_MIN` (`today + 6 months`) enforced via `ensureExpiryAfterSixMonths()`.
- **Hidden Client-Side MRZ Passport OCR Scanner (`tesseract.js@5`)**: Loads full `https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js` and implements a `~25`-function ICAO 9303 TD3 MRZ parser (`getMrzWorker`, `findMrzPairs`, `checkDigit`, `parseMRZ`, `levenshtein`, `applyVisualNames`, `fillPassengerCard`) with drag-and-drop support — **yet the trigger button is hidden via `class="scan-passport-btn d-none"`**!
- **Pakistan & UAE SIM Network Operator Detector**: Pairs `intl-tel-input@17.0.8` with `detectPakistanSimOperator()` (Jazz/Zong/Telenor/Ufone/SCOM prefixes `300`–`355`) and `detectUaeSimOperator()` (Etisalat/du prefixes), writing the detected carrier into hidden `agent_sim_operator` and `client_sim_operator` fields.

### 3.4 Back-Office Inline Scripts (`/Agent/dashboard`, `/allFlight`, `/addPayment`)
- **`/Agent/dashboard` (`8,374 B`)**: Renders `3` **ApexCharts** (`#agentBookingChart` line chart hydrated via `GET /agent/dashboard/chart-data`, `#agentBookingStatusChart` donut, `#agentMonthlyTrendChart`).
- **`/Agent/Flights/allFlight` (`4,552 B` + `1,711 B`)**: Auto-runs `runBulkExpire(true)` -> `GET /getExpireTime` on load (guarded by `bulkRunning` / `bulkAutoDone`), plus clickable `.stat-card` status filters submitting `#filterForm`.
- **`/Agent/Banks/addPayment` (`18,872 B`)**: Handles `POST /Agent/Banks/generatePSID`, copy-to-clipboard buttons, toast notifications, PSID modal (`showPSIDModal`), and `GET /Agent/Banks/getAgentPSIDs` table hydration (`Paid` / `Unpaid` / `Expired` badges, `amount_wid_date` / `amount_ad_date`).
- **Global Session Scripts**: `848 B` `refreshCsrfToken()` polling `GET /refresh-csrf` every `900,000 ms` (`15 min`), and `1,701 B` SweetAlert2 inactivity popup (`3,600,000 ms`).

---

## 4. Third-Party CDNs, Libraries & External Telemetry

| External Origin / Library | Loaded On | Purpose & Telemetry Note |
| :--- | :--- | :--- |
| **`static.cloudflareinsights.com/beacon.min.js`** | Both `travelsnetwork.pk` & `travelnetwork.pk` | Cloudflare Web Analytics beacon (two distinct token hashes across the two domains). |
| **`pics.avs.io/120/120/{IATA}.png`** | `/flight_listing` | Aviasales CDN airline logos (receives `Referer` with `?token=` due to missing `Referrer-Policy`!). |
| **`flagcdn.com/w40/{cc}.png`** | `/Agent`, `/flight_listing` | Country flags for airport autocomplete. |
| **`api.bigdatacloud.net/data/reverse-geocode-client`** | `/Agent` | Client-side IP/geolocation reverse geocoding to auto-fill origin airport. |
| **`cdn.jsdelivr.net/npm/tesseract.js@5`** | `/traveller-details` | Client-side WASM OCR engine loaded even though `.scan-passport-btn` is `d-none`. |
| **`cdnjs.cloudflare.com/ajax/libs/intl-tel-input/17.0.8`** | `/traveller-details` | International phone formatting & validation. |
| **`cdn.jsdelivr.net/npm/sweetalert2@11`** | `/Agent/*` (Ynex) | Modals, toasts, inactivity warning. |
| **`fonts.googleapis.com`** (`Plus Jakarta Sans`, `Inter`, `Montserrat`) | All `travelsnetwork.pk` pages | Web fonts. |
| **`cdnjs.cloudflare.com`** (`Font Awesome 6.5.1/6.5.2`, `Boxicons 2.1.4`) + **`code.jquery.com`** (`jQuery 3.7.1`) | `travelsnetwork.pk` | Icons & core DOM library. |
| **`maxcdn.bootstrapcdn.com/bootstrap/3.3.7`** + `/cdn-cgi/scripts/.../rocket-loader.min.js` | `travelnetwork.pk` | Legacy Bootstrap 3 CSS/JS + Cloudflare Rocket Loader. |

---

## 5. Catalog of 12 Verified Frontend Bugs, Template Artifacts & Quirks

| # | Location | Verified Defect / Quirk |
| :-: | :--- | :--- |
| **1** | `/flight_listing` (`fareCardHTML`, L1579) | **Hardcoded Meal-Included Lie Bug**: `(lf.meals ? 'Meal included' : 'Meal included')` — **both ternary branches output `'Meal included'`**! Even no-meal fares (`lf.meals === false`, e.g., Saudia `ECO Basic` & AirSial `NIL BAGGAGE`) falsely display *"Meal included"* to B2B agents. |
| **2** | `/Agent/dashboard` (`<head>`) | **Unrendered Blade Syntax in `<link href>`**: `https://travelsnetwork.pk/public/assets/libs/prismjs/themes/prism-coy.min.css) }}` — broken Laravel Blade closing `) }}` causes a `404` stylesheet request on every admin page. |
| **3** | `/Agent/login` | **Duplicate jQuery 3.7.1 Load**: Loads both local `/public/front/assets/js/jquery-3.7.1.min.js` AND `https://code.jquery.com/jquery-3.7.1.min.js` on the same page. |
| **4** | `newfront` pages (`/Agent`, `/login`, `/flight_listing`, `/traveller-details`) | **Trailing Spaces in CSS `href` Attributes**: `href="https://travelsnetwork.pk/public/newfront/app.css "` and `footer.css?v=22 ` and `result.css?v2.1 ` include literal trailing whitespace. |
| **5** | `/traveller-details` (`airblue`, `pia`, `airsial`) | **Silent `0 RS` Checkout Bug**: Mismatched `fareIndex` renders `HTTP 200 OK` with empty flight summary and `Grand Total: 0 RS` instead of an error state; non-numeric Travelport keys crash with `HTTP 500` Ignition trace. |
| **6** | `/Agent/*` (`script[0]`, `1,701 B`) | **Mislabeled Inactivity Timer + Broken GET Logout**: `const timeLimit = 3600000; // 5 Minutes in milliseconds (Testing ke liye 5000 )` is actually `60` minutes, and its Cancel button navigates via `GET /Agent/logout` instead of submitting `POST #logout-form`. |
| **7** | `/robots.txt` & `/sitemap.xml` (`404` HTML) | **HTTrack Mirror Artifact & Broken Back Button**: Embeds `<!-- Mirrored from preview.sprukomarket.com/.../ynex/dist/html/401-error.html by HTTrack Website Copier/3.x ... -->` and links `"BACK TO HOME"` to non-existent relative `href="index.html"`. |
| **8** | `/Agent/Flights/index` (`d-none`) | **Title Typo & Unedited Gofly Demo Content**: `<title>dFlight Search Engine | Travel-Network-Live</title>` renders stock demo destinations (`Bali Paradaise`, `Cox's Bazar`, `Sao Paulo`, `POKHARA`). |
| **9** | `/traveller-details` | **Dead Weight WASM OCR Bundle**: Downloads `tesseract.js@5` on every booking page while the scanner button is permanently hidden (`class="scan-passport-btn d-none"`). |
| **10** | `/Agent` header & footer | **Malformed WhatsApp Link & Duplicate Social Links**: Support links point to `https://wa.me/03116667424` (missing `+92` country code; local `03xx` format fails in WhatsApp international routing), and all `4` social icons in the footer link identically to `https://www.facebook.com/`. |
| **11** | `/groups`, `/flights`, `/hotels`, `/visa`, `/ourTeam`, `/aboutUs`, `/contactUs` | **Production Lorem Ipsum & Fake New York Address**: `5` pages serve identical `22 KB` Latin filler (`ourTeam` heading says `"Flight Tickets"`); `contactUs` prints **`25/B Milford, New York, USA`** and **`+2 123 4565 789`** above the real Faisalabad footer! |
| **12** | `travelnetwork.pk` (`/`, `/packages`, `/about`, `/contact`) | **Legacy Template Decay**: Footer has broken comment artifact `_ --> API Docs` linking to 404 Fern docs; `/packages` has `"21 DYAS"`, Makkah text copy-pasted onto `"Turkey"`, and `"asdasdasd"` on `"Austria"`; `/about` lists placeholder team `"anika mollik"`, `"jon smith"`, `"kolince jon"`; `/contact` has `"Your Nme*"` and `"Type Your Massage..."`. |
