# 03 — Authentication, Sessions, Cloudflare Proxy, RBAC & Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed strictly passively during our **`29`-request serialized read-only capture (`2026-12-28 UTC`)** against `https://www.alhaidertravel.pk` and apex `https://alhaidertravel.pk`. Zero write mutations, zero booking/hold/payment submissions, zero IDOR probing against other agency IDs, zero credential brute-forcing, and zero active exploitation were performed. Every password, session cookie, CSRF/Bearer token, live 6-char airline PNR (`<REDACTED_PNR>`), bank account number (`<REDACTED_ACCOUNT>`), third-party passport/name/email/phone, and personal agent email/mobile has been scrubbed/redacted; OWASP API3/BOLA figures are strictly aggregate statistics.

---

## 1. Dual Authentication Surfaces: Web Laravel Session vs Official REST Bearer API

### 1.1 Web Portal Laravel Session Flow (`https://www.alhaidertravel.pk`)

- **Login Sequence**: `GET /login` (`200`, `6,874 B`) → `POST /login` (`302 Found`, `Location: https://www.alhaidertravel.pk/admin`) submitting `_token` (CSRF), `email`, `password`, and optional `remember`.
- **Anti-Automation Posture**: **Zero CAPTCHA** (`reCAPTCHA` / Cloudflare Turnstile / `hCaptcha` absent) and **zero 2FA/TOTP** on both `/login` and `/register`.
- **Axios CSRF & Session-Expiry Interceptor (`09-app.js`, Module `8290`)**:
  - Automatically configures `window.axios.defaults.headers.common["X-Requested-With"] = "XMLHttpRequest"` and reads `<meta name="csrf-token">` into `X-CSRF-TOKEN`.
  - Response interceptor catches HTTP **`401`** and **`419`** (Laravel session/CSRF expiry) and hard-redirects `window.location.href = "/login"`; HTTP `400`, `403`, and `422` surface server error messages via `Vue.$toast`.
- **Unauthenticated Web AJAX Probe (`29-wave4-security-checks.json`)**: Requesting `GET /admin/booking/groups?type=0&...&sectors=true` with `X-Requested-With: XMLHttpRequest` and zero session cookies cleanly returns HTTP **`401`** (`50 B`): `{"message":"Unauthenticated. Please login again."}`.
- **Logout**: CSRF-protected `POST /logout` via hidden `#logout-form` (triggered after a native `confirm()` prompt in the sidebar; direct submit without confirm in the mobile topbar dropdown).

### 1.2 Web Session & Remember-Me Cookie Forensics (`01-login-initial-meta.json` & `02-login-post-meta.json`)

| Cookie Name | Lifetime (`Max-Age`) | `Path` | `HttpOnly` | **`Secure`** | `SameSite` | Security Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`al_haider_international_travels_tours_session`** | `7,200s` (`2 hours`) | `/` | Yes | **MISSING** | `Lax` | **HIGH (`SEC-03`)**: Authenticated Laravel session cookie lacks `Secure` over HTTPS on every response. |
| **`XSRF-TOKEN`** | `7,200s` (`2 hours`) | `/` | No *(by design)* | **MISSING** | `Lax` | **HIGH (`SEC-03`)**: Missing `Secure` flag over HTTPS. |
| **`remember_web_59ba36addc2b2f9401580f014c7f58ea4e30989d`** | **`157,680,000s` (`5 years`)** | `/` | Yes | **MISSING** | `Lax` | **HIGH (`SEC-03`)**: Persistent 5-year auto-login cookie (`expires: Sat, 27-Dec-2031`) lacks `Secure`, multiplying MITM/HTTP-downgrade exposure. |

*(Client-side JS on `/admin` also sets two non-auth UI cookies: `popupClosed=true` and `lastHiddenTime=<epochMs>`, both 1-day `path=/` without `Secure`.)*

### 1.3 Official Partner REST API Authentication (`https://alhaidertravel.pk/api/*`)

Documented publicly via the homepage footer link **`https://documenter.getpostman.com/view/7529188/2sAYdioVWw`** (`27-postman-api-docs.json`, published `2025-03-03T18:43:42Z`, `12` endpoints):

- **Token Issuance**: `POST https://alhaidertravel.pk/api/login` (`multipart/form-data`: `email`, `password`; header `Accept: application/json`) → returns `{ "token": "<REDACTED_BEARER_TOKEN>", "expires_at": <unix_epoch> }` (Laravel Passport/Sanctum JWT/PAT Bearer token).
- **Account Gate (`users.api_access`)**: Restricted to accounts explicitly toggled `api_access: true` by an Al-Haider admin (`users-edit`, `mod 8008`). Our account `#3668` currently has **`api_access: false`**.
- **Strict Token Quota Policy**:
  - **Validity**: **1 year** unless revoked (`POST /api/logout` or admin revocation).
  - **Hard Cap**: **Maximum `10` active Bearer tokens** per API account (`users-index` displays `tokens_count`; `users-edit` classifies each token as `Active`, `Expired`, or `Revoked`). Calling `/api/login` repeatedly exhausts the cap and triggers lockout/admin reset fees; upgrading `10 → 50` active tokens costs **`PKR 20,000` one-time**.
- **Unauthenticated API Probe (`29-wave4-security-checks.json`)**: `GET https://alhaidertravel.pk/api/available/groups` without a Bearer header returns HTTP **`401`** (`50 B`): `{"message":"Unauthenticated. Please login again."}` — **with `Access-Control-Allow-Origin: *`**.
- **Rate Limit Telemetry**: No `x-ratelimit-*` headers appeared on web `/admin/*` or unauthenticated `401` responses; however, the saved Postman example response for `GET /api/available/seats/1073` (`2025-03-20T21:48:51Z`) reveals standard Laravel **`throttle:api` = `60 req/min`** (`x-ratelimit-limit: 60`, `x-ratelimit-remaining: 59`).

---

## 2. Cloudflare Edge, Origin Fingerprint & HTTP Security Headers Matrix

Inspecting live response headers across all `29` `2026-12-28` requests alongside the saved `2025-03-20` Postman example response exposes the full edge and origin posture:

| Edge / Security Header | Live Web Portal (`www.alhaidertravel.pk`) | Live API `401` (`alhaidertravel.pk/api/*`) | Saved Postman `200` (`/api/available/seats/1073`) |
| :--- | :--- | :--- | :--- |
| **`server` / Edge Proxy** | **`cloudflare`** (`cf-ray: *-SIN` / `*-MCT`, `cf-nel`) | **`cloudflare`** (`cf-ray: *-MCT`) | **`cloudflare`** (`cf-ray: *-NRT`) |
| **Origin Server / Runtime** | Stripped by Cloudflare on live web responses | Stripped on `401` | **`x-turbo-charged-by: LiteSpeed`** + **`x-powered-by: PHP/8.2.27`** |
| **Caching & Transport** | `cf-cache-status: DYNAMIC` (`HIT` on `/js/app.js`, `MISS` on `/robots.txt`) · HTTP/3 (`alt-svc: h3=":443"; ma=86400`), `br`/`gzip` | `DYNAMIC`, HTTP/3 | `DYNAMIC`, HTTP/3, `no-cache, private` |
| **Cloudflare JS Injections** | **Cloudflare Web Analytics Beacon** (`static.cloudflareinsights.com/beacon.min.js`, `"spa":2`) + **Email Obfuscation** (`/cdn-cgi/l/email-protection`) | None | None |
| **`X-Content-Type-Options`** | **`nosniff`** *(Present)* | **Missing** | **Missing** |
| **`X-Frame-Options`** | **`SAMEORIGIN`** *(Present)* | **Missing** | **Missing** |
| **`Strict-Transport-Security` (HSTS)** | **Missing** | **Missing** | **Missing** |
| **`Content-Security-Policy` (CSP)** | **Missing** | **Missing** | **Missing** |
| **`Referrer-Policy`** | **Missing** | **Missing** | **Missing** |
| **`Permissions-Policy`** | **Missing** | **Missing** | **Missing** |
| **`Access-Control-Allow-Origin`** | Not set | **`*` (Wildcard!)** | **`*` (Wildcard!)** |
| **Rate-Limit Headers** | None observed | None on `401` | **`x-ratelimit-limit: 60`**, `x-ratelimit-remaining: 59` |
| **Effective Header Score** | **`2 / 6` (`Grade D`)** | **`0 / 6` (`Grade F`)** | **`0 / 6` (`Grade F`)** |

---

## 3. Spatie RBAC (`Agent` Role `id=4`), `App\Models\User` Schema & Admin Capability Surface

### 3.1 Inline `App\Models\User` Serialization on `/admin/booking/create/{group_id}` (`20-booking-create-3840.html`)

Every `/admin/booking/create/{id}` view serializes the full Eloquent `App\Models\User` model (with Spatie role/permission pivots and internal flags) into `<bookings-create :auth="...">` (personal credentials/PII redacted):

```json
{
  "id": 3668,
  "name": "Al Ramlah Travels",
  "email": "<REDACTED_AGENT_EMAIL>",
  "email_verified_at": "2026-12-28T06:48:02.000000Z",
  "image": null,
  "mobile_no": "<REDACTED_MOBILE>",
  "city": "Lahore",
  "guard_name": "web",
  "status": 10,
  "created_at": "2026-12-28T06:46:36.000000Z",
  "updated_at": "2026-12-28T06:48:02.000000Z",
  "deleted_at": null,
  "main_account_id": null,
  "account_title": null,
  "account_number": null,
  "api_access": false,
  "skip_follow_up": false,
  "permissions": [],
  "roles": [{
    "id": 4,
    "name": "Agent",
    "guard_name": "web",
    "pivot": { "model_id": 3668, "role_id": 4, "model_type": "App\\Models\\User" },
    "permissions": [
      { "id": 6,  "name": "create_bookings",  "guard_name": "web" },
      { "id": 9,  "name": "manage_bookings",  "guard_name": "web" },
      { "id": 11, "name": "view_bank_detail", "guard_name": "web" }
    ]
  }]
}
```

### 3.2 Granted `Agent` (`role_id: 4`) Permissions vs Extracted Admin/Staff Flags

| Scope | Verified Permission / Authority Flags | Functional Capability |
| :--- | :--- | :--- |
| **Granted to `Agent` (`id=4`)** (`3` Spatie permissions, created `2023-12-25T08:23:00Z`) | `create_bookings` (`6`), `manage_bookings` (`9`), `view_bank_detail` (`11`) | Browse active groups, create/view/edit-on-hold/cancel own bookings, view own ledger (`/admin/agents/ledger/report/from`), and view the `8` corporate bank accounts. *(Notice: `view_payment_request` and `create_payment_request` are NOT granted to role `4`, unlike `travelnetwork.pk`'s `6`-permission `Agent` role.)* |
| **Admin / Staff Flags Extracted from `09-app.js`** (`10` flags across `bookings-show`, `booking-payments-index`, `payment-index`, `groups-index`) | `authorities.is_super_admin`, `authorities.can_confirm`, `authorities.can_cancel`, `authorities.can_refund`, `authorities.can_partial_sold_bookings`, `authorities.can_discount_in_bookings`, `can_update_admin_info`, `can.edit_booking_payment`, `can.delete_booking_payment`, `manage_groups`, `delete_payment`, `edit_payment` | Controls admin confirmation/refund/cancellation transitions, **manual PKR `2,000–2,500` partner & `84,000` infant discount overrides**, group CRUD, and payment-slip editing/deletion. *(Unlike `travelnetwork.pk`, `09-app.js` contains **zero** hardcoded client-side `allowedEmail` bypass checks!)* |

---

## 4. Numbered Security Findings Registry (`SEC-01` – `SEC-10`)

| ID | Severity | Affected Endpoint / Surface | Forensic Evidence (Zero PII / Zero PNRs / Zero Secrets Printed) |
| :--- | :---: | :--- | :--- |
| **`SEC-01`** | **CRITICAL** | `GET /admin/booking/groups?type=0&airline_id=0&dept_date=&sector_name=&sectors=true` *(Web AJAX)* | **OWASP API3:2023 Excessive Data Exposure / BOLA (Massive Third-Party Passenger PII Leak)**: Eloquent eagerly loads and serializes **ALL agencies' `bookings[]`, `booking_details[]`, and `passengers[]`** onto every active group object! Out of a **`697,861 B`** raw HTTP response, **`673,487 B` (`96.5%`)** is unauthorized third-party booking data spanning **`14 / 22` active groups**: **`166` third-party bookings** (`74` direct + `92` api; `7` Hold, `59` Confirmed, `100` Canceled) containing **`196` passenger records** (**`176` live passport numbers**, **`171` dates of birth**, **`171` passport expiry dates**, **`17` issue dates**, **`137` nationalities**, full passenger names, competing travel agencies' emails/mobile numbers, booking fares, partner discounts, and `25` `agent_notes`). **Mandatory Integration Guard**: Any web-session fallback MUST strip `group.bookings` immediately in memory and NEVER log, cache, or persist it; prefer the official `/api/available/groups` endpoint once `api_access: true` is enabled. |
| **`SEC-02`** | **HIGH** | `GET /admin/booking/groups`, `GET /admin/booking/create/{id}`, `GET /api/available/groups` | **100% Live Airline `pnr` Exposure Pre-Booking**: All **`22 / 22`** active groups serialize Al-Haider's live 6-character wholesale airline **`pnr`** (`<REDACTED_PNR>`) in plaintext to every unprivileged `Agent` both in the AJAX catalog JSON and inside `<bookings-create :group="...">` HTML attributes (and documented in official `/api/available/groups` & `/api/group/detail/{id}` schemas). Combined with `SEC-01` passenger surnames, an adversary holds complete airline Manage-Booking credentials (`PNR + Surname`). |
| **`SEC-03`** | **HIGH** | `www.alhaidertravel.pk` — all authenticated responses (`01`, `02`, `03`–`28`) | **Missing `Secure` Flag on All `3` Auth & 5-Year Remember-Me Cookies**: `al_haider_international_travels_tours_session` (`2h`), `XSRF-TOKEN` (`2h`), and `remember_web_59ba36addc2b2f9401580f014c7f58ea4e30989d` (**`5 years` = `157,680,000s`**) all omit the `Secure` attribute despite HTTPS delivery, enabling plaintext capture over HTTP downgrade attacks. |
| **`SEC-04`** | **MEDIUM** | `www.alhaidertravel.pk` (`2/6`) & `alhaidertravel.pk/api/*` (`0/6`, CORS `*`) | **Missing HSTS & CSP + Wildcard API CORS + Origin Leak**: Web responses omit `Strict-Transport-Security`, `Content-Security-Policy`, `Referrer-Policy`, and `Permissions-Policy` (only `X-Content-Type-Options: nosniff` and `X-Frame-Options: SAMEORIGIN` are set). API responses return **`Access-Control-Allow-Origin: *`** with `0 / 6` defensive headers, and official Postman docs leak the origin stack (`LiteSpeed` + `PHP/8.2.27`). |
| **`SEC-05`** | **MEDIUM** | `/js/app.js?id=8cf2ae5fc8731ddac9a10d8d956e926c` (`2.01 MB`) | **Bundled `sweetalert2@9.17.2` Supply-Chain Protestware Payload**: Static bundle forensics uncovered the infamous SweetAlert2 protestware snippet verbatim at byte offset `1,853,684` (`if (/^ru\b/.test(navigator.language) && location.host.match(/\.(ru|su|xn--p1ai)$/))` → tracks `localStorage.getItem("swal-initiation")`, disables `document.body.style.pointerEvents = "none"` after 3 days, and injects an auto-looping `<audio src="https://flag-gimn.ru/wp-content/uploads/2021/09/Ukraina.mp3">`), proving unpatched third-party dependency drift since 2022–2023. |
| **`SEC-06`** | **MEDIUM** | `GET/POST /login` & `GET/POST /register` | **Zero CAPTCHA, Zero 2FA/TOTP & Unobserved Login Rate-Limit Headers**: Financial B2B ticketing login lacks multi-factor authentication, bot mitigation, and visible `X-RateLimit-*` enforcement headers. |
| **`SEC-07`** | **MEDIUM** | `/admin/booking/create/{id}` & `/js/app.js` (`2.01 MB`) | **Full Eloquent Model DOM Exposure & Unsplit Admin Bundle**: Blade injects the complete `App\Models\User` + role/permission pivot JSON (`api_access`, `skip_follow_up`, `account_number`) into DOM props, while `09-app.js` ships all `24` admin/ops Vue components and `34` internal admin API routes to every standard `Agent`. |
| **`SEC-08`** | **MEDIUM** | `GET /admin/party/ledger/report?agent_id=3668` & `POST /check/available_seats` | **Unexploited `agent_id` GET Query Parameter Surface**: `/admin/agents/ledger/report/from` posts a hidden `<input type="hidden" name="agent_id" value="3668">` via `GET` to `/admin/party/ledger/report` (potential horizontal IDOR if server trusts query `agent_id` over `auth()->id()` — **strictly never probed**). Additionally, `POST /check/available_seats` sits outside the `/admin/` route prefix. |
| **`SEC-09`** | **LOW** | `/admin/*`, `/admin/booking/create/{id}`, `/admin/party/ledger/report`, public B2C pages | **Missing Subresource Integrity (SRI) & Vulnerable `xlsx@0.15.1` CDN Script**: External CDN scripts (`cdnjs.cloudflare.com/ajax/libs/bootstrap-select/1.14.0-beta3`, `unpkg.com/bootstrap-table@1.22.1`, `cdnjs.cloudflare.com/ajax/libs/waypoints/2.0.3`, and unused **`unpkg.com/xlsx@0.15.1/dist/xlsx.full.min.js`** on the A4 ledger print view — SheetJS `0.15.1` carries known high-severity Prototype Pollution & ReDoS CVEs) all lack `integrity` hashes. |
| **`SEC-10`** | **LOW** | `/robots.txt` & `POST /contact` | **Unrestricted `/robots.txt` & Missing `@csrf` on Public Contact Form**: `/robots.txt` sets `User-agent: *` with an empty `Disallow:` (exposing `/admin` and `/login` to bots), while the public `/contact` `<form method="POST" action=".../contact">` omits Laravel's `_token` CSRF field. |

---

## 5. Verbatim Read-Only Pacing & Compliance Proof (`request-log.jsonl` & `summary.json`)

| Metric | Verified Session Value (`2026-12-28 UTC`) |
| :--- | :--- |
| **Total Live Requests to Target** | **`29`** (`1` preflight `GET /login` at `07:43:53Z` + `28` sequential logged requests `07:45:06Z` → `07:58:07Z`) |
| **HTTP Status Breakdown** | **`26 × 200`** (`25` logged + `1` preflight), **`1 × 302`** (`POST /login`), **`2 × 401`** (unauth AJAX & API checks) |
| **Error / Block / Challenge Counts** | **`0` `429` · `0` `403` · `0` `5xx` · `0` Cloudflare challenges · `0` CAPTCHAs · `0` 2FA/OTP · `0` retries** |
| **Capture Window & Rate** | `13.02 min` logged (`14.23 min` total) · **`2.15 req/min`** average · `5 req/60s` peak |
| **Inter-Request Gaps (Min / Median / Max)** | **`11.25s`** / **`15.35s`** / **`156.67s`** (across `27` logged gaps; `26 / 27` gaps `>= 14.15s`) |
| **Write Mutations Executed** | **`0`** (`POST /login`, read-only `POST /admin/bookings?page=1`, read-only `POST /check/available_seats` only) |
| **PII & Secret Sanitization** | `groupsJsonThirdPartyPiiRedacted: true` · `bankAccountsRedacted: true` · `credentialsExcluded: true` · `sessionCookiesExcluded: true` |
