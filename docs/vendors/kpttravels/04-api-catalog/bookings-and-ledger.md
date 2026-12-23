# 04.4 — Bookings, Vouchers, Ledger & Corporate Banks API Catalog

> **Scope**: All agent booking lists (One-Way Groups, Umrah Groups, Full Packages, Quick Packages, Calculator Bookings, MOFA Vouchers, Manual Voucher Orders), running double-entry PKR ledger (`/users/user_ledger.php`), ledger PDF export (`/users/ledpdf.php` IDOR surface), corporate bank accounts & deposit slip upload (`/users/pay_payments.php`), broken redirects (`/my-bookings.php`, `/bank-details.php`), and legacy sidebar stubs.
> **Reconciled Count**: **25 unique contracts** (**11 live-verified** across **`11`** live HTTP requests + **14 static-only**). Zero payment submissions or IDOR probes were executed.

---

## 1. Live-Verified Contracts (11 Contracts / 11 Live Requests)

### 1.1 `GET /my-bookings.php` (#64)
- **Observed**: `HTTP 302`, `1 B`, `990 ms`, `Location: agent-login.php`.
- **Defect**: Even with an active authenticated `PHPSESSID` (valid on every `/users/*` page), `/my-bookings.php` redirects back to `agent-login.php`, indicating a broken or unmigrated session key check on the root wrapper.

### 1.2 Booking & Voucher List Endpoints (#65–#71 — All `0` Live Rows for Clean Audit Account)

| # | Path | Status | Bytes | Latency | Table Columns (Verbatim) |
| :-: | :--- | :-: | --: | --: | :--- |
| 65 | `/users/all-airline_booking.php` | `200` | 29,076 | 767 ms | `Sr #`, `Booking No`, `Group`, `Departure`, `Passenger`, `Total Price`, `Status`, `Action` |
| 66 | `/users/all-airline_booking-umrah.php` | `200` | 29,067 | 1,065 ms | `Sr #`, `Booking No`, `Group`, `Departure`, `Passenger`, `Total Price`, `Status`, `Action` |
| 67 | `/users/package-booking.php` | `200` | 28,052 | 990 ms | `Sr.#`, `Booking`, `Package`, `Currency`, `Room Type`, `AGENT Name`, `Booker Name`, `Status`, `Action` |
| 68 | `/users/quick-package-booking.php` | `200` | 28,052 | 953 ms | `Sr.#`, `Booking`, `Package`, `Currency`, `Room Type`, `AGENT Name`, `Booker Name`, `Status`, `Action` |
| 69 | `/users/all-umrah_booking.php` | `200` | 29,772 | 1,190 ms | `Sr #`, `Booking No`, `Dates`, `Lead Pax`, `Rooms/Beds/Nights`, `Detail`, `Status`, `Action` |
| 70 | `/users/umrah-calculator/all-mofa-vouchers-new.php` | `200` | 25,276 | 1,104 ms | `#`, `Booking No`, `Booking Date`, `Group No`, `Group Name`, `Agent Account`, `Passports`, `Pax`, `Action` |
| 71 | `/users/umrah-calculator/list-orders.php` | `200` | 27,111 | 894 ms | `Order`, `Booking Date`, `Lead Pax`, `Agent / Booker`, `Stay`, `Rooms`, `Total`, `Status`, `Action` (`GET` search filter `?search=`) |

*Note*: `/users/package-booking.php` and `/users/quick-package-booking.php` return identical byte sizes (`28,052 B`) and empty `<title>` tags, differing only in the SQL filter (`package_type` full vs quick Ticket+Visa).

### 1.3 `GET /users/pay_payments.php` (#72)
- **Observed**: `HTTP 200`, `32,823 B`, `833 ms`.
- **Corporate Bank Dropdown (`select[name="bank"]`)**: Exposes **`4` corporate Pakistani bank accounts** with database primary keys `1`, `4`, `5`, `6` (missing `2`, `3` = deactivated historical banks):
  - `bank="1"`: `HABIB BANK(HBL)5012-7000629155 | Kahror Pacca Travels | PK80HABB0050127000629155`
  - `bank="4"`: `MEEZAN BANK(MBL)0321-0105923159 | Kahror Pacca Travels | PK42MEZN0003210105923159`
  - `bank="5"`: `UNITED BANK(UBL) 0259-301641258 | Kahror Pacca Travels | PK94UNIL0109000301641258`
  - `bank="6"`: `BANK ALFLAH(BAF)0466-1008750564 | Kahror Pacca Travels HAJJ & UMRAH | PK74ALFH0466001008750564`
- **Payments History Table**: Columns `#`, `Voucher Id`, `Date`, `Description`, `Amount`, `Status` (`Un-Posted` / `Posted`), `Remarks`, `Receipt`; total `PKR: 0`. Also includes an inline modal to re-upload a payment receipt (`main_id`, `now_title`, `attach`).

### 1.4 `GET /users/user_ledger.php` (#73)
- **Observed**: `HTTP 200`, `30,203 B`, `759 ms`.
- **Ledger Schema**: Columns `V #.`, `Dated`, `Description`, `Debit`, `Credit`, `Balance`, `Added by`, plus summary row (`Total Debit`, `Total Credit`, `Closing Balance`: `0.00 Dr`). Default date window prefilled to 60 days (`2026-10-22` to `2026-12-22`).
- **IDOR Surface (`SEC-04`)**: Renders an explicit download hyperlink to `ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=Thu, 22 Oct 2026&to=Tue, 22 Dec 2026` — identical to `upsky.pk`'s Journey Online sequential integer `acc_id` ledger PDF endpoint (**NEVER probed or enumerated**).

### 1.5 `GET /bank-details.php` (#74)
- **Observed**: `HTTP 404`, `25 B`, `915 ms`.
- **Defect**: Linked from `/package2/index.php` and all `confirm-*.php` topbars; actual bank details live exclusively inside `/users/pay_payments.php`.

---

## 2. Static-Only Contracts (14 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Purpose |
| :-: | :---: | :--- | :--- | :--- |
| 75 | `GET` | `/users/ledpdf.php` | `auth/users-ledger.html` | PDF ledger export (`?acc_id=<REDACTED_ACC_ID>&from=<date>&to=<date>`). **IDOR risk — NEVER CALLED**. |
| 76 | `POST` | `/users/user_ledger.php` | `auth/users-ledger.html` | Ledger date filter (`date_from`, `date_to`) + payment voucher modal (`voucher_id`, `agent_id`, `currency`, `amount`). |
| 77 | `POST` | `/users/pay_payments.php` | `auth/users-topup-payments.html` | **WRITE**: `multipart/form-data` deposit slip upload (`c_date`, `desc`, `bank`, `amount`, `attach`), history filter (`date_from`, `date_to`, `trash`, `filter`), or receipt re-upload (`main_id`, `now_title`, `attach`). |
| 78 | `GET` | `/users/view_received.php` | All 14 `/users/*` pages | Commented-out `View Received` payments sidebar link. |
| 79 | `GET` | `/users/all-flight-booking.php` | All 14 `/users/*` pages | GDS/Airline booking list sidebar link. |
| 80 | `GET` | `/users/all-hotelbooking.php` | All 14 `/users/*` pages | Commented-out `My Hotel Bookings` sidebar link. |
| 81 | `GET` | `/users/all-visabooking.php` | All 14 `/users/*` pages | Commented-out `My Visa Bookings` sidebar link. |
| 82 | `GET` | `/users/all-mofa-vouchers.php` | `auth/flights-bookings.html` | Legacy MOFA voucher list (superseded by `/users/umrah-calculator/all-mofa-vouchers-new.php`). |
| 83 | `GET` | `/users/new-all-umrah.php` | All 14 `/users/*` pages | Commented-out `Economy Umrah Packages` bookings link. |
| 84 | `GET` | `/users/umrah-calculator/umrah-orders-list.php` | `auth/users-manual-voucher-orders.html` | Alternate orders view link in manual voucher module. |
| 85 | `GET` | `/users/all-tours.php` | `auth/users-dashboard.html` | Commented-out `My Tour Packages` dashboard card. |
| 86 | `GET` | `/users/all-excrusion.php` | `auth/users-dashboard.html` | Commented-out `My Sightseeing` dashboard card (verbatim typo `excrusion`). |
| 87 | `GET` | `/newusers/all-airline_booking.php` | `auth/package-index.html` | Broken legacy Journey Online link. |
| 88 | `GET` | `/newusers/all-airline_booking-umrah.php` | `auth/package-index.html` | Broken legacy Journey Online link. |
