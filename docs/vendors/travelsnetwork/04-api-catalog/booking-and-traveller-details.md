# 04C — Traveller Details, Booking Commit, Flight Bookings Ledger & Stubbed Modules API Catalog

> **Domain Scope**: **8** unique `METHOD + path` contracts (**5** live-verified via **11** read-only HTTP calls + **3** statically extracted from HTML forms and inline JS — zero booking commits, holds, or mutations were executed).
> **Critical Security Discovery (`APP_DEBUG=true`)**: Sending a non-numeric `fareKey` (`j1` or `SV__CC01`) to `/traveller-details/{itr}/{itId}/travelport/{fareKey}` triggers an unhandled PHP `ErrorException: Undefined array key 2` returning **`HTTP 500`** with a **`2.11 MB` Laravel Ignition debug dump** (both raw traces were scrubbed from disk after recording metadata).
> **Post-Booking Row-Action Caveat**: Because the test agent account holds **`0`** booked flights in `/Agent/Flights/allFlight`, server-side Blade row templates for PNR detail, ticket issuance, void, refund, cancellation, or PDF voucher download were **not rendered** into HTML. However, the page's `status_f` filter confirms the full `6`-state PNR lifecycle (`1..6`), and inline JS confirms bulk PNR hold-expiry polling via `GET /getExpireTime`.

---

## 1. Pre-Booking Review & Hold Commit Lifecycle (2 Contracts)

### 1.1 `GET /traveller-details/{itr}/{itineraryId}/{source}/{fareKey}` *(Live Verified — `5× 200 OK`, `2× 500`)*
- **Auth**: Authenticated `b2_session` + `?token=<32hex>` query parameter.
- **URL Template** (`window.REVIEW_URL_TPL`): `https://travelsnetwork.pk/traveller-details/__ITR__/__ITID__/__SRC__/__FARE_TYPE__?token=<token>`.
- **Live Capture Matrix (All 7 Probes)**:

| # | Provider | Path Tested (`?token=<REDACTED>`) | HTTP Status | Latency | Payload Size | Critical Forensic Finding |
| :-: | :--- | :--- | :---: | ---: | ---: | :--- |
| 1 | Travelport GDS (`LHE-JED`) | `/traveller-details/1/it_1/travelport/j1` | **`500`** | `2,330 ms` | `2,112,191 B` | **Ignition `APP_DEBUG=true`**: `ErrorException: Undefined array key 2` (requires integer fare index `0`, not `combinabilityCode`!). |
| 2 | Travelport NDC (`LHE-JED`) | `/traveller-details/1/it_19/travelport/SV__CC01` | **`500`** | `2,871 ms` | `2,112,277 B` | **Ignition `APP_DEBUG=true`**: Same `Undefined array key 2` exception on NDC `combinabilityCode`. |
| 3 | AirSial (`LHE-JED`) | `/traveller-details/1/as_it_1/airsial/as_0` | **`200`** | `949 ms` | `91,852 B` | **Silent `200 OK / Grand Total 0 RS` empty-legs fallback**: probe sent inner-leg `as_0` instead of top-level `combinabilityCode` (`as_combo_as_0`, per `flight-listing` L2288–2289); still rendered `ticketType=SITO`, `action_type=continue_hold`. |
| 4 | Travelport GDS (`ISB-DXB`) | `/traveller-details/2/it_1/travelport/0` | **`200`** | `3,124 ms` | `99,741 B` | Accepts integer index `0`; injects **`26`** extra hidden flight/baggage/policy arrays into `#travellerForm`! |
| 5 | Travelport NDC (`ISB-DXB`) | `/traveller-details/2/it_19/travelport/0` | **`200`** | `2,456 ms` | `105,513 B` | Accepts integer index `0`; repeats all `26` hidden arrays per segment (`2` segments = `52` hidden fields). |
| 6 | AirBlue (`ISB-DXB`) | `/traveller-details/2/ab_it_1/airblue/0` | **`200`** | `1,024 ms` | `91,846 B` | **Silent `200 OK / Grand Total 0 RS` empty-legs fallback**: probe sent numeric `0` instead of top-level `combinabilityCode` (`ab_combo_ab_1_0`, per `flight-listing` L2288–2289); no hidden segment arrays rendered. |
| 7 | PIA (`ISB-DXB`) | `/traveller-details/2/pia_it_1_26ef8/pia/pia_62f5e47a` | **`200`** | `931 ms` | `91,874 B` | **Silent `200 OK / Grand Total 0 RS` empty-legs fallback**: probe sent string `pia_62f5e47a` instead of numeric fare index `0` (PIA uses numeric `0..N` like Travelport per `flight-listing` L2288–2289); no hidden segment arrays rendered. |

- **Embedded Client-Side Controls Across All 5 `200 OK` Forms**:
  - **Hold / Session Countdown Timer**: `window.TOKEN_TTL_SECONDS = 600` (10 minutes), `window.TOKEN_EXPIRES_AT` in `+05:00` PKT, `#bookingTimer` yellow default -> `.danger` red alert; fallback redirect `window.BOOKING_DASHBOARD_URL = "https://travelsnetwork.pk/Agent/Flights/index"`.
  - **Passport Validation & Client OCR**: Enforces `window.PASSPORT_EXPIRY_MIN` (`today + 6 months`), strips non-alphanumeric passport numbers to `9` chars (or 13-digit CNIC `XXXXX-XXXXXXX-X` when `IS_LOCAL = true`), and includes an in-browser **MRZ + OCR Passport Scanner** (`MAX_SCAN_BYTES = 5 MB`, `MRZ_LINE_LEN = 44`).
  - **Phone & SIM Operator Validator**: Uses `intl-tel-input` v17.0.8 (`preferredCountries: ['pk', 'ae', 'us', 'gb', 'sa']`). Contains a **prefix collision bug**: `pakistanSimCodes.jazz` includes `310–319` ahead of `zong` (`310–319`), misclassifying all Pakistani Zong numbers as **Jazz**.

### 1.2 `POST /booking-confirmation-success/{itr}/{itineraryId}/{source}/{fareKey}` *(Static — WRITE, NEVER CALLED)*
- **Auth**: Authenticated `b2_session` + CSRF `_token` + `?token=<32hex>`.
- **Form ID**: `#travellerForm` (`method="POST"`). Submit button `.js-submit-action` (`"Continue & Hold"`) dynamically binds `data-action-url` and `data-action-type="continue_hold"` into `#action_type`.
- **Core Payload Fields (All 4 Returning Providers)**:
  - Control: `_token`, `action_type` (`"continue_hold"`), `ticketType` (`"SITO"` — Sold Inside, Ticketed Outside / BSP indicator).
  - Passenger Arrays (per adult; child/infant follow same suffix pattern): `adult_title[]`, `adult_first[]`, `adult_last[]`, `adult_dob[]` (default `today - 25y`), `adult_pass_no[]`, `adult_nationality[]`, `adult_pass_iss_con[]`, `adult_expire[]` (min `today + 6m`).
  - Contact Fields: `agent_phone`, `agent_sim_operator`, `booker_email` (pre-filled with logged-in agent email), `client_phone`, `client_sim_operator`, `client_email`.
- **Additional Client-Supplied Hidden Arrays (Travelport GDS & NDC ONLY — `26` extra fields!)**:
  - Segment Metadata (repeated per segment): `dep[]`, `dep_date[]`, `dep_time[]`, `dep_terminal[]`, `flight_duration[]`, `stopover[]`, `arr[]`, `arr_date[]`, `arr_time[]`, `arr_terminal[]`, `marketing_flight_no[]`, `marketing_carrier[]`, `operating_flight_no[]`, `operating_carrier[]`, `equipment[]`, `fare_name[]` (`AirlinePrivateFare` / `PublicFare`), `cabin_class[]`, `sub_cabin[]` (booking class e.g. `V`, `L`).
  - Passenger-Segment Policy Metadata: `adult_hand_baggage[]`, `adult_checked_baggage[]`, `adult_meal[]`, `adult_change_policy[]`, `adult_refund_policy[]`, `adult_seg_flight_no[]`, `adult_seg_from[]`, `adult_seg_to[]`.
  - **Security Note**: Trusting client-posted `fare_name[]`, `adult_checked_baggage[]`, or `adult_refund_policy[]` without server-side re-validation creates a parameter-tampering risk on saved booking vouchers.

---

## 2. Flight Bookings Management & PNR Hold-Expiry Sync (3 Contracts)

### 2.1 `GET /Agent/Flights/allFlight` *(Live Verified — `200 OK`, `51,441 B`, `696 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Table Columns (`#file-export` DataTable with CSV/Excel/PDF/Print Buttons 2.2.3)**: `#`, `Supplier`, `Booking Date`, `Departure`, `PNR`, `Route`, `Passengers`, `Financials`, `Status`, `Actions`.
- **Observed Live Data**: `0` booking rows.
- **Filter Taxonomies Extracted Verbatim**:
  - **`status_f` (`6` Integer States)**: `1` = `Booked/Hold (PNR)`, `2` = `Issued`, `3` = `Refund`, `4` = `Cancel`, `5` = `Cancel without Issuance`, `6` = `Manual Cancel`.
  - **`airlines_f` (`17` Carriers)**: `PF`, `PA`, `EK`, `ET`, `EY`, `FZ`, `XY`, `GF`, `KU`, `OD`, `WY`, `PK`, `QR`, `SV`, `UL`, `TG`, `HY`.

### 2.2 `POST /Agent/Flights/allFlight` *(Static — Booking Filter Submit)*
- **Auth**: Authenticated `b2_session` + CSRF `_token`.
- **Payload Fields**: `_token`, `from_date_f`, `to_date_f`, `airlines_f`, `status_f`. Clicking any top KPI `.stat-card` populates `#statusInput` and auto-submits `#filterForm`.

### 2.3 `GET /getExpireTime` *(Static — Bulk Travelport PNR Expire-Time Poller, NOT CALLED)*
- **Auth**: Authenticated `b2_session` + `X-CSRF-TOKEN` + `X-Requested-With: XMLHttpRequest`.
- **Source**: Inline `SCRIPT 1` in `captures/portal/agent-flights-allFlight.html`.
- **Trigger**: Auto-executes **1,500 ms after every page load** of `/Agent/Flights/allFlight` (and manually via `#btnBulkExpire` with `confirm('Run expire-time update for ALL travelport bookings with status 1?')`), using **`timeout: 600000` (10 minutes)**.
- **Expected JSON Response**:
  ```json
  {
    "status": true,
    "message": "...",
    "total": 0, "updated": 0, "failed": 0, "skipped": 0,
    "details": [{ "pnr": "ABC123", "status": "updated", "expire_date": "2026-12-23 14:00:00", "reason": null }]
  }
  ```
- **Error Handling**: Explicitly handles `429` (*"Too many requests. Please wait a minute."*) and `504` (*"Request timed out. Use the queue variant (see §4)."*) — revealing the developer copied/adapted an internal guide section without migrating the synchronous bulk job to a Laravel queue!

---

## 3. Disabled / Hidden Legacy & Non-GDS Modules (3 Contracts — All `d-none` in Sidebar)

### 3.1 `GET /Agent/Flights/index` *(Live Verified — `200 OK`, `129,193 B`, `805 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Status**: Hidden via `class="slide d-none"` in the sidebar, yet still referenced as `window.BOOKING_DASHBOARD_URL` on `/traveller-details` token-expiry redirects. Renders an older search UI titled **`dFlight Search Engine | Travel-Network-Live`** (note literal `"dFlight"` typo) with legacy `daterange`, `inOut`, `adult_quantity`, and `child_quantity` inputs.

### 3.2 `GET /Agent/Hotels/getHotelBookings` *(Live Verified — `200 OK`, `1 B`, `585 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Status**: Hidden (`d-none`) in sidebar. Returns literally **`1` byte**: `"0"` (`content-type: text/html; charset=UTF-8`). Proves **zero Hotel booking backend** exists on `travelsnetwork.pk`.

### 3.3 `GET /Agent/UmrahPackages/Bookings` *(Live Verified — `200 OK`, `34,921 B`, `544 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Status**: Hidden (`d-none`) in sidebar. Renders an empty DataTable (`"No Umrah Package bookings found"`) with columns `ID`, `Booking Date`, `Pax Count`, `Hotels`, `Transports`, `Flights`, `Price (SAR)`, `Status`, `Action` and a self-submitting `GET` filter form (`from_date`, `to_date`, `status`: `""|0(Pending)|1(Confirmed)|2(Cancelled)`, `booking_type`: `""|1(MOFA/Umrah)|2(Regular)`). Proves **zero active Umrah package catalog or bookings** exist on `travelsnetwork.pk`.
