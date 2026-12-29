# 02 — Sitemap, Four-Shell UI Topology & End-to-End User Flows

> **Scope**: Exhaustive route dictionary, `.htaccess` soft-404 catch-all forensics, cross-shell navigation matrix, and end-to-end user flowcharts for `https://amaarshoaibtoursportal.com` based on all **`69` live read-only HTTP captures (`2026-12-28 UTC`)** (`59×200`, `1×301`, `7×302`, `1×409`, `1×500`) plus static routes referenced in captured HTML/JS.

---

## 1. Four-Shell Single-Runtime UI Architecture

Although Bluehost Apache serves Amaar Shoaib through a **single PHP runtime** (no dual-PHP split like Al-Saboor), its templates were assembled from four distinct Journey Online / Agent1 generations, producing **four visibly divergent UI shells**:

1. **Shell A — Modern Poppins Landing & Auth Storefront**:
   - Used on `/agent-login.php`, `/agent-registration-new.php`, and `/index.php` (plus all `7` `.htaccess` soft-404 fallback paths that serve `/index.php` byte-for-byte at `46,395 B`).
   - Built on Google Font `Poppins` (`300–800`), Font Awesome `6.2.0`, minimal inline JS (`2.4–2.9 KB`, `0` external JS on `/index.php` and `/agent-login.php`), and a `getbutton` WhatsApp widget. Displays `6` quick-category tiles and `6` static promotional deal posters (`5 Star Umrah Group`, `3 Months Umrah Visa`, `All Airlines Discount — Upto 5% OFF`, `Only Umrah Visa`, `Study in the UK`, `Bahrain 1 Year Multiple Entry Visa`).
2. **Shell B — Dual Legacy Group & Calculator Storefront (Book Your Travel + Bootstrap Card Views)**:
   - Splits into two overlapping template families for the exact same `27` Umrah group blocks:
     - **Book Your Travel Legacy Shell** (`/airline-groups.php`, `/all-departure.php`, `/all-departure-umrah.php`, `/compact_view.php`, `/umrah_calculator.php`, `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/all-visas.php`, `/about-us.php`): Heavy multi-jQuery stack (`5` conflicting jQuery builds + `4` jQuery UI builds on group pages), desktop + mobile duplicated `<article>` rows, and `make-booking.php` standalone checkout.
     - **Newer Group-Booking Card Shell** (`/umrah-group-booking.php`, `/all-groups.php`, `/oneway-group-booking.php`, `/uaeoneway-group-booking.php`, `/muscat-group-booking.php`, `/make-booking.php`): Cleaner Bootstrap card list (`0` `<article>` tags) with `#ModalCenterOne` (`ajax_view_detail.php` + `ajax-book1.php`) AND direct links to `/make-booking.php?id=<id>&grp=UMRAH GROUP`.
3. **Shell C — AdminLTE 3.1.0 Agent Back-Office (`/newusers/*`)**:
   - Used across `11` probed back-office routes (`/newusers/index.php` [`HTTP 500`!], bookings, ledger, payments, banks, profile, password).
   - Standard AdminLTE dark-blue sidebar, DataTables `1.10.22`/`1.10.25`, Select2, embedded `update_query.php` modal, and unused **`CesiumJS 1.78`** loaded on `/newusers/user_ledger.php`.
4. **Shell D — White-Labeled Agent1 / Journey Online Sabre Flight Engine (`/flights/*`)**:
   - Used on `/flights/`, `/flights/loading.php`, `/flights/snrd.php`, and `/flights/booking_detail.php`.
   - Misspells the brand as **`Ammar Shoaib`** in page `<title>` tags, loads `6` live external JS libraries directly from **`https://agent1.pk/flight/assets/js/*`**, hotlinks `113` loader GIFs from **`https://faizantravels.pk/flights/assets/load.gif`**, and renders results via full-page SSR (`1.22 MB` on `snrd.php`).

---

## 2. Complete Route Dictionary (`69` Live Probes + Static Endpoints)

### 2.1 Auth, Onboarding, Corporate & `.htaccess` Soft-404 Routes

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Shell | Role & Live Findings |
| :--- | :---: | :---: | --: | :--- | :---: | :--- |
| `/` | `GET` | `302` | `1` | *(→ `agent-login.php`)* | — | Unauthenticated root redirect; issues initial `PHPSESSID` (`HttpOnly=false, Secure=false, SameSite=none`). |
| `/agent-login.php` | `GET` | `200` | `46,916` | `Agent Login \| Amaar Shoaib Travels` | A | Single-step login (`csemail`, `cspass`, `login_btn` — **NO `ag_code` field**!) + forgot password (`sendpassword`). Zero CAPTCHA, zero CSRF. |
| `/agent-login.php` | `POST` | `302` | `0` | *(→ `index.php`)* | A | Authenticates Al Ramlah Travels (`Agent Code 1010`) with `0` `Set-Cookie` headers (**Session Fixation**, `AST-SEC-03`). Zero 2FA/OTP. |
| `/agent-registration-new.php` | `GET` | `302` / `200` | `0` / `57,414` | `Amaar Shoaib Travels \| Agent Registration` | A | Redirects `302 → index.php` while logged in; unauth `200` renders registration (`agency_name`, `email`, `contact_name`, `country_code` [`239` codes], `csphno`, `city`, `full_addrss`) with **ZERO CAPTCHA** & **ZERO CSRF**. |
| `/index.php` | `GET` | `200` | `46,395` | `Amaar Shoaib Travels` | A | Authenticated hub (`Welcome Back, Muhammad Ismail`) linking to group categories, `/umrah_calculator.php`, `/flights`, `/newusers/*`, and `6` static promo posters. |
| `/about-us.php` | `GET` | `200` | `20,359` | **`About Us - Fly Etimad`** | B | Entire page is an untouched **Fly Etimad** template (`10` hits + Latin Lorem Ipsum). |
| **`/contact-us.php`** | `GET` | **`409`** | **`83`** | *(none)* | — | **Bluehost Anti-Bot JS Gate**: Returns `HTTP 409` with `<script>document.cookie = "humans_21909=1"; document.location.reload(true)</script>` (stopped, NOT bypassed). |
| **Soft-404 Catch-All (`7` Routes)** | `GET` | **`200`** | **`46,395`** | `Amaar Shoaib Travels` | A | **`.htaccess` Rewrite**: `/umrah-packages.php`, `/package2/index.php`, `/package/index.php`, `/robots.txt`, `/sitemap.xml`, `/flights/users/index.php`, and `/newusers/credit-history.php` all return `200 OK` + byte-identical `/index.php`! |
| `/logout.php` | `GET` | *(static)* | — | — | — | Session teardown (never invoked mid-audit). |

### 2.2 Group Tickets, Calculator, Hotels & Visas (`Shell B`)

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Live Inventory & Operational Role |
| :--- | :---: | :---: | --: | :--- | :--- |
| **`/umrah-group-booking.php`** | `GET` | `200` | **`316,964`** | `Amaar Shoaib Travels` | **PRIMARY RECOMMENDED SCRAPE TARGET**: All **`27` live Saudia blocks** (`54` modal buttons w/ exact selling `data-price` & wholesale `data-adult_pkr`, `54` `data-pnr_1`, links to `make-booking.php`). Properly gated (`302`, `1 B`) when unauth! |
| **`/all-departure-umrah.php`** | `GET` | `200` | **`476,082`** | `Airline Groups - Amaar Shoaib Travels` | Legacy Book Your Travel view of the same `27` blocks (`59` `<article>` + `54` buttons = `108` `data-price` tags, `54` `data-pnr_1`, `81` `ALTAQWA` tags; hotlinks `b2b-kpttravels.com` GIF). |
| `/all-groups.php` | `GET` | `200` | `308,540` | `Amaar Shoaib Travels` | Combined card view of all group categories (`27` Umrah blocks, `54` `data-pnr_1`). |
| **`/airline-groups.php`** (+ `?type=umrah`) | `GET` | `200` | `289,525` / `289,545` | `Umrah Package Booking \| Amaar Shoaib Travels` | **HAZARDOUS PARSER TRAP + CRITICAL LEAK**: Swaps `data-price` (buy cost!) vs `data-category` (sell price!), hardcodes `data-sector="LHE-JED-LHE"` on `MUX` rows, AND leaks full **`288,895 B`** body on unauth `302` (`AST-SEC-01`)! |
| `/airline-groups.php?type=ksa\|uae\|mus` | `GET` | `200` | `47,419` (×3) | `Umrah Package Booking \| Amaar Shoaib Travels` | Empty category filters (**`0`** KSA OW, **`0`** UAE OW, **`0`** Muscat OW blocks). |
| `/oneway-group-booking.php`, `/uaeoneway-group-booking.php`, `/muscat-group-booking.php`, `/all-departure.php` | `GET` | `200` | `95.5–98.0 KB` | `Amaar Shoaib Travels` / `Airline Groups...` | Empty OW group catalogs (**`0`** live rows across all `4` routes; `/all-departure.php` lists `8` airline filter labels). |
| `/compact_view.php` | `GET` | `200` | `118,222` | `Airline Groups - Amaar Shoaib Travels` | Dense tabular mirror (`43` `<tr>` rows) of the `27` Umrah blocks; hotlinks `b2b-kpttravels.com` loader GIF. |
| **`/make-booking.php?id=1230&grp=UMRAH%20GROUP`** | `GET` | `200` | `48,853` | `Amaar Shoaib Travels` | Standalone group booking checkout: echoes hidden `adult_price=179500`, `child_price=183000`, `infant_price=32000`, `pnr_1=<REDACTED_PNR>`, `seats=2`; contains infant seat-deduction bug & `Thu 01 Jan 1970 05:00` deadline (`AST-BUG-05`). |
| `/make-booking.php?id=1230&grp=UMRAH` (+ `id=1286`) | `GET` | `200` | `48,760` / `48,762` | `Amaar Shoaib Travels` | **Exact-Match Query Trap (`AST-BUG-07`)**: Omitting `%20GROUP` causes DB lookup failure, rendering blank prices, `Dep Date Thu 01 Jan 1970`, and negative seat count (`seats=-9` / `-28`). |
| `/ajax_view_detail.php` | `POST` | `200` | `1` / `2,858` | *(fragment)* | Modal helpers probed on `id=1230`: `test=seats` returns `"\n"` (`1 B`); `testing=tabel` returns single-card HTML containing `alt="Kahror Pacca"`. |
| **`/umrah_calculator.php`** | `GET` | `200` | `66,258` | `Umrah Package Booking \| Amaar Shoaib Travels` | **LIVE CALCULATOR**: Cities `57=MAKKAH`, `58=MADINA`; Umrah Visa `SAR 485 buy / 500 sell`; Vehicle `1-Sharing Bus`; posts to `confirm-package.php` (never called). |
| `/ajax_index.php`, `/transport.php`, `/trate.php` | `POST` | `200` | `38–103 B` | *(HTML/JSON)* | Live calculator AJAX: `ajax_index.php` (`0` private/sharing Makkah & Madinah hotels); `transport.php` (`jed mak med mak jed`); `trate.php` (`{"rate":"65.00","selling_rate":"85"}` SAR). |
| `/makkah-hotels-rates.php` (`GET` & `POST`) & `/madina-hotels-rates.php` | `GET`/`POST` | `200` | `21.2 KB` | `Makkah Hotels Rate...` / `MADINA Hotel Rates...` | **`0`** live hotel rows (Makkah dropdown lists `Badar Al Masa` + distances `600.00`/`200.00`, but POST filter returns `0` rows). |
| `/all-visas.php` | `GET` | `200` | `67,823` | **`All Visas Suppliers Rates at Agent1 \| Best B2b Marketplace for Travel Agents`** | **`0`** live visas; untouched **Agent1.pk** page with `4` live `window.location.href = "https://agent1.pk/all-visas.php"` redirects (`AST-SEC-06`). |
| `/ajax-book1.php`, `/confirm-package.php` | `POST` | *(static)* | — | — | Group modal booking & calculator booking submit endpoints (**NEVER INVOKED**). |

### 2.3 Authenticated Agent Back-Office Routes (`/newusers/*`, Shell C)

| Route Path | Status | Bytes | `<title>` (Observed Verbatim) | Live Findings & Role |
| :--- | :---: | --: | :--- | :--- |
| **`/newusers/index.php`** | **`500`** | **`12,738`** | `User Dashboard \| Amaar Shoaib Travels` | **PHP FATAL MID-RENDER (`AST-BUG-08`)**: Renders AdminLTE sidebar + 3 cards (`One Way Groups`, `Umrah Groups`, `Umrah Calculator`), then terminates with `HTTP 500` on card #4 (`Account Closing` / ledger SQL). Never retried. |
| `/newusers/my-profile.php` | `200` | `18,813` | `My Profile \| Amaar Shoaib Travels` | Agency profile editor (`Al Ramlah Travels`, `Muhammad Ismail`) + embedded `update_query.php` modal (no CSRF). |
| `/newusers/bank-details.php` | `200` | `18,315` | `Amaar Shoaib Travels` | **`2` bank entries**: `MEEZAN BANK` (Gulberg Lahore) + placeholder `ALL BANKS` (Eden Heights). |
| **`/newusers/user_ledger.php`** | `200` | `23,106` | `Ledger \| Amaar Shoaib Travels` | Date-range double-entry ledger (`0 Cr`, `0` rows); prints `ledpdf.php?acc_id=&from=...&to=...`; loads **`CesiumJS 1.78`**! **CRITICAL**: Unauth `GET` returns `302` **with `23,089 B` shell body** (`AST-SEC-01`). |
| `/newusers/pay_payments.php` | `200` | `25,198` | `Pay Payments \| Amaar Shoaib Travels` | Manual deposit slip upload (`c_date`, `desc`, `bank`, `amount`, `attach`) + Un-Posted/Posted history (`0` rows; no CSRF). |
| `/newusers/all-bookings.php` | `200` | `25,118` | `Amaar Shoaib Travels` | All group bookings (`0` rows). |
| `/newusers/all_flights_booking.php` | `200` | `23,047` | `Amaar Shoaib Travels` | All GDS/NDC flight bookings (`0` rows). |
| `/newusers/all-umrah_booking.php` | `200` | `22,603` | `All Umrah Booking \| Amaar Shoaib Travels` | Umrah calculator bookings (`0` rows). |
| `/newusers/all-airline_booking.php` | `200` | `21,920` | `All Airline Booking \| Amaar Shoaib Travels` | One-Way group bookings (`0` rows). |
| `/newusers/all-airline_booking-umrah.php` | `200` | `21,916` | `All Airline Umrah Booking \| Amaar Shoaib Travels` | Umrah group bookings (`0` rows). |
| `/newusers/change-password.php` | `200` | `16,278` | `Change Password \| Amaar Shoaib Travels` | `oldpass` (`password`) + `newpass` (`type="text"`!) + `repass` (`type="text"`!) + `change_pas` (no CSRF). |
| `/newusers/credit-history.php` | `200` | `46,395` | `Amaar Shoaib Travels` | Does not exist — caught by `.htaccess` soft-404 serving `/index.php`. |

### 2.4 Live Sabre GDS + Sabre NDC Flight Engine (`/flights/*`, Shell D)

| Route Path | Method | Status | Bytes | `<title>` (Observed Verbatim) | Operational Role & Live Telemetry |
| :--- | :---: | :---: | --: | :--- | :--- |
| `/flights` | `GET` | `301` | `291` | `301 Moved Permanently` | Apache trailing-slash redirect (`→ https://amaarshoaibtoursportal.com/flights/`). |
| **`/flights/`** | `GET` | `200` | `81,055` | **`Ammar Shoaib \| Book Flights`** | Live search form (`OW type=0`, `RT type=1`, `Multi-City type=2`; `Economy/Business/First-Class`; `brand=1`; `dd-mm-yy` datepicker). Unauth → `302 agent-login.php` (`1 B`, properly gated!). |
| `/flights/ajax_airlines.php` | `POST` | `200` | `1,484` / `23` | *(JSON)* | `dd=1` returns `8` featured Pakistan airports (`KHI`, `LHE`, `ISB`, `LYP`, `UET`, `PEW`, `MUX`, `SKT`); `dd=0` search returned empty `{"code":[],"label":[]}` for `JED` & `Jeddah`. |
| **`/flights/loading.php`** | `POST` | `200` | `19,522` | `Loading \| Flights` | Renders hidden `#find-flight` form & fires jQuery AJAX `POST find-flight.php`. |
| **`/flights/find-flight.php`** | `POST` | `200` | `23` | *(JSON)* | Executes live Sabre GDS + Sabre NDC shop (`6,182 ms`), returns `{"exitcode":0,"s_id":1}`. |
| **`/flights/snrd.php?s_id=1`** | `GET` | `200` | **`1,224,367`** | **`Select Flight - Ammar Shoaib`** | `1.22 MB` SSR HTML containing all **`50` itineraries / `114` branded fares / `11` airlines** (`24` EDIFACT GDS + `26` Sabre NDC). Contains `113` `faizantravels.pk` GIFs, broken NDC partial prices, `+2h` duration bug, and `razzartravel.com` / `aryantravelagency.com` JS redirects! |
| **`/flights/booking_detail.php`** (GDS & NDC) | `GET` | `200` | `79,408` / `73,097` | **`Ammar Shoaib \| Flights Details`** | Probed on `0_0_0_Sabre` (`OV:522/285`: `PKR 115,919`, `12 H 35 M`, `Y(H)`, posts to `thankyou.php`) & `0_33_0_NDC` (`SV:739`: **`PKR 221,792`**, `03 H 40 M`, **`Business Basic C(I)`**, `2 PC`, posts to `thankyou_ndc.php`). `localStorage.bookingLocks` dup guard. |
| *Static Uninvoked `/flights/*` Endpoints* | `POST`/`GET` | *(static)* | — | — | `thankyou.php` (GDS PNR create), `thankyou_ndc.php` (NDC PNR create), plus `3` disabled adapters (`ajax_airBlue.php`, `ajax_fly_find_flight.php`, `ajax_sabre_alt_date_find_flight.php`). |

---

## 3. Cross-Shell Navigation Matrix & Broken-Link Forensics

| Navigation Area | Shell A (`/index.php`) | Shell B (`/umrah-group-booking.php`) | Shell C (`/newusers/*` Sidebar) | Shell D (`/flights/` Header & Footer) |
| :--- | :--- | :--- | :--- | :--- |
| **Live Sabre Flights** | `flights` (`301 → /flights/`) | `flights` | `all_flights_booking.php` (list only) | `index.php` (`/flights/`) |
| **Group Tickets** | `airline-groups.php?type={ksa,uae,mus,umrah}` | `umrah-group-booking.php`, `all-groups.php`, `oneway-*`, `uaeoneway-*`, `muscat-*` | `all-bookings.php`, `all-airline_booking*.php` | **BROKEN RELATIVE LINKS** in topbar (`airline-groups.php?type=...` omits `../` → soft-404s!) while footer uses `../airline-groups.php`! |
| **Umrah Calc & Packages** | `umrah_calculator.php` (live!) | `umrah_calculator.php`, dead `umrah-packages.php` (soft-404!) | `all-umrah_booking.php` | Topbar `umrah_calculator.php` (omits `../`), footer `../umrah_calculator.php` |
| **Dead / Cross-Domain Links** | `contact-us.php` (`409` gate), `about-us.php` (Fly Etimad) | `users/all-visabooking.php` (missing `new` prefix!), `index.html` | **`../../logout.php`** (extra `../`!), `index.php` (`HTTP 500`!), `all-hotelbooking.php` / `all-visabooking.php` | Dead **`users/index.php`** (soft-404!), `faqs.php`, **`https://agent1.pk/{hotels,all-visas-new,newexcursion,domestic-hotel,international}.php`**, **`https://flypakistan.pk`** |

---

## 4. End-to-End User Flowcharts

### 4.1 Authentication, Soft-404 Catch-All & Dashboard Failure Flow

```mermaid
flowchart TD
    R0["GET / -> 302 agent-login.php<br/>(Issues PHPSESSID: NO HttpOnly, NO Secure, NO SameSite)"] --> L0["GET /agent-login.php (46.9 KB)<br/>csemail + cspass ONLY (NO ag_code, NO 2FA, NO CAPTCHA, NO CSRF)"]
    L0 -->|"POST /agent-login.php -> 302 index.php<br/>(0 Set-Cookie headers: Session Fixation!)"| IDX["GET /index.php (46.4 KB · Shell A)"]
    IDX -->|"Direct Scrape Target"| UGB["/umrah-group-booking.php (317 KB) & /all-departure-umrah.php (476 KB)<br/>27 Live SV Blocks (357/536 seats · ALTAQWA TRAVELS)"]
    IDX -->|"Live Calculator"| CALC["/umrah_calculator.php (66.3 KB)<br/>Visa SAR 485/500 · Sharing Bus SAR 65/85 (/trate.php)"]
    IDX -->|"5th Live GDS/NDC Portal"| FL["GET /flights/ (81.1 KB · Shell D)<br/>Agent1/Journey Online Sabre GDS + NDC"]
    IDX -->|"Dashboard Fatal Bug"| NU500["GET /newusers/index.php -> HTTP 500 (12.7 KB mid-render!)"]
    IDX -->|"Working Back-Office Routes"| NUOK["/newusers/{user_ledger,bank-details,pay_payments,all-bookings,...}.php"]
    IDX -.->|"7 Missing Routes (.htaccess)"| S404["/umrah-packages.php, /package2/, /robots.txt, /sitemap.xml...<br/>-> HTTP 200 + 46,395 B /index.php (Soft-404!)"]
    IDX -.->|"Bluehost Anti-Bot Gate"| C409["GET /contact-us.php -> HTTP 409 (83 B humans_21909=1)"]
```

### 4.2 Umrah Group Ticket Dual-Checkout Flow (`/umrah-group-booking.php` & `/make-booking.php`)

```mermaid
flowchart LR
    G1["/umrah-group-booking.php (317 KB)<br/>27 Live Saudia Blocks (Desktop + Mobile)<br/>(AVOID /airline-groups.php: swapped data-price/data-category!)"] -->|"Path A: Modal Checkout"| AJ["POST /ajax_view_detail.php<br/>(test=seats -> 1B; testing=tabel -> 2.8 KB w/ Kahror Pacca alt)"]
    AJ -.->|"Never Invoked in Audit"| M1["POST /ajax-book1.php"]
    G1 -->|"Path B: Standalone Form<br/>MUST encode grp=UMRAH%20GROUP!"| MB["GET /make-booking.php?id=1230&grp=UMRAH%20GROUP (48.9 KB)<br/>Editable hidden adult/child/infant_price + pnr_1<br/>BUG: Infant deducted from seats + 1970-01-01 05:00 deadline!"]
    MB -.->|"Never Invoked in Audit"| SUB["POST /make-booking.php -> /newusers/all-airline_booking-umrah.php"]
```

### 4.3 Live Sabre GDS + Sabre NDC Search & Broken NDC Checkout Flow (`/flights/*`)

```mermaid
flowchart TD
    F0["GET /flights/ (81.1 KB)<br/>OW / RT / Multi-City · Economy / Business / First · brand=1"] -->|"POST ajax_airlines.php (dd=1)"| AP["8 Featured Pakistan Airports<br/>(dd=0 live search returned empty [])"]
    F0 -->|"POST loading.php (19.5 KB)"| LD["#find-flight hidden form + jQuery AJAX"]
    LD -->|"POST find-flight.php (6.18s)"| FF["JSON {exitcode: 0, s_id: 1}"]
    FF -->|"GET snrd.php?s_id=1 (1.22 MB SSR)"| SN["50 Itineraries · 114 Branded Fares · 11 Airlines<br/>(3 disabled adapters: AirBlue, FlyDubai, Sabre Alt Dates)"]
    SN -->|"24 Sabre EDIFACT GDS (CLEAN)"| BD1["GET booking_detail.php?bk_id=0_0_0_Sabre<br/>OV:522/285 = PKR 115,919 (12h35m real vs 14h35m snrd!)<br/>-> POST thankyou.php (Never Invoked)"]
    SN -->|"26 Sabre NDC (BROKEN snrd.php PRICE!)"| BD2["GET booking_detail.php?bk_id=0_33_0_NDC<br/>SV:739: snrd PKR 45,852 -> REAL PKR 221,792!<br/>Cabin = Business Basic C(I) despite Economy search!<br/>-> POST thankyou_ndc.php (Never Invoked)"]
```
