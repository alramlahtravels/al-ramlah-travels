# 02 — Sitemap, Four-Shell UI Topology & End-to-End User Flows

> **Scope**: Exhaustive route dictionary, cross-shell navigation map, broken-link forensics, and end-to-end user flowcharts for `https://alsaboorportal.com` based on all **`59` live read-only HTTP captures** (`45×200`, `6×302`, `8×404`) plus static references extracted from captured HTML/JS.

---

## 1. Four-Shell Dual-Runtime UI Architecture

Al-Saboor combines a legacy **Journey Online PHP/MySQL ERP** (`PHP/5.6.40`) with a modern white-labeled **Gondal Viaggi Sabre GDS + NDC flight engine** (`PHP/8.5.14`), producing **four visually and technically distinct UI shells** under `alsaboorportal.com`:

1. **Shell A — Modern Blue / `Geist` Storefront (`PHP/5.6.40`)**:
   - Used on `/agent-login.php`, `/agent-registration-new.php`, `/index.php`, `/package2/index.php`, and `/package2/index-v2.php`.
   - Styled with Google Font `Geist` (`300–900`), Bootstrap `5.3.0-alpha1` / Bootslander vendor CSS, Font Awesome `6.4.0`, AOS animations, and the Al-Saboor top navigation bar (`.as-main-nav`).
   - `/index.php` embeds a Pexels background hero video with KPT's poster (`assets/assets-new/img/kpt-main.png`) and hotlinks Al-Saqib's Makkah card image (`https://alsaqibtravels.com/assets/img/makkah-card.jpg`).
2. **Shell B — Legacy Journey Online "Book Your Travel" Storefront (`PHP/5.6.40`)**:
   - Used on `/all-departure.php`, `/all-departure-umrah.php`, `/compact_view.php`, `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/all-visas.php`, `/package/index.php`, `/about-us.php`, and `/contact-us.php`.
   - Built on the classic Book Your Travel blue/orange CSS (`css/style.css`, `css/theme-blue.css`, `js/scripts.js`) with a left filter sidebar, stacked desktop+mobile `<article>` rows, and Bootstrap 4 modal checkout (`#myModal` → `POST /ajax-book1.php`).
3. **Shell C — AdminLTE 3.1.0 Agent Back-Office (`/newusers/*`, `PHP/5.6.40`)**:
   - Used across all `14` probed back-office routes (`/newusers/index.php`, bookings, ledger, credit history, banks, payments, profile, password).
   - Standard AdminLTE 3.1.0 dark-blue left sidebar, DataTables, Select2, and an embedded `update_query.php` profile modal repeated across multiple views. Notably, `/newusers/` replaces the `/users/` prefix used by KPT/UpSky (all `/users/*` probes return `404`).
4. **Shell D — Gondal Viaggi Live Sabre GDS + NDC Flight Engine (`/flights/*`, `PHP/8.5.14`)**:
   - Used on `/flights/index.php`, `/flights/snrd.php`, `/flights/booking_detail.php`, `/flights/flightBookingDashboard.php`, and `/flights/all_bookings.php`.
   - White-labeled **Gondal Viaggi** (`gv-*` CSS classes, `--gv-primary: #254088`, `<title>Gondal Viaggi -Travels</title>` on dashboard) running modern `PHP/8.5.14`, GoTrip/Booking `css/main.css`, DateRangePicker, Select2, `intl-tel-input 25.3.2`, Tawk.to live chat, and lazy-loaded **Tesseract.js v5** Passport MRZ OCR on checkout.

---

## 2. Complete Route Dictionary (`59` Live Probes + Static Endpoints)

### 2.1 Auth, Onboarding, Corporate & Crawler Routes (`PHP/5.6.40`)

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Shell | Role & Live Findings |
| :--- | :---: | :---: | --: | :--- | :---: | :--- |
| `/agent-login.php` | `GET` | `200` | `67,694` | `Agent Login \| AL-SABOOR GROUP` | A | Single-step login (`ag_code`, `csemail`, `cspass`, `login_btn`) + forgot password (`sendpassword`) + `6` consultant cards + commented-out reCAPTCHA. Sets pre-auth `PHPSESSID`. |
| `/agent-login.php` | `POST` | `302` | `0` | *(→ `index.php`)* | A | Authenticates Agent Code `3760` with `0` `Set-Cookie` headers (**Session Fixation**, `SEC-03`). No 2FA/OTP. |
| `/agent-registration-new.php` | `GET` | `200` | `69,192` | `AL-SABOOR GROUP \| Agent Registration \| Luxury Travel Partner` | A | New agency onboarding (`agency_name`, `email`, `contact_name`, `csphno`, `full_addrss`, `city`, `consultant`) — **active Google reCAPTCHA** here only. |
| `/index.php` | `GET` | `200` | `58,286` | `AL-SABOOR GROUP \| Agent Portal - B2B Premium Luxury Travel Solutions` | A | Authenticated landing hub linking to OW/Umrah Groups, Compact View, Packages, Hotels, Calculator, and `/newusers/index.php`. *(Does NOT link to `/flights/index.php` in main topbar!)* |
| `/about-us.php` | `GET` | `200` | `38,031` | `About Us - Fly Etimad` | B | Unedited **Fly-Etimad** template + Latin Lorem Ipsum (`Voluptatum deleniti...`). |
| `/contact-us.php` | `GET` | `200` | `42,241` | `Contact Us - Fly Etimad` | B | **Fly-Etimad** hero + `support@upsky.pk` + commented `res@Agent1.pk` + Al-Saboor Lahore footer. |
| `/robots.txt` | `GET` | `404` | `4,511` | `This Page Does Not Exist` | — | Missing crawler policy (`SEC-06`). |
| `/sitemap.xml` | `GET` | `404` | `4,511` | `This Page Does Not Exist` | — | Missing XML sitemap (`SEC-06`). |
| `/logout.php` | `GET` | *(static)* | — | — | — | Core ERP session teardown (never invoked mid-audit). |

### 2.2 Group Tickets, Packages, Hotels, Visas & Calculator (`PHP/5.6.40`)

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Shell | Live Inventory & Operational Role |
| :--- | :---: | :---: | --: | :--- | :---: | :--- |
| **`/all-departure-umrah.php`** | `GET` | `200` | **`747,475`** | `Airline Groups - AL-SABOOR GROUP` | B | **PRIMARY GROUP INVENTORY**: All **`43` live Saudia Umrah blocks** (`86` DOM articles: `43` desktop + `43` mobile), `772/1,972` seats, `PKR 185k–190k`, booking modal (`ajax-book1.php`). Unauth → `302 /agent-login.php?red=1`. |
| **`/compact_view.php`** | `GET` | `200` | `160,560` | `Airline Groups - AL-SABOOR GROUP` | B | Dense tabular mirror (`59` `<tr>` rows) of the same `43` Umrah blocks with shared modal checkout. |
| **`/ajax_view_detail.php`** | `POST` | `200` | `2` / `4,046` | *(fragment)* | B | Two live modes verified on `fixid=806`: `test=seats` returns remaining integer (`"1"`); `testing=tabel` returns single-card HTML fragment (contains `alt="Kahror Pacca"`). |
| `/all-departure.php` | `GET` | `200` | `108,906` | `Airline Groups - AL-SABOOR GROUP` | B | One-Way Group Tickets (**`0`** live rows; sidebar shows `SAUDI ARABIAN AIRLINES` filter only). |
| `/package2/index.php` (+ `?comtype=0/1`) | `GET` | `200` | `53,055` | `Umrah Packages 1447 Hijri \| Alsaboor Travels` | A | **`0`** live Umrah packages (`comtype=0` and `comtype=1` produce byte-identical `53,055 B` responses). Leaks `https://b2b-kpttravels.com` in JSON-LD `Organization` schema! |
| `/package2/index-v2.php` | `GET` | `200` | `77,109` | `Umrah Packages 1447 Hijri \| Alsaboor Travels` | A | Enhanced v2 shell (**`0`** live packages) adding client-side PKR markup box (`#markupAmount`) and search input (`#packageSearch`). Same KPT JSON-LD leak. |
| `/package/index.php` | `GET` | `200` | `70,551` | `Umrah Packages - KPT` | B | Legacy empty packages page (**`0`** packages); heavy **KPT** + **UpSky** contamination (`upsky.pk` logo/footer comments, GA `G-NTPV70YV4M`, `19` external JS + `24` CSS links). |
| `/makkah-hotels-rates.php` | `GET` | `200` | `35,625` | `Makkah Hotels Rate \| AL-SABOOR GROUP` | B | **`0`** live hotel rates (`0` dropdown hotels). |
| `/madina-hotels-rates.php` | `GET` | `200` | `35,413` | `MADINA Hotel Rates \| AL-SABOOR GROUP` | B | **`0`** live hotel rates (`0` dropdown hotels). |
| `/all-visas.php` | `GET` | `200` | `84,064` | `All Visas Suppliers Rates at Agent1 \| Best B2b Marketplace for Travel Agents` | B | **`0`** live visa rates; legacy **Agent1** + **Fly-Etimad** stub containing active JS redirect `window.location.href = "https://agent1.pk/all-visas.php"`. |
| **`/umrah_calculator.php`** | `GET` | **`302`** | `2` | *(→ `/agent-login.php?red=1`)* | — | **AUTH-LOOP ANOMALY**: Redirects to `/agent-login.php?red=1` **even while authenticated** (account permission flag or legacy session-key mismatch). |
| `/umrah-packages.php`, `/transport-rates.php`, `/all-departure-b2c.php`, `/all-departure-umrah-b2c.php` | `GET` | **`404`** | `4,511` | `This Page Does Not Exist` | — | Legacy Journey Online routes removed/absent on Al-Saboor. |
| `/ajax-book1.php`, `/package2/confirm-package-old.php` | `POST`/`GET` | *(static)* | — | — | B/A | Group seat booking submit & package confirm endpoints (**NEVER CALLED** during read-only audit). |

### 2.3 Authenticated Agent Back-Office Routes (`/newusers/*`, Shell C, `PHP/5.6.40`)

| Route Path | Status | Bytes | `<title>` (Observed Verbatim) | Live Findings & Role |
| :--- | :---: | --: | :--- | :--- |
| `/newusers/index.php` | `200` | `24,666` | `User Dashboard \| AL-SABOOR GROUP` | Agent Dashboard for `Al Ramlah Travels`: summary tiles (`One Way`, `Umrah Groups`, `Umrah Bookings`, `Account Closing`), profile modal (`update_query.php`). |
| `/newusers/all-flight-booking.php` | `200` | `27,096` | `AL-SABOOR GROUP` | Flight bookings list in AdminLTE (`0` rows). |
| `/newusers/all-airline_booking.php` | `200` | `26,452` | `All Airline Booking \| AL-SABOOR GROUP` | One-Way group ticket bookings (`0` rows). |
| `/newusers/all-airline_booking-umrah.php` | `200` | `26,474` | `All Airline Umrah Booking \| AL-SABOOR GROUP` | Umrah group ticket bookings (`0` rows). |
| `/newusers/package-booking.php` | `200` | `23,611` | `AL-SABOOR GROUP` | Umrah package bookings (`0` rows). |
| `/newusers/quick-package-booking.php` | `200` | `23,618` | `AL-SABOOR GROUP` | Quick / Ticket-Only package bookings (`0` rows). |
| `/newusers/all-umrah_booking.php` | `200` | `25,456` | `All Umrah Booking \| AL-SABOOR GROUP` | Custom Umrah calculator bookings (`0` rows). |
| `/newusers/all-hotelbooking.php` | `200` | `30,845` | **`Fly-Etimad`** | Hotel bookings (`0` rows; unedited Fly-Etimad `<title>`). |
| `/newusers/all-visabooking.php` | `200` | `21,207` | **`Fly-Etimad`** | Visa bookings (`0` rows; unedited Fly-Etimad `<title>`). |
| `/newusers/bank-details.php` | `200` | `54,532` | `AL-SABOOR GROUP` | **`24` bank account cards** (`15` Arbab Chaudhry + `7` Al-Saboor + `1` Cash + `1` **`Demo Bank`**). |
| `/newusers/pay_payments.php` | `200` | `32,358` | `Pay Payments \| AL-SABOOR GROUP` | Manual deposit slip upload (`c_date`, `desc`, `bank` [same `24` banks], `amount`, `attach`) + Un-Posted/Posted history (`0` rows). |
| `/newusers/view_received.php` | `200` | `24,150` | **`Kahror Pacca Travels Pakistan`** | Received payments table (`0` rows; **KPT title leak**). |
| `/newusers/user_ledger.php` | `200` | `25,952` | `Ledger \| AL-SABOOR GROUP` | Date-range double-entry ledger (`0` rows); links to `ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=...&to=...` (`SEC-04`); loads **CesiumJS 1.78**! Unauth → `302 /agent-login.php?red=1`. |
| `/newusers/credit-history.php` | `200` | `22,699` | `Credit History \| AL-SABOOR GROUP` | Confirms **`Debit ID`** badge, `PKR 0.00` Available / Assigned / Utilized Credit Limit, and **`Sabre PNR Access: Hold: ON · Cancel: OFF · Issue: OFF`**. |
| `/newusers/my-profile.php` | `200` | `21,866` | `My Profile \| AL-SABOOR GROUP` | Agency profile editor + logo upload + `update_query.php` modal (no CSRF). |
| `/newusers/change-password.php` | `200` | `18,817` | `Change Password \| AL-SABOOR GROUP` | `oldpass` / `newpass` / `repass` form (no CSRF). |
| `/users/all-umrah_booking.php`, `/users/all-mofa-vouchers.php` | `404` | `4,511` | `This Page Does Not Exist` | Legacy `/users/` paths still linked from `/flights/all_bookings.php` (`ASB-BUG-07`). |

### 2.4 Live Sabre GDS + NDC Flight Engine (`/flights/*`, Shell D, **`PHP/8.5.14`**)

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Operational Role & Live Telemetry |
| :--- | :---: | :---: | --: | :--- | :--- |
| **`/flights/index.php`** | `GET` | `200` | `723,931` | `AL-SABOOR GROUP - Modern Flight Booking` | Live search portal (`OW/RT/Multi-City`, `Economy/Business/First-Class`, `169` embedded airlines, `20` featured airports, Tawk.to chat). Unauth → `302 login.php`. |
| **`/flights/init-search.php`** | `POST` | `302` | `0` | *(→ `snrd.php?s_id=1`)* | Persists flight search criteria into PHP session slot `s_id=1` (`546 ms`). |
| **`/flights/snrd.php?s_id=1`** | `GET` | `200` | `815,212` | `AL-SABOOR GROUP` | Results shell; **pre-fires `ajax_sabre_search.php` in `<head>`** via `window.__snrdEarlySabrePromise`; disables `8` direct NDC/LCC adapters; provides screen markup widget. |
| **`/flights/ajax_sabre_search.php`** | `POST` | `200` | **`1,154,143`** | *(HTML fragment)* | Live **Sabre GDS + NDC** flight search (`5,330 ms`): `50` itineraries (`25` GDS + `25` NDC), `114` branded fares across `12` airlines (`LHE → JED`). Re-emits `Set-Cookie: PHPSESSID`. |
| **`/flights/ajax_sabre_alt_dates.php`** | `POST` | `200` | `20,395` | *(HTML fragment)* | Lazy-loaded (`sb_alt_ajax_call="lazy"`) ±3-day flexible-date Sabre fare matrix (`2,911 ms`). Re-emits `Set-Cookie: PHPSESSID`. |
| **`/flights/ajax_calendar_fares.php`** | `GET` | `200` | `3,080` | *(JSON)* | 31-day `sabre_ad7_multi` monthly fare calendar (`2,877 ms`, `Cache-Control: private, max-age=120`). |
| **`/flights/ajax_fare_rules.php`** | `POST` | `200` | `1,835` | *(JSON)* | `Sabre Live Fare Rules` (`4,738 ms`, `Cache-Control: private, max-age=60`): cancellation/change penalties + itemized `YQI`/`YRI` tax refundability. |
| **`/flights/ajax_airlines.php?term=JED`** | `GET` | `200` | `150` | *(JSON)* | Live airport autocomplete (`486 ms`, `Cache-Control: private, max-age=300`). |
| **`/flights/booking_detail.php`** | `GET` | `200` | `292,409` | `AL-SABOOR GROUP` | Checkout page (`?count_id=1&bk_id=0_0_0_Sabre&gds=sabre&farebasic=_HFVGDS`): itemized Base + Taxes (`73,960 + 41,959 = 115,919`), `62` form controls, **Tesseract.js v5 Passport MRZ OCR scanner**, posts to `thankyou.php` (never submitted). |
| `/flights/flightBookingDashboard.php` | `GET` | `200` | `150,454` | **`Gondal Viaggi -Travels`** | GDS bookings overview tabs (`Cancelled (0)`, etc.) + `#walletLowModal` guard (`PKR 0`). |
| `/flights/all_bookings.php` | `GET` | `200` | `193,689` | `AL-SABOOR GROUP - My Bookings` | GDS PNR management list (`0` rows); references `ajax-sabre-pnr-action.php`, `final_ticket_pirnt.php` (typo), `request.php?req=iss&fb_id=`, and broken `../users/*` links. |
| *Static Uninvoked `/flights/*` Endpoints* | `POST`/`GET` | *(static)* | — | — | `thankyou.php` (PNR hold), `ajax-sabre-pnr-action.php` (hold/cancel/issue), `final_ticket_pirnt.php`, `request.php`, `set_currency.php`, `ajax_set_airline_filter.php`, `ajax_tk_promo.php`, `ajax-get-promo.php`, `log_out.php`, plus disabled `ajax_pia_ndc.php` / `ajax_ek_calendar.php` / `ajax_tk_ndc_search.php` / `ajax_tk_calendar.php`. |

---

## 3. Cross-Shell Navigation Matrix & Broken-Link Forensics

Because the `PHP/5.6.40` ERP and `PHP/8.5.14` Gondal Viaggi `/flights/` portal were bolted together without unified route rewriting, navigation across shells suffers from **asymmetric discoverability** and **broken relative URLs**:

| Navigation Area | Shell A (`/index.php` Topbar) | Shell C (`/newusers/*` AdminLTE Sidebar) | Shell D (`/flights/*` Gondal Header & Mobile Drawer) |
| :--- | :--- | :--- | :--- |
| **Live GDS Flights (`/flights/`)** | **NOT linked in main topbar!** (Must be navigated directly via `/flights/index.php`) | `All Flight Bookings` (`all-flight-booking.php` only — no `/flights/index.php` search CTA) | Home logo (`index.php` → `/flights/index.php`), `Flight Bookings` (`all_bookings.php`) |
| **Group Tickets** | `all-departure.php`, `all-departure-umrah.php`, `compact_view.php` (all valid) | `all-airline_booking.php`, `all-airline_booking-umrah.php` | **BROKEN RELATIVE LINKS**: `all-departure.php`, `all-departure-umrah.php`, `compact_view.php` omit `../` (resolve to `/flights/all-departure*.php`!) |
| **Umrah Packages & Calculator** | `package2/index.php`, `package2/index-v2.php`, `umrah_calculator.php` (`302` loop!) | `package-booking.php`, `quick-package-booking.php`, `all-umrah_booking.php` | `../package2/index.php` (valid); `all_bookings.php` links to dead `../users/all-umrah_booking.php` & `../users/all-mofa-vouchers.php` (`404`!) |
| **Accounts & Banking** | `newusers/pay_payments.php` (`Top Up`), `newusers/index.php` | `view_received.php`, `pay_payments.php`, `user_ledger.php`, `credit-history.php`, `bank-details.php` | Agent Panel (`../newusers/index.php`), `#walletLowModal` |
| **Support & Logout** | `logout.php`, `index.php#contact` | **`../../logout.php`** (double `../` bug!), `my-profile.php`, `change-password.php` | `log_out.php`; **BROKEN WhatsApp URL** `https://wa.me/92423780065354` (landline digits!) + missing `../` on `about-us.php` & `contact-us.php` |

---

## 4. End-to-End User Flowcharts

### 4.1 Authentication, Dual-PHP Runtime Routing & Auth-Loop Anomaly

```mermaid
flowchart TD
    G0["GET /agent-login.php (PHP 5.6.40)"] -->|"Sets pre-auth PHPSESSID (HttpOnly; Secure; NO SameSite)"| L0["Single-Step Form: ag_code (3760) + csemail + cspass<br/>(NO 2FA, NO active CAPTCHA, NO CSRF)"]
    L0 -->|"POST /agent-login.php -> 302 index.php<br/>(0 Set-Cookie headers: Session Fixation!)"| IDX["GET /index.php (Shell A · PHP 5.6.40)"]
    IDX --> GRP["/all-departure-umrah.php & /compact_view.php (Shell B · PHP 5.6.40)<br/>43 Live Saudia Blocks (772/1,972 seats)"]
    IDX --> BO["/newusers/index.php (Shell C · AdminLTE · PHP 5.6.40)<br/>Ledger, Credit History (Debit ID · Hold: ON), 24 Banks"]
    IDX -.->|"Broken Auth Gate"| CALC["GET /umrah_calculator.php -> 302 /agent-login.php?red=1<br/>(Loops to login EVEN while authenticated!)"]
    IDX -.->|"Direct URL Entry (Shared PHPSESSID)"| FL["GET /flights/index.php (Shell D · Gondal Viaggi · PHP 8.5.14)<br/>LIVE Sabre GDS + NDC Flight Engine"]
```

### 4.2 Umrah Group Ticket Discovery & Modal Booking Flow (`/all-departure-umrah.php`)

```mermaid
flowchart LR
    U0["/all-departure-umrah.php (749 KB)<br/>86 DOM Articles = 43 Desktop + 43 Mobile"] --> FILT["Client Filter: Sector (LHE/MUX/ISB),<br/>Supplier (IDARA AL HARMAIN / ROD TRAVEL), Search"]
    U0 -.->|"Tabular Mirror"| CV["/compact_view.php (161 KB · 59 rows)"]
    FILT -->|"Click Book Now (.booknow)"| AJ1["POST /ajax_view_detail.php (test=seats)<br/>Returns live seat int (e.g. '1')"]
    FILT -->|"Load Summary Table"| AJ2["POST /ajax_view_detail.php (testing=tabel)<br/>Returns single desktop card HTML"]
    AJ1 & AJ2 --> MOD["Bootstrap Modal (#form_submit):<br/>1–5 seats (min=1, max=5) · Child <= 4380d · Infant <= 730d<br/>(Warning: data-pchild='1', data-pinfant='1' dummy!)"]
    MOD -.->|"Never Invoked in Audit"| SUB["POST /ajax-book1.php -> /newusers/all-airline_booking-umrah.php"]
```

### 4.3 Live Sabre GDS + NDC Search, Calendar, Rules & MRZ Checkout Flow (`/flights/*`)

```mermaid
flowchart TD
    F0["/flights/index.php (724 KB · PHP 8.5.14)<br/>OW / RT / Multi-City · Economy / Business / First"] -->|"GET ajax_airlines.php?term=..."| AC["Live Airport Autocomplete + 169 Airlines"]
    F0 -->|"GET ajax_calendar_fares.php"| CAL["31-Day sabre_ad7_multi Calendar<br/>(Jan 2027 LHE->JED: PKR 95.5k–154.7k)"]
    F0 -->|"POST init-search.php -> 302 snrd.php?s_id=1"| SNRD["/flights/snrd.php?s_id=1 (815 KB)<br/>8 Direct NDC/LCC Adapters = 'disabled'"]
    SNRD -->|"Pre-Fired in <head> (window.__snrdEarlySabrePromise)"| SAB["POST ajax_sabre_search.php (1.15 MB · 5.3s)<br/>50 Itineraries (25 GDS + 25 NDC) · 114 Branded Fares · 12 Airlines"]
    SNRD -->|"Lazy Load (sb_alt_ajax_call='lazy')"| ALT["POST ajax_sabre_alt_dates.php (20.4 KB · 2.9s)<br/>Flexible ±3-Day Fare Matrix"]
    SAB -->|"Click Fare Rules"| FR["POST ajax_fare_rules.php (1.8 KB · 4.7s)<br/>Sabre Live Fare Rules + YQI/YRI Tax Refunds"]
    SAB -->|"Select Brand (e.g. OV 522/285 _HFVGDS)"| BD["GET booking_detail.php (292 KB)<br/>Base 73,960 + Taxes 41,959 = 115,919 PKR<br/>Tesseract.js v5 Passport MRZ OCR Auto-Fill"]
    BD -.->|"Never Invoked in Audit (Hold: ON)"| THX["POST thankyou.php?count_id=1&bk_id=... -> /flights/all_bookings.php"]
```
