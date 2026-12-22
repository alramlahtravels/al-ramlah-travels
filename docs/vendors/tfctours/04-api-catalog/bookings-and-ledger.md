# API Catalog — Bookings, Payments, Banks, Ledger & Zip Accounts ERP (31 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **31 unique endpoints** — **8 verified live**, **16 in Agency SPA**, **15 Admin-only** (`/admin-portal/`).

---

## 1. Group Ticket Bookings (`/api/bookings*` — 14 Endpoints)

*(Note: Seat-map aggregation endpoints `GET /api/bookings/getBookedSeats` and `GET /api/bookings/my-booked-seats` are documented under [group-tickets.md](group-tickets.md).)*

### 1.1 Agency Group Booking Endpoints (8 Endpoints)

| Method | Path | Status | Exact Query Params / Request & Response Contract |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/bookings` | **200 Live** (`90 B`) | **Shared (`Agency` + `Admin`)**. Verified live with historical params (`?page=1&limit=50&fromDate=2020-01-01&toDate=2027-12-31`). Decompiled `MyBookings` (`offset 2,648,336`) sends: `limit` (`1000`), `page`, `search`, `status` (`"on hold" \| "pending" \| "confirmed" \| "cancelled"`), `sector`, `airline`, `fromDate` (`YYYY-MM-dd`). Live response: `{ "success": true, "data": [], "pagination": { "currentPage": 1, "totalPages": 0, "totalBookings": 0 } }`. |
| `GET` | `/api/bookings/my-counts` | **200 Live** (`72 B`) | `{ "success": true, "data": { "confirmed": 0, "hold": 0, "cancelled": 0, "total": 0 } }`. Powers Dashboard KPI cards. |
| `GET` | `/api/bookings/:id` | Static (Shared) | Loads full booking detail for `/dashboard/booking-detail/:id`, `/dashboard/edit-booking/:id` (editable ONLY while `status === "on hold"`), and `/admin-portal/booking-detail/:id`. |
| `POST` | `/api/bookings` | Static *(Mutation)* | Creates `"on hold"` group booking (`groupId`, `source`, `sector`, `airline`, `pnr`, `passengers[]`, `pricing`). Returns `{ success: true, data: { bookingReference, expiresAt } }` where `expiresAt` is computed from `/api/global-settings` per-provider `timeSlabs`! |
| `PUT` | `/api/bookings/:id` | Static *(Mutation)* | Updates passengers & totals on an `"on hold"` booking. |
| `PATCH` | `/api/bookings/:id/cancel` | Static *(Mutation)* | Agency self-cancellation (`status → "cancelled"`). |
| `DELETE` | `/api/bookings/:id` | Static (Shared) | Hard-deletes a booking record. |
| `POST` | `/api/bookings/upload-document` | Static *(Mutation)* | `multipart/form-data` (`document`: JPG, PNG, WEBP, PDF) → `{ success: true, url }`. |

### 1.2 Admin Group Booking Operations (6 Endpoints — Admin SPA `/admin-portal/all-bookings` & `/booking-detail/:id`)

| Method | Path | Gating Permission | Purpose & Payload Contract |
| :---: | :--- | :---: | :--- |
| `PATCH` | `/api/bookings/:id/status` | `update_bookings_status` | Transitions booking `status` (`"on hold" \| "pending" \| "confirmed" \| "cancelled"`), posting or reversing agency Zip Accounts ledger entries upon `"confirmed"`. |
| `PATCH` | `/api/bookings/:id/discounts` | `update_bookings_discount` | Applies admin PKR discount(s) to an existing group booking and updates `grandTotal`. |
| `PATCH` | `/api/bookings/:id/extend-hold` | `bookings_action_buttons` | Extends `expiresAt` countdown timer on an `"on hold"` booking so it is not auto-cancelled. |
| `PATCH` | `/api/bookings/:id/ticket-number` | `manage_bookings` | Assigns issued 13-digit airline e-ticket numbers / updated PNR onto confirmed passengers. |
| `POST` | `/api/bookings/:id/refund` | `bookings_action_buttons` | Processes a confirmed ticket refund (posting credit/refund adjustment to Zip Accounts). |
| `PATCH` | `/api/bookings/bulkTogglePriceOnCall` | `manage_bookings` | Bulk-toggles price-on-call flag across bookings. |

---

## 2. Bank Accounts (`/api/bank*` — 5 Endpoints)

- **`GET /api/bank`** *(Verified Live — HTTP 200, 1,021 B, 2 active accounts; Shared)*:
  Returns 2 active Allied Bank Ltd. (ABL) Gujranwala accounts (`1107 - DC Colony Br` & `Satellite Town Br`) with `accountTitle: "THE FLIGHT CENTRE TRAVEL & TOURS"`, `<REDACTED_ACCOUNT_NO>`, `<REDACTED_IBAN>`, Cloudinary `logo`, and `status: "Active"`. Also lazy-fetched by `printIatiBooking` (`je.get("/bank")` at `index-B5Df6QDt.js` offset `2,636,430`).
- **Admin Bank CRUD (4 Static Endpoints — Admin SPA `/admin-portal/add-bank`)**:
  - `POST /api/bank/add` — Creates bank deposit account (`multipart/form-data` logo upload).
  - `PUT /api/bank/:id` — Updates bank account details.
  - `DELETE /api/bank/:id` — Deletes bank account.
  - `PATCH /api/bank/toggleStatus/:id` — Toggles `status` between `"Active"` and `"Inactive"`.

---

## 3. Payments & Agency / Admin Ledgers (`/api/payment*` — 9 Endpoints)

### 3.1 Agency Payment & Ledger Endpoints (4 Endpoints — Agency SPA)
- **`GET /api/payment/me`** *(Verified Live — HTTP 200, 46 B)*:
  - Query params: `dateFrom=YYYY-MM-DD`, `dateTo=YYYY-MM-DD`, `status=All|Posted|Un Posted|Rejected`.
  - Live response: `{ "success": true, "data": [], "total": 0, "count": 0 }`.
- **`POST /api/payment/add`** *(Static Mutation)*:
  - `multipart/form-data`: `date`, `description`, `bankAccount` (Zip Accounts `_id`), `amount`, `status: "Un Posted"`, `user`, `booking?`, `receipt?`.
- **`GET /api/payment/ledger/me`** *(Verified Live — HTTP 200, 96 B; Pass-1 + Pass-2 Historical Probe)*:
  - **Exact Query Parameters (`index-B5Df6QDt.js` offset `2,565,035`)**: `dateFrom=YYYY-MM-DD`, `dateTo=YYYY-MM-DD` (verified live across `2020-01-01`..`2026-12-31`; ignores `page`/`all` — returns unpaginated statement for the date window; polled without params by `AgentHeader` on every route change!).
  - **Live Response**: `{ "success": true, "data": [], "openingBalance": 0, "totals": { "debit": 0, "credit": 0 }, "closingBalance": 0 }`.
  - **Statement Row Schema**: `{ date, voucherId, ticketNumber, description, debit, credit }` (+ optional `account` metadata object). Running balance: `openingBalance + sum(debit) - sum(credit)` (`< 0` = `CR`, `>= 0` = `DR`).
- **`GET /api/payment/ledger/me/export/:format`** *(Static)*:
  - `:format` in `"csv" | "excel"` (`?dateFrom=&dateTo=&userName=`). PDF export is rendered client-side via `html2canvas` + `jsPDF`.

### 3.2 Admin Payment Voucher & Multi-Agency Ledger Endpoints (5 Endpoints — Admin SPA)
Used by `/admin-portal/view-payment-voucher`, `/view-payment-voucher/edit/:id`, and `/ledger/:id`:

| Method | Path | Purpose & Contract |
| :---: | :--- | :--- |
| `GET` | `/api/payment` | Lists all agencies' uploaded payment deposit vouchers (`Un Posted`, `Posted`, `Rejected`). |
| `GET` | `/api/payment/:id` | Hydrates single payment deposit voucher on `/admin-portal/view-payment-voucher/edit/:id`. |
| `PUT` | `/api/payment/:id` | Approves (`status: "Posted"`, crediting the agency's Zip Accounts GL head and debiting the receiving bank GL head) or rejects (`status: "Rejected"`) a payment voucher. |
| `GET` | `/api/payment/ledger/:id` | Fetches the Zip Accounts running ledger statement for any specific agency `:id` (`?dateFrom=&dateTo=`). |
| `GET` | `/api/payment/ledger/:id/export/:format` | Downloads CSV or Excel ledger export for agency `:id` (`:format` in `"csv" \| "excel"`). |

---

## 4. Complete Zip Accounts ERP Integration Audit (`/api/zip-accounts/*` — 3 Endpoints, 100% Live Verified)

Exhaustive static scan across **100% of both the 3.41 MB Agency SPA and 4.37 MB Admin SPA** confirms that **exactly 3 `/api/zip-accounts/*` endpoints exist** on `groups.tfctours.com/api` (all 3 verified live `200 OK`; write postings into Zip Accounts occur server-side inside `PUT /api/payment/:id`, `PATCH /api/bookings/:id/status`, `POST /api/flight-search/admin/bookings/:id/orders/:orderId/book`, and `POST /api/flight-search/admin/bookings/:id/ledger`):

| Endpoint | Surface | Live Size | Live Counts | Security & Architectural Notes |
| :--- | :---: | :---: | :---: | :--- |
| `GET /api/zip-accounts/accounts/payment-banks` | Agency SPA | 6.45 KB | `all: 10`, `subheads: 1` | Scoped bank account list (`subhead === "Bank"`) for `/dashboard/payment` dropdown. |
| `GET /api/zip-accounts/consultants` | Shared (`Agency` + `Admin`) | 4.82 KB | `count: 4` | Returns 4 internal sales consultants (`salesVoucher`, `name`, `number`, `email`, `branch`, `branches`, `assignedUser`). |
| `GET /api/zip-accounts/accounts/categorized` | Shared (`Agency` + `Admin` `/view-accounts`) | **886.5 KB** | **`all: 718`**, `customers: 38`, `suppliers: 75`, `incomes: 11`, `expenses: 62`, **`vendors: 639`**, `subheads: 21` | **CRITICAL BROKEN FUNCTION-LEVEL AUTHZ**: Intended for Admin `/admin-portal/view-accounts` (`Eh()` hook), yet copied verbatim into the Agency SPA (`useZipAccounts` hook) with **zero role restriction** on the Express route — leaking TFC's entire 718-account general ledger (`account_debit`, `account_credit`, `account_total`, `email`, `phone`, `cell`, `address`) across 21 subheads (`Bank`, `Cash In Hand`, `Customers`, `Consultants`, `Travel Suppliers`, `Visa Suppliers`, `Hotel Suppliers`, `Other Suppliers`, `Incomes`, `Sales`, `Purchase`, `Admin Expenses`, `Owners Capital Investment`, `Travel Agents`, `JINNAH STADIUM EXPENSES`, etc.) to any `Agency` token! |
