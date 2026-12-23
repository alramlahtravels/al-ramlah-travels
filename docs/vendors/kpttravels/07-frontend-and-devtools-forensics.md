# 07 — Frontend Architecture, Bundle Dissection & Upstream Bug Forensics

> **Scope**: Complete offline dissection of all **`11` captured custom JS/CSS bundles** (`captures/bundles/*`), inline `<script>`/`<style>` engines across `/package2/index.php` (`4.57 MB`), `/package/index.php` (`4.09 MB`), `/flights/index.php` (`537 KB`), and `confirm-*.php`, the **`136 KB` `kpttravels.com` static SPA**, all `39` external third-party hosts referenced across `76` captured assets, and **`12` verified frontend/upstream data bugs (`KPT-BUG-01`–`KPT-BUG-12`)**.

---

## 1. Complete Custom Bundle Manifest (`11 / 11` Captured Assets)

Every custom first-party JS and CSS asset served by `b2b-kpttravels.com` was captured and statically inspected:

| # | Captured Bundle | URL Path | HTTP | Bytes | Lines | Purpose, DNA & Key Findings |
| :-: | :--- | :--- | :---: | :---: | :---: | :--- |
| **1** | `flights_main.css` | `/flights/css/main.css?v=1.0.0` | `200` | `225,905` | `12,811` | GoTrip / Booking theme CSS for `/flights/*`; declares **`53` CSS custom properties** (`--font-primary: "Jost", sans-serif`, `--color-dark-1: #051036`, `--color-dark-2: #0D2857`, `--text-4`..`--text-80`) + DataTables & login utility blocks. |
| **2** | `css_style.css` | `/css/style.css` | `200` | `78,564` | `1,162` | Legacy **Book Your Travel** WordPress/HTML template CSS (`01 Reset` through `14 Footer`) shared across Journey Online portals (`upsky.pk`, `agent1.pk`, `flyetimad.pk`). |
| **3** | `flights_main.js` | `/flights/js/main.js?v=1.0.1` | `200` | `61,091` | `2,111` | Core `/flights/*` UI controller (**`66` functions**: `bootApp`, `initComponents`, `liveSearch`, `countChange`, `timeRangeSliderInit`, `priceRangeSliderInit`, `initMap`, `pieChart`, `lineChart`, `counter`) binding `.js-*` widgets. |
| **4** | `assets_new_style.css` | `/assets/assets-new/css/style.css` | `200` | `34,915` | `1,978` | **BootstrapMade `Bootslander`** marketing stylesheet re-skinned from teal `#1acc8d` to KPT orange `#f99f24` / `#F06723` and navy `#2D3192` (original colors commented out inline). |
| **5** | **`flights_fare_calendar.js`** | `/flights/fare_calendar.js?v=1` | `200` | `12,623` | `252` | **KPT Custom Overlay**: Wraps `daterangepicker.prototype.updateCalendars` (`13` functions: `iata`, `search`, `bucket`, `shownMonths`, `ensure`, `load`, `tiers`, `decorate`, `refresh`, `hook`) to fetch `ajax_fare_calendar.php`, cache route/month buckets, and color-code dates into cheap/average/expensive tiers. **Entirely documented in Roman Urdu comments!** |
| **6** | `jquery_calender.js` | `/jquery/calender.js?v=18` | `200` | `8,862` | `278` | Legacy hotel room/date widget (`Created by ashif on 7/4/15`; `7` functions: `addroom2..4`, `removeroom2..4`, `calcdate`). |
| **7** | `js_scripts.js` | `/js/scripts.js` | `200` | `5,299` | `191` | Legacy Book Your Travel UI helper (search tabs, mobile menu, uniform form elements, scroll-to-top, login lightbox, preloader). |
| **8** | `css_theme_blue.css` | `/css/theme-blue.css` | `200` | `3,022` | `57` | Blue accent override for legacy Journey Online storefront pages. |
| **9** | `css_custom.css` | `/css/custom.css` | `200` | `2,417` | `69` | Minor overrides; hotlinks a legacy Booking.com static map PNG (`//s-ec.bstatic.com/static/img/map_static_sr_agnostic/...`). |
| **10** | `js_search.js` | `/js/search.js` | `200` | `824` | `39` | Grid/list view toggle & jQuery UI star-rating helper for legacy listings. |
| **11** | `region_list_new_1.js` | `/homepage-inc/region_list_new_1.js?version=14` | **`404`** | `546` | `14` | **Broken `404` asset** still referenced in legacy HTML templates. |

---

## 2. Multi-Layer White-Label DNA & Roman Urdu Overlay Forensics

Static cross-referencing of all `76` captures exposes the exact archaeological layers of KPT's codebase:

1. **Core ERP Base — Journey Online (`journeyonline.pk` / `agent1.pk` / `flypakistan.pk`)**:
   - Footer credits `Designed and Developed by Journey Online | +92 310 0007901` (`6` files), commented-out `https://www.Agent1.pk/theme-assets/assets/css/jquery-ui_new.css` (`16` files), `https://flypakistan.pk` (`5` files), and AdminLTE `Version 3.1.0` boilerplate comments (`"I got your message bro"`, `"4 Hours Ago"` in `/users/*`).
2. **Sibling Wholesaler Contamination (`upsky.pk` & `flyetimad.pk`)**:
   - **`upsky.pk` Smoking Gun**: `/package/index.php` contains a commented-out UpSky favicon: `<!--<link rel="shortcut icon" href="https://upsky.pk/assets/assets-new/img/new-logo.png" />-->` — direct proof that KPT and UpSky were cloned from the same Journey Online template repository.
   - **`flyetimad.pk` Leftovers (`3` files)**: `/faqs.php` `<title>` reads `Fly-Etimad | Travel & Tours Pakistan` and loads `https://flyetimad.pk/assets/assets-new/img/flyetimadlogo.png`; `/hotel-details.php` `<title>` reads `Fly Etimad Travels And Tours Pakistan` and executes `window.location.href = "https://flyetimad.pk/hotel-details.php"`; `/all-visas.php` loads `https://flyetimad.pk/assets/img/visa.gif` and displays `<title>All Visas Suppliers Rates at Agent1 | Best B2b Marketplace for Travel Agents</title>`.
3. **KPT's Active Custom Development Layer (Roman Urdu Developer Signature)**:
   - KPT employs an active Pakistani developer who built modern overlays across `/agent-login.php`, `/package2/index.php`, `/flights/index.php`, `/flights/fare_calendar.js`, `/umrah_calculator.php`, and `/users/umrah-calculator/add-umrah-booking-split.php`.
   - Verbatim Roman Urdu comments across `14` captured files distinguish KPT's custom work from legacy Journey Online code:
     - `flights/fare_calendar.js`: `// round trip: rawangi + wapsi`, `// jaldi jaldi mahine badlne par sirf aakhri mahine ki call`, `// Us mahine ke fares ke teen hisse: sasta / average / mehnga`
     - `package2/index.php`: `<!-- TOPBAR STYLES (topbar.php ke liye, inhe delete mat karna) -->`, `// Price slider (sirf logged-in users ke liye, guest ke liye hide)`, `// Poster mein yeh buttons nahi chahiye`, `// 3) Backup: sirf copy fail ho to download`
     - `agent-login.php` & `flights/index.php`: `/* Guest hamburger: sirf mobile/tablet par */`, `<!-- GUEST MENU: sirf About, Contact, Login, Register -->`, `// Jab user hover kare to dropdown show ho aur section ka z-index -1 ho`
     - `users/umrah-calculator/add-umrah-booking-split.php`: `// 3. FLOOR -> load room types (manual, compatibility ke liye)`

---

## 3. External CDN & Third-Party Host Audit (`39` Unique Hosts)

Across all `76` captured files, KPT references **`39` distinct external hostnames**. Core frontend dependencies include **jQuery `3.7.1`** (on Shell A `/flights/*` and `/agent-login.php`), **Bootstrap `4.0.0` / `5.3.0`** (Shells B/C/D), **Font Awesome `6.0.0` / `6.2.0` / `6.4.0` / `6.5.0`**, **DataTables**, **Select2**, **Moment.js + DateRangePicker**, **html2canvas `1.4.1`**, **Google Fonts (`Jost`, etc.)**, **Google Maps JS API** (`2` pages), **Google reCAPTCHA** (`/agent-registration-new.php` & `/package/index.php`), and **Google Analytics `G-NTPV70YV4M`** (only on `/package/index.php`).

- **Legacy `/package/index.php` (`4.10 MB`) Dependency Bloat vs Modern `/package2/index.php` (`4.58 MB`)**:
  - `/package/index.php` loads **`19` external `<script>` tags** (including **2 conflicting jQuery builds** `3.2.1 slim` + `3.1.0` and **3 conflicting Bootstrap builds** `5.3.0` + `4.0.0` + `assets-new/vendor/bootstrap`) and **`17` external CSS files** (including **3 Font Awesome CSS sheets** + `use.fontawesome.com` kit JS).
  - `/package2/index.php` strips all framework bloat down to just **2 external CDN requests** (`html2canvas 1.4.1` JS + `Font Awesome 6.0.0` CSS) plus `2` self-contained inline scripts (`798 B` navbar + `13,965 B` filter/poster engine).

---

## 4. Deep Dissection of Primary Interactive Surfaces

### 4.1 `/package2/index.php` (`4,576,227 B`, `~29,332` HTML Tags) — DOM Bloat, Filtering & Clipboard Poster Engine

- **Payload Bloat & Server Timing**: PHP renders all `66` flight cards × `9` hotel combos (`594` rows / `2,241` tier chips) directly into a single **`4.58 MB`** uncompressed HTML response (`x-processing-time: 1.833s`, `elapsedMs: 3,090 ms`, Brotli-compressed over the wire) with `~29,332` DOM nodes — zero server-side pagination or lazy hydration.
- **Client-Side Filter & Sort Engine (`inline script #1`, `13,965 B`)**:
  - Reads `data-duration`, `data-airline`, `data-sector`, `data-date`, `data-price`, and seat counts off `.pk-card` elements to dynamically generate checkbox filters (`durationFilters`, `airlineFilters`, `sectorFilters`), a max-price slider (`#pkSlider`, hidden when `maxP === 0` for guests), `#pkMinSeats`, `#pkSearch`, and `#pkSort` (`date`, `plow`, `phigh`).
- **One-Click Clipboard PNG Poster Generator (`html2canvas 1.4.1`)**:
  - Clicking `.pk-poster-btn` clones the target `.pk-card` into an offscreen `.pk-poster-wrap`, injects desktop-override `posterCss` (switching to a 2-column grid when `window.innerWidth <= 900`), strips interactive buttons (`.pk-poster-btn`, `.pk-showbtn`, `.pk-hlink`, `.pk-book`), expands all `.pk-hlist` & `.pk-hdet` blocks, renders at `scale: 2` (`backgroundColor: '#f4f6fb'`), and writes the PNG directly to the OS clipboard via `navigator.clipboard.write([new ClipboardItem({'image/png': blobPromise})])`.
  - If clipboard write fails, falls back to downloading `umrah-package-${id}.png` and displays Roman Urdu toast `"Copy allow nahi hui, poster download ho gaya"`. **No agent markup field exists** (unlike UpSky `poster.php`).

### 4.2 `/flights/index.php` (`537,133 B`, `34` Inline `<script>` Blocks) — Live Flight Engine

- **Search Pipeline**:
  1. **Airport Autocomplete**: Typing `>= 2` characters in `.fl-in` (`#from1`, `#to1`, or multi-city legs) queries `GET /flights/ajax_airlines.php?term=<kw>` returning JSON `[{"code":"JED","name":"Jeddah International","city_name":"JEDDAH","country_name":"SAUDI ARABIA"}]`, formatted by `window.flightAirportUI` with `flagcdn.com` country flags.
  2. **Monthly Fare Calendar (`flights/fare_calendar.js`)**: Wraps `daterangepicker` to fetch `ajax_fare_calendar.php` per visible month, formats prices (`68.3k`, `185k`, `1.3M`), and partitions dates into 3 color tiers (`sasta` / `average` / `mehnga`).
  3. **Traveler Constraints**: Enforces `adult + child <= 9`, `infant <= adult`, and `infant <= 4`; cabin classes `Economy`, `Business`, `First-Class`; trip types `0` (One-Way), `1` (Round-Trip), `2` (Multi-City, minimum 2 legs).
  4. **Submission**: `#form1` validates `.xyz` fields + hidden `#codefrom1`/`#codeto1`, shows `.gifLoad`, and submits to `loading.php` (never submitted during read-only audit).
- **Code Hygiene Artifacts in `/flights/index.php`**:
  - Loads **`jquery 3.7.1` twice** in consecutive `<script>` tags (`Ext JS` list shows duplicate `cdnjs.../jquery/3.7.1/jquery.min.js`).
  - Contains a **dead `enableReferenceStructureRebuild = false`** inline script (`4,673 B`), a **fake newsletter subscribe handler** (`inline script #6`: `// Replace the setTimeout below with your actual AJAX call` faking `"Thank you for subscribing!"`), and a **leftover debug `alert(startDatefl);`** inside `cal_dates()` (`inline script #15`)!

### 4.3 Sister Public Site (`https://kpttravels.com/`, `136,173 B`)

- **Builder & Stack**: Built by **`relymasolutions.com`** as a standalone static HTML5 single-file SPA (`136,173 B` raw, `25,878 B` Brotli over the wire, `0` inline `<style>` tags, `1` external `js/app.js`, and `1` `34,047 B` inline `<script>` block).
- **Content & SEO Hygiene**: `141` structured headings covering KPT's 5 service lines, 4-step workflow, and 5 specialist departments (`Ticketing`, `Sales`, `Visa`, `Voucher`, `Accounts`), linking directly to `https://b2b-kpttravels.com/package2/index.php` and `/agent-registration-new.php`. However, both `/robots.txt` and `/sitemap.xml` return `HTTP 404` (`796 B`), and HTTP security headers are `0/6` (`Grade F`).

---

## 5. Comprehensive Frontend & Upstream Data Bug Registry (`KPT-BUG-01` – `KPT-BUG-12`)

The first `7` bugs (`KPT-BUG-01`–`KPT-BUG-07`) match the canonical audit registry in `meta/cross-vendor-proof.json`; `KPT-BUG-08`–`KPT-BUG-12` document additional frontend JavaScript and template defects uncovered during static bundle analysis:

| Bug ID | Severity | Surface | Forensic Root Cause & Sync / UX Impact |
| :--- | :---: | :--- | :--- |
| **`KPT-BUG-01`** | **High** | `/` & `/index.php` | **Post-2FA & Root `HTTP 500` Crash**: Both unauthenticated `/` (`14.9 KB`) and authenticated post-2FA `/index.php` (`16.8 KB`) abort mid-render with `HTTP 500` right after `<!-- Payment Alert Modal -->`, breaking default post-login navigation. |
| **`KPT-BUG-02`** | **High** | `/all-departure.php` & `/ajax_view_detail.php` | **Corrupted Standalone Ticket (`AG-915`)**: The only live One-Way group row (`LHE-SHJ`, `2027-02-28`, `PKR 80,000`) mislabels AirSial flight **`PF746`** as **`AIR ARABIA`** (rendering Air Arabia's logo), displays conflicting departure/arrival times (**desktop `13:54–16:54`** vs **mobile `1300–1600`**), and prints empty **`-KG Baggage`**. Must be quarantined in sync! |
| **`KPT-BUG-03`** | **Medium** | `/package2/index.php` (`package_id=953`) | **Corrupted Sector Label (`MUX-MED-MED`)**: `1` of `66` flight cards (`package_id=953`, PIA `PK715/PK716`, `2027-02-01` → `2027-03-01`) sets Leg 2 destination `to: "MED"` instead of `"MUX"`, producing sector `"MUX-MED-MED"` (`sectorAttr` still `"mux-med"`). |
| **`KPT-BUG-04`** | **Medium** | `/package2/index.php` (`PIA` & `Airblue`) | **`135 / 2,376` Omitted Room-Tier Cells**: `594` combos × `4` tiers = `2,376` potential cells, but **`135` cells are omitted** (`63` on PIA: `18` combos missing `quad`/`triple`/`double` like `pkg 916`, `9` missing `quad`; `72` on Airblue: `36` combos missing `quad`/`triple` like `pkg 919`). Parsers must treat missing tiers as `null`, never `0`. |
| **`KPT-BUG-05`** | **Medium** | `/makkah-hotels-rates.php` & `/madina-hotels-rates.php` | **Distance Typo & QA Dropdown Junk**: `HADAYA TOWER` distance reads **`"8.00 Meters"`** (likely `800m` typo); Makkah dropdown (`91` items) contains `"TEST HOTEL NAME"`, `"Makkah Hotel on Cash"`, `"MAKKAH ON CASH"`, `"MAKKAH CASH HOTEL OUT SOURCE"`, `"TRANSPORT"`, `"MAKKAH ZIARAT"`; Madinah dropdown (`80` items) contains `"MADINA HOTELS ON CASH"`, `"MADINAH ON CASH"`, `"MADINAH ZIARAT"`, `"FUBDAQ AL NASEEM AL SHARIA"` typo. |
| **`KPT-BUG-06`** | **Low** | `/transport-rates.php`, `/all-visas.php`, `/hotel-details.php`, `/faqs.php`, `/umrah-packages.php`, `/about-us.php` | **Unfinished White-Label Copy-Paste**: `/all-visas.php` title says `Agent1`; `/hotel-details.php` and `/faqs.php` say `Fly Etimad` (with `flyetimad.pk` JS redirect & logo); `/transport-rates.php` title says `Madina Hotel Rates ... - KPTk` and renders Madinah hotel filters in its sidebar; `/umrah-packages.php` title says `Madina Hotel Rates`; `/about-us.php` has broken link `Kahror Paccaall-visas.php` and Latin Lorem Ipsum; `/agent-registration-new.php` misspells `Kharor Pacca`. |
| **`KPT-BUG-07`** | **Low** | `/all-departure-umrah.php`, `/all-departure-umrah-b2c.php`, `/umrah-packages.php`, `/package2/index.php` | **Empty Legacy Umrah Routes & Dead Nav Links**: All `66` live Umrah packages reside exclusively on `/package2/index.php` (and legacy duplicate `/package/index.php`), leaving `/all-departure-umrah.php`, `/all-departure-umrah-b2c.php`, and `/umrah-packages.php` completely empty (`0` rows). Meanwhile `/package2/index.php` topbar still links to `404` paths (`../all-packages-new.php`, `../bank-details.php`, `../newusers/change-password.php`). |
| **`KPT-BUG-08`** | **Low** | `/package2/confirm-ticket-only.php` | **Inverted `isTicketOnly = false` Flag in Inline JS**: Even though hidden `<input name="is_ticket_only" value="1">` is set, PHP injects `let isTicketOnly = false;` into script #2, causing the UI breakdown to label Ticket-Only rows as `"Adult 1 (Package)"` instead of `"Adult 1 (Ticket)"` (math still works because the `else` branch also uses `childPrice`/`infantPrice`/`packagePrice`). |
| **`KPT-BUG-09`** | **Low** | `/package2/confirm-package-old.php` & `/quick-package/confirm-package-old.php` | **PDF Upload Rejection & Duplicate `title[]` DOM Input**: File inputs specify `accept=".jpg,.jpeg,.png,.pdf"` yet the JS `change` listener rejects `application/pdf`; `updateCards()` also outputs two `name="title[]"` elements for Passenger 1 (`Adult` readonly text + `adult` hidden). |
| **`KPT-BUG-10`** | **Low** | `/flights/index.php` | **Debug `alert(startDatefl)` + Duplicate jQuery + Fake Newsletter Stub**: `cal_dates()` triggers a stray `alert(startDatefl)` when `#din_1` is populated; `jquery 3.7.1` is loaded twice; `#newsletterSubmit` runs a fake `setTimeout` stub with zero backend POST. |
| **`KPT-BUG-11`** | **Low** | `/transport-rates.php` & `/transport.php` | **Inconsistent Route Casing & Delimiters + Vehicle Typo**: The same Jeddah→Makkah corridor is stored under `3` incompatible strings (`"  JED-MAK"` with leading spaces, `"JED TO MAK "` with trailing space, `"Jed-Mak"`), and Vehicle `5` is misspelled `"ECONOMY BY BUSS "`. |
| **`KPT-BUG-12`** | **Low** | Legacy templates (`/homepage-inc/region_list_new_1.js`) & `kpttravels.com` | **Broken `404` JS Include & Missing Crawler Files**: `/homepage-inc/region_list_new_1.js?version=14` returns `404`, and `robots.txt` (`b2b-kpttravels.com` & `kpttravels.com`) plus `sitemap.xml` (`kpttravels.com`) all return `404`. |
