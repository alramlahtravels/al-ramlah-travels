# 04.4 — Bookings, E-Tickets, Corporate Banks & IBFT Payment Requests (`travelnetwork.pk`)

> **Domain Scope**: **27 unique contracts** (**6 live-verified** across **`7` live HTTP requests** + **21 statically extracted**, zero booking/payment mutations invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#64`–`#90` 1:1.

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 64 | `GET` | `/admin/bookings` | Session | **200 Live (#18: 30,304 B, 343 ms)** | Ticket bookings Blade shell (`<agent-bookings-index category="TICKET">`) |
| 65 | `GET` | `/admin/umrah_bookings` | Session | **200 Live (#19: 30,325 B, 519 ms)** | Umrah package bookings shell (`category="UMRAH PACKAGE"`) |
| 66 | `GET` | `/admin/bank_details` | Session | **200 Live 2× (#20 HTML 30.5 KB; #26 JSON 3.3 KB)** | Dual HTML/JSON paginated banks directory (`6` active + `2` `XYZ`) |
| 67 | `GET` | `/admin/get/banks` | Session | **200 Live (#27: 2,795 B, 277 ms)** | Flat JSON bank array for IBFT payment creation dropdown |
| 68 | `GET` | `/admin/payment/request/create` | Session | **200 Live (#21: 30,191 B, 300 ms)** | IBFT deposit slip upload form UI (`<payment-request-create>`) |
| 69 | `GET` | `/admin/payment/requests` | Session | **200 Live (#22: 30,508 B, 276 ms)** | IBFT payment request archive UI (`<payment-request-index>`) |
| 70 | `POST` | `/admin/bookings` | Session | Static (`agent-bookings-index` `?page=`) | Paginated booking filter JSON (`type:"agent"`, `category`, `status`) |
| 71 | `GET` | `/admin/booking/show/{id}` | Session | Static (`agent-bookings-index` / `bookings-index`) | Single booking detail view (`<agent-booking-show>` / `<bookings-show>`) |
| 72 | `POST` | `/admin/booking/show/{id}` | Session | Static (`agent-booking-show` / `bookings-show`) | Fetches full booking + `booking_details[]` + `payments[]` JSON |
| 73 | `POST` | `/admin/booking/update/{id}` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Status transition, passenger edits, discounts, or `{id, type:"notify"}` |
| 74 | `POST` | `/admin/booking/upload-media` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Uploads `passport_file`, `visa_file`, or `hotel_voucher_file` |
| 75 | `GET` | `/admin/ticket/{id}` | Session | Static (`agent-bookings-index` / `bookings-index`) | Printable e-ticket / invoice (`?print_with_fares=yes`) |
| 76 | `GET` | `/admin/bookings/{id}/activity` | Admin | Static (`bookings-show` in `app.js`) | Booking audit activity timeline (`<activity-timeline>`) |
| 77 | `GET` | `/admin/get_filter_options` | Admin | Static (`bookings-index` / `booking-payments-index`) | Populates admin creators/sectors/agents filter dropdowns |
| 78 | `PUT` | `/admin/booking/payment/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Edits booking payment amount (`booking-payments-index`) |
| 79 | `DELETE` | `/admin/booking/payment/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes booking payment record |
| 80 | `GET` | `/admin/bank_details/create` | Admin | Static (Blade `create_route` prop on `<banks-index>`) | Admin add bank account view |
| 81 | `GET` | `/admin/bank_details/edit/{id}` | Admin | Static (`banks-index` in `app.js`) | Admin edit bank account view |
| 82 | `POST` | `/admin/payment/request/create` | Session | Static (**WRITE — NEVER CALLED**) | Submits IBFT deposit slip (`multipart/form-data`, receipt `<2 MB`) |
| 83 | `POST` | `/admin/payment/requests` | Session | Static (`payment-request-index` `?page=`) | Paginated payment requests filter JSON |
| 84 | `GET` | `/admin/payment/request/edit/{id}` | Session/Admin | Static (`payment-request-index` in `app.js`) | Edit pending/declined IBFT request UI |
| 85 | `POST` | `/admin/payment/request/edit/{id}` | Session/Admin | Static (`payment-request-edit` in `app.js`) | Loads IBFT request record JSON (`{ id }`) |
| 86 | `POST` | `/admin/payment/request/update/{id}` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Updates IBFT request + optional replacement receipt (`multipart`) |
| 87 | `POST` | `/admin/payment/request/status/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Approves (`1`) or declines (`2`) IBFT request (reverses allocations on un-approve) |
| 88 | `GET` | `/admin/payment/request/{id}/bookings` | Admin | Static (`payment-request-index` in `app.js`) | Lists bookings eligible for IBFT fund allocation |
| 89 | `POST` | `/admin/payment/request/{id}/booking` | Admin | Static (**WRITE — NEVER CALLED**) | Saves `{ allocations: [{ booking_id, amount }] }` |
| 90 | `POST` | `/admin/payment/request/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Soft-deletes IBFT payment request (`{ id }`) |

---

## 2. Live-Verified Endpoints (`6` Contracts / `7` Requests)

### 2.1 `GET /admin/bookings` & `GET /admin/umrah_bookings`
- **Live Captures**: `captures/portal/admin-bookings.html` (`30,304 B`, `200 OK`, `343 ms`) and `captures/portal/admin-umrah-bookings.html` (`30,325 B`, `200 OK`, `519 ms`).
- **Unified Vue Component**: Both pages mount `<agent-bookings-index route="https://travelnetwork.pk/admin/bookings" group_id="">` (`mod 4229`), differing solely by `category="TICKET"` vs `category="UMRAH PACKAGE"`.
- **Booking Status Enum** (extracted verbatim from `agent-bookings-index` & `bookings-show`): `All` (`-1`), `Hold` (`0`), `Confirmed` / `Sold` (`1`), `Refunded` (`2`), `Canceled` (`3`), `Partial Sold` (`10`).
- **Auto-Cancel Client Timer**: Each `Hold` (`0`) row runs a client countdown timer whose `timeElapsedHandler()` flips `status` to `3` (`Canceled`) on expiry.

### 2.2 `GET /admin/bank_details` (`2` Live Calls) & `GET /admin/get/banks`
- **Live Captures**:
  - `#20` (`Accept: text/html`): `captures/portal/admin-bank-details.html` (`30,499 B`, `200 OK`, `692 ms`) → mounts `<banks-index :can="..." create_route="https://travelnetwork.pk/admin/bank_details/create">`.
  - `#26` (`Accept: application/json`, `?page=1`): `captures/api/bank-details.json` (`3,328 B`, `200 OK`, `352 ms`) → standard Laravel `LengthAwarePaginator` (`current_page: 1`, `per_page: 10`, `total: 8`, `data[]`).
  - `#27` (`Accept: application/json`): `captures/api/get-banks.json` (`2,795 B`, `200 OK`, `277 ms`) → flat 8-element JSON array consumed by `<payment-request-create>` and `<payment-request-index>`.
- **Sanitized Record Schema (`8` Total Rows: `6` Active `status: 10` + `2` Dummy `XYZ` `status: 20`)**:
```json
{
  "id": 1,
  "bank_id": 1,
  "catalyst_account_id": "[REDACTED_ACCT]",
  "title": "TRAVEL NETWORK & TOURS",
  "account_no": "[REDACTED_ACCT]",
  "iban": "[REDACTED_IBAN]",
  "address": null,
  "status": 10,
  "bank_name": "Habib Bank Limited (HBL)",
  "image": "images/banks/hbl.png"
}
```
*(Data Quality Anomaly: `GET /admin/get/banks` does **not** filter out `status: 20` inactive records, returning two dummy `title: "XYZ"` rows [`id: 6, 7`, `bank_id: 0`, `bank_name: ""`] alongside `6` active corporate accounts [`Al Baraka Bank / CASH IN HAND`, `HBL`, `Bank Al-Falah`, `Meezan Bank`, `Faysal Bank`, `UBL`]. Full redacted table in [09-master-reference-catalogs.md](../09-master-reference-catalogs.md).)*

### 2.3 `GET /admin/payment/request/create` & `GET /admin/payment/requests`
- **Live Captures**: `captures/portal/admin-payment-create.html` (`30,191 B`, `200 OK`, `300 ms`) and `captures/portal/admin-payment-requests.html` (`30,508 B`, `200 OK`, `276 ms`).
- **Mounted Props**:
  - `<payment-request-create :on-behalf="false" :agents="[]">` (`mod 3516`) — fetches `/admin/get/banks` on mount.
  - `<payment-request-index route="https://travelnetwork.pk/admin/payment/requests" :user_id="[REDACTED]" :can-review="false" :can-create="true" :delete_payment_request="false" :edit_payment_request="false" asset_path="https://travelnetwork.pk/storage">` (`mod 9649`).
- **Note**: `admin-payment-requests.html` also includes hidden Blade profile/password modals (`POST /admin/update/settings` & `POST /admin/update/password`, Contracts `#10`–`#11`).

---

## 3. Static-Only Contracts (`21` Contracts — Never Invoked)

### 3.1 Booking Management, Media Uploads & E-Tickets (`10` Contracts)
- **`POST /admin/bookings?page=<n>`**: Accepts `{ type: "agent", keyword, dept_date, status, category }` (`TICKET` or `UMRAH PACKAGE`); returns paginated `{ bookings: { data: [...] } }`.
- **`GET /admin/booking/show/{id}`** & **`POST /admin/booking/show/{id}`**: Loads full booking object including `group.airline`, `created_by`, `booking_details[]` (`id`, `booking_id`, `type`, `title`, `surname`, `given_name`, `passport_no`, `dob`, `doe`, `fare`, `discount`, `child_discount`, `status`, media paths), `payments[]`, and `umrah_price_plan`.
- **`POST /admin/booking/update/{id}`** (**WRITE — NEVER CALLED**): Used by both agents (passenger name/passport correction when `enable_pax_update` is toggled on) and admins (status changes `0/10/1/2/3`, discounts, follower admin assignment, or `{ id, type: "notify" }`).
- **`POST /admin/booking/upload-media`** (**WRITE — NEVER CALLED**): `FormData` upload accepting `file_type` in `{ "passport_file", "visa_file", "hotel_voucher_file" }` linked to `booking_detail_id`. Served back from `/storage/<path>`.
- **`GET /admin/ticket/{id}`**: Printable passenger e-ticket (`?print_with_fares=yes` toggles invoice fare printing).
- **`GET /admin/bookings/{id}/activity`**, **`GET /admin/get_filter_options`**, **`PUT /admin/booking/payment/update/{id}`**, **`DELETE /admin/booking/payment/delete/{id}`**: Admin audit log, filter options, and recorded payment adjustments (`booking-payments-index`, `mod 7585`).

### 3.2 Banks & IBFT Payment Request Workflow (`11` Contracts)
- **`GET /admin/bank_details/create`** & **`GET /admin/bank_details/edit/{id}`**: Admin bank account CRUD views gated by `create_bank_detail` / `edit_bank_detail`.
- **`POST /admin/payment/request/create`** (**WRITE — NEVER CALLED**): `multipart/form-data` submitting `bank_id`, `bank_name`, `account_number`, `account_title`, `receipt_number`, `from_account_name`, `remarks`, `payment_date`, `amount` (integer PKR), `receipt` (image `<2048 KB`), `receipt_url`.
- **`POST /admin/payment/requests?page=<n>`**: Accepts `{ from_date, to_date, agent, bank_id, receipt, amount, agent_id, status }` (`status` enum: `-1` All, `0` Pending, `1` Approved, `2` Declined).
- **`GET/POST /admin/payment/request/edit/{id}`**, **`POST /admin/payment/request/update/{id}`**, **`POST /admin/payment/request/status/{id}`** (supports allocation reversal when un-approving `status == 1`), **`GET /admin/payment/request/{id}/bookings`**, **`POST /admin/payment/request/{id}/booking`** (`{ allocations }`), and **`POST /admin/payment/request/delete/{id}`**.
