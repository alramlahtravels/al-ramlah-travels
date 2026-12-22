# API Catalog — Auth, Profile, Agencies, Sub-Users, Activity Logs & Global Settings (49 Endpoints)

> **Base URL**: `https://groups.tfctours.com/api`  
> **Reconciled Domain Totals**: **49 unique endpoints** — **7 verified live**, **19 in Agency SPA**, **30 Admin-only** (`/admin-portal/`).

---

## 1. Core Authentication & Session Endpoints (9 Endpoints)

### 1.1 `POST /api/auth/login` *(Verified Live — HTTP 200; Shared Agency + Admin)*
- **Auth**: Public
- **Request Body**: `{ "email": "<REDACTED>", "password": "<REDACTED>" }`
- **Response Headers**: `content-type: application/json; charset=utf-8`, `x-powered-by: Express`, `access-control-allow-credentials: true` (zero `Set-Cookie` headers).
- **Admin Redirect & URL Auto-Login Behavior (`index-B5Df6QDt.js` offset `473,963`)**:
  - When `user.role === "Admin"`, `/auth/login` redirects to `window.location.href = "/admin-portal/"` (note: `/admin-portal/signin` also posts directly to `/api/auth/login` and stores `localStorage.admin_token`).
  - **CRITICAL `?auto=true` URL Credential Consumption**: On mount, `Login` parses `window.location.search` for `email`, `password`, and `auto === "true"` (or `autoLogin === "true"`). If present, it auto-submits `POST /api/auth/login` immediately from GET query parameters — used by `/admin-portal/registered-agencies` `"Login as Agency"` impersonation!
- **Response Schema (`200 OK`, ~1,095 bytes)**:
```json
{
  "success": true,
  "token": "<REDACTED_HS256_JWT_TTL_604800S>",
  "user": {
    "_id": "<REDACTED_OBJECT_ID>",
    "id": "<REDACTED_OBJECT_ID>",
    "name": "<REDACTED>",
    "email": "<REDACTED>",
    "phone": "<REDACTED>",
    "role": "Agency",
    "status": "Active",
    "companyName": "<REDACTED>",
    "logo": "",
    "zipId": "<REDACTED_OBJECT_ID>",
    "agencyCode": "<REDACTED>",
    "address": "<REDACTED>",
    "city": "Lahore",
    "country": "",
    "consultant": "",
    "priceOnCall": false,
    "showHideButton": true,
    "marginType": "Percentage",
    "flightMarginPercent": 0,
    "flightMarginAmount": 0,
    "groupMarginType": "Percentage",
    "groupMarginPercent": 0,
    "groupMarginAmount": 0,
    "isSubUser": false,
    "parentAdminId": null,
    "permissions": [
      "dashboard", "flight_search", "flight_bookings", "group_tickets",
      "group_bookings", "umrah_seats", "umrah_packages", "umrah_bookings",
      "umrah_calculator", "tour_calculator", "bank", "payment",
      "ledger", "profile", "team_contacts", "change_password"
    ]
  }
}
```

### 1.2 `GET /api/auth/profile` *(Verified Live — HTTP 401 Guest / HTTP 200 Auth; Shared)*
- **Auth**: `Authorization: Bearer <REDACTED>`
- **Unauthenticated Response (`401 Unauthorized`, 28 bytes)**: `{"message": "Not authorized"}`
- **Authenticated Response (`200 OK`, 913 bytes)**: `{ "success": true, "data": { /* identical User object to login.user */ } }`
- **Admin SPA Note**: `/admin-portal/` logs `user` + `permissions` to `console.log` on every bootstrap.

### 1.3 `PUT /api/auth/profile` *(Static — Agency SPA)*
- **Auth**: Bearer · Updates agency profile fields (`name`, `companyName`, `phone`, `address`, `city`, `logo`).

### 1.4 `POST /api/auth/register` *(Static — Agency SPA; Plaintext Password Discovery!)*
- **Auth**: Public
- **Exact Decompiled Behavior (`Register` at `index-B5Df6QDt.js` offset `2,089,139`)**:
  - The `/auth/register` UI has **NO password input field**!
  - Client JS auto-generates `const Ie = Math.random().toString(36).slice(-10) + "A1!"` and sends **BOTH `password` AND `plainPassword`** to the backend:
  ```json
  {
    "name": "<trimmed>",
    "email": "<trimmed>",
    "password": "<auto_generated>",
    "plainPassword": "<auto_generated>",
    "companyName": "<trimmed>",
    "phone": "+92...",
    "address": "<trimmed>",
    "city": "<trimmed>",
    "role": "Agency"
  }
  ```
- **Expected Status**: `201 Created` (agency starts as `status: "Pending"` until Admin activates and links a Zip Accounts ledger account).

### 1.5 `POST /api/auth/logout` *(Static — Agency SPA)*
- **Auth**: Bearer · Server-side logout audit event; client clears `localStorage.frontend_token` and `frontend_user`.

### 1.6 `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` *(Static — Shared)*
- **Auth**: Public
- **Forgot Request**: `{ "email": "<REDACTED>" }`.
- **Reset Request**: `{ "resetToken": "<REDACTED>", "userId": "<REDACTED>", "newPassword": "<REDACTED>" }` (min 6 chars).

### 1.7 `POST /api/auth/change-password` *(Static — Shared)*
- **Auth**: Bearer · Body: `{ "currentPassword": "<REDACTED>", "newPassword": "<REDACTED>" }`.

### 1.8 `POST /api/auth/admin/change-user-password` *(Static — Admin SPA `/manage-user-passwords`)*
- **Auth**: Bearer (Admin) · Force-sets any agency user's password (updating stored `plainPassword` as well so Admin auto-login continues working).

---

## 2. Admin Agency Directory, Approval & Export Endpoints (13 Endpoints — Admin SPA)

Used by `/admin-portal/registered-agencies`, `/admin-portal/registered-agencies/:id`, and `/admin-portal/manage-user-passwords`. Enforces a **hard 2,000 active-agency cap** (`ue = 2000`: `"Cannot activate more than 2000 active agents. Deactivate another agent before activating this one."`).

| Method | Path | Purpose & Request / Response Contract |
| :---: | :--- | :--- |
| `GET` | `/api/auth/users` | Lists all registered users/agencies (`{ success: true, data: User[] }`), **including `plainPassword`** on every `Agency` record so `"Login as Agency"` can build `https://groups.tfctours.com/auth/login/?agentCode=...&email=...&password=<plainPassword>&auto=true`! |
| `GET` | `/api/auth/users/deleted` | Lists soft-deleted agencies (`{ success: true, data: User[] }`) for the `"Deleted"` status filter tab. |
| `GET` | `/api/auth/users/:id` | Fetches full agency detail record for `/admin-portal/registered-agencies/:id`. |
| `PUT` | `/api/auth/users/:id` | Updates agency profile, margin settings (`marginType`, `flightMargin*`, `groupMargin*`), consultant assignment, and `zipId`. |
| `DELETE` | `/api/auth/users/:id` | Soft-deletes an agency record (recoverable via `PATCH /recover`). |
| `PATCH` | `/api/auth/users/:id/recover` | Restores a soft-deleted agency from `/auth/users/deleted`. |
| `PATCH` | `/api/auth/users/:id/status` | Updates `status` (`"Active" \| "Pending" \| "Inactive"`); on `"Active"`, accepts `{ status: "Active", assignedZipAccountId?: "<ObjectId>" }` (either creating a new Zip Accounts customer ledger head or linking an existing one). |
| `PATCH` | `/api/auth/users/:id/price-on-call` | Toggles `priceOnCall: boolean` for a single agency. |
| `PATCH` | `/api/auth/users/:id/show-booking-now` | Toggles `showHideButton: boolean` (`"Book Now"` visibility) for a single agency. |
| `PATCH` | `/api/auth/users/bulk-show-booking-now` | Bulk-toggles `showHideButton` or `priceOnCall` across all registered agencies. |
| `POST` | `/api/auth/users/:id/send-credentials` | Emails login credentials (`agencyCode`, `email`, `plainPassword`) to the agency; returns `500` if SMTP is misconfigured. |
| `GET` | `/api/export/users/excel` | Query: `?searchTerm=&city=&status=`. Downloads `.xlsx` blob of filtered agencies. |
| `GET` | `/api/export/users/pdf` | Query: `?searchTerm=&city=&status=`. Downloads `agencies-<timestamp>.pdf` blob. |

---

## 3. Agency Sub-User (`/api/agent-sub-users*`) & Admin Staff Sub-User (`/api/sub-users*`) Endpoints (14 Endpoints)

### 3.1 Agency Sub-Users — 16-Key Agency RBAC (7 Endpoints — Agency SPA)
Accessible to `!user.isSubUser && ["Agency", "Admin", "Super Admin"].includes(user.role)`:

| Method | Path | Status | Payload / Response |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/agent-sub-users` | **200 Live** (11 B) | `{ "data": [] }` (`{ _id, name, email, phone, status: "Active"\|"Suspended", permissions: string[] }`) |
| `POST` | `/api/agent-sub-users` | Static | Body: `{ name, email, phone, permissions: string[] }`. Auto-generates password. |
| `PUT` | `/api/agent-sub-users/:id` | Static | Body: `{ name, email, phone, status, permissions }`. |
| `DELETE` | `/api/agent-sub-users/:id` | Static | Hard-deletes sub-agent login. |
| `GET` | `/api/agent-sub-users/:id/credentials` | Static | Returns `{ "password": "<REDACTED>" }` in plaintext. |
| `POST` | `/api/agent-sub-users/:id/reset-password` | Static | Rotates and returns `{ "password": "<REDACTED>" }`. |
| `POST` | `/api/agent-sub-users/:id/send-credentials` | Static | Emails credentials to sub-agent. |

### 3.2 Internal TFC Admin Sub-Users — 56-Key Staff RBAC (7 Endpoints — Admin SPA)
Used by `/admin-portal/create-sub-user`, `/manage-sub-users`, and `/edit-sub-user/:id` (`parentAdminId` linked to root Admin):

| Method | Path | Status | Payload / Response |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/sub-users` | Static (Admin) | Lists internal TFC staff sub-users and their subsets of the **56 Admin permission keys**. |
| `POST` | `/api/sub-users` | Static (Admin) | Body: `{ name, email, phone, userRole, permissions: string[] }`. Returns temporary plaintext `password` for clipboard copy. |
| `GET` | `/api/sub-users/:id` | Static (Admin) | Hydrates `/admin-portal/edit-sub-user/:id`. |
| `PUT` | `/api/sub-users/:id` | Static (Admin) | Updates staff sub-user profile, role label, and 56-key `permissions[]`. |
| `DELETE` | `/api/sub-users/:id` | Static (Admin) | Deletes internal staff sub-user. |
| `PATCH` | `/api/sub-users/:id/activate` | Static (Admin) | Toggles active/inactive state of an internal staff sub-user. |
| `POST` | `/api/sub-users/:id/send-credentials` | Static (Admin) | Emails temporary password & `/admin-portal/signin` link to staff member. |

---

## 4. Activity Logs (`/api/activity-logs*`) (3 Endpoints)

- **`GET /api/activity-logs/users`** *(Verified Live — HTTP 200, 190 B; Shared)*: Returns `{ "success": true, "data": [{ "_id": "<REDACTED>", "name": "<REDACTED>", "email": "<REDACTED>", "role": "Agency" }] }`.
- **`GET /api/activity-logs/types`** *(Static — Admin SPA)*: Returns distinct activity category strings (`"Auth"`, `"Sub User"`, `"Ticket Booking"`, `"UmrahBooking"`, `"UmrahPackage"`, `"GroupTicketing"`, `"Hotel"`, `"Visa"`, `"Transport"`, `"Payment"`, `"Other"`) for the Admin filter dropdown.
- **`GET /api/activity-logs`** *(Verified Live — HTTP 200; Pass-1 + Pass-2 Historical Probe; Shared)*:
  - **Query Parameters**: `userId`, `search`, `dateFrom`, `dateTo`, `outcome` (`"success" | "failure"`), `type` (Admin filter), `activity` (`"actions"` default vs **`"all"`**), `page` (default `1`), `limit` (default `20`, tested `50`).
  - **Pass-2 Live Historical Discovery (`?activity=all&page=1&limit=50`)**:
    - While default `activity=actions` returned only `35` logs in Pass 1, switching to `activity=all` returned **`totalLogs: 822` (`totalPages: 17`, `44,012` bytes)** — proving TFC's Express middleware records **every single authenticated `GET` and `POST` request** (including `GET /api/payment/ledger/me`, `POST /api/flight-search/search`, `500` errors on `/api/umrahpackages/upsky_725_1828`, and even a malformed `undefined undefined (undefined)` entry!) with `durationMs`, `statusCode`, `userAgent`, and `requestId`!

---

## 5. Team Contacts (`/api/team-contacts*`) (4 Endpoints)

| Method | Path | Surface & Status | Purpose & Schema |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/team-contacts` | Shared · **200 Live** (1.45 KB) | Returns 8 TFC department contacts (`_id`, `name`, `email`, `phone`, `role`: `"B2B Sales"`, `"Group Booking Assistance"`, `"Umrah Package & Hotel Assistance"`, `"TFC B2b Portal Sales"`, `"B2B Finnance"`, `"Finnance Manager"`, `"Managing Director"`, `"CEO"`). |
| `POST` | `/api/team-contacts` | Admin SPA · Static | Creates a department contact card. |
| `PUT` | `/api/team-contacts/:id` | Admin SPA · Static | Updates a department contact card. |
| `DELETE` | `/api/team-contacts/:id` | Admin SPA · Static | Deletes a department contact card. |

---

## 6. Global Settings: Marquee & Per-Provider Booking-Hold Time Slabs (6 Endpoints)

Decompilation of `/admin-portal/global-settings` (`L8e` at `admin_portal__index-CkmpUoJf.js` offset `4,155,498`) uncovered TFC's time-of-day booking hold duration engine:

| Method | Path | Surface & Status | Purpose & Payload Contract |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/global-settings/marquee` | Shared · **200 Live** (443 B) | Returns `{ success: true, data: { text: "✈️ Welcome to THE FLIGHT CENTRE B2B Portal! ..." } }` (falls back to `DEFAULT_MARQUEE_TEXT` if empty). |
| `PUT` | `/api/global-settings/marquee` | Admin SPA · Static | Body: `{ "text": "<up to 500 chars>" }`. Updates topbar scrolling headline. |
| `GET` | `/api/global-settings` | Admin SPA · Static | Called as `GET /api/global-settings?getAll=true`. Returns per-provider `booking_hold_duration` documents `{ _id, type: "booking_hold_duration", api_key, timeSlabs: [{ _id, timeFrom, timeTo, timeFromPeriod, timeToPeriod, holdDurationHours, status }] }` across upstream `api_key` values (`admin`, `al-haider`, `travel-network`, `skypass`, `mct`, `upsky`, `ecrm`, `ALSABOOR`). |
| `POST` | `/api/global-settings/booking-hold/time-slabs` | Admin SPA · Static | Query: `?api_key=<provider>`. Body: `{ timeFrom: "HH:MM", timeTo: "HH:MM", timeFromPeriod: "AM"\|"PM", timeToPeriod: "AM"\|"PM", holdDurationHours: number, status: "Active"\|"Inactive" }`. Configures dynamic `expiresAt` hold windows by time of day and upstream supplier! |
| `PUT` | `/api/global-settings/booking-hold/time-slabs/:id` | Admin SPA · Static | Query: `?api_key=<provider>`. Updates or toggles `Active`/`Inactive` on an existing hold duration slab. |
| `DELETE` | `/api/global-settings/booking-hold/time-slabs/:id` | Admin SPA · Static | Query: `?api_key=<provider>`. Deletes a hold duration time slab. |
