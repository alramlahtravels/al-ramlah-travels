# 04.4 — Bookings Queues, Ledger & Bank Settlement (`skypass.pk`)

> **Domain Scope**: **13 unique contracts** (**9 live-verified** across **`9` live HTTP requests** + **4 statically extracted**, zero payment adjustments or cancellations triggered).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#29`–`#41` 1:1.
> **Critical Privacy Warning (`SEC-01`)**: Every single one of the `7` booking status pages embeds an **unscoped `<select name="pnr_num">`** leaking **`11,574` platform-wide PNRs (`524 KB` of HTML)** even for an authenticated agent with `0` bookings. All `11,574` PNRs were scrubbed from local captures and zero live PNRs appear in this dossier.

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 29 | `GET` | `/agents/agent-all-pending` | Session | **200 Live (571,179 B raw / 46,517 B scrubbed)** | Pending bookings queue (`0` rows; `11,574`-PNR dropdown leak) |
| 30 | `GET` | `/agents/agent-on-hold-partial` | Session | **200 Live (571,183 B raw / 46,521 B scrubbed)** | Partially paid on-hold bookings (`0` rows; `11,574`-PNR leak) |
| 31 | `GET` | `/agents/agent-all-on-hold` | Session | **200 Live (571,179 B raw / 46,517 B scrubbed)** | On-hold bookings with `syotimer` expiry countdowns (`0` rows; `11,574`-PNR leak) |
| 32 | `GET` | `/agents/agent-credit-given` | Session | **200 Live (571,180 B raw / 46,518 B scrubbed)** | Credit-approved bookings (`0` rows; `11,574`-PNR leak) |
| 33 | `GET` | `/agents/agent-all-on-confirm` | Session | **200 Live (571,182 B raw / 46,520 B scrubbed)** | Confirmed / issued bookings (`0` rows; `11,574`-PNR leak) |
| 34 | `GET` | `/agents/agent-all-on-cancelled` | Session | **200 Live (571,184 B raw / 46,522 B scrubbed)** | Cancelled / expired bookings (`0` rows; `11,574`-PNR leak) |
| 35 | `GET` | `/agents/all-on-hold-bookings` | Session | **200 Live (571,178 B raw / 46,516 B scrubbed)** | Combined all-statuses booking archive (`0` rows; `11,574`-PNR leak) |
| 36 | `GET` | `/agents/ledger` | Session | **200 Live (33,925 B, 1,115 ms)** | DataTables financial statement (`6` main cols + `11`-col detail modal; `0` rows) |
| 37 | `GET` | `/agents/bank_details?type=ticketing` | Session | **200 Live (38,050 B, 691 ms)** | Corporate settlement banks (`3` accounts: HBL, Meezan, UBL) |
| 38 | `POST` | `/agents/get_agent_payment_form` | Session | Static (**NEVER CALLED**) | Loads HTML payment form into `#payment_form` modal (`id`, `agent_id`) |
| 39 | `POST` | `/agents/adjust_payment_booking` | Session | Static (**WRITE — NEVER CALLED**) | Submits bank deposit / payment adjustment against a booking |
| 40 | `POST` | `/agents/cancel_booking` | Session | Static (**WRITE — NEVER CALLED**) | Irreversible booking cancellation via SweetAlert2 confirmation |
| 41 | `GET` | `/agents/booking_details/<bookingId>` | Session | Static (**NEVER CALLED**) | Fetches passenger breakdown rows for the `#ticketModal` popup on `/agents/ledger` |

---

## 2. Live-Verified Endpoints (`9` Contracts / `9` Requests)

### 2.1 The 7 Ticketing Booking Queue Pages (`#29`–`#35`)
All seven sidebar booking views share an identical Blade template, filter form, payment modal, and cancellation script — differing only in the server-side `status` filter applied to the bookings grid:

- **Shared `GET` Filter Form (self-submitting)**:
  - `keyword` (`text`, `#keyword` — also drives live client-side `RegExp` filtering over `.pnrs` cards!)
  - `start_date` (`text`, `#start_date_picker`, jQuery UI Datepicker `dd M yy`)
  - `end_date` (`text`, `#end_date_picker`, jQuery UI Datepicker `dd M yy`)
  - `pnr_num` (`<select name="pnr_num" id="pnr_num">` — **CRITICAL `SEC-01` DATA LEAK**)
- **`<select name="pnr_num">` Schema & Leak Anatomy**:
  - Instead of scoping `SELECT DISTINCT pnr FROM bookings WHERE agent_id = Auth::id()`, the controller executes an unscoped query across the entire platform (`11,574` distinct `<option>` values = `~524.6 KB` of raw HTML added to **every** page load across all 7 booking views, inflating each `46.5 KB` page to `571.2 KB`!).
  - Each `<option value="<REDACTED_PNR>"><REDACTED_PNR></option>` exposes live and historical GDS/airline PNRs belonging to other agencies on the SkyPass platform.
- **Client-Side Booking Expiry Countdown (`.timer`)**:
  - Active hold rows attach `data-time="<minutes>"` and `data-booking_id="<id>"`, initialized via `admin-assets/js/timer.js` (`$timer.syotimer({ layout: "hms", periodUnit: "m", headTitle: "Booking Expiry Time" })`). On `afterDeadline`, the badge flips client-side to `<span class="badge bg-danger">Cancelled</span>`.

### 2.2 `GET /agents/ledger`
- **Live Capture**: `captures/auth/ledger.html` (`33,925 B`, `200 OK`, `1,115 ms`).
- **Filter Form (`id="filterForm"`, `GET` self-submit)**: `_token` (unnecessarily placed inside a `GET` form!), `start_date` (`#startDatePicker`, Flatpickr `d M Y`), `end_date` (`#endDatePicker`, Flatpickr `d M Y`).
- **Primary Statement Table (`#reports-table`, DataTables 1.13.6 — `6` Columns)**:
  `Date`, `Description`, `Remarks`, `Debit`, `Credit`, `Balance` (`0` rows on audit account).
- **Embedded Passenger Breakdown Modal (`#ticketModal` / `#ticketDetailsTable` — `11` Columns)**:
  `SR #`, `Price`, `Discount`, `Title`, `Surname`, `Given Name`, `Type`, `Passport #`, `Date Of Birth`, `Passport Expiry`, `Nationality` — populated dynamically via `GET /agents/booking_details/<bookingId>` when clicking `.viewHistory` (`data-id="<bookingId>"`).
- **Note**: No voucher PDF or CSV statement export button is rendered when the ledger has `0` rows.

### 2.3 `GET /agents/bank_details?type=ticketing`
- **Live Capture**: `captures/auth/bank_details_ticketing.html` (`38,050 B`, `200 OK`, `691 ms`).
- **Corporate Settlement Accounts (`3` Banks — Account Numbers & IBANs Scrubbed)**:

| # | Bank Name | Account Title | Account / IBAN | Branch Address |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `HBL` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | CDA Civic Centre Main Branch Melody, Islamabad - Pakistan |
| 2 | `Meezan Bank limited` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | Jinnah Avenue Branch, Islamabad – Pakistan |
| 3 | `United Bank Limited` | `SKY PASS TRAVEL AND TOURS PVT LTD` | `<REDACTED_ACCT>` / `<REDACTED_IBAN>` | UBL D-Chowk Branch, Islamabad - Pakistan |

---

## 3. Static-Only Contracts (`4` Contracts — Never Invoked)

### 3.1 `POST /agents/get_agent_payment_form` (**NEVER CALLED**)
- **Invocation**: `addPayment(id, agent_id)` in all 7 booking pages sets `#confirm_booking_id` and `#agent_id`, opens `#bookingModal`, and fires `$.ajax({ url: 'get_agent_payment_form', type: 'POST', headers: { 'X-CSRF-TOKEN': '<REDACTED_CSRF>' }, data: { id, agent_id } })` (resolves relative to `/agents/*` → `/agents/get_agent_payment_form`).
- **Response Contract**: JSON `{ view: "<html form snippet>" }` injected into `$("#payment_form").html(response.view)`. *(Potential IDOR vector if server trusts client-supplied `agent_id` — NOT tested.)*

### 3.2 `POST /agents/adjust_payment_booking` (**WRITE — NEVER CALLED**)
- **Form**: `<form method="POST" action="https://skypass.pk/agents/adjust_payment_booking">` wrapping `#bookingModal` on all 7 booking pages. Submits `_token` plus dynamically loaded payment receipt/amount fields from `#payment_form`.

### 3.3 `POST /agents/cancel_booking` (**WRITE — NEVER CALLED**)
- **Invocation**: `confirmCancellation(bookingId)` prompts SweetAlert2 (*"Once canceled, you won't be able to undo this action!"*) and fires `$.ajax({ method: 'POST', url: "https://skypass.pk/agents/cancel_booking", data: { id: bookingId, _token: "<REDACTED_CSRF>" } })`.
- **Response Contract**: JSON `{ success: boolean, message: string }` rendered via `sh_toaster` (`Toast.success` / `Toast.danger`) followed by `window.location.reload()`.

### 3.4 `GET /agents/booking_details/<bookingId>` (**NEVER CALLED**)
- **Invocation**: `.viewHistory` click handler on `/agents/ledger` executes `$.ajax({ url: 'booking_details/' + bookingId, type: 'GET' })` (resolves to `/agents/booking_details/<bookingId>`).
- **Response Contract**: JSON `{ data: "<tr>...</tr>" }` injected directly into `$('#ticketDetailsTable tbody').html(response.data)` for the 11-column passenger detail modal.
