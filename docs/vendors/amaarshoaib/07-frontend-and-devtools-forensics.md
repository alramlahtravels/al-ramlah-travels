# 07 — Frontend Architecture, 7-Agency White-Label Contamination & DevTools Forensics

> **Scope**: Complete offline dissection of Amaar Shoaib's single-runtime Bluehost PHP/MySQL frontend stack (`live read-only forensic capture (2026-12-28 UTC)`), inline script budgets across Shells A–D, **`7`-agency white-label contamination archaeology**, all **`24` external third-party hosts** (including live remote JS execution from `agent1.pk`, `5` conflicting jQuery versions, cleartext HTTP jQuery UI `1.8`, and `CesiumJS 1.78` on the ledger), core interactive engine flaws (`snrd.php` broken NDC & `+2h` timezone math, `localStorage.bookingLocks`, mobile `:00` rounding, `make-booking.php` infant seat bug & `1970` epoch deadline), and **`14` verified frontend/backend defects (`AST-BUG-01`–`AST-BUG-14`)**.

---

## 1. Frontend Stack & Script Weight Profile (Single PHP Runtime on Bluehost Apache)

Unlike Al-Saboor (which splits core ERP `PHP/5.6.40` and modern Gondal Viaggi `/flights/` `PHP/8.5.14`), Amaar Shoaib serves all four UI shells from a **single Bluehost Apache PHP runtime** (`host-header: shared.bluehost.com`), pairing a lightweight modern landing shell with bloated multi-jQuery legacy group pages and an external-JS-contaminated `/flights/` engine:

| Surface / Route | Status | HTML Bytes | Ext JS | CSS/Links | Inline `<script>` Count & Bytes | Core Frontend Technologies & Notable Forensics |
| :--- | :---: | --: | :-: | :-: | :---: | :--- |
| `/agent-login.php` | `200` | `46,982` | `0` | `5` | `3` (`2,855 B`) | `Poppins` font + Font Awesome `6.2.0` + `getbutton` WhatsApp widget; **zero** external JS, **zero** reCAPTCHA, **zero** CSRF. |
| `/index.php` *(+ `7` soft-404 routes)* | `200` | `46,461` | `0` | `5` | `3` (`2,391 B`) | Lightweight `Poppins` hub (`6` category tiles + `6` static promo posters); served byte-for-byte on missing routes via `.htaccess`. |
| **`/airline-groups.php`** | `200` / `302`* | `289,557` | **`18`** | `12` | `2` (`18,638 B`) | Book Your Travel legacy shell + **`5` conflicting jQuery builds + `4` jQuery UI builds** (`12` jQuery/UI `<script>` tags); swaps `data-price` vs `data-category`! *(Unauth `302` leaks `288,895 B`!)* |
| **`/umrah-group-booking.php`** | `200` | **`317,429`** | `16` | `18` | `2` (**`54,193 B`**) | Newer card layout (`0` `<article>` tags) + `#ModalCenterOne` (`ajax_view_detail.php` + `ajax-book1.php`) + `54` `data-pnr_1` buttons. |
| **`/all-departure-umrah.php`** | `200` | **`476,546`** | **`18`** | `11` | `5` (**`53,209 B`**) | Heaviest group page (`59` `<article>` + `54` buttons = `108` `data-price` tags, `5` jQuery builds + `4` jQuery UI builds, `b2b-kpttravels.com` loader GIF). |
| `/compact_view.php` | `200` | `118,260` | `18` | `10` | `4` (`50,076 B`) | Dense `43`-row table (`0` `data-pnr_1`), same `5` jQuery builds + `b2b-kpttravels.com` loader GIF. |
| `/make-booking.php` | `200` | `48,888` | `9` | `18` | `2` (`13,244 B`) | Standalone checkout (`#sector_form`): editable hidden prices & `pnr_1`, infant seat-subtraction bug, `Thu 01 Jan 1970 05:00` deadline. |
| `/umrah_calculator.php` | `200` | `66,290` | **`24`** | `14` | `2` (`33,831 B`) | Live visa (`SAR 485/500`) & sharing bus (`SAR 65/85`) calculator; loads `14` jQuery/UI/calendar scripts (`3.3.1`, `3.6.0`, `2.2.0`, local!). |
| `/newusers/index.php` | **`500`** | `12,738` | `0` | `6` | `0` (`0 B`) | **Truncated mid-render** after AdminLTE sidebar + 3 cards (fatal PHP error on card #4). |
| `/newusers/user_ledger.php` | `200` / `302`* | `23,126` | **`20`** | `7` | `4` (`1,535 B`) | AdminLTE `3.1.0` + DataTables `1.10.25` + Select2 + **`CesiumJS 1.78` 3D WebGL Globe** on a ledger table! *(Unauth `302` leaks `23,089 B`!)* |
| **`/flights/`** | `200` | `81,091` | `16` | **`23`** | `5` (`18,117 B`) | Agent1/Journey Online Sabre shell (`Ammar Shoaib` typo): executes **`6` live JS files from `agent1.pk`** + **cleartext `http://` jQuery UI `1.8`** + `upskypost.jpg` gallery artifact! |
| **`/flights/snrd.php?s_id=1`** | `200` | **`1,224,439`** | `16` | **`23`** | `13` (**`47,990 B`**) | **`1.22 MB` SSR results**: `113` `faizantravels.pk` loader GIFs, `agent1.pk` live JS, `razzartravel.com` & `aryantravelagency.com` live redirects, broken NDC partial fares, `+2h` duration bug. |
| **`/flights/booking_detail.php`** | `200` | `79,444` / `73,133` | `16` | **`23`** | `11` (`24,505 B`) | Sabre GDS (`thankyou.php`) & NDC (`thankyou_ndc.php`) checkout: `localStorage.bookingLocks` duplicate-PNR guard, **NO Tesseract.js MRZ OCR**, **NO Tawk.to**, same `agent1.pk` JS + `http://` jQuery UI `1.8`. |

---

## 2. Seven-Agency Multi-Vendor White-Label Contamination Archaeology

Forensic cross-examination across all `69` captures reveals **seven distinct competing Pakistani travel agencies** embedded inside Amaar Shoaib's production codebase — including **active third-party script execution and live cross-domain checkout redirects** (`AST-SEC-06`):

| # | Contaminating Entity | Total Hits | Affected Route(s) | Verbatim Forensic Evidence |
| :-: | :--- | --: | :--- | :--- |
| **1** | **Faizan Travels (`faizantravels.pk`)** | **`113`** | `/flights/snrd.php` | **`113` hotlinked loader GIFs**: `<img src="https://faizantravels.pk/flights/assets/load.gif">` repeated across flight cards and modals. |
| **2** | **Agent1 (`agent1.pk` / `www.agent1.pk`)** | **`61`** (`55`+`10` URL refs) | `/flights/*`, `/all-visas.php`, `/airline-groups.php`, `/all-departure*.php`, `/compact_view.php` | - **LIVE REMOTE JS EXECUTION** on every `/flights/*` page (`index.php`, `loading.php`, `snrd.php`, `booking_detail.php`): loads `jquery-3.6.0.min.js`, `bootstrap.bundle.js`, `jquery.meanmenu.js`, `owl.carousel.min.js`, `wow.min.js`, and `custom.js` directly from `https://agent1.pk/flight/assets/js/` (while `PHPSESSID` has `HttpOnly=false`!).<br>- `/all-visas.php`: `<title>All Visas Suppliers Rates at Agent1 \| Best B2b Marketplace for Travel Agents</title>` + **`4` live `window.location.href = "https://agent1.pk/all-visas.php"` redirects**!<br>- `/flights/`: Commented/nav links to `agent1.pk/{hotels/,all-visas-new.php,newexcursion.php,domestic-hotel.php,international.php}`. |
| **3** | **Fly Etimad (`flyetimad.pk`)** | **`10`** | `/about-us.php` | Entire `/about-us.php` (`20,359 B`) is an untouched **Fly Etimad** template (`<title>About Us - Fly Etimad</title>`, `"Fly Etimad.pk"`, Fly Etimad helplines, and Latin Lorem Ipsum). |
| **4** | **Fly Pakistan (`flypakistan.pk`)** | **`4`** | `/flights/` (`index`, `loading`, `snrd`, `booking_detail`) | Commented footer link `<!--<li><i class="bx bx-chevron-right"></i> <a href="https://flypakistan.pk">Domestic Hotels</a></li>-->` + local asset `flypak2.jpeg`. |
| **5** | **Kahror Pacca / KPT (`b2b-kpttravels.com`)** | **`3`** | `/all-departure-umrah.php`, `/compact_view.php`, `POST /ajax_view_detail.php` | Hotlinked **`https://b2b-kpttravels.com/assets/img/loader-plane.gif`** on both group views + `<img ... src="assets/img/airline-logo/saudia.jpeg" alt="Kahror Pacca">` in `ajax_view_detail.php`. |
| **6** | **Razzar Travel (`razzartravel.com`)** | **`1`** | `/flights/snrd.php` | **LIVE JS REDIRECT** in AirBlue round-trip handler: `window.location.href = 'https://razzartravel.com/booking_detail.php?count_id='+count_id+'&bk_id='+dep_flight_ids+'-'+re_flight_ids+'&gds=blue';` |
| **7** | **Aryan Travel Agency (`aryantravelagency.com`)** | **`1`** | `/flights/snrd.php` | **LIVE JS REDIRECT** in FlyDubai round-trip handler: `window.location.href = 'https://aryantravelagency.com/booking_detail.php?count_id='+count_id+'&bk_id='+dep_flight_ids+'-'+re_flight_ids+'&gds=flydubai';` |
| *+* | **ERP Originator (`journeyonline.pk`) & Minor Asset Artifacts** | `84` (`47` URLs) | `41` files across all shells | Journey Online ERP footer (`https://journeyonline.pk`); `/flights/` also embeds gallery image `../assets/assets-new/img/gallery/upskypost.jpg` (UpSky artifact). |

---

## 3. External CDN & Third-Party Host Audit (`24` Unique Hosts)

Across all `69` captures, Amaar Shoaib references **`24` unique external hostnames**:
- **Core JS/CSS/Font CDNs (`11`)**: `fonts.googleapis.com` (`100`), `cdnjs.cloudflare.com` (`97`), `ajax.googleapis.com` (`81` — incl. **cleartext `http://ajax.googleapis.com/ajax/libs/jqueryui/1.8/jquery-ui.min.js`** & **`CesiumJS 1.78`**!), `cdn.jsdelivr.net` (`76`), `code.jquery.com` (`50`), `cdn.datatables.net` (`23`), `use.fontawesome.com` (`14`), `bootstrapmade.com` (`10`), `unpkg.com` (`1`), `maxcdn.bootstrapcdn.com` (`1`), `www.w3.org` (`1`).
- **Media, Airline Logos & Maps (`4`)**: `images.kiwi.com` (`50` airline tail logos on `/flights/snrd.php`), `images.unsplash.com` (`24`), `www.google.com` (`10` Google Maps HQ iframe), `maps.googleapis.com` (`1`).
- **Contaminated Third-Party Travel & ERP Domains (`9`)**: `faizantravels.pk` (`113`), `agent1.pk` (`55`), `journeyonline.pk` (`47`), `www.agent1.pk` (`10`), `flypakistan.pk` (`4`), `b2b-kpttravels.com` (`2`), `razzartravel.com` (`1`), `aryantravelagency.com` (`1`), `flyetimad.pk` (`1`).
- **Extreme Dependency Collision Highlights**:
  - **`5` Conflicting jQuery Builds + `4` jQuery UI Builds on `/airline-groups.php`, `/all-departure*.php`, `/compact_view.php`**: Simultaneously loads `jquery-3.6.0.js`, local `js/jquery.js`, `jquery-3.2.1.slim.min.js`, `jquery/3.1.0/jquery.min.js`, and `jquery/2.1.1/jquery.min.js`, plus jQuery UI `1.13.0`, local `js/jquery-ui.min.js`, `1.11.4`, and `1.12.1`!
  - **`CesiumJS 1.78` on `/newusers/user_ledger.php`**: Loads `https://ajax.googleapis.com/ajax/libs/cesiumjs/1.78/Build/Cesium/Cesium.js` (a multi-megabyte 3D WebGL Earth rendering engine) inside a flat accounting ledger!
  - **Cleartext HTTP Mixed Content on `/flights/*`**: Loads `http://ajax.googleapis.com/ajax/libs/jqueryui/1.8/jquery-ui.min.js` (2010 build over plain HTTP) on every HTTPS flight search and checkout page.

---

## 4. Deep Dissection of Core Client Engines & Parser Traps

### 4.1 Group Ticket Surfaces — Attribute Swap, Hardcoded Sector & Mobile `:00` Rounding

- **Swapped Attributes on `/airline-groups.php` (`AST-BUG-01`)**: `<article class="full-width departure">` renders `data-price="185000"` (wholesale `adult_pkr`!) while `data-category="179500,"` (with trailing comma) and visible `<p>PKR 179,500</p>` hold the selling price (same inversion on `AG-1249` `183k`/`181k` and `AG-1286` `177k`/`185k`). By contrast, `<button class="booknow">` on **`/umrah-group-booking.php`** cleanly separates `data-price="179500"` (selling) from `data-adult_pkr="185000"` (buying).
- **Hardcoded Sector & Mobile Time Rounding (`AST-BUG-02`, `AST-BUG-03`)**: All `3` `MUX-JED-MUX` desktop cards (`AG-1249`, `AG-1248`, `AG-1217`) hardcode `data-sector="LHE-JED-LHE"`, and **`27 / 27` (`100%`)** mobile `.one-third` cards truncate departure/arrival minutes to `:00` (`21:15` → `2100`, `00:55` → `0000`, `16:35` → `1600`, `19:55` → `1900`).
- **Standalone Checkout Defects on `/make-booking.php` (`AST-BUG-05`, `AST-BUG-07`)**:
  - Client JS calculates **`var max = ava_seats - (child_count + infant_count)`** and **`ava_seats - (adult_count + infant_count)`**, erroneously deducting seatless lap infants (`PKR 32,000`) from available physical airplane seats!
  - Payment deadline banner renders Unix epoch zero in PKT (`UTC+5`): **`"payment by Thu 01 Jan 1970 05:00"`**.
  - Passing `?grp=UMRAH` instead of exact URL-encoded `?grp=UMRAH%20GROUP` fails the backend SQL match and renders blank prices, `Dep Date Thu 01 Jan 1970`, and negative seat counts (`seats=-9` / `-28`).

### 4.2 `/flights/` Sabre SSR Engine — Broken NDC Parser, `+2h` Duration Math & `localStorage.bookingLocks`

- **Synchronous 2-Step SSR Architecture**: Unlike Al-Saboor's `<head>` pre-fired AJAX `ajax_sabre_search.php`, Amaar Shoaib posts search params to `/flights/loading.php` → fires `POST /flights/find-flight.php` (`6.18s`, `{"exitcode":0,"s_id":1}`) → navigates to `/flights/snrd.php?s_id=1`, which dumps **`1.22 MB`** of server-rendered HTML containing all `50` itineraries (`24` EDIFACT GDS + `26` Sabre NDC).
- **NDC Pricing & Cabin Parser Defects (`AST-BUG-09`, `AST-BUG-10`)**: `snrd.php`'s PHP renderer pulls only the tax/fee field on Sabre NDC offers (`SV:739 = PKR 45,852`, `EK = PKR 22,109`, `QR = PKR 43,221`) instead of the full offer total revealed on `booking_detail.php` (`SV:739 = PKR 221,792` via `thankyou_ndc.php` with `trxID`, `offers_id`, `offers_item_id`), AND returns `Business Basic C(I)` (`class_cabin[]=C`, `sub_class[]=I`, `2 PC`) for Saudia NDC despite an `Economy` query!
- **+2h Timezone Duration Subtraction Bug (`AST-BUG-11`)**: `snrd.php` computes duration via naive local clock subtraction ignoring `LHE (UTC+5)` vs `JED (UTC+3)` (`OV:522` displays `14 H 35 M` on `snrd.php` vs real `12 H 35 M` on `booking_detail.php`; `SV:739` displays `05 H 40 M` vs real `03 H 40 M`).
- **Client-Side Duplicate-PNR Guard (`localStorage.bookingLocks`)**: On `/flights/booking_detail.php`, inline JS maintains a `localStorage.bookingLocks` array keyed by `passportNumber_passportExp_givenName_fatherName` with `longExpiry` timestamps to block accidental duplicate PNR submissions within the same browser.

---

## 5. Comprehensive Frontend & Backend Defect Registry (`AST-BUG-01` – `AST-BUG-14`)

| Bug ID | Severity | Surface | Forensic Root Cause & Sync / UX Impact |
| :--- | :---: | :--- | :--- |
| **`AST-BUG-01`** | **CRITICAL** | `/airline-groups.php` (`27 / 27` blocks) | **Swapped `data-price` (Buying Cost) vs `data-category` (Selling Price)**: `<article data-price>` holds wholesale `adult_pkr` (`185k`/`177k`) while `data-category="179500,"` and visible text hold selling price. Always scrape `/umrah-group-booking.php` or `/all-departure-umrah.php`! |
| **`AST-BUG-02`** | **High** | `/airline-groups.php` (`3` `MUX` blocks) | **Hardcoded `data-sector="LHE-JED-LHE"` on All `3` Multan (`MUX-JED-MUX`) Blocks**: `AG-1249`, `AG-1248`, and `AG-1217` emit `data-sector="LHE-JED-LHE"` despite `SV:801 MUX-JED / SV:800 JED-MUX` legs. Always derive sector from leg origin/dest! |
| **`AST-BUG-03`** | **High** | All Group Views (`27 / 27` mobile cards) | **`27 / 27` Mobile DOM Time-Rounding Corruption**: Mobile `.one-third` cards truncate minutes to `:00` (`21:15` → `2100`, `00:55` → `0000`, `16:35` → `1600`). Always parse desktop DOM! |
| **`AST-BUG-04`** | **High** | `AG-1230` (`2026-12-31 LHE-JED-LHE`) | **Child Fare Inversion (`Child > Adult`)**: Distress markdown lowered Adult to `PKR 179,500` while leaving Child at `PKR 183,000` (`+PKR 3,500` above Adult!). |
| **`AST-BUG-05`** | **High** | `/make-booking.php` | **Infant Seat-Deduction Math Bug & Epoch `1970` Payment Deadline**: Client JS runs `ava_seats - (child_count + infant_count)` (deducting seatless lap infants from seat cap!) and prints `payment by Thu 01 Jan 1970 05:00` (Unix epoch 0 in PKT). |
| **`AST-BUG-06`** | **Medium** | `AG-1284` (`2027-02-15` 3-leg `RUH`) | **Impossible Arrival Time Typo on Leg 3**: `02MAR SV:736 RUH-LHE` displays `18:55 → 18:45` (arrival 10 minutes before departure). |
| **`AST-BUG-07`** | **Medium** | `/make-booking.php?id=...&grp=...` | **Exact URL-Encoded `UMRAH%20GROUP` Match Trap**: Calling `?grp=UMRAH` fails SQL lookup and renders blank prices, `Dep Date Thu 01 Jan 1970`, and negative seats (`-9` / `-28`). |
| **`AST-BUG-08`** | **High** | `/newusers/index.php` | **Fatal `HTTP 500` Crash Mid-Render**: AdminLTE dashboard crashes after `12,738 B` (3 summary boxes rendered) on card #4 (`Account Closing`), returning `HTTP 500`. |
| **`AST-BUG-09`** | **CRITICAL** | `/flights/snrd.php` (`26 / 26` Sabre NDC itins) | **Broken Partial/Tax-Only Sabre NDC Fare Display (4.8× Understatement)**: All `26` NDC cards display partial tax-only totals (`SV:739 PKR 45,852`, `EK PKR 22,109`, `QR PKR 43,221`) vs true `booking_detail.php` fare (`SV:739 PKR 221,792`). |
| **`AST-BUG-10`** | **High** | `/flights/booking_detail.php` (`SV` NDC) | **Economy Search Returns Business Class on Saudia NDC**: Querying `cabin=Economy` returns `Business Basic C(I)` (`class_cabin[]=C`, `sub_class[]=I`, `2 PC`) on direct `SV:739/735/737`. |
| **`AST-BUG-11`** | **Medium** | `/flights/snrd.php` (`50 / 50` itins) | **`+2h` Timezone Duration Calculation Bug**: Naive wall-clock subtraction ignores `LHE (UTC+5)` vs `JED (UTC+3)` (`OV:522`: `14 H 35 M` vs real `12 H 35 M`; `SV:739`: `05 H 40 M` vs real `03 H 40 M`). |
| **`AST-BUG-12`** | **Medium** | `/flights/*`, `/all-visas.php`, `/about-us.php`, `/all-departure-umrah.php` | **`7`-Agency White-Label Contamination, Broken Relative Links & `Ammar Shoaib` Brand Typo**: Live `agent1.pk` JS execution + `4` `agent1.pk/all-visas.php` redirects + `razzartravel.com`/`aryantravelagency.com` redirects + `113` `faizantravels.pk` GIFs + `Fly Etimad` `/about-us.php` + `Kahror Pacca` `alt`/GIF + missing `../` links in `/flights/` header + `Ammar Shoaib` spelling typo. |
| **`AST-BUG-13`** | **Medium** | `/airline-groups.php`, `/flights/*`, `/newusers/user_ledger.php`, `/newusers/change-password.php` | **Multi-jQuery Collisions, Cleartext HTTP Script, `CesiumJS 1.78` & Plaintext Password Inputs**: `5` jQuery + `4` jQuery UI builds on group pages; cleartext `http://` jQuery UI `1.8` on `/flights/*`; `CesiumJS 1.78` on ledger; `newpass`/`repass` rendered as `type="text"`. |
| **`AST-BUG-14`** | **Low** | `.htaccess` Soft-404 (`7` routes), `/flights/ajax_airlines.php` (`dd=0`), `/newusers/bank-details.php` | **Soft-404 Catch-All Masking, Empty Autocomplete & Placeholder Bank**: Missing routes (`/robots.txt`, `/sitemap.xml`, `/package2/`, `/newusers/credit-history.php`) return `200` + `/index.php`; `ajax_airlines.php` `dd=0` returns empty `[]` for `JED`/`Jeddah`; `bank-details.php` retains placeholder `ALL BANKS` row; `OV:522` checkout displays `30 kg` in summary vs hidden `baggage[]=1 PC`. |
