# 04.4 — Bookings, Payments, Corporate Banks & Ledger API Catalog (`/newusers/*`)

> **Scope**: AdminLTE 3.1.0 agent back-office (`/newusers/*`) covering corporate banks (`24` accounts), manual deposit-slip payment submission, double-entry agent ledger, credit-limit audit log (`credit-history.php`), all `8` booking tables (`0` live rows across Al Ramlah's `Debit ID` account), unexploited `ledpdf.php` IDOR surface (`SEC-04`), and `2` broken `/users/*` topbar links (`404`).
> **Reconciled Count**: **25 unique contracts** (**15 live-verified** across **`16`** live HTTP calls + **10 static-only**). Zero deposits, ledger edits, or booking deletions were executed.

---

## 1. Live-Verified Contracts (15 Contracts / 16 Live Requests)

### 1.1 `GET /newusers/bank-details.php` (#60)
- **Observed**: `HTTP 200`, `54,532 B`, `705 ms`, `<title>AL-SABOOR GROUP</title>`.
- **Data**: Renders **`24` corporate bank cards** across two related Lahore entities plus cash & a live QA row (`15× ARBAB CHAUDHRY TRAVEL`, `7× AL-SABOOR TRAVELS (PVT) LTD`, `1× Misc. Office Bank Account | Cash`, `1× Demo Bank | Mr Demo` [`SEC-07`]). All account numbers and IBANs are strictly redacted in `09-master-reference-catalogs.md`.

### 1.2 `GET /newusers/pay_payments.php` (#61)
- **Observed**: `HTTP 200`, `32,358 B`, `587 ms`, `<title>Pay Payments | AL-SABOOR GROUP</title>`.
- **Forms Rendered (`4`)**:
  1. **Add Payment Deposit Slip (`multipart/form-data`, self-POST)**: `c_date` (date), `desc` (text), `bank` (`<select>` IDs `1..24`, verbatim match to `bank-details.php`), `amount` (number PKR), `attach` (file deposit slip), `submit_pay` (submit).
  2. **Payment History Filter (self-POST)**: `date_from`, `date_to`, `trash` (`2=Select Status`, `1=Un-Posted`, `0=Posted`), `filter`.
  3. **Attachment Upload Modal (`multipart/form-data`, self-POST)**: `main_id:hidden`, `now_title:hidden`, `attach:file`, `upload_visa`.
  4. **Hidden User Modal**: `POST update_query.php`.

### 1.3 `GET /newusers/user_ledger.php` (#62)
- **Observed (2 live calls)**:
  1. **Authenticated (`15-newusers-user-ledger.html`)**: `HTTP 200`, `25,952 B`, `549 ms`, `<title>Ledger | AL-SABOOR GROUP</title>` — confirms `Debit ID`, `PKR 0.00` wallet balance, `0` transactions, date filter form (`date_from`, `date_to`, `filter`), modal voucher form (`voucher_id`, `agent_id`, `currency`, `amount`, `trash`, `update_pay`), and PDF export link `ledpdf.php?acc_id=<REDACTED>&prid=&from=...&to=...`.
  2. **Unauthenticated (`58-unauth-user-ledger.html`)**: `HTTP 302` → `Location: https://alsaboorportal.com/agent-login.php?red=1`, `0 B`, `852 ms`.

### 1.4 `GET /newusers/credit-history.php` (#63)
- **Observed**: `HTTP 200`, `22,699 B`, `476 ms`, `<title>Credit History | AL-SABOOR GROUP</title>`.
- **Filter Query Form (`GET credit-history.php`)**: `module`, `action_type`, `date_from`, `date_to` — reveals the exact unified credit-ledger enums linking Sabre GDS and Journey Online modules:
  - **`module`**: `credit_limit` (`Credit Limit`), `sabre_flight` (`Live Flight (Sabre)`), `group_booking` (`Group Booking`), `umrah_package` (`Umrah Package`).
  - **`action_type`**: `assign_limit`, `increase_limit`, `reduce_limit`, `flight_ticket_issue`, `group_booking_confirm`, `package_booking_confirm`.
- **Account Status**: `PKR 0.00` available credit limit (`Debit ID`), `0` history rows.

### 1.5 `GET /newusers/view_received.php` (#64)
- **Observed**: `HTTP 200`, `24,150 B`, `568 ms`, **`<title>Kahror Pacca Travels Pakistan</title>`** (KPT template contamination). Lists received/posted agent payments (`0` rows) with date filter and modal payment update form.

### 1.6 Authenticated Booking Tables (`8` Endpoints, #65–#72 — All `0` Live Rows)
| # | Endpoint | Status / Bytes / Latency | `<title>` (Verbatim) | Filter / Embedded Forms |
| :-: | :--- | :--- | :--- | :--- |
| 65 | `GET /newusers/all-flight-booking.php` | `200`, `27,096 B`, `681 ms` | `AL-SABOOR GROUP` | `POST` self (`date_from`, `date_to`, `filter`) |
| 66 | `GET /newusers/all-airline_booking.php` | `200`, `26,452 B`, `580 ms` | `All Airline Booking \| AL-SABOOR GROUP` | `POST` self (`date_from`, `date_to`, `group_cat`, `filter`) |
| 67 | `GET /newusers/all-airline_booking-umrah.php` | `200`, `26,474 B`, `488 ms` | `All Airline Umrah Booking \| AL-SABOOR GROUP` | `POST` self (`date_from`, `date_to`, `group_cat`, `filter`) |
| 68 | `GET /newusers/package-booking.php` | `200`, `23,611 B`, `506 ms` | `AL-SABOOR GROUP` | Read-only DataTable (`0` forms) |
| 69 | `GET /newusers/quick-package-booking.php` | `200`, `23,618 B`, `530 ms` | `AL-SABOOR GROUP` | Read-only DataTable (`0` forms) |
| 70 | `GET /newusers/all-umrah_booking.php` | `200`, `25,456 B`, `491 ms` | `All Umrah Booking \| AL-SABOOR GROUP` | `POST` self (`date_from`, `date_to`, `type`, `group_cat`, `filter`) |
| 71 | `GET /newusers/all-hotelbooking.php` | `200`, `30,845 B`, `476 ms` | **`Fly-Etimad`** *(template leak)* | `POST` self (`del_brand` & 17-field `update_brand` hotel CRUD modals!) |
| 72 | `GET /newusers/all-visabooking.php` | `200`, `21,207 B`, `494 ms` | **`Fly-Etimad`** *(template leak)* | `POST` self (`upload_visa` & `del_brand` modals) |

### 1.7 Broken `/users/*` Topbar Links from `/flights/*` (#73–#74)
- `GET /users/all-umrah_booking.php` (#73): `HTTP 404`, `4,511 B`, `779 ms`.
- `GET /users/all-mofa-vouchers.php` (#74): `HTTP 404`, `4,511 B`, `1,088 ms`.
*(Gondal Viaggi `/flights/*` navigation links `../users/*` from a KPT-style deployment, whereas Al-Saboor mounts its back-office at `/newusers/*`.)*

---

## 2. Static-Only Contracts (10 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Security Notes |
| :-: | :---: | :--- | :--- | :--- |
| 75 | `GET` | `/newusers/ledpdf.php` | `15-newusers-user-ledger.html` | `?acc_id=<REDACTED>&prid=&from=&to=` — **SEC-04 High**: Unscoped sequential numeric `acc_id` IDOR surface identical to UpSky/KPT. **STRICTLY UNEXPLOITED (`0` probes).** |
| 76 | `POST` | `/newusers/pay_payments.php` | `14-newusers-pay-payments.html` | **WRITE**: Deposit slip upload (`c_date`, `desc`, `bank`, `amount`, `attach`, `submit_pay`), status filter (`filter`), or visa attachment (`upload_visa`). Zero CSRF (`SEC-05`). |
| 77 | `POST` | `/newusers/user_ledger.php` | `15-newusers-user-ledger.html` | Date range filter (`date_from`, `date_to`, `filter`) and hidden modal payment voucher (`voucher_id`, `agent_id`, `currency`, `amount`, `trash`, `update_pay`). |
| 78 | `POST` | `/newusers/view_received.php` | `31-newusers-view-received.html` | Date range filter (`date_from`, `date_to`, `trash`, `filter`) and `update_pay` modal (`amount_pkr` added). |
| 79 | `POST` | `/newusers/all-flight-booking.php` | `18-newusers-all-flight-booking.html` | Booking table date-range filter (`date_from`, `date_to`, `filter`). |
| 80 | `POST` | `/newusers/all-airline_booking.php` | `19-newusers-all-airline-booking.html` | Booking table filter (`date_from`, `date_to`, `group_cat`, `filter`). |
| 81 | `POST` | `/newusers/all-airline_booking-umrah.php` | `20-newusers-all-airline-booking-umrah.html` | Umrah group booking filter (`date_from`, `date_to`, `group_cat`, `filter`). |
| 82 | `POST` | `/newusers/all-umrah_booking.php` | `23-newusers-all-umrah-booking.html` | Calculator booking filter (`date_from`, `date_to`, `type`, `group_cat`, `filter`). |
| 83 | `POST` | `/newusers/all-hotelbooking.php` | `32-newusers-all-hotelbooking.html` | **WRITE**: Legacy Fly-Etimad hotel CRUD modals (`update_brand` with `now_lat`/`now_long`/`now_price`, and `del_brand`). |
| 84 | `POST` | `/newusers/all-visabooking.php` | `33-newusers-all-visabooking.html` | **WRITE**: Legacy Fly-Etimad visa attachment (`upload_visa`) and delete (`del_brand`) modals. |
