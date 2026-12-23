# 04D — Corporate Banks, IBFT Deposits, 1Link PSID & Account Ledger API Catalog

> **Domain Scope**: **10** unique `METHOD + path` contracts (**5** live-verified via strictly read-only GET requests + **5** statically extracted from HTML forms and inline Blade `<script>` blocks — zero deposits or PSIDs were created).
> **Base URL**: `https://travelsnetwork.pk` (Laravel `b2_session` + `XSRF-TOKEN` + CSRF `_token`).
> **Accounting Model**: Double-entry PKR wallet/ledger where agents fund their credit account (`credit_account_id1`) by depositing into one of **5 Faisalabad corporate bank accounts** (`debit_account_id` `1142`–`1146`, Account Title **`TRAVEL NETWORK & TOURS`**) via manual IBFT slip upload (`Un-Posted` -> `Posted`) or automated **1Link PSID** voucher generation. Credit Card funding is unimplemented (`"Coming Soon"`).

---

## 1. Corporate Bank Accounts Directory (1 Contract)

### 1.1 `GET /Agent/Banks/allBanks` *(Live Verified — `200 OK`, `55,718 B`, `618 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Observed Live Data**: Renders `5` Bootstrap cards representing all `5` corporate deposit bank accounts of **`TRAVEL NETWORK & TOURS`** (all branched in **FAISALABAD**):
  - `1142` — **HABIB BANK LIMITED (HBL)** (`0611-7900406403` / `PK05HABB0006117900406403`)
  - `1143` — **BANK AL-FALAH LIMITED (BAFL)** (`0107-1003080776` / `PK55ALFH0107001003080776`)
  - `1144` — **MEEZAN BANK LIMITED (MZB)** (`0401-0108013434` / `PK17MEZN0004010108013434`)
  - `1145` — **FAYSAL BANK LIMITED (FBL)** (`3709-301000004867` / `PK50FAYS3709301000004867`)
  - `1146` — **UNITED BANK LIMITED (UBL)** (`1940-337541852` / `PK12UNIL0109000337541852`)
- Full structured reference table in [../09-master-reference-catalogs.md](../09-master-reference-catalogs.md).

---

## 2. Wallet Funding — IBFT Bank Transfer & 1Link PSID Workflow (6 Contracts)

### 2.1 `GET /Agent/Banks/addPayment` *(Live Verified — `200 OK`, `63,981 B`, `632 ms`)*
- **Auth**: Authenticated `b2_session`.
- **UI Structure**: Renders `3` tabs:
  1. **Tab `#ibft` (`IBFT / Bank Transfer`)**: `#ibftForm` posting multipart deposit slip to `/Agent/Banks/createPayment`.
  2. **Tab `#onelink` (`One Link`)**: `#generatePsidForm` AJAX PSID generator + `#psidsTable` history (`#`, `PSID`, `Voucher #`, `Customer Name`, `Amount (WID)`, `Amount (AD)`, `Issue Date`, `Due Date`, `Status`, `Actions`).
  3. **Tab `#creditcard` (`Credit Card`)**: Static `"Coming Soon"` placeholder (though inline JS still wires input masks for `card_number`, `expiry_date`, and `cvv`).

### 2.2 `POST /Agent/Banks/createPayment` *(Static — WRITE, NEVER CALLED)*
- **Auth**: Authenticated `b2_session` + CSRF `_token`.
- **Content-Type**: `multipart/form-data` (`#ibftForm`).
- **Payload Fields**:

| Field `name` | HTML Type | Required | Values / Notes |
| :--- | :--- | :---: | :--- |
| `_token` | `hidden` | Yes | Laravel CSRF token |
| `transaction_date` | `date` | Yes | Defaults to current PKT date (`YYYY-MM-DD`) |
| `debit_account_id` | `select` | Yes | Corporate bank chart-of-accounts ID: `1142` (HBL), `1143` (BAFL), `1144` (MZB), `1145` (FBL), `1146` (UBL) |
| `deposit_type` | `select` | Yes | Single active enum value: `"Topup"` |
| `amount` | `number` | Yes | Deposit amount in PKR |
| `slip_img` | `file` | Yes | Uploaded deposit receipt image |
| `transaction_id` | `text` | No | Bank IBFT / UTR reference |
| `sender_bank` | `text` | No | Sending bank name |
| `credit_account_id1` | `hidden` | Yes | Agent's internal double-entry chart-of-accounts ID (redacted) |
| `credit_account_id2` | `hidden` | No | Secondary credit account ID (empty by default) |
| `payment_method` | `hidden` | No | Hardcoded `"ibft"` |

### 2.3 `GET /Agent/Banks/getAgentPSIDs` *(Live Verified — `200 OK`, `27 B`, `699 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Observed Live Response (`27 B`, `application/json`)**:
  ```json
  { "success": true, "psids": [] }
  ```
- **Schema Expected by `updatePSIDsTable()` When Non-Empty**:
  ```json
  {
    "success": true,
    "psids": [
      {
        "psid": "1000240...",
        "voucher_number": "VCH-...",
        "customer_name": "<REDACTED>",
        "customer_mobile": "<REDACTED>",
        "customer_cnic": "<REDACTED>",
        "amount_wid_date": "50000.00",
        "amount_ad_date": "50000.00",
        "issue_date": "2026-12-22",
        "due_date": "2026-12-25",
        "status": "unpaid"
      }
    ]
  }
  ```
- **Client Expiry Logic**: `isExpired = new Date(voucher.due_date) < new Date() && voucher.status === 'unpaid'` -> renders `Paid` (`bg-success`), `Expired` (`bg-danger`), or `Unpaid` (`bg-warning`). Note: `amount_wid_date` = Amount Within Due Date; `amount_ad_date` = Amount After Due Date.

### 2.4 `POST /Agent/Banks/generatePSID` *(Static — WRITE, NEVER CALLED)*
- **Auth**: Authenticated `b2_session` + `X-CSRF-TOKEN`.
- **Content-Type**: `multipart/form-data` (`new FormData(this)` from `#generatePsidForm`).
- **Payload Fields**: `_token`, `customer_name` (required, pre-filled with logged-in contact name), `amount` (required, PKR), `customer_mobile` (optional, pre-filled with agent mobile), `customer_cnic` (optional).
- **Expected JSON Response**: `{ "success": true, "psid": "<1LINK_PSID>", "voucher": { ... } }` or `{ "success": false, "message": "..." }`.
- **UI Defect**: `function showToast(icon, title, message)` has its entire body commented out — all PSID success/error/clipboard notifications fail silently!

### 2.5 `GET /Agent/Banks/getPSIDDetails/{psid}` *(Static — AJAX Voucher Detail)*
- **Auth**: Authenticated `b2_session`.
- **Source**: Inline `SCRIPT 1` in `captures/portal/agent-banks-addPayment.html` (`.view-psid-details` click handler).
- **Expected JSON Response**: `{ "success": true, "voucher": { voucher_number, customer_name, customer_mobile, customer_cnic, amount_wid_date, amount_ad_date, issue_date, due_date, status } }`, rendered inside dynamic Bootstrap modal `#psidModal`.

### 2.6 `GET /payment/psid/{psid}` *(Static — Shareable 1Link PSID URL)*
- **Auth**: Unverified (intended as customer-shareable payment page).
- **Source**: `sharePSID(psid)` in `captures/portal/agent-banks-addPayment.html` (`url: window.location.origin + '/payment/psid/' + psid`). Both `.share-psid` and `.share-psid-modal` buttons currently carry Bootstrap `d-none`, hiding this feature in production.

---

## 3. Payment History & Account Ledger (3 Contracts)

### 3.1 `GET /Agent/Banks/viewPayment` *(Live Verified — `200 OK`, `33,913 B`, `640 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Table Columns (`#file-export`)**: `Sr`, `Date`, `Credit Acc. (Agent)`, `Debit Acc. (Bank)`, `Description`, `Amount`, `Status`, `Slip`, `Inserted`.
- **Exports**: Client-side DataTables Buttons 2.2.3 (`buttons.html5.min.js`, `buttons.print.min.js`) — zero server-side CSV/PDF export endpoints.
- **Observed Live Data**: `0` payment rows.

### 3.2 `POST /Agent/Banks/viewPayment` *(Static — Payment History Filter)*
- **Auth**: Authenticated `b2_session` + CSRF `_token`.
- **Payload Fields**: `_token`, `from_date`, `to_date`, `status` (`""` = All, `"0"` = Un-Posted, `"1"` = Posted).

### 3.3 `GET /Agent/Accounts/ledger` *(Live Verified — `200 OK`, `34,008 B`, `560 ms`)*
- **Auth**: Authenticated `b2_session`.
- **Filter Query Params (Self-Submitting `GET` Form)**: `?_token=<CSRF>&from_date={YYYY-MM-DD}&to_date={YYYY-MM-DD}` (note: transmits CSRF `_token` in GET query string!).
- **Table Columns (`#file-export`)**: `Voucher #`, `Date`, `Description`, `Debit (PKR)`, `Credit (PKR)`, `Balance (PKR)`.
- **Observed Live Data**: `"No ledger entries found for the selected period"` (`0` rows). Client-side DataTables Buttons handle Copy/CSV/Excel/PDF/Print export.
