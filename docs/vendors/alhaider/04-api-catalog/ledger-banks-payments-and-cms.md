# 04.4 — Agent Ledger, Corporate Banks, Payment Requests, B2C CMS & Prop-Injected Admin Routes (`www.alhaidertravel.pk`)

> **Domain Scope**: **20 unique literal contracts** (**3 live-verified** across **`3` live HTTP requests** + **17 statically extracted**, zero write mutations executed) PLUS **11 Blade-prop-injected admin Vue route descriptors** cataloged verbatim in Section 4 without inventing unverified paths.
> **Reconciliation**: Matches [README.md](./README.md) rows `#52`–`#71` 1:1.

---

## 1. Domain Contract Summary (`20` Literal Contracts)

| # | Method | Path (`www.alhaidertravel.pk`) | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 52 | `GET` | `/admin/agents/ledger/report/from` | Session | **200 Live (#12: 26,312 B, 483 ms)** | Date-range filter form embedding hidden `agent_id=3668` |
| 53 | `GET` | `/admin/party/ledger/report` | Session | **200 Live (#21: 4,923 B, 445 ms)** | Printable A4 ledger (`agent_id`, `from_date`, `to_date`; `0.00` balance) |
| 54 | `GET` | `/admin/bank_details` | Session | **200 Live (#13: 31,779 B, 418 ms)** | HTML table of `8` Faisalabad bank accounts (`7` Al-Haider + `1` Tabaruk Manpower) |
| 55 | `GET` | `/admin/get/banks` | Session/Admin | Static (`payment-create`/`index`/`edit`) | Returns company bank accounts array for payment receipt dropdown |
| 56 | `GET` | `/admin/payment/requests` | Session/Admin | Static (`payment-edit` cancel/redirect) | Payment requests listing UI (not granted to `role_id: 4` Agent sidebar) |
| 57 | `POST` | `/admin/payment/request/create` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Submits IBFT deposit proof (`multipart/form-data`, image `<2 MB`) |
| 58 | `GET` | `/admin/payment/request/edit/{id}` | Session/Admin | Static (`payment-index`) | Edit pending/declined IBFT payment request UI |
| 59 | `POST` | `/admin/payment/request/edit/{id}` | Session/Admin | Static (`payment-edit` `{ id }`) | Loads existing payment request JSON |
| 60 | `POST` | `/admin/payment/request/update/{id}` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Updates IBFT receipt (`multipart/form-data`, optional `again_apply` resubmit) |
| 61 | `POST` | `/admin/payment/request/status/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Approves (`1`), declines (`2`, requires `remarks`), or resets to pending (`0`) |
| 62 | `POST` | `/admin/payment/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes pending (`status === 0`) payment request `{ id }` |
| 63 | `PUT` | `/admin/booking/payment/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates booking payment `{ booking_id, amount }` (`booking-payments-index`) |
| 64 | `DELETE` | `/admin/booking/payment/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes booking payment record (`booking-payments-index`) |
| 65 | `POST` | `/admin/package/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates B2C marketing brochure card (`packages-create`, multipart `<2 MB`) |
| 66 | `GET` | `/admin/package/edit/{id}` | Admin | Static (`packages-index`) | Edit B2C brochure card UI |
| 67 | `POST` | `/admin/package/edit/{id}` | Admin | Static (`packages-edit` `{ id }`) | Loads existing B2C brochure card JSON |
| 68 | `POST` | `/admin/package/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates B2C brochure card (`packages-edit`, multipart) |
| 69 | `POST` | `/admin/package/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes B2C brochure card `{ id }` (`packages-index`) |
| 70 | `POST` | `/admin/upload/image` | Admin | Static (**WRITE — NEVER CALLED**) | Uploads public gallery image (`gallery-create`, multipart) |
| 71 | `POST` | `/admin/gallery/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes gallery image `{ id }` (`gallery-index`) |

---

## 2. Live-Verified Financial Endpoints (`3` Contracts / `3` Calls)

### 2.1 `GET /admin/agents/ledger/report/from`
- **Live Capture**: `#12` (`26,312 B`, `200 OK`, `483 ms`, `12-ledger.html`).
- **Behavior**: Renders *"Agent Ledger Report Filter"* form submitting `GET https://www.alhaidertravel.pk/admin/party/ledger/report` (`target="_blank"`) with:
  - Hidden `agent_id="3668"` (hard-bound to our agency account on Agent role).
  - Required date inputs `from_date` and `to_date` (note minor HTML defect: both inputs share duplicate `id="date_range"`).

### 2.2 `GET /admin/party/ledger/report?agent_id={id}&from_date={Y-m-d}&to_date={Y-m-d}`
- **Live Capture**: `#21` (`?agent_id=3668&from_date=2026-01-01&to_date=2026-12-28`, `4,923 B`, `200 OK`, `445 ms`, `22-ledger-report.html`).
- **Behavior**: Renders standalone A4 printable XHTML ledger report (*"AL-HAIDER INTERNATIONAL TRAVELS & TOURS — Agent Ledger — Agency: Al Ramlah Travels Lahore"*) loading `xlsx@0.15.1` from unpkg CDN and triggering `window.print()` on `DOMContentLoaded`.
- **Columns**: `Date`, `Remarks`, `Debit`, `Credit`, `Balance` + `Grand Total` footer (`Opening Balance: 0.00`, `Debit: 0.00`, `Credit: 0.00`, `Balance: 0.00`).
- **Security Note (Unverified BOLA Risk)**: Because `agent_id` is passed as a plain query parameter (`?agent_id=3668`), we did **NOT** probe any other `agent_id` (strictly read-only own-account scope). Server-side ownership enforcement on `agent_id` should be assumed unhardened in any clean-room clone.

### 2.3 `GET /admin/bank_details`
- **Live Capture**: `#13` (`31,779 B`, `200 OK`, `418 ms`, `13-bank-details.html`).
- **Behavior**: Renders HTML table (`Sr #`, `Bank`, `Title`, `Account No`, `Address`) listing **`8` corporate bank accounts** in Faisalabad (`7× AL HAIDER INTERNATIONAL TRAVEL` across UBL [2], Meezan [2], HBL [2], Bank Al-Falah [1] + `1× TABARUK MANPOWER` at Allied Bank). Unlike `travelnetwork.pk`, no dummy `"XYZ"` rows appear and all account numbers are strictly redacted in [09-master-reference-catalogs.md](../09-master-reference-catalogs.md).

---

## 3. Static-Only Contracts (`17` Contracts — Never Invoked)

### 3.1 Bank Lookup, IBFT Payment Requests & Booking Payments (`10` Contracts)
- **`GET /admin/get/banks`** (`payment-create` `mod 3456`, `payment-index` `mod 7914`, `payment-edit` `mod 6323`): Returns array of `{ id, bank_name, name, title, account_no }` for bank dropdowns.
- **`POST /admin/payment/request/create`** (**WRITE — NEVER CALLED**, `payment-create` `mod 3456`): `multipart/form-data` payload `{ bank_id, bank_name, account_number, account_title, receipt_number, from_account_name, remarks, payment_date, amount (integer PKR), receipt (base64 data URL), receipt_url (File, <2048 KB) }`. Note: our `role_id: 4` Agent account lacks payment-request sidebar links, so Al-Haider handles payment slips via admin desk or higher-tier agent permissions.
- **`GET /admin/payment/requests`**, **`GET/POST /admin/payment/request/edit/{id}`**, **`POST /admin/payment/request/update/{id}`** (adds `image_update`, `is_applicable`, and super-admin `status`/`admin_remarks`), **`POST /admin/payment/request/status/{id}`** (`{ id, status: 0|1|2, remarks? }`), **`POST /admin/payment/delete/{id}`** (`{ id }` when `status === 0`).
- **`PUT /admin/booking/payment/update/{id}`** (`{ booking_id, amount }`) & **`DELETE /admin/booking/payment/delete/{id}`** (`booking-payments-index` `mod 6914`): Admin-only booking payment ledger adjustments.

### 3.2 Legacy B2C Brochure Packages & Gallery CMS (`7` Contracts)
- **`POST /admin/package/store`**, **`GET/POST /admin/package/edit/{id}`**, **`POST /admin/package/update/{id}`**, **`POST /admin/package/delete/{id}`** (`packages-create` `mod 6714`, `packages-edit` `mod 1281`, `packages-index` `mod 1262`): Simple B2C marketing card CRUD (`package_name`, `duration`, `travel_date`, `price`, `details`, `status: 0|1`, `image` `370×300` `<2 MB`) — **NOT an Umrah package pricing engine** (zero hotels, zero room tiers, zero visa/ROE, `0` live rows on `/packages`).
- **`POST /admin/upload/image`** & **`POST /admin/gallery/delete/{id}`** (`gallery-create` `mod 9199`, `gallery-index` `mod 503`): Simple photo gallery CRUD (`0` live rows on `/gallery`).

---

## 4. Blade-Prop-Injected Admin Vue Route Descriptors (`11` Dynamic Prop Endpoints)

The following `11` Vue SFCs compiled inside `/js/app.js` execute Axios calls against Blade-injected route props (`this.route`, `this.store_route`, `this.get_route`, `this.show_route`). Because those admin Blade templates are inaccessible to `role_id: 4` Agents, their exact server-side URLs are intentionally NOT guessed and are documented strictly by component, prop name, HTTP method, and payload contract:

| # | Vue Component (`mod`) | Prop Name | Method | Payload / Purpose |
| :-: | :--- | :--- | :---: | :--- |
| P1 | `users-create` (`3298`) | `this.route` | `POST` | Create user `{ name, email, mobile_no, city, password, account_title, account_number, roles[], status }` |
| P2 | `users-edit` (`8008`) | `this.route` | `POST` | Update user (adds `api_access`, `permissions[]`, optional `password`) |
| P3 | `users-index` (`9550`) | `this.route + "?page=" + e` | `POST` | Paginated users / `account_requests` search `{ type, keyword, role_id, api_access, status }` |
| P4 | `airlines-create` (`4015`) | `this.route` | `POST` | Create airline (`multipart/form-data`: name, short_name, `passenger_name_sequence`, 5 `require_*` flags, logo) |
| P5 | `airlines-edit` (`2346`) | `this.show_route` / `this.route` | `GET` / `POST` | Load `{ airline }` JSON & update airline (`multipart/form-data`) |
| P6 | `airlines-index` (`1767`) | `this.route + "?page=" + e` | `POST` | Paginated airlines table loader |
| P7 | `groups-index` (`5644`) | `this.route + "?page=" + e` | `POST` | Paginated admin groups search `{ pnr, sector, airline_id, dated, date_type, status }` |
| P8 | `bookings-followup` (`8371`) | `this.route` / `this.store_route` | `POST` / `POST` | Load unpaid follow-up bookings & add booking receipt `{ booking_id, amount }` |
| P9 | `auto-cancel-policy` (`8250`) | `this.get_route` / `this.store_route` | `GET` / `POST` | Fetch & update 4-slab auto-cancel hold timers `[{ from_time, to_time, auto_cancel_time }]` |
| P10 | `booking-payments-index` (`6914`) | `this.route + "?page=" + e` | `POST` | Paginated booking payments search `{ dated, keyword, creator }` |
| P11 | `payment-index` (`7914`) & `payment-report` (`1017`) | `this.route + "?page=" + e` | `POST` | Paginated payment requests filter & printable payment report (`packages`/`payments` + `agents`) |
