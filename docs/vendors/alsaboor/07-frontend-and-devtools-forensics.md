# 07 — Frontend Architecture, White-Label Contamination & DevTools Forensics

> **Scope**: Complete offline dissection of Al-Saboor's dual-PHP frontend stack (`PHP/5.6.40` Journey Online ERP vs `PHP/8.5.14` Gondal Viaggi Sabre GDS engine), captured `js/scripts.js` (`5,299 B`), inline script engines across `/all-departure-umrah.php` (`56.8 KB`), `/flights/index.php` (`220.6 KB`), `/flights/snrd.php` (`362.2 KB`), and `/flights/booking_detail.php` (`124.1 KB`), **`6`-agency white-label contamination archaeology**, all **`45` external third-party hosts**, the **Tesseract.js v5 Passport MRZ OCR scanner**, and **`14` verified frontend/upstream bugs (`ASB-BUG-01`–`ASB-BUG-14`)**.

---

## 1. Dual-Runtime Frontend Stack & Script Weight Profile

Rather than shipping modern bundled JS modules, Al-Saboor embeds **massive server-rendered inline `<script>` payloads** alongside contradictory multi-version CDN libraries:

| Surface / Capture | Runtime | HTML Bytes | Ext JS | CSS/Links | Inline `<script>` Count & Bytes | Core Frontend Technologies & Notable Findings |
| :--- | :---: | --: | :-: | :-: | :---: | :--- |
| `/agent-login.php` | `PHP/5.6.40` | `67,582` | `16` | `16` | `2` (`3,184 B`) | Bootslander + `Geist` font + Bootstrap 4 & 5 + 2 jQuery versions (`3.2.1 slim` + `3.1.0`) + commented Google reCAPTCHA + `getbutton.io` WhatsApp widget. |
| `/index.php` | `PHP/5.6.40` | `58,242` | `4` | `18` | `2` (`3,395 B`) | `Geist` + Bootstrap `5.3.0-alpha1` + AOS `2.3.1` + Swiper 11 + Pexels hero `<video poster="assets/assets-new/img/kpt-main.png">` + `alsaqibtravels.com` image hotlink. |
| **`/all-departure-umrah.php`** | `PHP/5.6.40` | **`749,297`** | **`18`** | `17` | `6` (**`56,838 B`**) | Book Your Travel (`css/style.css`, `js/scripts.js` `5,299 B` [190 lines]) + **5 conflicting jQuery builds + 4 jQuery UI builds** + Moment `2.10.3` + `b2b-kpttravels.com` loader GIF + `86` duplicated `<article>` cards (`43` desktop + `43` mobile). |
| `/compact_view.php` | `PHP/5.6.40` | `160,530` | `18` | `17` | — | Tabular `59`-row view sharing the same modal JS & `b2b-kpttravels.com` loader GIF. |
| `/package2/index-v2.php` | `PHP/5.6.40` | `77,043` | `2` | `10` | `4` (`16,313 B`) | Cleanest PHP 5.6 shell; client-side `#markupAmount` (`PKR`) box + `#packageSearch`; leaks `https://b2b-kpttravels.com` in JSON-LD `Organization` schema. |
| `/package/index.php` | `PHP/5.6.40` | `70,551` | **`19`** | **`24`** | `1` (`4,612 B`) | Extreme legacy bloat (Bootstrap `4.0.0` + `5.3.0` + vendor copy, `2` jQueries, Google Analytics `G-NTPV70YV4M`, `upsky.pk` comments, `<title>Umrah Packages - KPT</title>`). |
| `/newusers/user_ledger.php` | `PHP/5.6.40` | `25,965` | **`20`** | `7` | `4` (`1,570 B`) | AdminLTE `3.1.0` + DataTables `1.10.25` + Select2 `4.1.0-beta.1` + **CesiumJS `1.78` 3D WebGL Globe** loaded on an accounting ledger page! |
| **`/flights/index.php`** | **`PHP/8.5.14`** | **`723,879`** | `8` | `18` | `18` (**`220,588 B`**) | Gondal Viaggi (`gv-*` CSS, `1,238` hits!) + jQuery `3.7.1` + `js/vendors.js` + `js/main.js?v=1.0.3` + DateRangePicker + Select2 `4.1.0-rc.0` + FlipClock + Tawk.to live chat + `169` airlines / `20` airports embedded inline. |
| **`/flights/snrd.php?s_id=1`** | **`PHP/8.5.14`** | **`815,123`** | `11` | `16` | `26` (**`362,181 B`**) | **`<head>` pre-fired `window.__snrdEarlySabrePromise`** (`fetch('ajax_sabre_search.php')`) + `intl-tel-input 25.3.2` + `snrd_flight_cards.css` + `8` explicitly `"disabled"` direct NDC/LCC adapters + Screen Markup widget (`%` or `PKR`). |
| **`/flights/booking_detail.php`** | **`PHP/8.5.14`** | **`292,363`** | `7` | `14` | `14` (**`124,090 B`**) | Checkout (`css/booking-checkout.css?v=1.0.9`) + **`62` form controls** + lazy-loaded **Tesseract.js v5** client-side Passport MRZ OCR scanner (`72` `mrz` / `15` `tesseract` hits). |

---

## 2. Six-Agency Multi-Vendor White-Label Contamination Archaeology

Cross-referencing all `59` captures reveals one of the most heavily cross-contaminated white-label travel portals in Pakistan — exhibiting verbatim code, HTML titles, hotlinked assets, JSON-LD metadata, and active redirects from **six other travel agencies** plus the ERP vendor:

| Contaminating Entity | Affected Al-Saboor Route(s) | Verbatim Forensic Evidence |
| :--- | :--- | :--- |
| **1. Gondal Viaggi** *(White-Label GDS Engine)* | `/flights/flightBookingDashboard.php`, `/flights/index.php`, `/flights/snrd.php`, `/flights/all_bookings.php`, `/flights/booking_detail.php` | `<title>Gondal Viaggi -Travels</title>` (`flightBookingDashboard.php`); CSS header `/* ===== GONDAL VIAGGI — MODERN B2B AGENT HEADER ===== */`; `--gv-primary: #254088`; `1,238` `gv-*` class occurrences on `/flights/index.php`. |
| **2. KPT Travels / Kahror Pacca (`b2b-kpttravels.com`)** | `/index.php`, `/all-departure-umrah.php`, `/compact_view.php`, `POST /ajax_view_detail.php`, `/package2/index.php`, `/package2/index-v2.php`, `/package/index.php`, `/newusers/view_received.php` | - `/index.php`: Hero video `poster="assets/assets-new/img/kpt-main.png"`<br>- `/all-departure-umrah.php` & `/compact_view.php`: Hotlinks **`https://b2b-kpttravels.com/assets/img/loader-plane.gif`**<br>- `/package2/index.php` & `index-v2.php`: JSON-LD `Organization` says `"name": "Alsaboor Travels"` but **`"url": "https://b2b-kpttravels.com"`** & **`"logo": "https://b2b-kpttravels.com/assets/assets-new/img/logo.png"`**!<br>- `/package/index.php`: `<title>Umrah Packages - KPT</title>`<br>- `/newusers/view_received.php`: `<title>Kahror Pacca Travels Pakistan</title>`<br>- `POST /ajax_view_detail.php`: `<img src="assets/img/airline-logo/saudia.jpeg" alt="Kahror Pacca">` |
| **3. UpSky (`upsky.pk`)** | `/contact-us.php`, `/package/index.php` | - `/contact-us.php`: Prints **`support@upsky.pk`** in visible card body!<br>- `/package/index.php`: Commented `https://upsky.pk/assets/assets-new/img/new-logo.png`, `Online Portal \| Upsky`, Faisalabad `kohinoor plaza` address, UpSky Instagram URL, `Copyright 2023 upsky.pk`, and **Google Analytics `G-NTPV70YV4M`** (identical GA ID found on KPT's `/package/index.php`!). |
| **4. Fly-Etimad (`flyetimad.pk`)** | `/about-us.php`, `/contact-us.php`, `/newusers/all-hotelbooking.php`, `/newusers/all-visabooking.php`, `/all-visas.php` | - `<title>About Us - Fly Etimad</title>` + `"Book Hotels worlwide with Fly Etimad"` + Latin Lorem Ipsum<br>- `<title>Contact Us - Fly Etimad</title>` + `"Contact Us Fly Etimad Online Portal"`<br>- `<title>Fly-Etimad</title>` on both `all-hotelbooking.php` and `all-visabooking.php`<br>- `/all-visas.php`: Hotlinks `https://flyetimad.pk/assets/img/visa.gif` |
| **5. Agent1 (`agent1.pk`)** | `/all-visas.php`, `/all-departure-umrah.php`, `/all-departure.php`, `/contact-us.php` | - `/all-visas.php`: `<title>All Visas Suppliers Rates at Agent1 \| Best B2b Marketplace for Travel Agents</title>`, `alt="Agent1"`, AND active JS redirect **`window.location.href = "https://agent1.pk/all-visas.php"`**!<br>- Commented `https://www.Agent1.pk/theme-assets/assets/css/jquery-ui_new.css`, `AGENT1 \| Available Airline Groups`, and `res@Agent1.pk`. |
| **6. Al-Saqib Travels (`alsaqibtravels.com`)** | `/index.php` | Hotlinks **`https://alsaqibtravels.com/assets/img/makkah-card.jpg`** for the Umrah Group Tickets hero card (`SEC-07`). |
| **ERP Originator (`journeyonline.pk` / `evoucher.pk`)** | Footer across Shells A, B, C | `Designed and Developed by Journey Online \| For Travel Agency Accounts Software Evoucher.pk` (`journeyonline.pk`, `evoucher.pk`). |

---

## 3. External CDN & Third-Party Host Audit (`45` Unique Hosts)

Across the `59` captures, Al-Saboor loads or references **`45` external hostnames**:
- **Core JS/CSS CDNs**: `cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `code.jquery.com`, `ajax.googleapis.com`, `cdn.datatables.net`, `maxcdn.bootstrapcdn.com`, `unpkg.com`, `use.fontawesome.com`, `fonts.googleapis.com`, `fonts.gstatic.com`.
- **Media, Flags, Chat & Widgets**: `images.kiwi.com` (airline tail logos), `flagcdn.com` (airport country flags), `images.pexels.com` / `www.pexels.com` (hero video download stream `19820804`), `images.unsplash.com`, `img.icons8.com`, `embed.tawk.to` (live chat on `/flights/index.php` & `/flights/flightBookingDashboard.php`), `www.google.com` (reCAPTCHA), `www.googletagmanager.com` / `www.google-analytics.com` (`G-NTPV70YV4M` on `/package/index.php`), `wa.me`, `www.youtube.com`, `www.facebook.com`, `www.instagram.com`, `www.linkedin.com`, `x.com`.
- **Contaminated Third-Party Travel Domains**: `b2b-kpttravels.com`, `upsky.pk`, `flyetimad.pk`, `agent1.pk`, `www.agent1.pk`, `alsaqibtravels.com`, `journeyonline.pk`, `evoucher.pk`.
- **Extreme Dependency Bloat Highlights**:
  - **`5` Conflicting jQuery Versions + `4` jQuery UI Builds on `/all-departure-umrah.php`**: Simultaneously loads `jquery-3.6.0.js`, local `js/jquery.js`, `jquery-3.2.1.slim.min.js`, `jquery/3.1.0/jquery.min.js`, and `jquery/2.1.1/jquery.min.js`, plus jQuery UI `1.13.0`, local `js/jquery-ui.min.js`, `1.11.4`, and `1.12.1`!
  - **`CesiumJS 1.78` on `/newusers/user_ledger.php`**: Loads `https://ajax.googleapis.com/ajax/libs/cesiumjs/1.78/Build/Cesium/Cesium.js` (a multi-megabyte 3D WebGL Earth rendering engine) inside a plain accounting table!

---

## 4. Deep Dissection of Primary Interactive Engines

### 4.1 `/all-departure-umrah.php` (`749 KB`) — DOM Duplication & Mobile Time-Rounding Bug

- **Dual Desktop + Mobile Rendering (`86` `<article>` Nodes)**: PHP outputs every one of the `43` Umrah blocks **twice** — first inside a desktop `.lap` card (`<article class="full-width departure" data-sector="LHE|MUX|ISB">`) and immediately again inside a mobile card (`<article class="one-third departure" data-sector="UMRAH GROUP">`).
- **Root Cause of `43 / 43` Mobile Time Rounding (`ASB-BUG-01`)**: The desktop renderer formats exact departure/arrival times (`01:35` / `05:15` on `SV739`, `16:35` / `19:55` on `SV801`), whereas the mobile PHP template casts or truncates minutes to `00` (`0100` / `0500`, `1600` / `1900`), causing **`100%` (`43 / 43`) time distortion** on mobile DOM cards! Any scraper that iterates all `article.departure` elements without filtering out `data-sector="UMRAH GROUP"` (or `.one-third`) will both double-count inventory and corrupt flight schedules by up to `55` minutes.
- **Modal Checkout (`#form_submit` → `POST /ajax-book1.php`)**: Calls `POST /ajax_view_detail.php` twice (`test=seats` → `"1"`, `testing=tabel` → card HTML), enforces `1–5` seats (`max="5"`), validates `Child <= 4380d` and `Infant <= 730d`, and contains an HTML attribute typo `minlenght="10"` on every dynamically generated DOB input.

### 4.2 `/flights/snrd.php` (`815 KB`) — `<head>` Early Sabre Fetch & 8 Disabled Adapters

- **Early-Fetch Latency Optimization**: At the very top of `<head>`, `snrd.php` immediately fires `window.__snrdEarlySabrePromise = fetch('ajax_sabre_search.php', { method: 'POST', credentials: 'same-origin', ... })` so the `~3.97s` upstream Sabre Bargain Finder Max / Sabre Offer call runs in parallel while the browser parses `815 KB` of CSS/HTML/JS!
- **Provider Feature Flags**: `sabre_ajax_call = "not"` (active) and `sb_alt_ajax_call = "lazy"` (loaded on demand), while **`8` direct airline/NDC flags are hardcoded `"disabled"`** (`pia_ndc_ajax_call`, `pia_ajax_call`, `blue_ajax_call`, `air_arabia_ajax_call`, `al_jazeera_ajax_call`, `fly_ajax_call`, `em_ajax_call`, `tk_ajax_call`). Commented code (`const ALL_APIS = [..., 'travelport', ...]`) shows Gondal Viaggi's upstream template originally supported Travelport too.
- **Client-Side Screen Markup & Currency Switch**: Agents can enter a display-only markup (`%` or fixed `PKR`, e.g. `5%` or `2000`) in the header dropdown and switch session display currency via `POST /flights/set_currency.php` (reloads page on `"success"`).

### 4.3 `/flights/booking_detail.php` (`292 KB`) — Built-In `Tesseract.js v5` Passport MRZ OCR Scanner

- A standout modern feature of the Gondal Viaggi checkout shell is its **100% client-side Passport MRZ OCR scanner** (`124 KB` inline JS, `72` `mrz` / `15` `tesseract` hits):
  1. Lazily injects `https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js` on first passport photo upload (`ensureTesseractLoaded()`).
  2. Crops and detects the two-line ICAO 9303 MRZ band via `detectMrzBands(baseCanvas)`, pads a **`24px` white quiet-zone border** around the MRZ crop for Tesseract accuracy, runs `Tesseract.createWorker`, validates ICAO check digits (`mrzCharVal`, `mrzCheckDigit`), cleans names (`cleanMrzName`, `extractBestMrzFromText`), and auto-populates passenger surname, given name, passport number, DOB, expiry, nationality, and gender.

---

## 5. Comprehensive Frontend & Upstream Data Bug Registry (`ASB-BUG-01` – `ASB-BUG-14`)

| Bug ID | Severity | Surface | Forensic Root Cause & Sync / UX Impact |
| :--- | :---: | :--- | :--- |
| **`ASB-BUG-01`** | **High** | `/all-departure-umrah.php` (mobile DOM) | **`43 / 43` Mobile DOM Time-Rounding Corruption**: Mobile cards (`article.one-third`, `data-sector="UMRAH GROUP"`) strip minutes to `00` (`01:35` → `0100`, `16:35` → `1600`, `11:25` → `1100`). Parsers MUST target desktop DOM exclusively. |
| **`ASB-BUG-02`** | **High** | `/all-departure-umrah.php` (`43 / 43` blocks) | **`1 PKR` Child & Infant Placeholder Price**: Every block sets `data-pchild="1"`, `data-child_pkr="1"`, `data-pinfant="1"`, `data-infant_pkr="1"`. Must sanitize `<= 100 PKR` to `null` before ingestion! |
| **`ASB-BUG-03`** | **High** | `/umrah_calculator.php` | **Authenticated `302` Auth-Loop**: Returns `HTTP 302 → /agent-login.php?red=1` even with a valid logged-in session; breaks calculator access and would trigger false session-expiry detection if used as a keep-alive probe. |
| **`ASB-BUG-04`** | **Medium** | `/all-departure-umrah.php` (`25 / 43` blocks) | **Bare Numeric Flight Numbers (`IDARA` 24/24 + `ROD` 1/19)**: Flight numbers omit the `SV` IATA prefix (`739/734`, `801/800`, `727/722`, `723/726`) — directly causing SAER's `SAER-EC-07` anomaly downstream. |
| **`ASB-BUG-05`** | **Medium** | `/flights/ajax_sabre_search.php` (`ET`, `EK`, `X1`, `QR`) | **Sabre Interline Carrier-Name Misattribution & Typos**: Interline itineraries starting on `PK 303`/`PK 305` (`ET 695/402`, `EK 2107/805`) display airline name **`"PIA"`** instead of validating carrier (`ET`/`EK`); `QR` is misspelled **`"Qatar Ailine"`** in the `169`-airline master DB; virtual/SalamAir code `X1` displays literal `"X1"`. |
| **`ASB-BUG-06`** | **Medium** | `/flights/index.php` & Gondal header/drawer | **Broken Missing-`../` Relative Nav Links & Landline WhatsApp Link**: Links inside `/flights/*` point to `all-departure.php`, `all-departure-umrah.php`, `compact_view.php`, `about-us.php`, and `contact-us.php` without `../` (resolving under `/flights/`), AND the 24/7 WhatsApp button points to **`https://wa.me/92423780065354`** (a Lahore landline range, not a WhatsApp mobile number!). |
| **`ASB-BUG-07`** | **Medium** | `/flights/all_bookings.php` & `/newusers/index.php` | **Broken Legacy Directory Paths**: `/flights/all_bookings.php` links to dead `../users/all-umrah_booking.php` & `../users/all-mofa-vouchers.php` (`404` because Al-Saboor uses `/newusers/`), includes misspelled `final_ticket_pirnt.php`, and `/newusers/index.php` links to `../../logout.php` (extra `../`). |
| **`ASB-BUG-08`** | **Medium** | `/package2/index.php` & `/package2/index-v2.php` | **KPT URL & Logo Leaked in JSON-LD `Organization` Schema**: Structured data declares `"name": "Alsaboor Travels"` with `"url": "https://b2b-kpttravels.com"` and `"logo": "https://b2b-kpttravels.com/assets/assets-new/img/logo.png"`. |
| **`ASB-BUG-09`** | **Medium** | `/all-visas.php` | **Active Third-Party JS Redirect to `agent1.pk`**: Contains unedited `window.location.href = "https://agent1.pk/all-visas.php"` alongside `Agent1` title and `flyetimad.pk/assets/img/visa.gif` hotlink. |
| **`ASB-BUG-10`** | **Low** | `/index.php`, `/about-us.php`, `/contact-us.php`, `/package/index.php`, `/newusers/*`, `/flights/flightBookingDashboard.php` | **6-Agency White-Label Contamination**: Unedited titles & copy across `Gondal Viaggi -Travels`, `Umrah Packages - KPT`, `Kahror Pacca Travels Pakistan`, `About Us - Fly Etimad`, `Contact Us - Fly Etimad`, `support@upsky.pk`, `kpt-main.png`, `alsaqibtravels.com` hotlink, and `G-NTPV70YV4M`. |
| **`ASB-BUG-11`** | **Low** | `/all-departure-umrah.php` | **5 Conflicting jQuery Builds + 4 jQuery UI Builds**: Loads 5 separate versions of jQuery (`3.6.0`, local, `3.2.1 slim`, `3.1.0`, `2.1.1`) and 4 jQuery UI builds on one `749 KB` page, risking plugin collision. |
| **`ASB-BUG-12`** | **Low** | `/newusers/user_ledger.php` | **`CesiumJS 1.78` Loaded on Accounting Ledger**: Unused 3D WebGL globe bundle loaded from Google CDN on an AdminLTE ledger table. |
| **`ASB-BUG-13`** | **Low** | `/all-departure.php`, `/all-departure-umrah.php`, `/compact_view.php` | **HTML Attribute Typo (`minlenght="10"`) & CSS Typo (`color:darkbluel`)**: Generated passenger DOB inputs misspell `minlength` as `minlenght="10"` (silently ignored by browsers), and mobile cards declare invalid `color:darkbluel`. |
| **`ASB-BUG-14`** | **Low** | `/newusers/bank-details.php`, `/newusers/pay_payments.php`, `/robots.txt`, `/sitemap.xml` | **Production Test Row & Missing Crawler Files**: Live bank dropdown and cards include **`Demo Bank | Mr Demo`** (`SEC-07`); `/robots.txt` and `/sitemap.xml` return `404`. |
