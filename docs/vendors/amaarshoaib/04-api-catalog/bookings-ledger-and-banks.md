# 04.4 — Bookings, Payments, Corporate Banks & Ledger API Catalog (`/newusers/*`)

> **Scope**: AdminLTE agent back-office (`/newusers/*`) covering corporate banks (`2` entries), manual deposit-slip payment submission (`/newusers/pay_payments.php`), agent ledger (`/newusers/user_ledger.php` — including **CRITICAL `302` unauthenticated body leak [`AST-SEC-01`]**), unprobed `/newusers/ledpdf.php`, `5` live-verified booking tables (`0` rows across Al Ramlah's `Agent Code 1010` account), soft-404 `/newusers/credit-history.php`, static sidebar tables, and legacy `/users/*` & `/my-bookings.php` links.
> **Reconciled Count**: **23 unique contracts** (**9 live-verified** across **`10`** live HTTP calls + **14 static-only**) from our live read-only forensic capture (2026-12-28). Zero deposits, ledger edits, or booking writes were executed.

---

## 1. Live-Verified Contracts (9 Contracts / 10 Live Requests)

### 1.1 `GET /newusers/bank-details.php` (#70)
- **Observed (Req #31)**: `HTTP 200`, `18,315 B`, `514 ms`, `<title>Amaar Shoaib Travels</title>`.
- **Corporate Bank Entries (`2` — Account Numbers & IBANs Redacted)**:
  1. `MEEZAN BANK` — `AMAAR SHOAIB TOURS & TRAVELS PVT LTD` (`MAIN BOULEVARD GULBERG LAHORE`, `<REDACTED_ACCOUNT>`, `<REDACTED_IBAN>`).
  2. `ALL BANKS` *(Placeholder Entry)* — `AMAAR SHOAIB TOURS & TRAVELS` (`UG : 5,6 EDEN HEIGHTS`, `<REDACTED_ZEROS_PLACEHOLDER>`).
- **Hidden Modal**: Embeds `POST update_query.php` (`8` fields).

### 1.2 `GET /newusers/pay_payments.php` (#71)
- **Observed (Req #33)**: `HTTP 200`, `25,198 B`, `541 ms`, `<title>Pay Payments | Amaar Shoaib Travels</title>`.
- **Forms Rendered (`4`)**:
  1. **Add Payment Deposit Slip** (`POST` self, `multipart/form-data`, JS `confirm()` prompt): `c_date` (`date`), `desc` (`text`), `bank` (`<select>` IDs `1` Meezan Bank, `2` `ALL BANKS` placeholder), `amount` (`number` PKR), `attach` (`file`), `submit_pay` (`submit`).
  2. **Payment Status Filter** (`POST` self): `date_from`, `date_to`, `trash` (`2=Select Status`, `1=Un-Posted`, `0=Posted`), `filter`.
  3. **Attachment Upload Modal** (`POST` self, `multipart/form-data`): `main_id:hidden`, `now_title:hidden`, `attach:file`, `upload_visa`.
  4. **Hidden User Modal**: `POST update_query.php`.

### 1.3 `GET /newusers/user_ledger.php` (#72) — **HIGH `302` Unauthenticated Body Leak (`AST-SEC-01`)**
- **Observed (2 live calls)**:
  1. **Authenticated (Req #32)**: `HTTP 200`, `23,106 B`, `5,117 ms`, `<title>Ledger | Amaar Shoaib Travels</title>` — confirms **`0 Cr` balance**, `0` Debit, `0` Credit, `0` credit limit, `0` ledger transactions, `2` self-POST forms (date filter + hidden `update_pay` voucher modal), and `2` PDF export links (`ledpdf.php?acc_id=<REDACTED>&from=...&to=...` and `ledpdf.php?acc_id=<REDACTED>&prid=&from=...&to=...`).
  2. **Unauthenticated (Req #65)**: `HTTP 302` → `Location: https://amaarshoaibtoursportal.com/agent-login.php?red=1` **WITH `23,089 B` FULL ADMINLTE LEDGER SHELL LEAKED (`AST-SEC-01`)**! Missing PHP `exit;` renders the entire sidebar, forms, and `ledpdf.php` template without authentication (`0` financial rows returned since session is empty).

### 1.4 Authenticated Booking Tables (`5` Live-Verified Endpoints, #73–#77 — All `0` Live Rows)
| # | Endpoint | Req # | Status / Bytes / Latency | `<title>` (Verbatim) | Filter Form & Observed Quirks |
| :-: | :--- | :-: | :--- | :--- | :--- |
| 73 | `GET /newusers/all-bookings.php` | #34 | `200`, `25,118 B`, `829 ms` | `Amaar Shoaib Travels` | `POST` self (`date_from`, `date_to`, `group_cat` [`ONE WAY GROUP` / `UMRAH GROUP` / `UAE ONE WAY GROUP`], `dep_date` [leaks `3×` **`01 Thu Jan 1970`** empty options!], `filter`). |
| 74 | `GET /newusers/all_flights_booking.php` | #35 | `200`, `23,047 B`, `507 ms` | `Amaar Shoaib Travels` | `POST` self (`date_from`, `date_to`, `filter`) — Sabre GDS/NDC booking history (`0` rows). |
| 75 | `GET /newusers/all-umrah_booking.php` | #36 | `200`, `22,603 B`, `518 ms` | `All Umrah Booking \| Amaar Shoaib Travels` | `POST` self (`date_from`, `date_to`, `type` [`Private`/`Sharing`], `group_cat`, `filter`) — Umrah Calculator bookings (`0` rows). |
| 76 | `GET /newusers/all-airline_booking.php` | #37 | `200`, `21,920 B`, `533 ms` | `All Airline Booking \| Amaar Shoaib Travels` | `POST` self (`date_from`, `date_to`, `group_cat`, `filter`) — One-Way group bookings (`0` rows). |
| 77 | `GET /newusers/all-airline_booking-umrah.php` | #38 | `200`, `21,916 B`, `546 ms` | `All Airline Umrah Booking \| Amaar Shoaib Travels` | `POST` self (`date_from`, `date_to`, `group_cat`, `filter`) — Umrah group bookings (`0` rows). |

### 1.5 `GET /newusers/credit-history.php` (#78)
- **Observed (Req #68)**: `HTTP 200`, `46,395 B`, `536 ms` — **soft-404 rewritten to `/index.php`** (unlike [Al-Saboor](../../alsaboor/04-api-catalog/bookings-and-ledger.md), Amaar Shoaib does NOT ship a `/newusers/credit-history.php` module).

---

## 2. Static-Only Contracts (14 Contracts — NEVER CALLED)

| # | Method | Path | Source Pages | Payload / Security Notes |
| :-: | :---: | :--- | :--- | :--- |
| 79 | `GET` | `/newusers/ledpdf.php` | `/newusers/user_ledger.php` | `?acc_id=<REDACTED>&prid=&from=&to=` — classic Journey Online sequential `acc_id` PDF IDOR surface (`acc_id` rendered blank on our `0`-row account). **STRICTLY UNPROBED.** |
| 80 | `GET` | `/newusers/view_received.php` | AdminLTE sidebar | Received/posted payment receipts table. |
| 81 | `GET` | `/newusers/all-hotelbooking.php` | AdminLTE sidebar | Standalone hotel booking table. |
| 82 | `GET` | `/newusers/all-visabooking.php` | AdminLTE sidebar | Standalone visa booking table. |
| 83 | `POST` | `/newusers/pay_payments.php` | `/newusers/pay_payments.php` | **WRITE**: Deposit slip upload (`c_date`, `desc`, `bank`, `amount`, `attach`, `submit_pay`), status filter (`filter`), or attachment modal (`upload_visa`). Zero CSRF. |
| 84 | `POST` | `/newusers/user_ledger.php` | `/newusers/user_ledger.php` | Date filter (`date_from`, `date_to`, `filter`) and hidden modal payment voucher (`voucher_id`, `agent_id`, `currency`, `amount`, `trash`, `update_pay`). |
| 85 | `POST` | `/newusers/all-bookings.php` | `/newusers/all-bookings.php` | Self-POST table filter (`date_from`, `date_to`, `group_cat`, `dep_date`, `filter`). |
| 86 | `POST` | `/newusers/all_flights_booking.php` | `/newusers/all_flights_booking.php` | Self-POST Sabre flights booking filter (`date_from`, `date_to`, `filter`). |
| 87 | `POST` | `/newusers/all-umrah_booking.php` | `/newusers/all-umrah_booking.php` | Self-POST Umrah calculator booking filter (`date_from`, `date_to`, `type`, `group_cat`, `filter`). |
| 88 | `POST` | `/newusers/all-airline_booking.php` | `/newusers/all-airline_booking.php` | Self-POST one-way airline booking filter (`date_from`, `date_to`, `group_cat`, `filter`). |
| 89 | `POST` | `/newusers/all-airline_booking-umrah.php` | `/newusers/all-airline_booking-umrah.php` | Self-POST Umrah airline booking filter (`date_from`, `date_to`, `group_cat`, `filter`). |
| 90 | `GET` | `/my-bookings.php` | `/compact_view.php` | Legacy navbar booking shortcut link. |
| 91 | `GET` | `/users/all-bookings.php` | `/make-booking.php` | Legacy `/users/` path mismatch (Amaar Shoaib mounts back-office under `/newusers/`). |
| 92 | `GET` | `/users/all-visabooking.php` | `/*-group-booking.php`, `/about-us.php` | Legacy `/users/` path mismatch. |
