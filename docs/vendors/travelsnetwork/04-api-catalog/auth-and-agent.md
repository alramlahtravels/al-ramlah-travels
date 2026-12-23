# 04A — Authentication, Session Keepalive, Dashboard, Announcements & Agent Profile API Catalog

> **Domain Scope**: **13** unique `METHOD + path` contracts (**7** live-verified via strictly read-only/single-login captures + **6** statically extracted from authenticated HTML forms and inline Blade `<script>` blocks).
> **Base URL**: `https://travelsnetwork.pk` (**Laravel / PHP 8.3.38**, Hostinger hPanel / LiteSpeed, HTTP/3 `alt-svc: h3=":443"`).
> **Authentication Mechanism**: Stateful server-side Laravel session cookie **`b2_session`** (`HttpOnly; Secure; SameSite=Lax; Max-Age=3600`) paired with **`XSRF-TOKEN`** (`Secure; SameSite=Lax; Max-Age=3600`) and Blade CSRF `_token` / `meta[name="csrf-token"]` / `X-CSRF-TOKEN` header. Persistent "Keep me signed in" uses Laravel custom auth guard **`remember_B2G_*`**.
> **Missing Security Headers (Observed Across All Auth & Portal Responses)**: Zero `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, or `Permissions-Policy`; exposes `x-powered-by: PHP/8.3.38`, `server: LiteSpeed`, `platform: hostinger`, `panel: hpanel`, and `content-security-policy: upgrade-insecure-requests`.

---

## 1. Authentication, Registration, Logout & Session Lifecycle (6 Contracts)

### 1.1 `GET /Agent/login` *(Live Verified — `200 OK`, `26,920 B`, `741 ms`)*
- **Auth**: Public.
- **Response Headers**: `content-type: text/html; charset=UTF-8`, `cache-control: no-cache, private`, sets initial `XSRF-TOKEN` and `b2_session` (`Max-Age=3600`).
- **UI & Branding**: Title `Dashboard | Travel-Network-Live`. Markets *"Trusted by 2,500+ agents — Issue tickets on PIA, Saudia, Emirates and 30+ airlines. Apply visas, confirm Makkah and Madinah hotels and track every booking from a single dashboard."*
- **Embedded Form (`#form-login`)**: `POST https://travelsnetwork.pk/Agent/login` with fields `_token` (hidden CSRF), `email` (required), `password` (min 6 chars, required), and `remember` (checkbox).
- **Important Note**: Zero CAPTCHA or bot challenge present on login form; also links to `/Agent/register` (`"Business sign up"` / `"Create an agent account"`).

### 1.2 `POST /Agent/login` *(Live Verified — `302 Found`, `370 B`, `1,112 ms`)*
- **Auth**: Public + CSRF `_token`.
- **Request Body** (`application/x-www-form-urlencoded`):
  ```text
  _token=<REDACTED_CSRF>&email=<REDACTED_EMAIL>&password=<REDACTED_PASSWORD>&remember=on
  ```
- **Observed Live Response (`302 Found`)**: Redirects to `https://travelsnetwork.pk/Agent` with rotated authenticated `b2_session` and `XSRF-TOKEN` cookies (`Max-Age=3600`), plus Laravel guard cookie `remember_B2G_*` when `remember` is checked.

### 1.3 `GET /Agent/register` *(Live Verified — `302 Found`, `370 B`, `678 ms`)*
- **Auth**: Guest-only middleware (`RedirectIfAuthenticated`).
- **Observed Live Behavior**: When requested with an authenticated `b2_session`, immediately returns `302 Found` (`370 B`, `Redirecting to https://travelsnetwork.pk/Agent`). Linked publicly from `/Agent/login` and the public topbar.

### 1.4 `POST /Agent/logout` *(Static — `#logout-form` on all 24 authenticated pages)*
- **Auth**: Authenticated `b2_session` + CSRF `_token`.
- **Request Body**: `_token=<REDACTED_CSRF>`.
- **Trigger**: Topbar and sidebar `"Log Out"` links execute `event.preventDefault(); document.getElementById('logout-form').submit();`.

### 1.5 `GET /Agent/logout` *(Static — Client-Side Inactivity Timeout Script)*
- **Auth**: Authenticated `b2_session`.
- **Source**: Inline `SCRIPT 0` present on every Ynex portal page (`agent-dashboard.html`, `agent-accounts-ledger.html`, `agent-announcements.html`, `agent-banks-*.html`, `agent-flights-allFlight.html`, `agent-profile.html`, `agent-umrah-bookings.html`).
- **Behavior**: Sets `const timeLimit = 3600000;` (60 minutes, matching `b2_session` `Max-Age=3600`, though the developer comment reads `// 5 Minutes in milliseconds (Testing ke liye 5000 )`), resets on `['mousemove', 'keydown', 'click', 'scroll', 'touchstart']`, and opens a SweetAlert2 modal:
  - Confirm (`Continue`) -> `window.location.href = "https://travelsnetwork.pk/Agent/login"`.
  - Cancel (`Logout`) -> `window.location.href = "https://travelsnetwork.pk/Agent/logout"`.

### 1.6 `GET /refresh-csrf` *(Static — Periodic CSRF Keepalive Poller)*
- **Auth**: Session cookie (`b2_session`).
- **Source**: Inline script present on `/Agent/login`, `/Agent`, `/Agent/dashboard`, `/flight_listing`, `/traveller-details/*`, and all Ynex portal modules.
- **Cadence**: `setInterval(refreshCsrfToken, 900000)` (**every 15 minutes**).
- **Expected Response (`application/json`)**:
  ```json
  { "token": "<ROTATED_CSRF_TOKEN>" }
  ```
- **Client Side Effect**: Mutates `meta[name="csrf-token"]` and every `input[name="_token"]` across all forms on the page so long-running booking tabs avoid Laravel `419 Page Expired` errors.

---

## 2. Agent Search Home, KPI Dashboard & Analytics (3 Contracts)

### 2.1 `GET /Agent` *(Live Verified — `200 OK`, `119,141 B`, `775 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Role**: Primary post-login **Flight Search Engine** workspace (replaces the hidden legacy `/Agent/Flights/index`).
- **Capabilities Embedded in Page**:
  - Multi-trip search form (`#flightForm`: `oneway`, `return`, `multicity`), cabin selector (`Economy`, etc.), passenger counters (`adults`, `children`, `infants`), and `POST /loading` AJAX submitter.
  - Airport typeahead hitting `GET /ajax/airports?q=...` and minimum-fare calendar widget hitting `GET /calendarFares`.
  - Browser geolocation auto-fill calling `GET https://api.bigdatacloud.net/data/reverse-geocode-client` and defaulting preferred countries to `['pk', 'ae', 'sa']`.
  - Top navigation bar linking to `/Agent/dashboard`, `/Agent/Flights/allFlight`, `/Agent/Banks/addPayment`, `/Agent/Announcements`, and static placeholder pages (`/flights`, `/visa`, `/hotels`, `/groups`).

### 2.2 `GET /Agent/dashboard` *(Live Verified — `200 OK`, `53,730 B`, `782 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Role**: Ynex Bootstrap 5 Agent KPI & Account Overview dashboard.
- **Observed Live KPIs & Charts**:
  - **Booking Status Donut Chart (`#agentBookingStatusChart`)**: `4` slices — `Hold`, `Ticketed`, `Unknown`, `Cancelled` (observed live: `[0, 0, 0, 0]`).
  - **Agent Booking Overview Line Chart (`#agentBookingChart`)**: 6-month rolling series (`Jul 2026`–`Dec 2026`, observed `[0,0,0,0,0,0]`).
  - **Monthly Trends Bar Chart (`#agentMonthlyTrendChart`)**: 6-month bar series (`Flights`: `[0,0,0,0,0,0]`).
- **Sidebar Navigation Topology (Visible vs. Hidden `d-none`)**:
  - **Visible**: `Flight Search` (`/Agent`), `Dashboard` (`/Agent/dashboard`), `Account & Finance` -> `All Banks` (`/Agent/Banks/allBanks`), `Make Payments` (`/Agent/Banks/addPayment`), `View Payments` (`/Agent/Banks/viewPayment`), `Ledger` (`/Agent/Accounts/ledger`).
  - **Explicitly Hidden via Bootstrap `d-none` Class**: `Search` (`/Agent/Flights/index`), `Hotels` (`/Agent/Hotels/getHotelBookings`), and `Umrah Package` (`/Agent/UmrahPackages/Bookings`) — confirming those 3 non-GDS modules are disabled/stubbed in production.

### 2.3 `GET /agent/dashboard/chart-data` *(Static — AJAX Chart Loader)*
- **Auth**: Authenticated `b2_session`.
- **Source**: Inline `SCRIPT 1` in `captures/portal/agent-dashboard.html` (`function loadAgentChartData(type)`).
- **Note on Path Case**: Uses **lowercase** `/agent/` unlike every other authenticated route (`/Agent/*`).
- **Query Params**: `?type=<period_or_category>`.
- **Expected JSON Response**:
  ```json
  {
    "months": ["Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026"],
    "data": [0, 0, 0, 0, 0, 0]
  }
  ```

---

## 3. Announcements, Profile Settings & Admin Portal Entry (4 Contracts)

### 3.1 `GET /Agent/Announcements` *(Live Verified — `200 OK`, `41,530 B`, `563 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Observed Live Content**: Displays **`1`** promotional announcement dated `22/12/2026` with downloadable banner image `https://travelsnetwork.pk/public/announcements/1797942890_8p4UMbOGnB.jpg` and generic marketing copy (*"Explore the world with Travel Network and enjoy exciting travel offers at competitive prices!"*). Zero operational notices, zero group-ticket circulars, and zero rate sheets.

### 3.2 `GET /Agent/Profile/profile` *(Live Verified — `200 OK`, `41,661 B`, `1,387 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Sub-Agents / Settings Check**: Zero sub-agent management, RBAC roles, markup configuration, or API-key management screens exist in the portal (all agency metadata is flat single-tenant per login).
- **Rendered Form Field Schema (All Personal Values Redacted)**:

| Field `name` | HTML Type | Editable? | Purpose / Notes |
| :--- | :--- | :---: | :--- |
| `_token` | `hidden` | Auto | Laravel CSRF token |
| `username` | `text` | `readonly` | Agent login username |
| `name` | `text` | `readonly` | Primary contact full name |
| `email` | `email` | `readonly` | Registered agent email |
| `number` | `number` | `readonly` | Contact phone number |
| `agency_name` | `text` | `readonly` | Travel agency business name |
| `ntn` | `text` | `readonly` | Pakistan National Tax Number |
| `dts_license` | `text` | `readonly` | Department of Tourist Services license number |
| *(3 unnamed inputs)* | `text` | `readonly` | Display-only account metadata fields |
| `password` | `text` | **Editable** | New password input (`placeholder="Enter new password"` — note `type="text"`, not `type="password"`!) |
| `logo` | `file` | **Editable** | Agency logo upload (`multipart/form-data`) |
| `show_agent` | `checkbox` | **Editable** | Toggles agent branding visibility on printed tickets/itineraries |

### 3.3 `POST /Agent/Profile/profileUpdate/{agentId}` *(Static — Mutation, NEVER CALLED)*
- **Auth**: Authenticated `b2_session` + CSRF `_token`.
- **Content-Type**: `multipart/form-data`.
- **Path Parameter**: `{agentId}` — sequential numeric integer primary key from the `agents` / `users` table (exposing an IDOR surface if server-side ownership checks are missing; actual test account ID redacted).
- **Payload Fields**: `_token`, `username`, `name`, `email`, `number`, `agency_name`, `ntn`, `dts_license`, `password` (optional), `logo` (optional file), `show_agent` (checkbox).

### 3.4 `GET /Admin/login` *(Static — Back-Office Admin Entry)*
- **Auth**: Public.
- **Source**: Linked via `<a href="https://travelsnetwork.pk/Admin/login">` inside public/template pages (`/aboutUs`, `/contactUs`). Not probed (out of scope for B2B agent audit).
