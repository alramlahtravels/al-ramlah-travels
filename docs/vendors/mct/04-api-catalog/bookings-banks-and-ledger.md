# 04.4 — Bookings, GMS Rebook/Import, Payments, Banks & Agent Ledger (`mcttravels.com`)

> **Domain Scope**: **17 unique contracts** (**6 live-verified** across **`6` live HTTP calls** + **11 statically extracted**, zero booking/payment mutations invoked).
> **Reconciliation**: Matches [README.md](./README.md) rows `#74`–`#90` 1:1.
> **Key Architecture Differences vs. `travelnetwork.pk`**: MCT has **NO self-service IBFT payment-request upload module** (`/admin/payment/request/*` absent) and **NO Catalyst ERP ledger integration** — instead, MCT provides a native printable/XLSX agent ledger (`/admin/agents/ledger/report`), server-side admin receipt recording (`/admin/booking/payment/store`), and **GMS supplier booking operations** (`refresh_provider`, `/admin/booking/rebook/{id}`, `/admin/booking/import_gms`).

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 74 | `GET` | `/admin/bookings` | Session | **200 Live (#7: 24,563 B, 522 ms)** | Ticket bookings Blade shell (`<agent-bookings-index category="TICKET">`) |
| 75 | `POST` | `/admin/bookings` | Session | **200 Live (#18: 530 B, 904 ms; `?page=1`)** | Paginated booking filter JSON (`per_page: 15`, `total: 0`) |
| 76 | `GET` | `/admin/umrah_bookings` | Session | **200 Live (#8: 24,570 B, 568 ms)** | Umrah bookings Blade shell (`category="UMRAH PACKAGE"`) |
| 77 | `GET` | `/admin/bank_details` | Session | **200 Live (#10: 32,329 B, 581 ms)** | Blade SSR table of `8` Mian Channu corporate banks |
| 78 | `GET` | `/admin/agents/ledger/report/from` | Session | **200 Live (#9: 25,713 B, 510 ms)** | Date-range picker form submitting to `/admin/agents/ledger/report` |
| 79 | `GET` | `/admin/agents/ledger/report` | Session | **200 Live (#17: 3,021 B, 918 ms)** | Printable HTML + SheetJS XLSX running debit/credit ledger (`0.00`) |
| 80 | `GET` | `/admin/booking/show/{id}` | Session | Static (`agent-bookings-index.js` / `bookings-index.js`) | Single booking preview UI (`<agent-booking-show>` / `<bookings-show>`) |
| 81 | `POST` | `/admin/booking/show/{id}` | Session | Static (`agent-booking-show.js` / `bookings-show.js`) | Fetches booking detail JSON (`{refresh_provider: boolean}`) |
| 82 | `POST` | `/admin/booking/update/{id}` | Session/Admin | Static (**WRITE — NEVER CALLED**) | Updates status/pax/discounts, uploads `passport_image` / visa (`multipart`), or `{id, type:"notify"}` |
| 83 | `GET` | `/admin/booking-detail/{id}/visa-file` | Session/Admin | Static (`agent-booking-show.js` / `bookings-show.js`) | Streams passenger visa PDF (`?download=1`) |
| 84 | `GET` | `/admin/ticket/{id}` | Session | Static (`agent-bookings-index.js` / `bookings-index.js`) | Printable e-ticket / invoice (`?print_with_fares=yes`) |
| 85 | `GET` | `/admin/get_filter_options` | Admin | Static (`bookings-index.js`) | Admin booking filter dropdown options (admins, sectors) |
| 86 | `POST` | `/admin/booking/rebook/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Rebooks a cancelled GMS booking with the same passenger manifest |
| 87 | `POST` | `/admin/booking/import_gms` | Admin | Static (**WRITE — NEVER CALLED**) | Imports an external GMS booking (`{gms_preference_id, gms_booking_id}`) |
| 88 | `GET` | `/admin/booking/payment/{id}` | Admin | Static (`booking-payments-index.js` / `table.js`) | Printable payment receipt view |
| 89 | `POST` | `/admin/booking/payment/store` | Admin | Static (**WRITE — NEVER CALLED**) | Admin records cash/bank payment against a `booking_id` |
| 90 | `DELETE` | `/admin/booking/payment/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes a recorded payment receipt (`booking-payments-index.js`) |

---

## 2. Live-Verified Endpoints (`6` Contracts / `6` Requests)

### 2.1 `GET /admin/bookings`, `POST /admin/bookings?page=1` & `GET /admin/umrah_bookings` (`#74`–`#76`)
- **Live Captures**: `#7` (`24,563 B`, `522 ms`), `#18` (`530 B`, `904 ms`), and `#8` (`24,570 B`, `568 ms`).
- **Component & Filter Schema**: Both views mount `<agent-bookings-index route="https://mcttravels.com/admin/bookings" group_id="" category="TICKET|UMRAH PACKAGE">`.
- **POST Filter Payload**: `{ type: "agent", keyword: null, pnr: null, dept_date: null, status: { label: "All", value: "-1" }, payment_status: "all", category: "TICKET"|"UMRAH PACKAGE" }`.
- **Booking Status Enum**: `-1` (`All`), `0` (`Hold`), `1` (`Confirmed` / `Sold`), `2` (`Refunded` — admin view), `3` (`Canceled`). (Note: No `10` `Partial Sold` status on MCT; instead partial payments are derived via `paymentPaid` / `paymentDue` / `paymentStatus`.)
- **Verbatim Response (`#18`, Clean Zero Baseline)**:
```json
{
  "bookings": {
    "current_page": 1,
    "data": [],
    "per_page": 15,
    "total": 0
  }
}
```

### 2.2 `GET /admin/bank_details` (`#77`)
- **Live Capture**: `#10` (`32,329 B`, `200 OK`, `581 ms`) — pure Blade SSR table (unlike `travelnetwork.pk`'s Vue `<banks-index>` JSON paginator).
- **Content**: Lists **8 Pakistani bank accounts** titled **`MIAN CHANNU TRAVELS INTERNATIONAL`** across `UBL`, `Meezan Bank`, `HBL`, `MCB`, `Askari Bank`, `Bank Al-Habib`, `Bank Al-Falah`, and `Faysal Bank` (Mian Channu / GT Road branches; all account numbers redacted — full table in [09-master-reference-catalogs.md](../09-master-reference-catalogs.md)). No self-service IBFT upload page is exposed to Agents; deposits are reconciled offline with MCT accounts desk and entered by staff via `POST /admin/booking/payment/store`.

### 2.3 `GET /admin/agents/ledger/report/from` & `GET /admin/agents/ledger/report` (`#78`–`#79`)
- **Live Captures**: `#9` (`25,713 B`, `510 ms`) and `#17` (`3,021 B`, `918 ms`, `?agent_id=1450&from_date=2026-01-01&to_date=2026-12-31`).
- **Query Parameters**: `agent_id` (`1450`), `from_date` (`YYYY-MM-DD`), `to_date` (`YYYY-MM-DD`).
- **Output Format**: Standalone XHTML print sheet loading SheetJS (`xlsx@0.15.1`) with columns `Date`, `Invoice`, `Remarks`, `Debit`, `Credit`, `Balance`. Verified clean baseline: `Opening Balance: 0.00`.

---

## 3. Static-Only Contracts (`11` Contracts — Never Invoked)

- **Booking Show, Provider Sync & Document Uploads (`#80`–`#84`)**:
  - `GET /admin/booking/show/{id}` & `POST /admin/booking/show/{id}` (`{ refresh_provider: boolean }` — triggers live status/ticket pull from upstream GMS or eCRM provider and toasts `"Booking refreshed from provider."`).
  - `POST /admin/booking/update/{id}` (**WRITE**): Handles three modes — (1) JSON passenger/status/discount update (admin minimum fare floor guard `"You can not sell below PKR ..."`), (2) `multipart/form-data` with `type: "passport_image"` (agent or admin) or visa file upload (admin), and (3) `{ id, type: "notify" }` (admin notification trigger).
  - `GET /admin/booking-detail/{id}/visa-file[?download=1]`: Streams uploaded passenger visa document.
  - `GET /admin/ticket/{id}[?print_with_fares=yes]`: Printable e-ticket / invoice.
- **GMS Federation & Payment Administration (`#85`–`#90`)**:
  - `GET /admin/get_filter_options`: Admin filter metadata for `bookings-index.js`.
  - `POST /admin/booking/rebook/{id}` (**WRITE**): Re-creates a cancelled GMS booking with the identical passenger manifest and redirects to `/admin/booking/show/{newId}`.
  - `POST /admin/booking/import_gms` (**WRITE**): Pulls an out-of-band upstream booking into MCT using `{ gms_preference_id, gms_booking_id }`.
  - `GET /admin/booking/payment/{id}`, `POST /admin/booking/payment/store` (`{ booking_id, ... }`), `DELETE /admin/booking/payment/delete/{id}`: Admin receipt ledger management. *(Prop-injected admin list route: `booking-payments-index.js` `POST this.route?page=`.)*
