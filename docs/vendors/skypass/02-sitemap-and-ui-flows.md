# 02 — Dual-Entity Sitemap, Split Sidebar Shells & End-to-End UI Flows

> **Scope**: Complete route dictionary, navigation shell architecture, and Mermaid user-journey diagrams across **both** investigated domains: **`https://skypass.pk`** (`SKY PASS TRAVEL AND TOURS PVT LTD`, Blue Area Islamabad — `3` distinct UI shells covering public marketing, authenticated Ticketing workspace, and authenticated Umrah Packages API workspace) and **`https://www.skypassair.com`** (confirmed separate Batkhela KP entity *"Skypass Air Travels"*, built by **Cubix Solution**).

---

## 1. Three-Shell Architecture (`skypass.pk`) + Separate Portal (`skypassair.com`)

Unlike monolithic single-sidebar portals, `skypass.pk` stitches together **three distinct UI shells** under one Laravel application, while `www.skypassair.com` is an entirely independent fourth web application:

1. **Shell A — Public Marketing & Auth Shell (`skypass.pk`, `AndTour` HTML Template)**:
   - Powers `/`, `/about`, `/packages`, `/contact`, `/login`, `/register`, and `/forgot-password`.
   - Styled via `/assets/css/{bootstrap.min,navber,style,responsive,meanmenu}.css` (`AndTour - Travel Agency HTML Template`, originally by `andit.co`) + `assets/js/{custom,add-form,form-dropdown}.js` + a WATI WhatsApp chat widget (`wati-integration-prod-service.clare.ai`).
   - Unauthenticated search forms on `/` point to `GET /agents/search-tickets` (requiring login).
2. **Shell B — Authenticated Ticketing Main Shell (`skypass.pk`, `GoTrip` Admin Shell + Ticketing Sidebar)**:
   - Powers `/agent-dashboard`, `/agents/book-group-tickets`, `/agents/book-tickets/booking-details/<encryptedId>`, all `7` booking status views, `/agents/ledger`, `/notification_agent`, and `/agents/bank_details?type=ticketing`.
   - Styled via `/admin-assets/css/{vendors,main,style}.css` (`GoTrip` admin CSS signed `waheed` + `AndTour` overrides) + Bootstrap 5.3 + jQuery 3.7 + DataTables `1.13.6` + Select2 `4.0.13` + Flatpickr + SweetAlert2 + `sh_toaster` + `SyoTimer 3.1.0`.
   - Displays a `13`-item left sidebar focused exclusively on Group Tickets, booking buckets, ledger, notifications, and ticketing banks.
3. **Shell C — Authenticated Umrah Packages API Sub-Shell (`skypass.pk`, Context-Switched Umrah Sidebar)**:
   - Entered from the `/agent-dashboard` second tile (**"Umrah Group Packages — Click To Book Now"**).
   - **Replaces the entire left sidebar** with a dedicated `6`-item Umrah menu: `Dashboard`, `Book Umrah Package`, `Umrah Package Bookings`, `Makkah Hotels`, `Madinah Hotels`, `Banks Detail for umrah`, and `Logout`.
   - Applies inline custom CSS tokens (`--portal-primary: #225d86`, `--portal-secondary: #e5772c`, `--portal-primary-dark: #11213f`, `--portal-accent: #009bb2`) on top of the GoTrip layout.
4. **Separate Entity — `https://www.skypassair.com` (*Skypass Air Travels*, Batkhela KP — Cubix Solution)**:
   - Standalone Laravel portal on Hostinger `hcdn` (`PHP/8.3.38`) with inline `/Agent/login` card on the public homepage (`/`), `/aboutUs`, `/contactUs`, `/Agent/register`, and `/Agent/forgot-password`.

---

## 2. Complete Route & Sitemap Dictionary

### 2.1 Public & Unauthenticated Routes (`https://skypass.pk` — Shell A)

| Route Path | HTTP Status | Captured Bytes | `<title>` (Verbatim) | Functional Role & Observed Behavior |
| :--- | :---: | ---: | :--- | :--- |
| `/` | `200` | `56,278 B` | `Skypass Travel & Tours` | Public AndTour homepage (`"Let's experience the world together"`, `"Flash Deals"`, `"Our Services"`: Umrah, Visa, Accommodations, Transportation, Guided Tours) + One-Way/Round-Trip search forms pointing to `GET /agents/search-tickets`. |
| `/login` | `200` / `302` | `21,878 B` (`382 B` POST) | `Skypass Travel & Tours` | Agent login form (`#main_author_form`, `POST /login`: `_token`, `email`, `password`, `remember`). Zero CAPTCHA, zero 2FA. Redirects `302` → `/agent-dashboard`. |
| `/register` | `200` *(unauth)* / `302` *(auth)* | `61,448 B` | `Skypass Travel & Tours` | New travel agency registration (`POST /register`: `name`, `agent_company`, `email`, `mobile`, `address`, `city`, `country`, `password`, `password_confirmation`). Redirects `302` → `/dashboard` when already authenticated. |
| `/forgot-password` | `302` *(auth)* | `358 B` | `Redirecting to https://skypass.pk/dashboard` | Guest-only password reset route; redirects authenticated sessions `302` → `/dashboard`. |
| `/about` | `200` | `46,988 B` | `Skypass Travel & Tours` | Corporate profile, Vision/Mission statement, and `3` FAQs. |
| `/packages` | `200` | `31,644 B` | `Skypass Travel & Tours` | Static B2C marketing showcase (`"3- Three Star"`, `"5- Five Star"`, and `"7- Seven Star Umrah Package"`). |
| `/contact` | `200` | `30,065 B` | `Skypass Travel & Tours` | Islamabad Blue Area address + `051-8489184` + `info@skypass.pk` / `groups@skypass.pk`. Contact form `#contact_form_content` has broken leftover AndTour `action="https://andit.co/projects/html/and-tour/demo/!#"` (`SKY-BUG-07`). |
| `/robots.txt` | **`404`** | `6,603 B` | `Not Found` | Laravel default `404` page (crawler file absent). |
| `/sitemap.xml` | **`404`** | `6,603 B` | `Not Found` | Laravel default `404` page (sitemap absent). |

### 2.2 Authenticated Ticketing Main Shell (`https://skypass.pk` — Shell B)

| Route Path | HTTP Status | Raw Bytes (Scrubbed) | Sidebar Item | Operational Role & Live Findings |
| :--- | :---: | ---: | :--- | :--- |
| `/agent-dashboard` | `200` | `30,421 B` | `Dashboard` | Post-login hub showing **2 hero launch cards**: **"Group Tickets — Click To Book Now"** (`/agents/book-group-tickets`) and **"Umrah Group Packages — Click To Book Now"** (`/agents/book-umrah-packages-api`). |
| **`/agents/book-group-tickets`** | `200` | **`900,598 B`** | `Book Tickets` | **Engine A Primary Hub**: Loads `237` initial rows (`All`), `7` top category radio filters (`POST /agents/filter-groups`), collapsible left sidebar (`Airline` checkboxes, `Sector` checkboxes, Flatpickr `searchDatePicker`), and `Book Now` links to `booking-details/<encryptedId>`. |
| `POST /agents/filter-groups` | `200` | `1.1–383.9 KB` | *(AJAX)* | Returns JSON `{ view, top_filters, airlines_list }` replacing `.flight_search_result_wrapper` for `UAE-One-Way` (`36`), `KSA-One-Way` (`83`), `OM-One-Way` (`18`), `BAH-One-Way` (`5`), `Umrah` (`96`), `QATAR-One-Way` (`0`), `UK-One-Way` (`0`). |
| **`/agents/book-tickets/booking-details/<encryptedId>`** | `200` | `84.5–85.5 KB` | *(Detail)* | Passenger booking form: displays Adult PKR (`Child: N/A`, `Infant: Price On Call`), embeds plaintext `<input name="ticket_id">` + inline `var av = Number(N)`, fires `POST /agents/check-seats-available` on `#adults` blur (`2×qty` min soft-hold) & `POST /agents/release-seats` on timeout/`onbeforeunload`, submits to `POST /agents/submit-ticket-booking`. |
| `/agents/agent-all-pending` | `200` | `571,179 B` (`46,517 B`) | `All Pendings` | Pending ticket bookings filter & table (`0` rows). Embeds **524 KB HTML-commented `pnr_num` leak (`11,574` PNRs)** (`SEC-01`). Includes `Add Payment` modal (`get_agent_payment_form`, `adjust_payment_booking`) & `cancel_booking` AJAX. |
| `/agents/agent-on-hold-partial` | `200` | `571,183 B` (`46,521 B`) | `On Hold (Partial)` | Partially paid on-hold bookings (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/agent-all-on-hold` | `200` | `571,179 B` (`46,517 B`) | `On Hold` | Full on-hold bookings (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/agent-credit-given` | `200` | `571,180 B` (`46,518 B`) | `Credit Given` | Credit-line issued bookings (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/agent-all-on-confirm` | `200` | `571,182 B` (`46,520 B`) | `Confirmed` | Ticketed/confirmed bookings (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/agent-all-on-cancelled` | `200` | `571,184 B` (`46,522 B`) | `Cancelled` | Cancelled bookings (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/all-on-hold-bookings` | `200` | `571,178 B` (`46,516 B`) | `All Bookings` | Unified view across booking statuses (`0` rows; same `524 KB` `SEC-01` leak). |
| `/agents/ledger` | `200` | `33,785 B` | `My Ledger` | Date-range financial statement (`Opning Balance: PKR 0`, `Debit`, `Credit`, `Balance`, `Total Spent`, `Current Balance`, plus `Booking Details` modal). |
| `/notification_agent` | `200` | `24,932 B` | `Notifications` | Notification inbox (`Type`, `Status`, `Created_at`, `Message`), backed by `GET /agents/count-notification`, `GET /agents/get-notification`, and `GET /agents/update-notification-view`. |
| `/agents/bank_details?type=ticketing` | `200` | `37,930 B` | `Banks Detail for ticketing` | Displays `3` Islamabad corporate accounts (`HBL`, `Meezan Bank Limited`, `United Bank Limited`). |
| `/logout` | *(static)* | — | `Logout` | GET logout link (`https://skypass.pk/logout`) present in header & both sidebars (never invoked during audit). |

### 2.3 Authenticated Umrah Packages API Sub-Shell (`https://skypass.pk` — Shell C)

| Route Path | HTTP Status | Captured Bytes | Sidebar Item | Operational Role & Live Findings |
| :--- | :---: | ---: | :--- | :--- |
| **`/agents/book-umrah-packages-api`** | `200` | **`20,950,255 B`** (`20.95 MB`) | `Book Umrah Package` | **Engine B Primary Hub**: Single-GET SSR dump of all **`195` departure cards × `15` hotel tiers = `2,925` rows** (`6,776` seats), client-side filter bar (`Date` Flatpickr, `Keyword`, `Sector`, `Airline`, `Makkah Hotel`, `Madinah Hotel`), per-card `PDF` download, and `Print Filtered Records` form (`POST /agents/book-umrah-packages-api/filtered/pdf`). |
| **`/agents/book-umrah-packages-api/booking-details/{tier}/{package_oid}/{group_oid}/{total_seats}`** | `200` | `39,655–39,662 B` | *(Detail)* | Bare passenger reservation form (`Family Head`, `Adults`, `Children`, `Infants`, dynamic passenger rows `passengers[i][family_name, first_name, passport_no, gender, ...]`, confirmation modal). **Omits selected price, hotels, and flight summary on screen (`SKY-BUG-04`).** Submits `POST` to the same URL. |
| **`/agents/book-umrah-packages-api/group/{group_oid}-{32hex}/pdf`** | `200` | `909,552 B` | *(Flyer PDF)* | Dynamically rendered `dompdf 2.0.3 + CPDF` flyer (`Content-Disposition: attachment; filename="UP-110183-12849992.pdf"`, PDF `/Title (UP-110183)`). |
| `/agents/book-umrah-packages-api-bookings` | `200` | `31,965 B` | `Umrah Package Bookings` | Separate Umrah API booking history (`Keyword Search`, `Date From/To`; columns `Booking Details`, `Passengers`, `Room Type`, `Status`, `Action`; `0` rows). |
| `/agents/makkah-hotels` | `200` | `31,019 B` | `Makkah Hotels` | Accommodation gallery showing **`6` hotels** (`Hamouda al masi` [miscategorized Madinah hotel!], `MASARAT GOLDEN`, `MASARAT KHALIL / NADA`, `TARA MAJD`, `WEDAM SIX`, `WHITE LION`), all `"No image"`. |
| `/agents/madinah-hotels` | `200` | `29,161 B` | `Madinah Hotels` | Accommodation gallery showing **`3` hotels** (`AFFAQ AL MASI / QADAT`, `HAMOUDA NEBRAS 182` [typo for `1&2`], `MUKHTARA DIAMOND`), all `"No image"`. |
| `/agents/bank_details?type=umrah` | `200` | `30,402 B` | `Banks Detail for umrah` | Empty bank screen (`"0 bank accounts — No bank details available"`). |

### 2.4 Separate Entity Public Routes (`https://www.skypassair.com` — Cubix Solution)

| Route Path | HTTP Status | Captured Bytes | `<title>` (Verbatim) | Operational Role & Live Findings |
| :--- | :---: | ---: | :--- | :--- |
| `/` | `200` | `54,994 B` | `B2B Group Ticketing Portal \|` | Public marketing landing + inline **Agent Login** form (`POST https://www.skypassair.com/Agent/login`: `_token`, `email`, `password`) + group destination showcase (`UAE One Way`, etc.). No login attempted. |
| `/aboutUs` | `200` | `23,966 B` | `About Us \|` | Corporate profile for *Skypass Air Travels* (Batkhela KP, `"5000+"` travelers). Links to `/about` and `/destinations`. |
| `/contactUs` | `200` | `18,114 B` | `Contact Us \|` | Shop #: 114, 115 Burj Al Azeem Plaza, Batkhela KP; `0932-411653`; `bookings@skypassair.com`; broken `tell:+0932-411653` scheme & uncompiled Blade `callto:+{){ \App\Helpers\SiteHelper::website(`. |
| `/Agent/login`, `/Agent/register`, `/Agent/forgot-password` | *(linked)* | — | — | Cubix Solution Laravel B2B auth endpoints (identical `/Agent/*` convention to `travelsnetwork.pk`; never probed). |
| `/robots.txt`, `/sitemap.xml` | **`404`** | `2,844 B` | `Error 404 \| SKYPASS` | Custom Cubix 404 page on Hostinger `hcdn`. |

---

## 3. Authenticated Split-Sidebar Navigation Comparison

| Navigation Slot | Shell B — Ticketing Sidebar (`/agent-dashboard`, `/agents/book-group-tickets`, `/agents/ledger`) | Shell C — Umrah API Sub-Sidebar (`/agents/book-umrah-packages-api`, `/agents/makkah-hotels`, `/agents/bank_details?type=umrah`) |
| :--- | :--- | :--- |
| **Home** | `Dashboard` (`/agent-dashboard`) | `Dashboard` (`/agent-dashboard`) |
| **Primary Booking** | `Book Tickets` (`/agents/book-group-tickets`) | `Book Umrah Package` (`/agents/book-umrah-packages-api`) |
| **Bookings History** | `7` separate status routes (`All Pendings`, `On Hold (Partial)`, `On Hold`, `Credit Given`, `Confirmed`, `Cancelled`, `All Bookings`) | `1` unified route (`Umrah Package Bookings` → `/agents/book-umrah-packages-api-bookings`) |
| **Directory / Reference** | *(none)* | `Makkah Hotels` (`6`), `Madinah Hotels` (`3`) |
| **Finance & Alerts** | `My Ledger` (`/agents/ledger`), `Notifications` (`/notification_agent`), `Banks Detail for ticketing` (`3` banks) | `Banks Detail for umrah` (`0` banks) |
| **Session** | `Logout` (`/logout`) | `Logout` (`/logout`) |

---

## 4. End-to-End User Flow Diagrams

### 4.1 `skypass.pk` Dual-Engine Navigation & Split-Sidebar Architecture

```mermaid
flowchart TD
    PUB["skypass.pk Public AndTour Shell (/, /about, /packages, /contact)"] -->|"Agent Login"| LOGIN["GET /login -> POST /login (No CAPTCHA, No 2FA)"]
    PUB -->|"New Agency"| REG["GET /register -> POST /register"]
    LOGIN -->|"302 Set-Cookie skypass_travel_tours_session"| DASH["/agent-dashboard (2 Hero Tiles)"]

    DASH -->|"Tile 1: Group Tickets"| BGT["/agents/book-group-tickets (Shell B: 900 KB, 237 rows)"]
    BGT -->|"Radio Tab Change"| AJAX["POST /agents/filter-groups (7 Categories -> JSON view)"]
    AJAX -->|"Click Book Now"| GTDET["GET /agents/book-tickets/booking-details/encryptedId"]
    GTDET -->|"Blur #adults"| HOLD["POST /agents/check-seats-available (2*qty min Hold)"]
    HOLD -->|"Timeout or onbeforeunload"| REL["POST /agents/release-seats -> Reload"]
    HOLD -->|"Submit Form"| GTSUB["POST /agents/submit-ticket-booking"]

    BGT --- BKLIST["7 Status Booking Routes (524 KB PNR Comment Leak)"]
    BKLIST -->|"Add Payment Modal"| PAY["POST get_agent_payment_form -> adjust_payment_booking"]
    BGT --- LEDG["/agents/ledger & /agents/bank_details?type=ticketing (3 Banks)"]

    DASH -->|"Tile 2: Umrah Group Packages"| UAPI["/agents/book-umrah-packages-api (Shell C: 20.95 MB, 195x15=2,925 rows)"]
    UAPI -->|"Click Price Cell"| UDET["GET /agents/book-umrah-packages-api/booking-details/tier/pkgOid/grpOid/seats"]
    UDET -->|"Confirm Modal"| USUB["POST same booking-details URL"]
    UAPI -->|"Card PDF Button"| UPDF["GET .../group/groupOid-hash/pdf (dompdf 2.0.3 UP-110183)"]
    UAPI -->|"Print Filtered Records"| FPDF["POST .../book-umrah-packages-api/filtered/pdf"]
    UAPI --- UMENU["Umrah Sub-Sidebar: api-bookings, makkah-hotels (6), madinah-hotels (3), bank_details?type=umrah (0)"]
```

### 4.2 Dual-Domain Entity Separation (`skypass.pk` vs `skypassair.com`)

```mermaid
flowchart LR
    subgraph SP["skypass.pk — SKY PASS TRAVEL AND TOURS PVT LTD (Blue Area, Islamabad)"]
        SP1["Sucuri/Cloudproxy WAF (x-sucuri-id: 18012)"] --> SP2["Laravel Blade + AndTour/GoTrip"]
        SP2 --> SP3["Cookie: skypass_travel_tours_session (NO Secure)"]
        SP3 --> SP4["SAER portal_6a47f3cfcb7e30814815e0c8 (100% Match)"]
    end

    subgraph SA["www.skypassair.com — Skypass Air Travels (Batkhela, KP)"]
        SA1["Hostinger hcdn + PHP/8.3.38"] --> SA2["Laravel Blade by Cubix Solution"]
        SA2 --> SA3["Cookie: b2_session (WITH Secure) + /Agent/login"]
        SA3 --> SA4["Zero Overlap with skypass.pk or SAER"]
    end
```
