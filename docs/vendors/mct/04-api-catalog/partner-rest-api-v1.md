# 04.5 — Official Public Partner REST API v1 (`/api/*`, 10 Endpoints — `mcttravels.com`)

> **Domain Scope**: **10 officially documented Bearer-token REST API endpoints** (`#91`–`#100`, matching [README.md](./README.md) 1:1) extracted from MCT Travel & Tours' public Postman Documenter linked in the `mcttravels.com` homepage footer (`https://documenter.getpostman.com/view/7529188/2sB34oAc3m`, published `2025-07-23`, owner ID `7529188`, collection name `MCT Travel`).
> **Execution & Security Posture**:
> - **ZERO live calls made** to `/api/*` during reconnaissance because our account (`#1450`, `Al Ramlah Travels`) currently carries `api_access: false` and `umrah_api_access: 0`.
> - **`SEC-04` (HIGH — Hardcoded Credentials Scrubbed)**: The public Postman documentation embeds plaintext example login credentials in `POST /api/login` (`formdata`), along with specimen mobile numbers, a sample passport number, and a sample PNR. **Every single credential, phone number, email, passport number, passenger name, and PNR has been strictly scrubbed to `<REDACTED_*>` below and was NEVER tested.**
> - **Scope Limitation**: All `10` documented `/api/*` endpoints cover **Group Airline Tickets ONLY** — **ZERO Umrah Package endpoints exist in the public Postman collection** (despite `users.umrah_api_access` column existing in the database). Furthermore, live cross-checking against TFC's `mct` stream proves `/api/available/groups` applies the same **28-row GMS deduplication** as the Blade HTML view (`193` rows vs. `220` raw JSON rows) and still returns **89.6% resold SkyPass / Travel Network / Al Haider tickets**!

---

## 1. Official REST API Contract Summary (`10` Endpoints)

| # | Method | Path (`https://mcttravels.com`) | Auth Scheme | Request Format | Purpose |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 91 | `POST` | `/api/login` | `noauth` | `multipart/form-data` or JSON (`email`, `password`) | Authenticates an `api_access=true` partner and mints Bearer token |
| 92 | `POST` | `/api/logout` | `Bearer` | Empty body (`Accept: application/json`) | Revokes the active Bearer token |
| 93 | `GET` | `/api/user` | `Bearer` | Queryless (`Accept: application/json`) | Returns authenticated partner user profile (`id`, `name`, `email`, `mobile_no`, `city`) |
| 94 | `GET` | `/api/available/sectors` | `Bearer` | Queryless (`Accept: application/json`) | Returns flat `{"sectors": string[]}` list of active ticket corridors |
| 95 | `GET` | `/api/available/airlines` | `Bearer` | Queryless (`Accept: application/json`) | Returns `{"airlines": [{id, airline_name, short_name, logo_url}]}` |
| 96 | `GET` | `/api/available/seats/{groupId}` | `Bearer` | Path param `groupId` | Returns live available seats `{"group_id": "<id>", "seats": <int>}` |
| 97 | `GET` | `/api/available/groups` | `Bearer` | Query `?type=&airline_id=&sector=&dept_date=` | Lists deduplicated available group tickets + nested `details[]` legs |
| 98 | `GET` | `/api/group/detail/{groupId}` | `Bearer` | Path param `groupId` | Returns single group ticket object + `details[]` + `airline` |
| 99 | `POST` | `/api/create/booking` | `Bearer` | `application/json` (`group_id`, `agency_info`, `booking_details[]`) | Commits a group ticket hold booking (`status` + `booking_id`) |
| 100 | `GET` | `/api/show/booking/{bookingId}` | `Bearer` | Path param `bookingId` | Returns full booking, `passengers[]`, `booking_details[]`, and `created_by` |

---

## 2. Detailed Endpoint Specifications (All 10 Endpoints — Fully Scrubbed)

### 2.1 `POST /api/login` (`#91`) & `POST /api/logout` (`#92`)
- **Base URL**: `https://mcttravels.com` · **Headers**: `Accept: application/json`
- **`POST /api/login`** (`auth: noauth`):
  - **Request Body (`formdata` or JSON)**:
    ```json
    {
      "email": "<REDACTED_PARTNER_EMAIL>",
      "password": "<REDACTED_PARTNER_PASSWORD>"
    }
    ```
  - **Success Response (`200 OK`)**: `{"token": "<REDACTED_BEARER_TOKEN>"}` (Laravel Sanctum / Passport Bearer token passed as `Authorization: Bearer <token>` on `#92`–`#100`).
  - **Failure Response**: `{"error": true, "message": "Invalid username or password"}` (or `403` when `api_access === false`).
- **`POST /api/logout`** (`auth: Bearer`):
  - Revokes active token and returns JSON confirmation status/message.

### 2.2 `GET /api/user` (`#93`), `GET /api/available/sectors` (`#94`) & `GET /api/available/airlines` (`#95`)
- **`GET /api/user`** (`200 OK`):
  ```json
  {
    "id": 3,
    "name": "<REDACTED_PARTNER_NAME>",
    "email": "<REDACTED_EMAIL>",
    "email_verified_at": "2022-06-26T08:08:37.000000Z",
    "mobile_no": "<REDACTED_PHONE>",
    "city": "Faisalabad"
  }
  ```
- **`GET /api/available/sectors`** (`200 OK`): Returns `{"sectors": ["<SECTOR_1>", "<SECTOR_2>", ...]}`. *(Postman example uses legacy `"FAISALABAD TO JEDDAH"` prose style from the Upheld Solutions template; live MCT inventory uses IATA codes such as `"MUX-JED-MUX"` and `"ISB-RUH"`.)*
- **`GET /api/available/airlines`** (`200 OK`):
  ```json
  {
    "airlines": [
      { "id": 0, "airline_name": "<string>", "short_name": "<IATA>", "logo_url": "<url|null>" }
    ]
  }
  ```

### 2.3 `GET /api/available/seats/{groupId}` (`#96`), `GET /api/available/groups` (`#97`) & `GET /api/group/detail/{groupId}` (`#98`)
- **`GET /api/available/seats/{groupId}`** (`200 OK`): Returns `{"group_id": "1959", "seats": 27}`.
- **`GET /api/available/groups?type=&airline_id=&sector=&dept_date=`** (`200 OK`):
  - **Optional Query Filters**: `type` (e.g., `UMRAH`, `KSA ONEWAY`, `UAE ONEWAY`), `airline_id`, `sector`, `dept_date` (`YYYY-MM-DD`).
  - **Response Schema**:
    ```json
    {
      "groups": [
        {
          "id": 1956,
          "airline_id": "21",
          "dept_date": "2024-01-13",
          "arv_date": null,
          "sector": "ISLAMABAD TO RIYADH",
          "type": "KSA ONEWAY",
          "price": "106000",
          "baggage": "50+7",
          "meal": "YES",
          "pnr": "<REDACTED_PNR>",
          "entry_date": "2023-11-03",
          "details": [
            {
              "id": 27924,
              "group_id": "1956",
              "sr": "1",
              "flight_no": "ER 807",
              "flight_date": "2024-01-13",
              "origin": "ISB",
              "destination": "RUH",
              "seats": "10",
              "dept_time": "10:10:00",
              "arv_time": "12:40:00"
            }
          ]
        }
      ]
    }
    ```
  - **Important Schema Difference vs. Internal Web JSON (`#32`)**: `/api/available/groups` omits `purchase_price`, `bookings[]`, and `gms_id` (making it cleaner than `#32` on PII hygiene), **still exposes live `pnr` (`SEC-03`)**, and **hides `gms_id`** — which means a partner using `/api/available/groups` CANNOT filter `gms_id === null` to separate MCT's `20` direct blocks from MCT's `172` resold SkyPass/Travel Network/Al-Haider blocks! (Live cross-check with TFC's `mct` stream proves TFC consumes this exact Partner API: `192/193` exact group IDs, `0 PKR` server markup on `191/192`, `28` exact GMS duplicates omitted.)
- **`GET /api/group/detail/{groupId}`** (`200 OK`): Wraps the same group object under `{"group": { ..., "details": [...], "airline": { "id", "airline_name", "short_name", "logo_url" } }}`.

### 2.4 `POST /api/create/booking` (`#99`) & `GET /api/show/booking/{bookingId}` (`#100`)
- **`POST /api/create/booking`** (**WRITE — NEVER CALLED**, `application/json`):
  ```json
  {
    "group_id": 1030,
    "agency_info": {
      "group_id": 1030,
      "agent_name": "<REDACTED_AGENT_NAME>",
      "agency_name": "<REDACTED_AGENCY_NAME>",
      "email": "<REDACTED_EMAIL>",
      "mobile": "<REDACTED_PHONE>",
      "adults": 1,
      "child": null,
      "infant": null,
      "agent_notes": null
    },
    "booking_details": [
      {
        "surname": "<REDACTED_SURNAME>",
        "given_name": "<REDACTED_GIVEN_NAME>",
        "title": "MR",
        "passport_no": "<REDACTED_PASSPORT>",
        "dob": "1993-07-07",
        "doe": "2033-06-09"
      }
    ]
  }
  ```
  - Accepted `title` values: `"MR"`, `"MRS"`, `"MS"`, `"CHD"`, `"INF"`. *(Note: does not document `doi`, which is required on Flynas `XY` tickets in the web portal.)*
  - Response returns `{ "status": "<string>", "booking_id": <int> }`.
- **`GET /api/show/booking/{bookingId}`** (`200 OK`):
  - Returns the booking record (`id`, `group_id`, `agency_id`, `agency_name`, `agent_name`, `email`, `mobile`, `adults`, `child`, `infant`, `cancel_adult`, `cancel_child`, `fares`, `agent_notes`, `admin_notes`, `follower_admin_id`, `created_by_id`, `status`, `auto_cancel_after`, `sold_at`, `refunded_at`, `canceled_at`, `created_at`, `updated_at`, `deleted_at`), `created_by` (`id`, `name`, `email`, `mobile_no`, `add_team_members`), and **both** `passengers[]` and `booking_details[]` (duplicating the exact same passenger schema: `id`, `booking_id`, `type`, `surname`, `given_name`, `title`, `passport_no`, `dob`, `doe`, `fare`, `status`, `refunded_at`, `canceled_at`, `name`).

---

## 3. Partner REST API (`/api/*`) vs. Internal Web AJAX (`/admin/*`) — Strategic Verdict for `mct_mcp`

| Capability | Official Partner REST API (`/api/*`) | Internal Laravel Session AJAX (`/admin/*`) | Winner for `mct_mcp` |
| :--- | :--- | :--- | :--- |
| **Account Provisioning** | Blocked (`api_access: false`, `umrah_api_access: 0`) | **Live today** (`0` 2FA, `0` CAPTCHA) | **Session AJAX** |
| **Distinguishing Direct (`20`) vs. Resold GMS (`200`) Tickets** | **IMPOSSIBLE** (`gms_id` omitted -> pulls `172` resold `+1k` SkyPass/TN/Al-Haider tickets!) | **EXACT** (`gms_id === null` cleanly isolates all `20` direct `MUX-JED-MUX` blocks!) | **Session AJAX** |
| **Complete Umrah Packages (`2,625` eCRM rows)** | **NOT EXPOSED** (`0` Umrah endpoints in Postman) | **1 single `4.21 MB` JSON GET** (`175` groups / `2,625` packages + `ziarat: true` + `package_code` + UUIDv4s!) | **Session AJAX** |
| **BOLA / PII Leak Exposure** | Clean (no third-party `bookings[]`) | Leaks `bookings[]` on `?type=0` (`SEC-01`) -> **MUST strip in parser memory before caching/storing!** | Partner API (cleaner), Session AJAX (safe if stripped immediately) |
