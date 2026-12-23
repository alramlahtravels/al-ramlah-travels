# 02 — Dual-Surface Sitemap, Navigation Shells & End-to-End UI Flows

> **Scope**: Complete route dictionary and user-journey architecture across **both** KPT web properties — the B2B Travel Agent ERP (`https://b2b-kpttravels.com`, `45+` live-audited & statically mapped PHP/AJAX routes across `4` distinct UI shells) and the corporate public SPA (`https://kpttravels.com`, `136,173 B` single-file HTML5 app built by `relymasolutions.com`).

---

## 1. Dual-Surface & 4-Shell UI Architecture

Unlike single-framework modern portals, KPT's `b2b-kpttravels.com` has evolved by layering **KPT custom-built pages** on top of a legacy **Journey Online (`agent1.pk` / `flyetimad.pk`) PHP/MySQL ERP**, creating **four visually and structurally distinct UI shells** under one domain, alongside the separate `kpttravels.com` B2C site:

1. **Shell A — KPT Custom Overlay Shell (Modern Dark/Orange Drawer & Cards)**:
   - Used on `/agent-login.php` (Step 1 + inline Step 2 TOTP), `/package2/index.php` (`4.57 MB` primary Umrah matrix), `/package2/confirm-package-old.php`, `/package2/confirm-ticket-only.php`, `/flights/index.php` (`537 KB` GDS/NDC flight search), and `/flights/flights_booking.php`.
   - Features the KPT hamburger drawer (`#kptSidebar` with toggle groups `kptProductsToggle`, `kptGroupBookingsToggle`, `kptFlightToggle`, `kptAgencyToggle`, `kptAccountsToggle`, `kptUserToggle`, and `.kpt-credit-pill` balance badge) OR the compact `#khBurger`/`#khNav`/`#khDd`/`#khUser` top bar on `/package2/*`.
2. **Shell B — Legacy Journey Online Public & Marketing Shell (Bootslander)**:
   - Used on `/`, `/index.php` (**broken HTTP `500`**), `/about-us.php`, `/contact-us.php`, `/faqs.php` (leftover `Fly-Etimad` branding + Lorem Ipsum!), `/agent-registration-new.php` (misspelled `Kharor Pacca`), and `/package/index.php` (`4.09 MB` legacy duplicate).
3. **Shell C — Legacy Journey Online Storefront Shell (Book Your Travel Blue Theme)**:
   - Used on `/all-departure.php`, `/all-departure-b2c.php`, `/all-departure-umrah.php`, `/all-departure-umrah-b2c.php`, `/umrah-packages.php`, `/umrah_calculator.php`, `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/transport-rates.php`, `/all-visas.php`, `/hotel-details.php`, and `/quick-package/confirm-package-old.php`.
   - Still contains commented-out language/currency switchers (`English`, `Deutsch`, `Русский`, `$`, `€`, `£`), dead `agent1.pk` links, and a hardcoded `"Muhammad iSmail"` placeholder in commented header markup.
4. **Shell D — AdminLTE 3.1.0 Agent Back-Office Shell (`/users/*` & `/users/umrah-calculator/*`)**:
   - Used on `/users/index.php`, all booking list pages, `/users/pay_payments.php`, `/users/user_ledger.php`, `/users/my-profile.php`, `/users/change-password.php`, and the split manual-voucher suite (`/users/umrah-calculator/*`).
5. **Surface 2 — `https://kpttravels.com` Corporate SPA (`relymasolutions.com`)**:
   - Standalone `136,173 B` static HTML5 single-page site presenting KPT's 5 service pillars, corporate stats (`15+ Years`, `30K+ Travellers`, `50+ Countries`, `24/7 Support`), and direct B2B handoffs to `b2b-kpttravels.com/package2/index.php` and `/agent-registration-new.php`.

---

## 2. Complete Dual-Surface Sitemap Dictionary

### 2.1 Public, Auth & Error Routes (`b2b-kpttravels.com`)

| Route Path | HTTP Status | Size | `<title>` (Observed Verbatim) | Shell | Role & Live Findings |
| :--- | :---: | :---: | :--- | :---: | :--- |
| `/` & `/index.php` | **`500`** | `14.9–16.8 KB` | `Kahror Pacca Travels Pakistan` | B | **CRASHES MID-RENDER** (both unauth `/` and post-2FA `/index.php` halt fatally immediately after `<!-- Payment Alert Modal -->`). |
| `/agent-login.php` | `200` / `302` | `63.2–63.8 KB` | `Sign In — KPT Travels` | A | 2-step login (`ag_code`/`csemail`/`cspass` → inline `2fa_code` + `trust_device=1`) + `sendpassword` forgot-password form. Redirects `302` to `/index.php` (`500`!). |
| `/agent-registration-new.php` | `200` | `63.0 KB` | `Register yourself at Kharor Pacca Travels Pakistan` | B | New agency onboarding form (`agency_name`, `email`, `contact_name`, `country_code`, `csphno`, `full_addrss`, `city`, `cslandline`) with Google reCAPTCHA. |
| `/about-us.php` | `200` | `15.0 KB` | `About Us - KPT Travels` | B | Template Lorem Ipsum (`Voluptatum deleniti...`) + helpline `+92 315 8634780` + broken `Kahror Paccaall-visas.php` link. |
| `/contact-us.php` | `200` | `19.0 KB` | `Contact Us - KPT Travels` | B | Islamabad office + `+92 300 4823242` / `info@b2b-kpttravels.com` + commented-out `Agent1.pk` Faisalabad office block. |
| `/faqs.php` | `200` | `15.1 KB` | `Fly-Etimad \| Travel & Tours Pakistan` | B | Unedited `Fly-Etimad` FAQ page with Latin Lorem Ipsum + `flyetimad.pk` logo hotlink. |
| `/robots.txt` | `404` | `546 B` | `404 Not Found` | — | Missing on B2B host. |
| `/my-bookings.php` | `302` | `1 B` | *(redirect)* | — | Redirects to `agent-login.php` even when authenticated (legacy guest booking check). |
| `/logout.php` | *(static)* | — | — | — | Session teardown link from all authenticated shells (never invoked mid-audit). |

### 2.2 Authenticated Products, Packages, Tickets, Hotels & Flights (`b2b-kpttravels.com`)

| Route Path | HTTP Status | Size | `<title>` (Observed Verbatim) | Shell | Live Inventory & Operational Role |
| :--- | :---: | :---: | :--- | :---: | :--- |
| **`/package2/index.php`** | `200` | **`4.58 MB`** | `Umrah Packages 1447 Hijri` | A | **PRIMARY UMRAH INVENTORY**: All **`66` flight cards**, **`594` hotel combos**, **`2,241` priced cells**, `1,022` seats, client filters, and `html2canvas` poster export. |
| `/package/index.php` | `200` | `4.10 MB` | `Umrah Packages - KPT` | B | Legacy duplicate of the same `66` Umrah flights with bloated multi-Bootstrap/jQuery header (`19` external scripts, `17` CSS files). |
| `/package2/confirm-package-old.php` | `200` | `51.8 KB` | `Confirm Your Umrah Package` | A | Full Hotel Umrah Package booking form (`?package_id=&hotel_id=&room_type=&price=&entry_no=`); dumps `137` hidden inputs. |
| `/package2/confirm-ticket-only.php` | `200` | `54.9 KB` | `Confirm Your Umrah Package` | A | Ticket-Only booking form (`?package_id=&room_type=ticket_only&price=`); dumps `101` hidden inputs; supports Child discount & `30k` Infant. |
| `/quick-package/confirm-package-old.php` | `200` | `52.3 KB` | `Confirm Your Umrah Package` | C | Ticket + Visa + Transport booking form (`?package_id=&room_type=package&price=`); dumps `104` hidden inputs. |
| `/all-departure.php` | `200` | `127.9 KB` | `Airline Groups - Kahror Pacca` | C | One-Way Group Tickets (**`1`** live row: `AG-915` `LHE-SHJ`, `6/10` seats, `PKR 80,000`; `KPT-BUG-02`). |
| `/all-departure-b2c.php` | `200` | `129.4 KB` | `Airline Groups - Kahror Pacca` | C | B2C mirror of One-Way Groups (`1` row: `AG-915`). |
| `/all-departure-umrah.php` | `200` | `99.9 KB` | `Airline Groups - Kahror Pacca` | C | Legacy standalone Umrah Groups page (**`0`** live rows — all Umrah seats moved to `/package2/index.php`). |
| `/all-departure-umrah-b2c.php` | `200` | `104.8 KB` | `Airline Groups - Kahror Pacca` | C | B2C mirror of Umrah Groups (**`0`** live rows). |
| `/umrah-packages.php` | `200` | `75.5 KB` | `Madina Hotel Rates for Umrah package 2022 Pakistan - KPT` | C | Legacy Economy Umrah Packages (**`0`** live packages; copy-pasted `<title>`). |
| **`/flights/index.php`** | `200` | `537.1 KB` | `FLIGHT BOOKING ENGINE` | A | Live GDS/NDC flight search UI (One-Way / Round-Trip / Multi-City, `ajax_airlines.php` autocomplete, `fare_calendar.js` → `ajax_fare_calendar.php`, submits to `loading.php`). |
| `/flights/flights_booking.php` | `200` | `138.5 KB` | `MY REQUESTS` | A | Agent GDS flight booking history (`1` live hardcoded Google Maps API key exposed!). |
| **`/makkah-hotels-rates.php`** | `200` | `65.2 KB` | `Makkah Hotel Rates for Umrah package 2022 Pakistan - KPT` | C | **`24` live Makkah SAR hotel tariff rows** (`91` dropdown hotels; includes `HADAYA TOWER 8.00 Meters` typo & `TEST HOTEL NAME` junk). |
| **`/madina-hotels-rates.php`** | `200` | `56.4 KB` | `MADINA Hotel Rates for Umrah package 2022 Pakistan - KPT` | C | **`13` live Madinah SAR hotel tariff rows** (`80` dropdown hotels). |
| `/transport-rates.php` | `200` | `54.1 KB` | `Madina Hotel Rates for Umrah package 2022 Pakistan - KPTk` | C | **`6` live SAR transport route rows** (`200–920 SAR`); sidebar mistakenly renders Madinah hotel filters (`KPT-BUG-06`). |
| `/umrah_calculator.php` | `200` | `77.9 KB` | `KPT` | C | Custom Umrah Package Calculator (`ajax_index.php` hotels/rooms + `transport.php`/`trate.php` + `3` visa tiers leaking buy/sell SAR + commented Google Maps key). |
| `/all-visas.php` | `200` | `67.6 KB` | `All Visas Suppliers Rates at Agent1 \| Best B2b Marketplace for Travel Agents` | C | Legacy Agent1 visa supplier directory (`0` active listings; `flyetimad.pk/assets/img/visa.gif` loader). |
| `/hotel-details.php` | `200` | `59.1 KB` | `Fly Etimad Travels And Tours Pakistan` | C | Legacy hotel deals page (`0` active deals; contains JS redirect to `https://flyetimad.pk/hotel-details.php`). |
| `/all-packages-new.php`, `/bank-details.php`, `/newusers/index.php` | `404` | `25 B` | *(empty `404`)* | — | Dead links still referenced in `/package2/index.php` top navigation (`../all-packages-new.php`, `../bank-details.php`, `../newusers/change-password.php`). |

### 2.3 Authenticated Agent Back-Office & Manual Voucher Routes (`/users/*`, Shell D)

| Route Path | HTTP Status | Size | Role & Sidebar Hub |
| :--- | :---: | :---: | :--- |
| `/users/index.php` | `200` | `32.7 KB` | **Agent Dashboard**: Summary tiles (`One Way Groups`, `Umrah Groups`, `Umrah Calculator`, `Account Closing: 0.00 Dr`), profile update modal, AdminLTE 3.1.0 left sidebar. |
| `/users/all-airline_booking.php` | `200` | `29.1 KB` | **Group Bookings → One Way Bookings** (`0` rows). |
| `/users/all-airline_booking-umrah.php` | `200` | `29.1 KB` | **Group Bookings → Umrah Bookings** (`0` rows). |
| `/users/package-booking.php` | `200` | `28.1 KB` | **Package Booking → All Package Bookings** (`0` rows). |
| `/users/quick-package-booking.php` | `200` | `28.1 KB` | **Package Booking → Quick Package Bookings** (identical `28,052 B` shell, `0` rows). |
| `/users/all-umrah_booking.php` | `200` | `29.8 KB` | **Umrah Calculator → Umrah Bookings** (`0` rows). |
| `/users/umrah-calculator/all-mofa-vouchers-new.php` | `200` | `25.3 KB` | **Umrah Calculator → MOFA Vouchers** (`0` rows). |
| `/users/umrah-calculator/list-orders.php` | `200` | `27.1 KB` | **Manual Voucher → View Bookings / Orders** (`0` rows). |
| `/users/umrah-calculator/add-umrah-booking-split.php?vtype=2` | `200` | `132.1 KB` | **Manual Voucher → Full Voucher** (`vtype=2`); calls **`6` `../../admins/umrah-calculator/*`** AJAX endpoints directly! |
| `/users/umrah-calculator/add-umrah-booking-split.php?vtype=454` | `200` | `122.3 KB` | **Manual Voucher → Add Visa Booking** (`vtype=454`; sibling links exist for `444` Accommodation, `654` Transport, `365` Visa+Transport, `466` Visa+Hotel). |
| `/users/pay_payments.php` | `200` | `32.8 KB` | **Accounts → Add Payments / Top Up**: Displays **4 corporate banks** (`HBL`, `Meezan`, `UBL`, `Alfalah`) + receipt image upload (`Un-Posted`/`Posted`). |
| `/users/user_ledger.php` | `200` | `30.2 KB` | **Accounts → View Ledger**: Date-range ledger (`0.00 Dr`), Print Ledger link to `ledpdf.php?acc_id=<REDACTED_ACC_ID>` (`SEC-04`). |
| `/users/my-profile.php` | `200` | `26.1 KB` | **User → My Profile**: Agency profile, logo upload, contact metadata. |
| `/users/change-password.php` | `200` | `23.1 KB` | **User → Change Password**: `oldpass` / `newpass` / `repass` form (no CSRF token). |

### 2.4 Sister Public Marketing Site (`https://kpttravels.com`)

| Route Path | HTTP Status | Size | Notes & B2B Links |
| :--- | :---: | :---: | :--- |
| `https://kpttravels.com/` | `200` | `136.2 KB` | Single-file static SPA built by `relymasolutions.com` (`141` headings: Hero, 5 Core Services, Umrah & Hajj Stays, Airline Connectivity, 4-Step Process, Specialist Teams [Ticketing/Sales/Visa/Voucher/Accounts], Contact). Links directly to `https://b2b-kpttravels.com/package2/index.php` (`Explore B2B Portal` / `View Umrah Packages`) and `https://b2b-kpttravels.com/agent-registration-new.php`, plus WhatsApp `wa.me/923248821111`, Facebook, Instagram, YouTube, and Google Maps (`Ghousia Plaza`). |
| `https://kpttravels.com/robots.txt` | `404` | `796 B` | Missing. |
| `https://kpttravels.com/sitemap.xml` | `404` | `796 B` | Missing. |

---

## 3. Authenticated Sidebar Navigation Matrix (Dual-Drawer Split)

Because KPT maintains both the new KPT drawer (`#kptSidebar` on `/flights/*` and `/agent-login.php` CSS) and the AdminLTE 3.1.0 sidebar (`/users/*`), authenticated agents encounter slightly different menu groupings depending on which shell they are inside:

| Sidebar Group | `#kptSidebar` (Shell A — `/flights/*`) | AdminLTE Sidebar (Shell D — `/users/*`) |
| :--- | :--- | :--- |
| **Products (`kptProductsToggle`)** | `One Way Groups`, `Umrah Groups`, `Umrah Packages`, `Umrah Calculator`, `Makkah Hotels Rates`, `Madina Hotels Rates` *(Note: omits `/package2/index.php` from the Products dropdown, placing it as a hero/tab CTA!)* | `Go Back To kpttravels` (`../index.php` — hits `500`!), `Umrah Calculator`, `Manual Voucher` (`Full`, `Accommodation`, `Visa`, `Transport`, `Visa+Transport`, `Visa+Hotel`) |
| **Group Bookings (`kptGroupBookingsToggle`)** | `Oneway Bookings`, `Umrah Bookings` | `Airline Booking` (`One Way Groups Bookings`, `Umrah Groups Bookings`), `Package Booking` (`All Package Bookings`, `Quick Package Bookings`) |
| **Flights (`kptFlightToggle`)** | `Flight Bookings` (`flights_booking.php`) | `Flight Booking` (`all-flight-booking.php`) |
| **Accounts (`kptAccountsToggle`)** | `Top up` (`pay_payments.php`), `View Ledger` (`user_ledger.php`) | `Accounts` (`View Received`, `Add Payments`, `Ledger`) |
| **User (`kptUserToggle`)** | `View Profile`, `Change Password`, `Logout` | `My-Profile`, `Change Password`, `Log Out` |

---

## 4. End-to-End User Flowcharts

### 4.1 Dual-Surface Entry, 2FA Login & Post-Login HTTP 500 Workaround Flow

```mermaid
flowchart TD
    S0["kpttravels.com (136 KB Static SPA)"] -->|"Explore B2B Portal"| P2["b2b-kpttravels.com/package2/index.php"]
    S0 -->|"Register Agency"| REG["/agent-registration-new.php (reCAPTCHA)"]
    L0["/agent-login.php (Step 1: ag_code + csemail + cspass)"] -->|"POST loginUser (No CSRF, No CAPTCHA)"| L1["Inline Step 2: Google Authenticator 2fa_code + optional trust_device=1 (24h)"]
    L1 -->|"POST verify_2fa_btn -> HTTP 302"| ERR["/index.php -> HTTP 500 Crash at Payment Alert Modal"]
    ERR -.->|"Direct URL Workaround (Session Cookie Valid)"| DASH["/users/index.php (AdminLTE Dashboard, 0.00 Dr)"]
    ERR -.->|"Direct URL Workaround"| P2
    DASH --> HUB1["Products: /package2, /all-departure, /makkah & madina-hotels-rates, /umrah_calculator"]
    DASH --> HUB2["GDS Engine: /flights/index.php & flights_booking.php"]
    DASH --> HUB3["Back-Office: /users/* Bookings, Manual Vouchers, Banks & Ledger"]
```

### 4.2 Umrah Package (`/package2/index.php`) Three-Track Booking & Poster Flow

```mermaid
flowchart LR
    M["/package2/index.php (4.57 MB: 66 Flights x 9 Combos = 594 Rows)"] --> F["Client-Side Filters: Duration, Airline, Sector, Price Slider, Min Seats, Search, Sort"]
    F --> EXP["Toggle Card Details (.pk-hlist) or Copy PNG Poster (html2canvas 1.4.1)"]
    F -->|"Track 1: Ticket Only (PKR 162k-190k)"| T1["/package2/confirm-ticket-only.php?package_id&room_type=ticket_only&price"]
    F -->|"Track 2: Ticket + Visa + Bus (PKR 233.25k-261.5k)"| T2["/quick-package/confirm-package-old.php?package_id&room_type=package&price"]
    F -->|"Track 3: Full Hotel Package (PKR 253.5k-876.5k)"| T3["/package2/confirm-package-old.php?package_id&hotel_id&room_type&price&entry_no"]
    T1 --> PAX1["Adults + Discounted Children (-15k to -20k) + Infants (30k) + Passport Uploads"]
    T2 --> PAX2["Adults/Children (100% s_price+visa) + Infants (66k) + Passport Uploads"]
    T3 --> PAX3["Room Multiples (1/2/3/4 per card) + Infants (66k) + Passport Uploads"]
    PAX1 & PAX2 & PAX3 --> SUB["Booking Submit -> /users/package-booking.php & Ledger Debit (Uninvoked in Audit)"]
```

### 4.3 Custom Calculator, Manual Voucher & GDS Flight Search Flows

```mermaid
flowchart TD
    C0["/umrah_calculator.php"] -->|"POST /ajax_index.php (city_id=57|58)"| C1["Load 24 Makkah / 13 Madinah Hotels -> Room Types (Double..Hexa)"]
    C0 -->|"POST /transport.php & /trate.php"| C2["Load Vehicle Routes & Live SAR Buy/Sell Rates"]
    C0 --> C3["Select Visa Tier (1/2/3) -> Client SAR x 75 Total"]

    MV0["/users/umrah-calculator/add-umrah-booking-split.php?vtype=2|454"] -->|"Cross-Dir AJAX ../../admins/umrah-calculator/*"| MV1["ajax_index, ajax_get_floors, ajax_get_room_types, ajax_check_availability, transport, trate"]
    MV1 --> MV2["/users/umrah-calculator/list-orders.php & all-mofa-vouchers-new.php"]

    FL0["/flights/index.php (537 KB)"] -->|"GET ajax_airlines.php?term=..."| FL1["Airport Autocomplete (FROM/TO)"]
    FL0 -->|"fare_calendar.js -> ajax_fare_calendar.php"| FL2["Low/Mid/High Monthly Fare Badges"]
    FL0 -->|"POST loading.php (OW / RT / Multi-City)"| FL3["Live GDS Results -> /flights/flights_booking.php"]
```
