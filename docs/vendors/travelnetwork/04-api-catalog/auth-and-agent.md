# 04.1 — Auth, Dashboard, Profile Settings & User Management (`travelnetwork.pk`)

> **Domain Scope**: **21 unique contracts** (**6 live-verified** across **`6` live HTTP requests** + **15 statically extracted**, zero profile/password/user mutations or logout invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#1`–`#21` 1:1.

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/login` | Public | **200 Live (#1: 7,192 B, 877 ms)** | Laravel Blade login page (`author: Muhammad Arslan Khalid`), issues initial cookies |
| 2 | `POST` | `/login` | Public | **302 Live (#2: 781 B, 416 ms -> `/admin/new/booking`)** | Standard email+password auth; **0 CAPTCHA, 0 2FA/OTP** |
| 3 | `GET` | `/admin` | Session | **200 Live (#5: 30,134 B, 386 ms)** | Agent dashboard Blade shell mounting `<dashboard auth_name="...">` |
| 4 | `GET` | `/admin/getDashboardData` | Session | **200 Live (#8: 304 B, 342 ms)** | Dashboard KPI & 12-month ApexCharts passenger counts JSON |
| 5 | `GET` | `/admin/settings` | Session | **200 Live (#24: 45,625 B, 592 ms)** | Two-tab Profile Settings & Change Password Blade view |
| 6 | `GET` | `/admin/contact-us` | Session | **200 Live (#25: 30,303 B, 309 ms)** | Support & Inquiry Contacts Blade shell mounting `<contact-us>` |
| 7 | `GET` | `/register` | Public | Static (Linked on `/login`) | Self-service agent signup link |
| 8 | `GET` | `/password/reset` | Public | Static (Linked on `/login`) | Laravel password reset request link |
| 9 | `POST` | `/logout` | Session | Static (**NEVER CALLED**) | CSRF-protected `#logout-form` embedded in all authenticated pages |
| 10 | `POST` | `/admin/update/settings` | Session | Static (**WRITE — NEVER CALLED**) | `multipart/form-data` profile update (`name`, `mobile_no`, `city`, `email`) |
| 11 | `POST` | `/admin/update/password` | Session | Static (**WRITE — NEVER CALLED**) | Password change (`current_password`, `password`, `password_confirmation`) |
| 12 | `POST` | `/admin/feedbacks/store` | Session | Static (**WRITE — NEVER CALLED**) | Global Feedback Modal embedded in all authenticated portal pages |
| 13 | `GET` | `/admin/user` | Session | Static (`options-index` in `app.js`) | Returns authenticated Laravel `User` JSON model |
| 14 | `GET` | `/admin/get/users` | Admin | Static (`bookings-create` in `app.js`) | Searchable agent dropdown (`?search=<q>`) for book-on-behalf admins |
| 15 | `GET` | `/admin/roles/options` | Admin | Static (`users-create` & `users-edit`) | Spatie `roles` + nested `permissions[]` lookup |
| 16 | `GET` | `/admin/permissions/options` | Admin | Static (`users-edit` in `app.js`) | Spatie direct `permissions` lookup |
| 17 | `GET` | `/admin/user/edit/{id}` | Admin | Static (`users-index` in `app.js`) | Admin user edit view |
| 18 | `POST` | `/admin/user/update_account/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Approve (`status: 10`) or suspend (`status: 40`) user account |
| 19 | `POST` | `/admin/user/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Soft-delete user `{ id }` (`users-index`) |
| 20 | `GET` | `/admin/feedbacks` | Admin | Static (`feedbacks-index` / `contact-us`) | Paginated agent feedback inbox (`?page=<n>`) |
| 21 | `POST` | `/admin/feedbacks/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Update feedback review state (`feedbacks-index`) |

---

## 2. Live-Verified Endpoints (`6` Contracts / `6` Requests)

### 2.1 `GET /login` & `POST /login`
- **Live Captures**: `captures/unauth/login-get.html` (`7,192 B`, `200 OK`, `877 ms`) and `captures/unauth/login-post.html` (`781 B`, `302 Found`, `416 ms`).
- **Form Structure (`action="https://travelnetwork.pk/login"`, `method="POST"`)**:

| Field | HTML Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `_token` | `hidden` | Yes | Laravel CSRF token (`[REDACTED_CSRF]`) |
| `email` | `email` | Yes | Registered B2B agent email (`[REDACTED_AGENT_EMAIL]`) |
| `password` | `password` | Yes | Account password (`[REDACTED_PASSWORD]`) |
| `remember` | `checkbox` | No | Persistent remember-me session cookie toggle |

- **Response & Session Behavior**:
  - Valid credentials return `HTTP 302 Found` with `Location: https://travelnetwork.pk/admin/new/booking` and issue two cookies (`Max-Age=7200`, `SameSite=Lax`, `path=/`): `XSRF-TOKEN` (non-`HttpOnly`) and `travel_network_tours_session` (`HttpOnly`).
  - **Security Gap**: Neither cookie sets the `Secure` attribute despite being served over HTTPS behind Cloudflare, and zero CAPTCHA, OTP, or TOTP 2FA challenges exist on login.
  - **Auth Model Exposed via Blade Props (`:user` on `<bookings-create>`)**: Authenticated pages pass the full serialized `User` model including `api_access: false`, `umrah_api_access: false`, `callback_url: null`, `skip_follow_up: false`, `catalyst_customer_id: null`, `status: 10`, and Spatie `roles: [{ id: 3, name: "Agent", guard_name: "web", permissions: [...] }]` (`6` agent permissions: `manage_bookings` [6], `create_bookings` [7], `view_bank_detail` [8], `view_payment_request` [38], `create_payment_request` [39], `view_catalyst_accounts_ledger_report` [46]).

### 2.2 `GET /admin` & `GET /admin/getDashboardData`
- **Live Captures**: `captures/portal/admin-dashboard.html` (`30,134 B`, `200 OK`, `386 ms`) and `captures/api/dashboard-data.json` (`304 B`, `200 OK`, `342 ms`).
- **Component**: `<dashboard auth_name="Al Ramlah Travels">` (`mod 3528` in `app.js`).
- **Query Parameters (`GET /admin/getDashboardData`)**:
  - `type`: optional filter type (`filter_type`)
  - `option`: period bucket (probed with `today`)
  - `chartData`: boolean (`true`)
  - `year`: 4-digit calendar year (`2026`)
- **Verbatim Response Schema (Audit Account — Clean Zero Baseline)**:
```json
{
  "option": "today",
  "total_sale": 0,
  "sold_booking": 0,
  "hold_booking": 0,
  "canceled_booking": 0,
  "total_sale_comparison": 0,
  "sold_booking_comparison": 0,
  "hold_booking_comparison": 0,
  "canceled_booking_comparison": 0,
  "soldPassengersCounts": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "canceledPassengersCounts": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
}
```

### 2.3 `GET /admin/settings`
- **Live Capture**: `captures/portal/admin-settings.html` (`45,625 B`, `200 OK`, `592 ms`).
- **UI Structure**: Pure Blade two-tab profile page (`userInfoTab` + `changePasswordTab`) without Vue SPA mounting, containing two `<form id="profileSettings">` elements (`POST /admin/update/settings` and `POST /admin/update/password`).

### 2.4 `GET /admin/contact-us`
- **Live Capture**: `captures/portal/admin-contact-us.html` (`30,303 B`, `200 OK`, `309 ms`).
- **Component**: `<contact-us is_super_admin="" store_route="https://travelnetwork.pk/admin/site_settings/store" get_route="https://travelnetwork.pk/admin/site_settings">` (`mod 6331`). On mount, fires `GET /admin/site_settings?type=contacts` (Contract `#92`), partitioning rows by key prefix `direct_*` (`support_contacts`, `8` rows) vs `inquiry_*` (`account_inquiries`, `1` row). Note that the "Send Message" tab form (`first_name`, `last_name`, `email`, `phone_number`, `message`, `attachment`) is static/unwired on agent sessions.

---

## 3. Static-Only Contracts (`15` Contracts — Never Invoked)

### 3.1 Public & Agent Self-Service (`6` Contracts)
1. **`GET /register`** & **`GET /password/reset`**: Standard Laravel auth links rendered on `unauth/login-get.html`.
2. **`POST /logout`**: CSRF-protected `#logout-form` (`_token`) present across all `11` captured authenticated portal pages. Unlike SkyPass (`GET /logout`), Travel Network correctly enforces `POST` logout.
3. **`POST /admin/update/settings`** (**WRITE — NEVER CALLED**): `enctype="multipart/form-data"` form with `activeTab="userInfoTab"`, `_token`, `name`, `mobile_no`, `city`, `email`.
4. **`POST /admin/update/password`** (**WRITE — NEVER CALLED**): Form with `activeTab="changePasswordTab"`, `_token`, `current_password`, `password`, `password_confirmation`.
5. **`POST /admin/feedbacks/store`** (**WRITE — NEVER CALLED**): Global feedback modal present on every portal page submitting `_token`, `title` (default hidden `"4"`), and `message`.
6. **`GET /admin/user`**: Called by `options-index` (`mod 7720`) to hydrate `this.user` before loading site settings.

### 3.2 Back-Office User, Role, Permission & Feedback Management (`9` Contracts — Extracted from `bundles/app.js`)
- **`GET /admin/get/users?search=<term>`**: Called by `bookings-create` (`mod 6677`) and `bookings-create-legacy` (`mod 4832`) when an admin with `book_on_behalf_of_other_user` searches for an agent account.
- **`GET /admin/roles/options`** & **`GET /admin/permissions/options`**: Called by `users-create` (`mod 4935`) and `users-edit` (`mod 5622`) to populate Spatie `laravel-permission` role/permission multi-selects.
- **`GET /admin/user/edit/{id}`**, **`POST /admin/user/update_account/{id}`** (`{ id, status }` where `10` = active/approved and `40` = suspended/rejected), and **`POST /admin/user/delete/{id}`** (`{ id }`): Extracted verbatim from `users-index` (`mod 3013`).
- **`GET /admin/feedbacks?page=<n>`** & **`POST /admin/feedbacks/update/{id}`**: Extracted verbatim from `feedbacks-index` (`mod 3859`, nested inside `contact-us`).
- *(Note: `users-create`, `users-edit`, and `users-index` submit their primary create/update/list POST calls to Blade-injected `this.route` props documented in [catalyst-and-admin-static.md](./catalyst-and-admin-static.md) Section 4. Notably, `users-create` and `users-edit` expose admin toggles for `api_access`, `umrah_api_access`, `skip_follow_up`, and `catalyst_customer_id` — proving Travel Network maintains a private partner API tier behind `api_access` / `umrah_api_access` flags!)*
