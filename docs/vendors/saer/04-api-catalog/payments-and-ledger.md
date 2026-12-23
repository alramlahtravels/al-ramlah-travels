# 04E — Payments, Bank Accounts, Double-Entry Ledger & Pay-Public POS API Catalog

> **Domain Scope**: **17** unique `METHOD + path` contracts (**4** live-verified via strictly read-only captures + **13** statically decompiled from `index-1MepNEm2.js`).
> **Settlement Model**: 100% **prepaid portal wallet** (*"Every booking is paid from your portal balance. Credit limits are not available yet."* — `10-agency-guides-my.json`). Zero B2B card/gateway checkout; deposits are submitted via bank transfer slip / cash / cheque and manually approved by SAER accounts.

---

## 1. Wallet Balance & Double-Entry Ledger Statements (4 Contracts)

### 1.1 `GET /api/finance/reports/agency-balance` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (`agency.wallet.view`).
- **Source**: `index-1MepNEm2.js@596064, 945523, 954124`.
- **Observed Live Response (`200 OK`, `15 B`)**:
  ```json
  { "balance": 0 }
  ```

### 1.2 `GET /api/finance/reports/agency-statement` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (`agency.ledger.view`).
- **Source**: `index-1MepNEm2.js@348132, 434526, 596276, 869359`.
- **Optional Query Parameters**: Date range and search filters (`URLSearchParams` passed on Ledger page).
- **Observed Live Response (`200 OK`, `168 B`, `509 ms`)**:
  ```json
  {
    "agency_id": "<REDACTED_OBJECT_ID>",
    "total_owed": 0,
    "total_paid": 0,
    "opening_balance": 0,
    "current_balance": 0,
    "rows": [],
    "generated_at": "2026-12-22T09:35:23.590151"
  }
  ```

### 1.3 `GET /api/finance/reports/agency-statement/pdf` *(Static — Binary PDF)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@596456`.
- **Query**: Same filter query params as `agency-statement`.
- **Response**: Binary `application/pdf` (`Account-Statement.pdf` via `Content-Disposition`).

### 1.4 `GET /api/finance/reports/branch-statement` *(Static — Branch Persona)*
- **Auth**: Bearer JWT (`user_type === "branch"`).
- **Source**: `index-1MepNEm2.js@434481, 869314`.
- **Notes**: Not probed on our `"agency"` account to avoid `403`. Returns `{ current_balance }` or `{ ledger: { current_balance } }`.

---

## 2. System & Agency Bank Accounts (4 Contracts)

### 2.1 `GET /api/bank-accounts/` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (`agency.bank_accounts.view`).
- **Query**: `?include_system=true` (returns both SAER Organization accounts and the agency's own accounts).
- **Source**: `index-1MepNEm2.js@594952`.
- **Observed Live Response (`200 OK`, `1,428 B`, `953 ms` — `3` SAER Organization Accounts, `0` Agency Accounts)**:
  ```json
  [
    {
      "_id": "6a65eb1ff9f3490ceba35e32",
      "organization_id": "6a476b8806a5eb8f10d5bc53",
      "agency_id": null,
      "branch_id": null,
      "account_type": "Organization",
      "bank_name": "FAYSAL BANK",
      "account_title": "SAER KARO TRAVEL AND TOURS SMC PVT LTD.",
      "account_number": "<REDACTED>",
      "iban": "<REDACTED>",
      "status": "Inactive",
      "is_active": true,
      "created_at": "2026-07-26T16:10:23.970000+05:00",
      "updated_at": "2026-12-07T07:42:16.043000+05:00"
    },
    {
      "_id": "6a9026af85dbb3b12d3d7422",
      "account_type": "Organization",
      "bank_name": "Faysal bank",
      "account_title": "Saer.pk",
      "status": "Inactive",
      "is_active": true
    },
    {
      "_id": "6b161d4e480705e7f4847891",
      "account_type": "Organization",
      "bank_name": "UBL (united Bank)",
      "account_title": "SAER KARO TRAVEL & TOUR SMC PVT LTD",
      "status": "Active",
      "is_active": true,
      "created_at": "2026-12-07T07:43:26.698000+05:00",
      "updated_at": "2026-12-07T07:44:45.458000+05:00"
    }
  ]
  ```
- **Data-Quality Quirk**: Inactive Faysal Bank accounts still carry `is_active: true` alongside `status: "Inactive"`; clients MUST filter on `status === "Active"`!

### 2.2 `POST /api/bank-accounts/` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`agency.bank_accounts.add`).
- **Source**: `index-1MepNEm2.js@595191`.
- **Request Body**: `{ "bank_name", "account_title", "account_number", "iban"?: "..." }`.

### 2.3 `PUT /api/bank-accounts/:accountId` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`agency.bank_accounts.update`).
- **Source**: `index-1MepNEm2.js@595160`.

### 2.4 `DELETE /api/bank-accounts/:accountId` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@595422`.

---

## 3. Wallet Deposit Requests (2 Contracts)

### 3.1 `GET /api/payments/` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT (`agency.deposits.view`).
- **Query**: `?exclude_credit=true&limit=500&skip=0` (client paginates up to `10` pages × `500` rows = `5,000` max).
- **Source**: `index-1MepNEm2.js@595627`.
- **Observed Live Response**: `200 OK` · `[]` (`2 B` — zero historical deposit requests on this account).

### 3.2 `POST /api/payments/` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`agency.deposits.add`).
- **Source**: `index-1MepNEm2.js@595894`.
- **Request**: `multipart/form-data` (payment method `bank_transfer` \| `cash` \| `cheque`, SAER destination bank account, agency sender account, amount, date, and bank slip photo/PDF — mandatory for bank transfer). Enters `Pending` until manually approved by SAER accounts.

---

## 4. Area-Agent Pay-Public POS & Bank Transfer Helpers (7 Contracts — Static)

Used exclusively by `agency_type: "area"` retail collection agents (`agency.pay_public` / `agency.paid_public` permissions, **not granted** on our `"full"` account) to collect over-the-counter cash or bank transfers for B2C `saer.pk` customer orders:

| # | Method | Path | Source Offset | Request / Query / Notes |
| :-: | :---: | :--- | :--- | :--- |
| 11 | `GET` | `/api/bank-transfers/accounts/:agencyOrScope` | `index@895899` | Lists saved sender bank accounts for POS bank transfers. |
| 12 | `GET` | `/api/bank-transfers/ref` | `index@896007` | Query `?ref=<transferRef>`. Checks duplicate/existing bank transfer reference number. |
| 13 | `POST` | `/api/bank-transfers/slip` | `index@896185` | **WRITE**. `multipart/form-data` (`file`); returns `{ slip_url }`. |
| 14 | `GET` | `/api/public-pay/lookup` | `index@906216` | Query `?ref=<bookingRef>`. Looks up unpaid B2C customer order; returns `{ booking, balance }`. |
| 15 | `POST` | `/api/public-pay/:bookingId/check` | `index@906551` | Re-validates live fare before collecting payment (`409` triggers lookup refresh). Returns `{ booking }`. |
| 16 | `POST` | `/api/public-pay/:bookingId/pay` | `index@906944` | **WRITE**. `{ amount, method: "cash"\|"bank", transfer?: { from_account, ref_no, slip_url, sent_by? } }`. Returns `{ booking, balance, amount, revived }`. |
| 17 | `GET` | `/api/public-pay/paid` | `index@922915` | Query `?page=<n>&per_page=<k>`. Paginated log of B2C orders settled by this POS agent (`{ rows, balance }`). |
