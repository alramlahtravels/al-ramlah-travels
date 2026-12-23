# 04A — Auth, Agency Profile, Discounts, Direct-Agency KYC & Comms API Catalog

> **Domain Scope**: **28** unique `METHOD + path` contracts (**10** live-verified via strictly read-only captures + **18** statically decompiled from `agent.saer.pk` `index-1MepNEm2.js` and `UmrahPackagesPage-DnMlDaQp.js`).
> **Base URL**: `https://api.saer.pk` (FastAPI / Uvicorn behind `via: 1.1 Caddy`, `alt-svc: h3=":443"`).
> **Authentication**: Stateless `Authorization: Bearer <REDACTED_JWT>` (HS256, 8h TTL) unless marked **Public** or **Token-Scoped**.

---

## 1. Authentication, 2FA, Impersonation & Self-Registration (8 Contracts)

### 1.1 `POST /api/agencies/unified-login` *(Live Verified — `200 OK`)*
- **Auth**: Public (zero CAPTCHA; client handles `HTTP 429` *"Too many attempts. Wait a minute, then try again."*).
- **Source**: `index-1MepNEm2.js@251956`.
- **Request Body**: `{ "username": "<REDACTED_EMAIL_OR_USERNAME>", "password": "<REDACTED_PASSWORD>" }`
- **Observed Live Response (`200 OK`, `3,095 B`)**:
  ```json
  {
    "access_token": "<REDACTED_JWT>",
    "token_type": "bearer",
    "user_type": "agency",
    "agency_id": "<REDACTED_OBJECT_ID>",
    "agency_name": "<REDACTED_AGENCY_NAME>",
    "agency": {
      "_id": "<REDACTED_OBJECT_ID>",
      "organization_id": "6a476b8806a5eb8f10d5bc53",
      "branch_id": "6a47e237103d1bdbe5168c73",
      "name": "<REDACTED_AGENCY_NAME>",
      "agency_id": "<REDACTED_AGENCY_CODE>",
      "code": "<REDACTED_AGENCY_CODE>",
      "username": "<REDACTED>",
      "email": "<REDACTED>",
      "phone": "<REDACTED>",
      "contact_person": "<REDACTED>",
      "address": "<REDACTED>",
      "city": "LAHORE",
      "country": "Pakistan",
      "agency_type": "full",
      "service_charge_group_id": "6aa2fbfca5c0f48e65b6fc6e",
      "commission_group_id": null,
      "discount_group_id": "6b26e22d5fda651e281e9a1f",
      "credit_limit": 0,
      "credit_used": 0,
      "credit_limit_days": 30,
      "is_active": true,
      "portal_access_enabled": true,
      "group_id": "6a5a415678a7568825184946",
      "permissions": [
        "agency.umrah_packages.view", "agency.umrah_board.view", "agency.umrah_without_flight.view",
        "agency.umrah_booking.view", "agency.umrah_pay.view", "agency.history_umrah.view",
        "agency.umrah_invoice.view", "agency.umrah_voucher.view", "agency.group_tickets.view",
        "agency.group_history.view", "agency.group_remake.view", "agency.group_cancel.view",
        "agency.group_invoice.view", "agency.group_ticket.view", "agency.deposits.view",
        "agency.deposits.add", "agency.bank_accounts.view", "agency.bank_accounts.add",
        "agency.bank_accounts.update", "agency.ledger.view", "agency.wallet.view"
      ],
      "logo_url": null,
      "contacts": [],
      "customer_code": null,
      "created_at": "2026-11-16T09:41:05.468000+05:00",
      "updated_at": "2026-12-20T00:59:49.629000+05:00",
      "last_login_at": "2026-12-18T11:15:52.780473+05:00",
      "login_count": 17,
      "has_password": true
    }
  }
  ```
- **2FA Branch**: If TOTP is mandatory or enabled, returns `{ "two_factor": "setup_required" | "verify_required", "setup_token"?: "...", "challenge_token"?: "...", "qr"?: "...", "secret"?: "..." }`.
- **Branch Persona Branch**: If `user_type` is `"branch"` or `"employee"`, the SPA writes `user_type="branch"` and redirects to `https://branch.saer.pk`.

### 1.2 `POST /api/auth/login` *(Live Verified — `200 OK`, Legacy / Headless Client Login Alias)*
- **Auth**: Public (`request-log.jsonl` row 11, `200 OK`, `2,524 ms`; used by `saer-mcp` and legacy clients alongside `agent.saer.pk`'s primary `POST /api/agencies/unified-login`).
- **Behavior**: Issues the same HS256 8-hour Bearer JWT for agency sessions (`POST /api/agencies/unified-login` is the active endpoint hardwired into `agent.saer.pk`'s `index-1MepNEm2.js@251956` login screen).

### 1.3 `POST /api/auth/refresh` *(Static — Bearer-to-Bearer Rotation)*
- **Auth**: `Authorization: Bearer <access_token>` (no refresh cookie or separate refresh token).
- **Source**: `index-1MepNEm2.js@983170, 984867`.
- **Cadence**: Invoked immediately on every SPA mount and every **12 minutes (`720,000 ms`)** via `setInterval` (zero idle logout).
- **Response**: `{ "access_token": "<ROTATED_JWT>" }` (on non-2xx, client clears `localStorage` and falls back to login).

### 1.4 `POST /api/2fa/activate` *(Static — Mutation, Not Invoked)*
- **Auth**: Pre-auth `setup_token` from `unified-login`.
- **Source**: `index-1MepNEm2.js@233569`.
- **Request Body**: `{ "setup_token": "<token>", "otp_code": "123456" }` (6-digit Google Authenticator TOTP).
- **Response**: Same authenticated session object as `unified-login`.

### 1.5 `POST /api/2fa/verify` *(Static — Mutation, Not Invoked)*
- **Auth**: Pre-auth `challenge_token` from `unified-login`.
- **Source**: `index-1MepNEm2.js@233569`.
- **Request Body**: `{ "challenge_token": "<token>", "otp_code": "123456" }`.
- **Response**: Same authenticated session object as `unified-login`.

### 1.6 `POST /api/agencies/impersonate/exchange` *(Static — Admin Impersonation, Not Invoked)*
- **Auth**: One-time admin `?impersonate=<code>` URL query code.
- **Source**: `index-1MepNEm2.js@239447`.
- **Request Body**: `{ "code": "<impersonate_code>" }`.
- **Response**: Impersonation JWT containing `{ impersonated: true, impersonator, impersonator_role, imp_exp }`, unlocking `PUT/DELETE /api/flights/:id/fare-offer` while suppressing display markup and marketing telemetry.

### 1.7 `GET /api/agency-registration/config` *(Live Verified — `200 OK`)*
- **Auth**: Public.
- **Source**: `index-1MepNEm2.js@250619, 264043`.
- **Observed Live Response (`200 OK`, `37 B`)**:
  ```json
  { "enabled": true, "auto_activate": true }
  ```

### 1.8 `POST /api/agency-registration/register` *(Static — Mutation, Not Invoked)*
- **Auth**: Public (zero CAPTCHA; rate-limited with `429`).
- **Source**: `index-1MepNEm2.js@265696`.
- **Request Body**: `{ "name": "...", "contact_person": "...", "email": "...", "phone": "...", "city": "...", "address": "...|null", "password": "...", "signup_source"?: { "first": {...}, "last": {...} } }`.

---

## 2. Agency Profile, Logo, Email Change, Markup & Discounts (8 Contracts)

### 2.1 `GET /api/agencies/me` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@485090, 673811, 866452`, `UmrahPackagesPage-DnMlDaQp.js@203659`.
- **Observed Live Response (`200 OK`, `1,034 B`, `492 ms`)**: Returns the agency MongoDB document (`_id`, `organization_id`, `branch_id`, `agency_type: "full"`, `service_charge_group_id: "6aa2fbfca5c0f48e65b6fc6e"`, `commission_group_id: null`, `discount_group_id: "6b26e22d5fda651e281e9a1f"`, `credit_limit: 0`, `credit_used: 0`, `available_credit: 0`, `credit_limit_days: 30`, `is_active: true`, `portal_access_enabled: true`, `group_id: "6a5a415678a7568825184946"`, `email_change_used: false`, `self_registered: false`, `registration_status: null`, `totp_enabled: null`, `totp_required: null`). Note: `permissions` is `null` here (populated only inside `unified-login` and the JWT).

### 2.2 `PUT /api/agencies/me` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@638073, 640961, 664647`.
- **Three Payload Modes**:
  1. Agency details: `{ "name"?, "phone"?, "city"?, "address"? }` (printed on white-label tickets/invoices/vouchers).
  2. Contact people: `{ "contacts": [{ "name", "phone", "role"?, "is_primary": boolean }] }`.
  3. Password update: `{ "current_password": "...", "new_password": "..." }`.

### 2.3 `POST /api/agencies/me/logo` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (uploaded via `XMLHttpRequest` helper `oN`).
- **Source**: `index-1MepNEm2.js@671231`.
- **Request**: `multipart/form-data` with field `file` (PNG, JPG, or WEBP; client caps size at `<= 2 MB`).
- **Response**: Updated agency object with `logo_url` path (rendered on white-label PDFs/tickets/vouchers).

### 2.4 `POST /api/agencies/me/email-change/send-otp` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (one-time self-service operation tracked by `email_change_used`).
- **Source**: `index-1MepNEm2.js@661742`.
- **Request Body**: `{ "new_email": "<email>" }`.

### 2.5 `POST /api/agencies/me/email-change/verify` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@661968`.
- **Request Body**: `{ "new_email": "<email>", "otp": "123456" }` (6-digit email OTP).

### 2.6 `GET /api/agencies/me/markup` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@438955` (`f2("GET")`).
- **Observed Live Response (`200 OK`, `29 B`, `233 ms`)**:
  ```json
  { "group_tickets": 0, "umrah": 0 }
  ```
- **Forensic Note**: Purely a **client-side display overlay** mirrored into `localStorage["agency_markup:<sub>"]`; never alters server-side net settlement prices.

### 2.7 `PUT /api/agencies/me/markup` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@438955` (`f2("PUT", body)`).
- **Request Body**: `{ "flights"?: number, "group_tickets"?: number, "umrah"?: number }` (client clamps each bucket to integer `0..1,000,000` PKR; never applied to infants).

### 2.8 `GET /api/discounts/:discountGroupId` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@866577`.
- **Live Probe**: `GET /api/discounts/6b26e22d5fda651e281e9a1f` (our agency's `discount_group_id`).
- **Observed Live Response (`200 OK`, `478 B`, `3,417 ms`)**:
  ```json
  {
    "_id": "6b26e22d5fda651e281e9a1f",
    "name": "NEW AGENCIES DISCOUNT",
    "description": null,
    "ticket_discount": 0,
    "ticket_discount_type": "fixed",
    "package_discount": 16000,
    "package_discount_type": "fixed",
    "hotel_discounts": [],
    "is_active": true,
    "organization_id": "6a476b8806a5eb8f10d5bc53",
    "created_at": "2026-12-20T00:59:41.267000+05:00",
    "updated_at": "2026-12-20T01:21:24.897000+05:00",
    "package_discount_child": 16000,
    "package_discount_child_no_bed": 16000,
    "package_discount_infant": 0
  }
  ```
- **Commercial Impact**: Directly explains the live `PKR 16,000` Umrah discount notice (see [01-business-model-and-pricing.md](../01-business-model-and-pricing.md) for exact proof of whether `package_discount` is pre-deducted in API prices vs deducted at `/umrah-orders/quote`).

---

## 3. Direct-Agency KYC Onboarding (7 Contracts)

### 3.1 `GET /api/agency-direct/me` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@649770`.
- **Observed Live Response (`200 OK`, `1,499 B`)**: Returns current KYC status (`"none"`), `totp_required: false`, `totp_enabled: false`, `documents: []`, **`7` `doc_types`** (`5` required: `dts_licence`, `cnic_front`, `cnic_back`, `visiting_card`, `letterhead_agreement`; `2` optional: `registration_certificate`, `other`), `required_doc_types[]`, and `missing_required[]`.

### 3.2 `GET /api/agency-direct/me/agreement-template` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@649931`.
- **Observed Live Response (`200 OK`, `264 B`, `307 ms`)**:
  ```json
  {
    "template": {
      "filename": "Sub-Agency_Agreement_SAER_KARO_TRAVEL_AND_TOURS_SMC_PVT_LTD (4).pdf",
      "size": 75284,
      "uploaded_at": "2026-10-10T18:21:47.118811",
      "uploaded_by": "saer karo travel and tours smc pvt limited ",
      "scope": "6a476b8806a5eb8f10d5bc53",
      "is_global": false
    }
  }
  ```

### 3.3 `GET /api/agency-direct/me/agreement-template/file` *(Static — Binary PDF)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@650078`.
- **Response**: Binary `application/pdf` (`75,284 B` sub-agency agreement template).

### 3.4 `POST /api/agency-direct/me/documents` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT (`XMLHttpRequest` multipart upload via `oN`).
- **Source**: `index-1MepNEm2.js@651588`.
- **Form Fields**: `file` (photo/PDF), `doc_type` (one of the 7 `doc_types[].code`), `label` (when `doc_type === "other"`).

### 3.5 `DELETE /api/agency-direct/me/documents/:docId` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@652055`.

### 3.6 `POST /api/agency-direct/me/apply` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@652328`.
- **Request Body**: `{ "note": "<trimmed_note>" }`. Requires all `5` `required_doc_types` uploaded.

### 3.7 `POST /api/agency-direct/me/withdraw` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@652528`.
- **Request Body**: `{}`. Withdraws a pending Direct-Agency application back to editable state.

---

## 4. Agency Guides, Notices & Behavioral Telemetry (5 Contracts)

### 4.1 `GET /api/agency-guides/my` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@931897`.
- **Observed Live Response (`200 OK`, `14,591 B`)**: `{ "guides": [ ... ] }` containing **7** active training guides (`sort_order: 1..7`) across topics `start` (2), `group_tickets` (1), `payments` (1), `umrah` (2), and `bookings` (1), each carrying verbatim `details`, `video_url` (`/api/agency-guides/media/<32hex>.mp4`), `poster_url`, `duration`, `audience` (`"full"` | `"all"`), and `organization_id`.

### 4.2 `GET /api/agency-notices/my/all` *(Live Verified — `200 OK`)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@943853`.
- **Observed Live Response (`200 OK`, `926 B`)**: `{ "notices": [ ... ], "unread": 0, "popup_count": 0 }`. Returned **1 active offer notice** (`_id: "6b12c65a8fa8756639c797fb"`, `category: "offer"`, `created_at: "2026-12-04T18:55:38.827000+05:00"`): *"Umrah packages PKR 16,000 off + group tickets final payable"*.

### 4.3 `POST /api/agency-notices/my/:noticeId/seen` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@944117`.

### 4.4 `POST /api/agency-notices/my/:noticeId/dismiss` *(Static — Mutation, Not Invoked)*
- **Auth**: Bearer JWT.
- **Source**: `index-1MepNEm2.js@944379`.

### 4.5 `POST /api/agency-activity/events` *(Static — Mutation / Telemetry, Not Invoked)*
- **Auth**: Bearer JWT (`keepalive: true`, flushed every `2,000 ms` or on `pagehide`/`visibilitychange`, max `25` events/batch; suppressed during admin impersonation).
- **Source**: `index-1MepNEm2.js@681443`.
- **Tracked Event Names**: `umrah_open`, `umrah_book_open`, `umrah_book_try`, `umrah_book_fail`, `gt_list_open`, `gt_book_try`, `gt_book_fail`.
