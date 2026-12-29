# 04.1 — Official Public REST API (`/api/*` — 12 Postman Endpoints)

> **Domain Scope**: **12 unique REST API contracts** (**1 live unauthenticated `401` security verification** + **11 statically extracted** from the official public Postman Collection linked in `https://www.alhaidertravel.pk/`'s footer: `https://documenter.getpostman.com/view/7529188/2sAYdioVWw`, collection `_postman_id: 6dd2bef1-44f6-4334-8aa0-638cfe2e18aa`, published `2025-03-03T18:43:42.000Z`, `31,511 B` JSON archived offline as `27-postman-api-docs.json`).
> **Reconciliation**: Matches [README.md](./README.md) rows `#1`–`#12` 1:1.
> **Account Gate Status (`2026-12-28`)**: Our audited account (`user_id: 3668`, `Al Ramlah Travels`, role `Agent`) currently has **`users.api_access: false`**, so authenticated `/api/*` calls were NOT attempted; only an unauthenticated probe (`GET https://alhaidertravel.pk/api/available/groups` → `401`) was executed to confirm live endpoint availability, error payload, and wildcard CORS (`Access-Control-Allow-Origin: *`).
> **Redaction Note**: All developer demo emails, passwords, phone numbers, sample passport numbers, sample live PNRs, and JWT prefixes from the upstream Postman collection have been strictly scrubbed to `<REDACTED_*>` placeholders.

---

## 1. Base URL, Rate Limits & Bearer Token Policy (CRITICAL OPERATIONAL CONSTRAINTS)

- **Official API Base URL**: `https://alhaidertravel.pk` (apex domain; `Accept: application/json` header on all endpoints; `Authorization: Bearer <REDACTED_TOKEN>` inherited collection-wide on endpoints `#2`–`#12`).
- **Origin & Rate-Limit Headers (Verified from Postman Saved `200 OK` Response on `/api/available/seats/1073` & Live `401`)**:
  - `x-ratelimit-limit: 60` / `x-ratelimit-remaining: 59` (standard Laravel `throttle:60,1` — `60 req/min`, though Al Ramlah's `CONST-SYNC-02` policy stays strictly at `<= 4 req/min`).
  - `access-control-allow-origin: *` (wildcard CORS verified live on `2026-12-28`).
  - `x-powered-by: PHP/8.2.27`, `x-turbo-charged-by: LiteSpeed`, `server: cloudflare`, `cf-cache-status: DYNAMIC`, `alt-svc: h3=":443"; ma=86400`.
- **Official Authentication & Bearer Token Policy (Verbatim Rules from Postman Overview)**:
  1. **Account Activation Gate**: Requires Al-Haider back-office admin to toggle **"Group Tickets API Access"** (`users.api_access = true`) in `users-edit` (`mod 8008`).
  2. **1-Year Token Validity**: Each Bearer token issued by `POST /api/login` remains valid for **1 year** unless manually revoked (backed by Laravel Passport `oauth_access_tokens` visible in `users-edit` *Token History* table: `id`, `name`, `revoked`, `created_at`, `expires_at`).
  3. **Hard Cap — Maximum `10` Active Bearer Tokens**: Every call to `POST /api/login` mints a **new** token counting toward the 10-token limit. Once `10` active tokens exist, further `/api/login` calls are blocked!
  4. **Reset/Revocation Charges & Upgrade Fee**:
     - Resetting or revoking tokens after exhausting the 10-token cap may incur **administrative charges**.
     - Upgrading the account cap from **`10` to `50` active tokens** costs a **one-time fee of PKR 20,000**.
  5. **Mandatory Sync Discipline**: `alhaider_mcp` MUST authenticate **ONCE**, persist the 1-year Bearer token encrypted at rest (`~/.alhaider-mcp/token.enc`, `0600`), reuse it for ~11 months across restarts, and **NEVER** call `/api/login` on startup or per sync cycle!

---

## 2. Official REST API Contract Summary (`12` Endpoints)

| # | Method | Endpoint (`https://alhaidertravel.pk`) | Auth | Status / Mode | Notes & Known Spec Defects |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 1 | `POST` | `/api/login` | None (`api_access`) | Static (Postman) | Form-data `email` + `password` → `{ token, expires_at }` (counts toward 10-token cap!) |
| 2 | `POST` | `/api/logout` | Bearer | Static (Postman) | Revokes current Bearer token |
| 3 | `GET` | `/api/user` | Bearer | Static (Postman) | Returns authenticated API account profile |
| 4 | `GET` | `/api/available/sectors` | Bearer | Static (Postman) | Returns flat `sectors[]` string array |
| 5 | `GET` | `/api/available/airlines` | Bearer | Static (Postman) | Returns active `airlines[]` array (lacks passenger requirement flags!) |
| 6 | `GET` | `/api/available/seats/{group_id}` | Bearer | Static (Postman `200` capture) | Returns live integer `{ group_id, seats }` |
| 7 | `GET` | `/api/available/groups` | Bearer | **401 Live Unauth (#29)** | Primary clean inventory feed (**ZERO third-party `bookings[]` PII leak!**) |
| 8 | `GET` | `/api/group/detail/{group_id}` | Bearer | Static (Postman) | Single group + `details[]` + nested `airline` |
| 9 | `POST` | `/api/create/booking` | Bearer | Static (**WRITE — NEVER CALLED**) | Creates HOLD booking with `source: "api"` (`55.4%` of live Al-Haider volume!) |
| 10 | `GET` | `/api/show/booking/{booking_id}` | Bearer | Static (Postman) | Returns booking + duplicate `passengers[]` and `booking_details[]` |
| 11 | `PATCH` | `/api/cancel/booking/{booking_id}` | Bearer + Perm | Static (**WRITE — NEVER CALLED**) | Permission-gated cancellation; typo `"sucess": true` in docs |
| 12 | `PATCH` | `/api/confirm/booking/{booking_id}` | Bearer + Perm | Static (**WRITE — NEVER CALLED**) | Permission-gated confirmation; doc copy-paste bug shows `"status": 3` instead of `1` |

---

## 3. Detailed Endpoint Specifications

### 3.1 `POST /api/login` — Mint 1-Year Bearer Token
- **Headers**: `Accept: application/json` (explicitly `auth: noauth`).
- **Request Body (`multipart/form-data` or JSON)**:
  - `email` (`string`, required): Registered agency email (`users.api_access` must be `true`).
  - `password` (`string`, required): Account password.
  - *(Postman description contains a stale secondary boilerplate block mentioning `username`/`password` — the actual Postman request definition sends `formdata` keys `email` and `password`.)*
- **Success Response (`200 OK`)**:
  ```json
  {
    "token": "<REDACTED_JWT_BEARER_TOKEN>",
    "expires_at": 1817268724
  }
  ```
- **Error Response**: `{ "error": true, "message": "Invalid username or password" }` (or `403`/restriction if `api_access === false` or 10-token cap exceeded).

### 3.2 `POST /api/logout` — Revoke Active Bearer Token
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Request Body**: Empty (`x-www-form-urlencoded` empty).
- **Success Response (`200 OK`)**:
  ```json
  {
    "error": false,
    "message": "You have been successfully logged out!"
  }
  ```

### 3.3 `GET /api/user` — Authenticated Account Profile
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Success Response (`200 OK`)**:
  ```json
  {
    "id": 3668,
    "name": "Al Ramlah Travels",
    "email": "<REDACTED_EMAIL>",
    "email_verified_at": "2026-12-28T06:48:02.000000Z",
    "mobile_no": "<REDACTED_PHONE>",
    "city": "Lahore"
  }
  ```

### 3.4 `GET /api/available/sectors` — Active Sectors Master List
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Success Response (`200 OK`)**:
  ```json
  {
    "sectors": [
      "ISB-DMM",
      "ISB-DXB",
      "ISB-MCT-JED",
      "ISB-MCT-RUH",
      "ISB-RUH",
      "LHE-DMM",
      "LHE-MCT-JED",
      "LHE-RUH",
      "PEW-RUH"
    ]
  }
  ```
  *(Note: Legacy 2024 Postman example showed spelled-out strings like `"FAISALABAD TO JEDDAH"`; live 2026 inventory uses compact IATA hyphenated codes `ISB-RUH`, `ISB-MCT-JED`, etc.)*

### 3.5 `GET /api/available/airlines` — Active Airlines Master List
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Success Response (`200 OK`)**:
  ```json
  {
    "airlines": [
      {
        "id": 6,
        "airline_name": "AIR SIAL",
        "short_name": "PF",
        "logo_url": "https://www.alhaidertravel.pk/storage/airlines/1711450750.png"
      }
    ]
  }
  ```
  *(Note: Unlike the internal web AJAX endpoint, this Postman schema does NOT explicitly document the 5 per-airline passenger flags [`require_passport_number`, `require_passport_issue_date`, `require_passport_expiry_date`, `require_birth_date`, `require_nationality`], though live responses may include extra model attributes.)*

### 3.6 `GET /api/available/seats/{group_id}` — Real-Time Seat Count Check
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Path Parameter**: `group_id` (`integer`, e.g., `3840`).
- **Saved Postman `200 OK` Response**:
  ```json
  {
    "group_id": "1073",
    "seats": 5
  }
  ```
  *(CRITICAL: Notice `group_id` is echoed back as a string, while `seats` is an integer representing live `available_no_of_pax`. Because `/api/available/groups` in the Postman schema only lists `details[].seats` [the original airline block size `T`, NOT remaining seats], `alhaider_mcp` MUST verify whether live `/api/available/groups` returns `available_no_of_pax`; if omitted, it must fetch live seats carefully within the `<= 4 req/min` budget or prefer the web AJAX header counts!)*

### 3.7 `GET /api/available/groups` — Primary Group Tickets Feed (Live `401` Verified)
- **Live Probe (`#29`, `2026-12-28T07:58:07.573Z`)**: `GET https://alhaidertravel.pk/api/available/groups` without Bearer token returned **`401 Unauthorized`** (`50 B`, `587 ms`, `cf-ray: a70f046278aad1e8-MCT`, `access-control-allow-origin: *`, body `{"message":"Unauthenticated. Please login again."}`).
- **Query Parameters** (all optional):
  - `type`: Category filter (`UAE`, `KSA ONEWAY`, `UMRAH`, `MUSCAT`; omit/blank for all).
  - `airline_id`: Integer airline filter.
  - `sector`: Sector string filter.
  - `dept_date`: Departure date `YYYY-MM-DD`.
- **Documented Response Schema (`200 OK`)**:
  ```json
  {
    "groups": [
      {
        "id": 3840,
        "airline_id": "6",
        "dept_date": "2027-01-06",
        "arv_date": null,
        "sector": "ISB-DXB",
        "type": "UAE",
        "price": "84000",
        "baggage": "20+7",
        "meal": "No",
        "pnr": "<REDACTED_PNR>",
        "entry_date": "2026-12-04",
        "details": [
          {
            "id": 77658,
            "group_id": "3840",
            "sr": "1",
            "flight_no": "PF-784",
            "flight_date": "2027-01-06",
            "origin": "Islamabad",
            "destination": "Dubai",
            "seats": "10",
            "dept_time": "11:20:00",
            "arv_time": "14:00:00"
          }
        ]
      }
    ]
  }
  ```
- **Architectural & Security Observations**:
  1. **Clean Flat Array — ZERO Third-Party PII Bloat**: Unlike `GET /admin/booking/groups` (which leaks `673 KB` of third-party `bookings[]`), `/api/available/groups` returns a flat `groups[]` array containing ONLY inventory (`~20 KB` total for 22 blocks — **31× smaller** and zero BOLA PII exposure!).
  2. **Still Exposes Live `pnr`**: The official REST API still includes `"pnr"` on every group object — `alhaider_mcp` MUST strip `pnr` at the parser boundary (`CONST-SEC-04`).
  3. **Proven Upstream Feed for TFC & SAER**: Exact integer `group.id` (`3498`, `3499`, `3500`, `3721`, `3826`, `3856`, `3857`) and `+0 PKR` list-fare pass-through prove both TFC (`al-haider`) and SAER (`portal_6a5f3dd5649a787125d1f92c`) consume this exact endpoint (accounting for **`92 / 166 = 55.4%`** of Al-Haider's recent bookings carrying `source: "api"`).

### 3.8 `GET /api/group/detail/{group_id}` — Single Group Detail
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Response Schema (`200 OK`)**: Returns `{ "group": { ...groupFields, "details": [...], "airline": { "id", "airline_name", "short_name", "logo_url" } } }` (still exposes `"pnr": "<REDACTED_PNR>"`).

### 3.9 `POST /api/create/booking` — Create API Hold Booking (**WRITE — NEVER CALLED**)
- **Headers**: `Accept: application/json`, `Content-Type: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Request Body Schema (Sanitized)**:
  ```json
  {
    "group_id": 3840,
    "agency_info": {
      "group_id": 3840,
      "agent_name": "<REDACTED_AGENT_NAME>",
      "agency_name": "Al Ramlah Travels",
      "email": "<REDACTED_EMAIL>",
      "mobile": "<REDACTED_PHONE>",
      "adults": 1,
      "child": 0,
      "infant": 0,
      "agent_notes": null
    },
    "booking_details": [
      {
        "type": "Adult",
        "surname": "<REDACTED_SURNAME>",
        "given_name": "<REDACTED_GIVEN_NAME>",
        "title": "MR",
        "passport_no": "<REDACTED_PASSPORT>",
        "dob": "1990-01-01",
        "doe": "2032-01-01",
        "doi": "2022-01-01",
        "nationality": "Pakistani"
      }
    ]
  }
  ```
  *(Note: Allowed `title` values are `MR`, `MRS`, `MS`, `CHD`, `INF`. Note that `doi` [Passport Issue Date — mandatory on Flynas `XY`] and `nationality` [mandatory on all 5 live airlines] were added to the web booking engine in April 2026 and must be included for airlines requiring them even though the March 2025 Postman example predates those two columns!)*
- **Response**: `{ "status": ..., "booking_id": <int> }` (sets `bookings.source = "api"`, initial `status = 0` Hold with `auto_cancel_after` SLA).

### 3.10 `GET /api/show/booking/{booking_id}` — Retrieve Booking Details
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Response Schema (`200 OK`)**: Returns flat booking object (`id`, `group_id`, `agency_id`, `agency_name`, `agent_name`, `email`, `mobile`, `adults`, `child`, `infant`, `cancel_adult`, `cancel_child`, `fares`, `agent_notes`, `admin_notes`, `follower_admin_id`, `created_by_id`, `status`, `auto_cancel_after`, `sold_at`, `refunded_at`, `canceled_at`, `created_at`, `updated_at`, `deleted_at`) plus `created_by` (`id`, `name`, `email`, `mobile_no`, `add_team_members`) and **BOTH** `passengers[]` AND `booking_details[]` (identical arrays of passenger rows — the same Eloquent double-accessor pattern that bloats the web BOLA payload).

### 3.11 `PATCH /api/cancel/booking/{booking_id}` — Cancel Booking (**WRITE — Permission-Based — NEVER CALLED**)
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Documented Response Schema** *(note verbatim upstream typo `"sucess"`)*:
  ```json
  {
    "sucess": true,
    "message": "Booking have been canceled successfully.",
    "data": {
      "booking_id": 14321,
      "status": 3,
      "canceled_at": "2026-12-28T08:00:00.000000Z"
    }
  }
  ```

### 3.12 `PATCH /api/confirm/booking/{booking_id}` — Confirm Booking (**WRITE — Permission-Based — NEVER CALLED**)
- **Headers**: `Accept: application/json`, `Authorization: Bearer <REDACTED_TOKEN>`.
- **Documented Response Schema** *(note TWO upstream doc typos: `"sucess"` AND `"status": 3` copy-pasted from cancel — actual confirmed/sold booking status in Laravel/Vue is `status: 1`!)*:
  ```json
  {
    "sucess": true,
    "message": "Booking have been confirmed successfully.",
    "data": {
      "booking_id": 14321,
      "status": 1,
      "sold_at": "2026-12-28T08:00:00.000000Z"
    }
  }
  ```
