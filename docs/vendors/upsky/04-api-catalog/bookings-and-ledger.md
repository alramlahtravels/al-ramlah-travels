# 04E — Agent Portal Bookings, Payments & Ledger Endpoints (`newusers/`)

All endpoints under `/newusers/` belong to the white-label **Journey Online** (*Accounting World Software*) agent portal. All require an authenticated `PHPSESSID`.

---

## 1. `GET /newusers/index.php` (Agent Dashboard)

- **Observed Live Response**: `200 OK`, `31.2 KB` HTML.
- **Widgets Rendered**:
  - Quick links: `One Way Groups`, `Umrah Groups`, `Umrah Calculator`
  - **Account Closing Card**: Displays `Closing Balance` (`0.00 Dr`) + `Open ledger` link (`user_ledger.php`).
  - Inline profile editor (`POST /newusers/index.php`).
  - Commented-out HTML links to legacy Journey Online modules (`all-hotelbooking.php`, `all-visabooking.php`, `view_received.php`, `all-tours.php`, `all-excrusion.php`, `all-airline_circular.php`).

---

## 2. Airline Group Booking Lists

| Endpoint | Method | Filter Form Inputs | Table Columns |
| :--- | :--- | :--- | :--- |
| `/newusers/all-bookings.php` | `GET / POST` | `date_from`, `date_to`, `group_name`, `bk_status` (`4`=All, `0`=On Request, `1`=Partial, `2`=Confirm, `3`=Cancel), `filter` | `Sr # \| Booking No \| Group \| Passenger \| Status \| Action` |
| `/newusers/all-airline_booking.php` | `GET / POST` | `date_from`, `date_to`, `filter` | `Sr # \| Booking No \| Group \| Passenger \| Status \| Action` |
| `/newusers/all-airline_booking-umrah.php` | `GET / POST` | `date_from`, `date_to`, `filter` | `Sr # \| Booking No \| Group \| Passenger \| Status \| Action` |

- All three render jQuery DataTables (`#destinations` / `.table-bordered`), `~23.1 – 30.5 KB` HTML.
- **Pass-2 Historical Filter Verification (`2024-01-01` to `2027-12-31`)**: Live `POST` queries across all three endpoints (`bk_status=4` on `all-bookings.php`) returned `200 OK` (`23,140 B`, `25,140 B`, `25,146 B`) with **`0` historical booking rows** on the test agency account.

---

## 3. Package & Custom Umrah Booking Lists

| Endpoint | Method | Filter Form Inputs | Table Columns | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `/newusers/package-booking.php` | `GET` | None (DataTables search) | `Sr.# \| Booking \| Package \| Room Type \| Status \| Action` | Legacy `package/` bookings (`37.4 KB`) |
| `/newusers/package-booking-full.php` | `GET` | None (DataTables search) | `Sr.# \| Booking \| Package \| Room Type \| Status \| Action` | Active `package2/` bookings (`28.6 KB`) |
| `/newusers/all-umrah_booking.php` | `GET / POST` | `date_from`, `date_to`, `type`, `filter` | `Sr # \| Booking No \| Dates \| Lead Pax \| Rooms/Beds/Nights \| Detail \| Status \| Action` | Custom `umrah_calculator.php` bookings (`30.8 KB`; wide `2024-01-01..2027-12-31` `POST` = `23,363 B`, `0` rows) |

- Note: `package-booking.php` and `package-booking-full.php` have **no server-side date filter forms** (they dump all historical rows for the logged-in `acc_id` into client-side DataTables; both currently contain `0` rows on this account). `package-booking-full.php` also loads unused `CesiumJS 1.78` and `FlipClock.js` CDN assets.

---

## 4. Finance, Top-Up & Bank Endpoints

### `GET /newusers/bank-details.php`
- **Observed Live Response**: `200 OK`, `24.3 KB` HTML.
- Lists UpSky's corporate deposit bank accounts:
  1. `HABIB BANK LIMITED` — Account Title: `UPSKY(Private)limited`, Account No: `<REDACTED_ACCOUNT_NO>`
  2. `MEEZAN BANK LTD` — Account Title: `K.J. TRAVELS`, Account No: `<REDACTED_ACCOUNT_NO>`

### `GET / POST /newusers/pay_payments.php`
- **GET Response**: `200 OK`, `33.3 KB` HTML.
- **Form 1 — Submit Payment Top-Up** *(mutating, documented statically)*:
  - `c_date` (`date`), `desc` (`text`), `bank` (`select` of corporate bank accounts), `amount` (`number`), `attach` (`file` receipt slip), `submit_pay` (submit).
- **Form 2 — Filter Payment History** (read-only):
  - `date_from` (`date`), `date_to` (`date`), `trash` (`select`: `""`=All | `"1"`=Un-Posted | `"0"`=Posted), `filter` (submit).
  - **Pass-2 Historical Filter Verification (`2024-01-01` to `2027-12-31`, `trash=""`)**: `200 OK` (`27,820 B`), **`0` payment top-up rows** on this agency account.
- **Form 3 — Upload Payment Receipt Modal (`#editBrand`)** *(mutating, documented statically)*:
  - `main_id` (`hidden`), `now_title` (`hidden`), `upload_visa` (submit button name reused from visa upload modal).
- **Table Columns**: `# | Voucher Id | Date | Description | Amount | Status | Remarks | Receipt`.

---

## 5. Double-Entry Ledger Endpoints

### `GET / POST /newusers/user_ledger.php`
- **GET Response**: `200 OK`, `32.6 KB` HTML.
- **Filter Form**: `date_from` (`date`), `date_to` (`date`), `filter` (submit).
- **Pass-2 Wide-Range Historical Verification (`2024-01-01` to `2027-12-31`)**:
  - `POST /newusers/user_ledger.php` (`date_from=2024-01-01&date_to=2027-12-31&filter=`) returned `200 OK` (`26,150 B`) with `Opening Balance: 0 Cr`, `Total Debit: 0.00`, `Total Credit: 0.00`, `Closing Balance: 0.00`, and **`0` voucher rows** — confirming this agency account has zero lifetime financial transactions (so `comtype=1` commission credit voucher postings could not be observed empirically on historical rows).
- **Rendered Sections**:
  - Header: `Ledger of <Agency Name>`, `From <date> To <date>`, `Print Ledger` button (`ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=...&to=...`).
  - Summary: `Opening Balance`, `Total Debit`, `Total Credit`, `Closing Balance`.
  - Table Columns: `V #. | Dated | Description | Debit | Credit | Balance`.
  - Residual Admin Modal (`#exampleModal`): `voucher_id`, `agent_id` (`<REDACTED>`), `currency`, `amount`, `trash` (`1`=Un-Posted / `0`=Posted), `update_pay`.

### `GET /newusers/ledpdf.php`
- **Query Params**:
  - `acc_id` (`int`, `<REDACTED_ACC_ID>`)
  - `from` (`string`, e.g., `Tue, 01 Dec 2026`)
  - `to` (`string`, e.g., `Mon, 21 Dec 2026`)
- **Observed Live Response**: `200 OK`, `10.5 KB` print-ready HTML (`<title>... Account Details at Accounting World Software by JourneyOnline</title>`). Displays corporate Faisalabad address, account title, agent contact phone (`<REDACTED_PHONE>`), opening/closing balances, voucher table, and discrepancy notice.

---

## 6. Hidden / Legacy `newusers/` Endpoints (Live `200 OK` via Direct URL)

| Endpoint | HTTP | Size | Residual Brand Title | Table Columns |
| :--- | :-: | :-: | :--- | :--- |
| `/newusers/view_received.php` | `200` | `22.8 KB` | `Kahror Pacca Travels Pakistan` | `# \| Voucher Id \| Date \| Agent Name \| Description \| Amount \| Status \| Receipt` |
| `/newusers/all-hotelbooking.php` | `200` | `29.4 KB` | `Fly-Etimad` | `Sr # \| Booking # \| Date \| Agent Agency \| Hotel Name \| Lead pax Name \| Dates \| Room/Nights \| T. Rate \| Status \| Action \| Total` |
| `/newusers/all-visabooking.php` | `200` | `19.8 KB` | `Fly-Etimad` | `Sr # \| Booking Date \| Visa ID. \| Visa Name \| No of Paxes \| Status \| Added By \| Action` |
| `/newusers/all-tours.php` | `200` | `25.4 KB` | Journey Online shell | Empty tour bookings shell |
| `/newusers/all-airline_circular.php` | `200` | `25.4 KB` | Journey Online shell | Empty airline circulars shell |
| `/newusers/all-excrusion.php` | `302 → /newusers/index.php` | `25.4 KB` | `Upsky Travels Pakistan` | Redirects back to `/newusers/index.php` (unlike the 5 `200 OK` shells above) |
