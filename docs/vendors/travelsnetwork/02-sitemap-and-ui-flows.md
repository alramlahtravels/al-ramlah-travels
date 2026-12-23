# 02 — Exhaustive Sitemap, Navigation Architecture & User Journeys

> **Evidence Basis**: Complete offline inspection of all **`82` captured responses** across `travelsnetwork.pk` (`unauth/` `4`, `portal/` `22`, `api/` `19`, `details/` `7`, `bundles/` `13`), `travelnetwork.pk` (`sister/` `13`), and `travel-network.docs.buildwithfern.com` (`sister/` `4`). Zero live requests made during analysis; zero write mutations performed during capture.

---

## 1. Dual-Domain & Defunct Docs Topology

| Host / Surface | Platform & Theme Stack | Audience | Root Entry & SEO Crawl Posture |
| :--- | :--- | :--- | :--- |
| **`https://travelsnetwork.pk`** | Laravel + PHP `8.3.38` on Hostinger/LiteSpeed (`b2_session`). Hybrid 3-theme UI: custom **`newfront`** (search/checkout/login), **Spruko `Ynex`** Bootstrap 5 admin (`/Agent/*`), and legacy **Egens Lab `Gofly`** (`/Agent/Flights/index`). | B2B Travel Agencies (`"Travel-Network-Live"`) | `GET /` redirects **`302` -> `/Agent/login`** when unauthenticated (renders flight search on `/Agent` once authenticated). Both `/robots.txt` and `/sitemap.xml` return **`HTTP 404`** serving a `2,848 B` Ynex HTML error page! |
| **`https://travelnetwork.pk`** | Legacy Laravel behind **Cloudflare** (`travel_network_tours_session`). Bootstrap `3.3.7` + jQuery `1.12.0` + OwlCarousel + Isotope + Parsley. | Public Retail / Legacy B2B Tours & Packages | `GET /` returns `200 OK` (`18,822 B`) marketing homepage; `/robots.txt` (`24 B`: `User-agent: * / Disallow:`); `/sitemap.xml` returns **`HTTP 404`** (`8,259 B`). Footer links `API Docs` to defunct Fern host. |
| **`https://travel-network.docs.buildwithfern.com`** | Fern Docs on Cloudflare (`X-Robots-Tag: noindex, nofollow`) | Intended API Integrators | All `4` probes (`/`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`) return **`HTTP 404`** (`2,028 B`: *"This domain can be yours"*). |

---

## 2. `travelsnetwork.pk` Complete Sitemap

### 2.1 Unauthenticated & Public / Informational Routes

| Route | HTTP Status | Size | Page Title | Purpose & Observed Reality |
| :--- | :---: | ---: | :--- | :--- |
| `GET /` | `302` *(unauth)* | `394 B` | `Redirecting to /Agent/login` | Immediately redirects unauthenticated visitors to `https://travelsnetwork.pk/Agent/login`. |
| `GET /Agent/login` | `200` | `26,920 B` | `Dashboard \| Travel-Network-Live` | Split-screen B2B login (`POST /Agent/login`, `email`, `password`, `remember` checkbox **checked by default**, CSRF `_token`, zero CAPTCHA). Marketing copy claims *"Trusted by 2,500+ agents — Issue tickets on PIA, Saudia, Emirates and 30+ airlines"*. |
| `GET /Agent/register` | `302` *(when authed)* | `370 B` | `Redirecting to /Agent` | Guest-only agent registration route (`guest` middleware bounces authenticated sessions back to `/Agent`). Linked from footer as `"Become a B2B partner"` and login topbar as `"Business sign up"`. |
| `GET /aboutUs` | `200` | `26,862 B` | `About Us` | **Static template placeholder** (Lorem Ipsum copy, fake KPIs *"30+ Years Of Experience"*, *"120k Booking Done"*, *"First Booking Get 70% Discount!"*). |
| `GET /contactUs` | `200` | `23,936 B` | `Contact Us` | **Static template placeholder** showing dummy **`25/B Milford, New York, USA`** and **`+2 123 4565 789`** in body (while global footer shows real Faisalabad address & `0412627103,4`!). |
| `GET /ourTeam` | `200` | `22,098 B` | `Our Team` | **Static Lorem Ipsum placeholder** (body heading mistakenly says **`"Flight Tickets"`**, followed by generic `"Cookie"` / `"Hyperlinking to our Content"` legal filler!). |
| `GET /groups` | `200` | `22,091 B` | `Groups` | **Static Lorem Ipsum placeholder** (`"Group Tickets"` heading + identical legal/Lorem Ipsum text; **zero group tickets**). |
| `GET /flights` | `200` | `22,095 B` | `Flights` | **Static Lorem Ipsum placeholder** (`"Flight Tickets"` heading + identical Lorem Ipsum text). |
| `GET /hotels` | `200` | `22,084 B` | `Hotels` | **Static Lorem Ipsum placeholder** (`"Hotels"` heading + identical Lorem Ipsum text). |
| `GET /visa` | `200` | `22,076 B` | `Visa` | **Static Lorem Ipsum placeholder** (`"Visa"` heading + identical Lorem Ipsum text). |
| `GET /robots.txt` & `/sitemap.xml` | `404` | `2,848 B` | `Error 404 \| Travel-Network-Live` | Both missing; fall through to Ynex 404 HTML page (whose `"BACK TO HOME"` link points to broken relative `href="index.html"`!). |

### 2.2 Authenticated Storefront Header Navigation (on `/Agent`, `/flight_listing`, `/traveller-details`)

The `newfront` top navigation bar renders:
- **Primary links**: `Home` (`/`), `Flights` (`#`), `Visas` (`#`), `Hotels` (`#`), `Umrah` (`#`), `Announcements` (`/Agent/Announcements`)
- **Agent Tools dropdown**: `Dashboard New` (`/Agent/dashboard`), `Flight Booking` (`/Agent/Flights/allFlight`), `Finance / Add Payment` (`/Agent/Banks/addPayment`), `Log Out` (`POST #logout-form` -> `/Agent/logout`)
- **Utility buttons**: `SUPPORT 03116667424` (`https://wa.me/03116667424` — note missing `92` country code!), `Dashboard` (`/Agent/dashboard`), `Log Out`

### 2.3 Authenticated Ynex Admin Sidebar & Sub-Routes (`/Agent/*`)

The Ynex left sidebar (`<aside id="sidebar">` on `/Agent/dashboard` and all back-office pages) organizes **3 section categories**, including **`3` hidden `class="slide d-none"` routes** that remain HTTP-accessible directly:

| Sidebar Category | Menu Label | Visibility | Exact Route | Page Title & Live Capture Summary |
| :--- | :--- | :---: | :--- | :--- |
| **Main** | `Flight Search` | Visible | `GET /Agent` | `Dashboard \| Travel-Network-Live` (`119,141 B`) — Primary live flight search engine (`#flightForm`: One-Way / Return / Multi-City, airport autocomplete `/ajax/airports`, `/calendarFares` price calendar, pax picker `Adults/Children/Infants`, cabin `Economy`, `flight_type`, BigDataCloud geolocation auto-fill). |
| **Main** | `Dashboard` | Visible | `GET /Agent/dashboard` | `Dashboard \| Travel-Network-Live` (`53,730 B`) — 4 KPI cards (`Total Bookings`, `Today's Bookings`, `Hold Bookings`, `Ticketed Bookings` — all `0`), `Latest Bookings` & `Near By Checkin` tables, plus 3 **ApexCharts** hydrated via `GET /agent/dashboard/chart-data` (`Bookings Overview`, `Bookings by Status` donut, `Monthly Trend`). |
| **Main** | `Search` | **Hidden (`d-none`)** | `GET /Agent/Flights/index` | **`dFlight Search Engine \| Travel-Network-Live`** (`129,193 B`) — Legacy **Gofly** template page with static demo tour cards (`Bali Paradaise`, `Cox's Bazar`, `POKHARA`, `Himachal`, `Sao Paulo`, `Bangkok`, `Barcelona`, `Burj Khalifa`, `New York`) and non-functional Hotels/Visa/Experience tabs. |
| **Bookings** | `Flight` *(in topbar / bookings)* | Visible | `GET /Agent/Flights/allFlight` | `All Flight Booking \| Travel-Network-Live` (`51,441 B`) — Date/Airline (`17` filterable airlines)/Status (`6` statuses) filter form (`POST /Agent/Flights/allFlight`), `6` clickable KPI status cards (`Hold`, `Ticketed`, `Cancelled`, `Refunded`, `Voided`, `Total`), 10-column bookings DataTable, and auto-fired `GET /getExpireTime` poller. |
| **Bookings** | `Hotels` | **Hidden (`d-none`)** | `GET /Agent/Hotels/getHotelBookings` | *(Empty — `1 byte` response!)* Unimplemented backend controller stub. |
| **Bookings** | `Umrah Package` | **Hidden (`d-none`)** | `GET /Agent/UmrahPackages/Bookings` | `Umrah Package Bookings \| Travel-Network-Live` (`34,921 B`) — Empty `MOFA Bookings List` (`0 records`) with `From/To Date`, `Status` (`Pending`/`Confirmed`/`Cancelled`), `Booking Type` (`MOFA/Umrah`/`Regular`), and `9` columns (`ID`, `Booking Date`, `Pax Count`, `Hotels`, `Transports`, `Flights`, `Price (SAR)`, `Status`, `Action`). |
| **Account & Finance** | `All Banks` | Visible | `GET /Agent/Banks/allBanks` | `All Banks \| Travel-Network-Live` (`55,718 B`) — Displays all **5 Faisalabad corporate bank cards** (`HBL`, `BAFL`, `Meezan`, `Faysal`, `UBL`) with account numbers and IBANs. |
| **Account & Finance** | `Make Payments` | Visible | `GET /Agent/Banks/addPayment` | `Add Payments \| Travel-Network-Live` (`63,981 B`) — 3-tab top-up screen: **IBFT / Bank Transfer** (`POST /Agent/Banks/createPayment`), **One Link** 1Link PSID Generator (`POST /Agent/Banks/generatePSID`, `GET /Agent/Banks/getAgentPSIDs` history table), and **Credit Card** (`"Coming Soon"`). |
| **Account & Finance** | `View Payments` | Visible | `GET /Agent/Banks/viewPayment` | `View Payments \| Travel-Network-Live` (`33,913 B`) — Date & status filter (`POST /Agent/Banks/viewPayment`) over 9-column slip history (`Sr`, `Date`, `Credit Acc. (Agent)`, `Debit Acc. (Bank)`, `Description`, `Amount`, `Status`, `Slip`, `Inserted`). |
| **Account & Finance** | `Ledger` | Visible | `GET /Agent/Accounts/ledger` | `Account Ledger \| Travel-Network-Live` (`34,008 B`) — Date-range filter (`GET /Agent/Accounts/ledger`) over 6-column statement (`Voucher #`, `Date`, `Description`, `Debit (PKR)`, `Credit (PKR)`, `Balance (PKR)`). |
| **Topbar / Utility** | `Announcements` | Visible | `GET /Agent/Announcements` | `Announcements \| Travel-Network-Live` (`41,530 B`) — Static promotional notice dated `22/12/2026` with downloadable attachment link. |
| **Topbar / Profile** | `Profile` | Visible | `GET /Agent/Profile/profile` | `Profile \| Travel-Network-Live` (`41,661 B`) — Read-only agency details (`username`, `name`, `email`, `number`, `agency_name`, `ntn`, `dts_license`) + editable `password`, agency `logo` upload, and `show_agent` checkbox posting to `POST /Agent/Profile/profileUpdate/<AGENT_ID>`. |

### 2.4 Transactional Flight Search & Booking Pipeline Routes

| Stage | Endpoint | Size | Role |
| :---: | :--- | ---: | :--- |
| **1. Search Init** | `POST /loading` | `322 B` JSON | Accepts search params (`trip`, `from_code`, `to_code`, `depart`, `return`, `adults`, `children`, `infants`, `cabin`, `flight_type`, `_token`), stores server search session, returns `{ success, token, itr, redirect, search }`. |
| **2. Live Results** | `GET /flight_listing?token=<32hex>` | `140,670 B` HTML | Renders `Filters` sidebar + inline modify-search form + `104.6 KB` client JS orchestrating `6` parallel provider AJAX calls + `GET /search/status` + lazy `GET /oneapiExpandFares/{itId}`. |
| **3. Booking Form** | `GET /traveller-details/{itr}/{itId}/{src}/{fareIndex}?token=<32hex>` | `91.8–105.5 KB` HTML | Server-rendered itinerary summary, fare breakdown, `10:00` countdown, passenger passport inputs (`adult_title[]`..`adult_expire[]`), hidden `Tesseract.js` passport scanner (`d-none`), Agent/Client `intl-tel-input` + SIM operator detection, and `Continue & Hold` button. |
| **4. Hold Commit** | `POST /booking-confirmation-success/{itr}/{itId}/{src}/{fareIndex}?token=<32hex>` | *(NEVER CALLED)* | Form `action` target of `#travellerForm` (`action_type=continue_hold`, `ticketType=SITO`). Strictly excluded from read-only audit. |

---

## 3. `travelnetwork.pk` (Sister Domain) Complete Sitemap

| Route | HTTP Status | Size | Page Title | Observed Contents & Quirks |
| :--- | :---: | ---: | :--- | :--- |
| `GET /` | `200` | `18,822 B` | `Home` | Legacy Bootstrap 3 marketing homepage (*"Find Your Special Tour Today With Travel Network & Tours"*, `041-262710/2/3`, Mon–Sat `10:00–18:00`, footer link `API Docs` -> `https://travel-network.docs.buildwithfern.com` preceded by broken HTML comment artifact `_ -->`). |
| `GET /packages` | `200` | `21,591 B` | `Packages` | Displays `4` stale static package cards: **`UMRAH PACKAGE 1`** (`21 DYAS 10 MAKKAH, 10 MADINA`, `PKR 110,000`), **`UMRAH 2022`** (`21 DAYS`, `PKR 210,000`), **`Turkey`** (`3 Days`, mistakenly copy-pasted Madinah/Makkah description!, `PKR 250,000`), **`Austria`** (`5 Days`, body literally **`"asdasdasd"`**, `PKR 350,000`). Zero booking/API interactivity. |
| `GET /about` | `200` | `17,602 B` | `About` | Generic company intro + unedited template team cards (`"anika mollik"`, `"jon smith"`, `"kolince jon"`). |
| `GET /contact` | `200` | `15,438 B` | `Contact Us` | `POST ""` contact form with placeholder typos (`"Your Nme*"`, `"Type Your Massage..."`), Faisalabad Punjab Pakistan address, `041-262710/2/3`. |
| `GET /gallery` | `200` | `16,040 B` | `Gallery` | Static Isotope masonry photo gallery (`main.js`). |
| `GET /login` & `POST /login` | `200` / `302` | `7,192 B` / `733 B` | `Login \| Travel Network & Tours` | Separate Laravel auth DB (`email`, `password`, `remember`, `_token`, Parsley validation). Single approved login test bounced `302 -> /login` displaying **`"These credentials do not match our records."`**. |
| `GET /register` | `200` | `9,426 B` | `Sign Up \| Travel Network & Tours` | Agent signup form (`POST /register`: `name` [placeholder `"IBN E ADAM TRAVELS"`], `mobile_no`, `city` [placeholder `"Faisalabad"`], `email`, `password`, `password_confirmation`). |
| `GET /robots.txt` | `200` | `24 B` | — | `User-agent: *` / `Disallow:` (wide open). |
| `GET /sitemap.xml` | `404` | `8,259 B` | `Not Found` | Standard 404 HTML page. |

---

## 4. End-to-End Core User Journeys

### 4.1 Flight Search -> 6-Provider Parallel Aggregation -> Traveller Details & Hold Flow

```mermaid
flowchart TD
    A["GET /Agent (Flight Search Home)"] -->|"Type city/IATA (220ms debounce)"| B["GET /ajax/airports?q= + flagcdn.com"]
    A -->|"Open date picker"| C["GET /calendarFares?from=&to=&start_date=&end_date="]
    A -->|"Submit #flightForm"| D["POST /loading (mints 32-char hex token + itr, 10m TTL)"]
    D -->|"Redirect"| E["GET /flight_listing?token=<32hex>"]
    E -->|"Optional status check"| F["GET /search/status?token="]
    E -->|"Promise.all (120s timeout, X-Search-Token)"| G["6 Parallel Provider GETs: travelPortSearch, airBlueSearch, piaSearch, airSialSearch, oneapiSearch, flyDubaiSearch"]
    G -->|"Each provider resolves"| H["renderResultsPartial() -> Progressive Sort/Filter/Channel (GDS/NDC) UI"]
    H -->|"OneAPI card expanded"| I["GET /oneapiExpandFares/{itId}?token="]
    H -->|"Click 'Book this fare' (numeric idx for TP/PIA; combinabilityCode for AB/AS/FZ/OneAPI)"| J["GET /traveller-details/{itr}/{itId}/{src}/{fareIndex}?token="]
    J -->|"10:00 countdown (TOKEN_EXPIRES_AT) + 6m passport check + PK/UAE SIM detection"| K["POST /booking-confirmation-success/... (action_type=continue_hold, ticketType=SITO) [NOT CALLED]"]
    K --> L["GET /Agent/Flights/allFlight (auto GET /getExpireTime -> Hold / Ticketed lifecycle)"]
```

### 4.2 Prepaid Wallet Top-Up (IBFT Slip & 1Link PSID) & Ledger Flow

```mermaid
flowchart LR
    A["/Agent/Banks/allBanks (5 Faisalabad Corporate Accounts: HBL, BAFL, MZB, FBL, UBL)"] --> B["/Agent/Banks/addPayment"]
    B -->|"Tab 1: IBFT / Bank Transfer"| C["POST /Agent/Banks/createPayment (multipart slip + Txn ID + Bank + Amount)"]
    B -->|"Tab 2: One Link (1Link PSID)"| D["POST /Agent/Banks/generatePSID (Customer, Amount, Mobile, CNIC)"]
    B -->|"Tab 3: Credit Card"| E["Static 'Coming Soon' Placeholder"]
    D --> F["GET /Agent/Banks/getAgentPSIDs (WID/AD Amounts + Paid/Unpaid/Expired Table)"]
    C --> G["/Agent/Banks/viewPayment (Approval Queue & Slip Audit)"]
    F --> H["/Agent/Accounts/ledger (Double-Entry Debit / Credit / Balance PKR)"]
    G --> H
```

### 4.3 Dead, Hidden & Placeholder Surfaces Catalog

| Surface | Type | Exact Evidence |
| :--- | :--- | :--- |
| `/groups`, `/flights`, `/hotels`, `/visa`, `/ourTeam` | Static Lorem Ipsum (`22 KB`) | All `5` pages share identical Latin filler + `"Cookie"` + `"Hyperlinking to our Content"` headings; `ourTeam` header says `"Flight Tickets"`. |
| `/aboutUs`, `/contactUs` | Unedited Template Copy | `aboutUs`: *"First Booking Get 70% Discount!"* + Lorem Ipsum; `contactUs`: **`25/B Milford, New York, USA`**. |
| `/Agent/Hotels/getHotelBookings` | Hidden Empty Stub (`d-none`) | Returns `HTTP 200` with **`1 byte`** body. |
| `/Agent/UmrahPackages/Bookings` | Hidden Empty Table (`d-none`) | `0 records`; `MOFA Bookings List` in `Price (SAR)`; no create/search Umrah flow exists. |
| `/Agent/Flights/index` | Hidden Legacy Page (`d-none`) | Title **`dFlight Search Engine`**; Gofly template filled with demo tours (`Bali Paradaise`, `Cox's Bazar`, `Sao Paulo`). |
| `/Agent/Banks/addPayment` -> Credit Card tab | Static Placeholder | Renders `"Coming Soon"`. |
| `/traveller-details` -> `Scan Passport` button | Hidden Feature (`d-none`) | Full `Tesseract.js v5` MRZ OCR parser (`~15 KB` inline JS) is loaded on every booking page, yet the trigger button carries `class="scan-passport-btn d-none"`. |
| `travelnetwork.pk/packages` | Stale Legacy Cards | `4` hardcoded demo cards (`UMRAH 2022`, Turkey w/ Makkah text, Austria `"asdasdasd"`). |
| `travel-network.docs.buildwithfern.com` | Defunct / Unclaimed Host | `HTTP 404` *"This domain can be yours"* across all `4` probed paths. |
