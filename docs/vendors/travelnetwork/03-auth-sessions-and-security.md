# 03 — Authentication, Sessions, Cloudflare Proxy, RBAC & Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed strictly passively during our **`46`-request serialized read-only capture (`2026-12-24 UTC`)** (`42` requests on `https://travelnetwork.pk` + `4` Phase C sanity requests on `https://travelsnetwork.pk`). Zero write mutations, zero booking/payment submissions, zero IDOR probing, zero credential brute-forcing, and zero live `saer.pk` requests were executed. Every password, session cookie, CSRF token, airline PNR (`[REDACTED_PNR]`), bank account/IBAN (`[REDACTED_ACCT]` / `[REDACTED_IBAN]`), third-party personal email, and agent PII value has been scrubbed/redacted.

---

## 1. Authentication, Session & CSRF Architecture (`travelnetwork.pk` vs `travelsnetwork.pk`)

### 1.1 `travelnetwork.pk` Laravel Session Flow

- **Login Sequence**: `GET /login` (`200`, `7,192 B`) → `POST /login` (`302 Found`, `Location: https://travelnetwork.pk/admin/new/booking`) submitting `_token` (CSRF), `email`, `password`, and optional `remember`.
- **Anti-Automation Posture**: **Zero CAPTCHA** (`reCAPTCHA`/`Turnstile`/`hCaptcha` absent) and **zero 2FA/TOTP** (unlike KPT Travels' mandatory Google Authenticator TOTP), making `travelnetwork.pk` frictionless to integrate via standard Laravel session authentication.
- **Axios CSRF & Expiry Handling (`bundles/app.js`, Module `8290`)**:
  - Reads `<meta name="csrf-token">` into `window.axios.defaults.headers.common["X-CSRF-TOKEN"]` alongside `X-Requested-With: XMLHttpRequest`.
  - Global Axios response interceptor catches HTTP **`419`** (Laravel CSRF/session expiration) and redirects `window.location.href = "/login"`; HTTP `400`/`422` validation errors render via `Vue.$toast`.
- **Logout**: Properly uses CSRF-protected `POST /logout` via hidden `#logout-form` (an improvement over `skypass.pk`'s bare `GET /logout`).
- **Separate Authentication Databases**: Confirmed across both `2026-12-22` and `2026-12-24` audits — `travelnetwork.pk` and `travelsnetwork.pk` maintain completely independent Laravel user tables, session cookies, and lifetimes.

### 1.2 Session Cookie Forensics (Critical `Secure` Flag Contrast)

Captured verbatim from `unauth/login-{get,post}.html.meta.json`, `portal/admin-new-booking.html.meta.json`, and `sanity/tsn-*.meta.json`:

| Domain | Cookie Name | Lifetime (`Max-Age`) | `Path` | `HttpOnly` | **`Secure`** | `SameSite` | Security Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`travelnetwork.pk`** | `travel_network_tours_session` | `7200s` (`2h`) | `/` | Yes | **MISSING** | `Lax` | **HIGH (`SEC-03`)**: Session cookie lacks `Secure` over HTTPS across all `42/42` responses. |
| **`travelnetwork.pk`** | `XSRF-TOKEN` | `7200s` (`2h`) | `/` | No *(by design)* | **MISSING** | `Lax` | **HIGH (`SEC-03`)**: Missing `Secure` flag over HTTPS. |
| **`travelsnetwork.pk`** | `b2_session` | `3600s` (`1h`) | `/` | Yes | **Yes** | `Lax` | Properly secured (`Secure` + `HttpOnly` + `SameSite=Lax`). |
| **`travelsnetwork.pk`** | `XSRF-TOKEN` | `3600s` (`1h`) | `/` | No *(by design)* | **Yes** | `Lax` | Properly secured (`Secure` + `SameSite=Lax`). |

---

## 2. Cloudflare Proxy Telemetry & HTTP Security Headers Matrix

Inspecting response headers across all `42` `travelnetwork.pk` captures and `4` `travelsnetwork.pk` captures establishes the full edge/origin security posture:

| Header / Edge Attribute | `https://travelnetwork.pk` (Cloudflare Proxy) | `https://travelsnetwork.pk` (Hostinger LiteSpeed) |
| :--- | :--- | :--- |
| **`server` / Edge Layer** | **`cloudflare`** (`cf-ray: *-MCT`, `nel` + `report-to: cf-nel`) | **`LiteSpeed`** (`platform: hostinger`, `panel: hpanel`) |
| **Caching & Edge Timing** | `cf-cache-status: DYNAMIC` on HTML/API (`cfEdge;dur=3, cfOrigin;dur=134`); **`HIT`** (`max-age=1800`, weak `ETag`) on `/js/*`, `/assets/*`, `/storage/gallery/*` | `no-cache, private` (`no-store` on login `302`) |
| **Runtime Fingerprints** | None (`X-Powered-By` stripped by Cloudflare) | **`x-powered-by: PHP/8.3.38`** (leaks exact PHP patch version) |
| **Transport & Compression** | HTTP/3 (`alt-svc: h3=":443"; ma=86400`), Brotli (`br`) | HTTP/3 (`alt-svc: h3=":443"; ma=2592000`), Brotli (`br`) |
| **Cloudflare JS Injections** | **Rocket Loader** (`/cdn-cgi/scripts/.../rocket-loader.min.js`) + **Web Analytics Beacon** (`static.cloudflareinsights.com/beacon.min.js`, `"spa":2`) | Web Analytics Beacon on `/Agent/login` only |
| **`Strict-Transport-Security` (HSTS)** | **Missing** | **Missing** |
| **`Content-Security-Policy` (CSP)** | **Missing** | Weak only: `upgrade-insecure-requests` (no `default-src`/`script-src`) |
| **`X-Frame-Options`** | **Missing** | **Missing** |
| **`X-Content-Type-Options`** | **Missing** | **Missing** |
| **`Referrer-Policy`** | **Missing** | **Missing** |
| **`Permissions-Policy`** | **Missing** | **Missing** |
| **Effective Header Score** | **`0 / 6` (`Grade F`)** | **`0.5 / 6` (`Grade F`)** |

- **Cloudflare Proxy Behavior Under Audit Pacing**: Across `42` serialized requests (`minGapSec = 15.66s`, peak `4 req/60s`), Cloudflare returned **`0` Turnstile/JS challenges, `0` `403` blocks, and `0` `429` rate limits** (no `x-ratelimit-*` headers observed on any route).

---

## 3. Spatie RBAC (`Agent` Role), `App\Models\User` Schema & Partner API Flags

### 3.1 Inline `App\Models\User` Serialization on `/admin/booking/create/*`

Every `/admin/booking/create/{groupId}[/{pkgId}]` HTML page serializes the authenticated `App\Models\User` Eloquent model — **including its full Spatie role/permission pivot tables and internal API flags** — directly into the `:user` attribute of `<bookings-create>` (redacted verbatim schema):

```json
{
  "id": 6054,
  "name": "Al Ramlah Travels",
  "email": "[REDACTED_AGENT_EMAIL]",
  "callback_url": null,
  "email_verified_at": "2026-12-24T10:02:06.000000Z",
  "image": null,
  "mobile_no": "[REDACTED_MOBILE]",
  "city": "Lahore",
  "status": 10,
  "catalyst_customer_id": null,
  "skip_follow_up": false,
  "api_access": false,
  "umrah_api_access": false,
  "permissions": [],
  "roles": [{ "id": 3, "name": "Agent", "guard_name": "web", "pivot": { "model_type": "App\\Models\\User" } }]
}
```

### 3.2 Complete `Agent` Role Permissions (`6` Permissions) & Admin Capability Surface (`24` Flags)

| Permission ID | Permission Name (`guard_name: web`) | Created Timestamp (UTC) | Functional Scope Granted to `Agent` (`role_id: 3`) |
| :-: | :--- | :---: | :--- |
| **`6`** | `manage_bookings` | `2022-06-23T08:35:41Z` | View own ticket & Umrah bookings (`/admin/bookings`, `/admin/umrah_bookings`). |
| **`7`** | `create_bookings` | `2022-06-23T08:35:41Z` | Browse groups & create ticket/Umrah bookings (`/admin/new/booking`, `/admin/booking/*`). |
| **`8`** | `view_bank_detail` | `2023-05-15T00:17:31Z` | View corporate bank details (`/admin/bank_details`). |
| **`38`** | `view_payment_request` | `2025-03-07T20:49:40Z` | List & inspect own IBFT payment requests (`/admin/payment/requests`). |
| **`39`** | `create_payment_request` | `2025-03-07T20:49:40Z` | Submit new IBFT payment slips (`/admin/payment/request/create`). |
| **`46`** | `view_catalyst_accounts_ledger_report` | `2025-03-22T16:38:12Z` | Query Catalyst ERP account ledger statements (`/admin/catalyst/ledger/report/from`). |

- **Inferred Admin/Staff Permission Surface (`24` `:can.*` Flags Extracted from `bundles/app.js`)**: `is_super_admin`, `allow_agent_to_update_pax_after_sold`, `book_on_behalf_of_other_user`, `cancel_bookings`, `confirm_bookings`, `partial_hold_bookings`, `refund_bookings`, `discount_in_bookings`, `create_bank_detail`, `edit_bank_detail`, `create_groups`, `edit_groups`, `edit_booking_payment`, `delete_booking_payment`, `manage_airlines`, `view_airlines`, `manage_feedbacks`, `manage_gallery`, `manage_packages`, `manage_settings`, `manage_users`, `view_users`, `manage_user_requests`, `view_user_requests` (plus `view_followup_form: false` passed in `:can`).

### 3.3 Partner API Flags (`api_access`, `umrah_api_access`, `callback_url`)

- Admin components `users-create` (`mod 4935`) and `users-edit` (`mod 5622`) expose toggle switches for `api_access` (Group Tickets B2B feed), `umrah_api_access` (Umrah Packages B2B feed), and `skip_follow_up`, while `App\Models\User` carries `callback_url` for webhook callbacks.
- No Sanctum/Bearer token UI appears in `app.js` (`0` hits for `Bearer`, `sanctum`, `api_token`), implying partner API credentials are provisioned out-of-band by Travel Network's backend team — consistent with SAER's direct ingestion of `group.id` & `group_price_detail_id` and the defunct Fern API docs portal (`travel-network.docs.buildwithfern.com`).

---

## 4. Numbered Security Findings Registry (`SEC-01` – `SEC-12`)

| ID | Severity | Affected Surface / Route(s) | Forensic Evidence (All PNRs / Secrets / PII Redacted) |
| :--- | :---: | :--- | :--- |
| **`SEC-01`** | **Critical** | `GET /admin/booking/groups?type={0,UMRAH,KSA,UAE,UMRAH_PACKAGE}&sectors=true` & `GET /admin/booking/create/{groupId}[/{pkgId}]` | **100% Live Airline `pnr` Exposure to All Agents**: Every single live ticket (**`233 / 233`**) and Umrah departure group (**`69 / 69`**) serializes Travel Network's live wholesale airline **`pnr`** (`[REDACTED_PNR]`) in plaintext JSON to any unprivileged `Agent` account prior to booking. An adversarial agent holding a carrier PNR + surname/allotment details could query airline manage-booking portals or correlate competitor inventory. |
| **`SEC-02`** | **High** | `GET /admin/booking/groups?type={0,UMRAH_PACKAGE}&sectors=true` & `GET /admin/booking/create/{groupId}` | **Wholesale `purchase_price` & Per-Allotment Catalyst Supplier ID Disclosure**: **`74 / 233` (`31.8%`)** live Group Tickets and **`13 / 69`** Umrah groups expose Travel Network's exact internal wholesale buy cost (`purchase_price`, revealing gross margins from `-11,875` to `+27,000 PKR` and `10` distress loss-leader flights), while **`250 / 250` (`100%`)** unique groups expose internal 18-digit Catalyst ERP supplier ledger IDs (`catalyst_supplier_id`). |
| **`SEC-03`** | **High** | `travelnetwork.pk` — all `42 / 42` captured responses | **Missing `Secure` Flag on `travel_network_tours_session` & `XSRF-TOKEN` Over HTTPS**: Both Laravel cookies omit the `Secure` attribute despite HTTPS delivery (whereas sister `travelsnetwork.pk` properly sets `Secure` on both `b2_session` and `XSRF-TOKEN`), exposing session tokens to plaintext HTTP downgrade interception. |
| **`SEC-04`** | **High** | `travelnetwork.pk` (`0 / 6`, **Grade F**) & `travelsnetwork.pk` (`0.5 / 6`, **Grade F**) | **Zero Defensive HTTP Security Headers**: `travelnetwork.pk` omits **all `6` standard headers** (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), leaving the portal exposed to clickjacking, MIME sniffing, XSS without CSP, and SSL-stripping (compounding `SEC-03`). |
| **`SEC-05`** | **High** | `bundles/app.js` (`3.15 MB`) — `bookings-show` (`mod 1260`) & `groups-tier` (`mod 2585`) | **Hardcoded Client-Side `allowedEmail` RBAC Bypass & Unsplit Admin Bundle**: Both `bookings-show` and `groups-tier` evaluate `["<REDACTED_PARTNER_GMAIL>", "admin@travelnetwork.pk"].includes(this.auth_user_email)` in client JavaScript to unlock post-sale discount edits and group edit actions outside Spatie RBAC; meanwhile the full `3.15 MB` bundle ships all `35` admin/super-admin Vue components and internal admin endpoints to every unprivileged `Agent`. |
| **`SEC-06`** | **Medium** | `GET/POST /login`, `/register`, `/password/reset` | **Zero CAPTCHA, Zero 2FA/TOTP & Unobserved Login Throttling Headers**: Standard email+password authentication lacks bot protection and multi-factor authentication on a financial B2B ticketing portal holding agent balances and live airline allotments. |
| **`SEC-07`** | **Medium** | `/admin/booking/create/{groupId}[/{pkgId}]?room_type=...&active_price=...` | **Full Eloquent `App\Models\User` Serialization & Client-Side `active_price` Query Param**: Raw Blade props dump full user/role/permission pivot metadata (`api_access`, `umrah_api_access`, `callback_url`, `catalyst_customer_id`, `email_verified_at`) into DOM HTML attributes, while booking checkout relies on URL-passed `active_price` & `room_type` (server-side revalidation exists for slab changes, though parameter tampering was strictly never tested). |
| **`SEC-08`** | **Medium** | `POST /check/available_seats` & `GET /admin/catalyst/ledger/report?customer_id=` | **Non-`/admin/` Prefix Endpoint & Hidden `customer_id` Parameter Surface (Unexploited)**: Seat availability checks post to root `/check/available_seats` outside the `/admin/` route group, and `/admin/catalyst/ledger/report/from` renders `<input type="hidden" name="customer_id" value="">` inside a `GET` form (potential IDOR surface if server fails to bind `customer_id` to `auth()->user()->catalyst_customer_id`; **strictly never probed**). |
| **`SEC-09`** | **Medium** | `GET /admin/bank_details?page=1` & `GET /admin/get/banks` | **Inactive Dummy `"XYZ"` Bank Accounts Returned to Live Agents**: Two inactive (`status: 20`, `bank_id: 0`) placeholder rows (`title/account_no/iban = "XYZ"`) are returned verbatim in both bank listing and IBFT payment-request bank dropdowns, alongside `CASH IN HAND` exposing internal Catalyst GL code `1-1-10-1-001`. |
| **`SEC-10`** | **Medium** | `https://travel-network.docs.buildwithfern.com` *(linked from `travelnetwork.pk` ecosystem)* | **Dangling Third-Party Docs Subdomain Takeover Risk**: Fern documentation host resolves to a `404` *"This domain can be yours"* claim page, permitting third-party registration and partner API credential phishing. |
| **`SEC-11`** | **Low** | `/admin/settings` (`imageChange`) & `payment-request-create` (`mod 3516`) | **Commented-Out Client Size Guard & Dual File + Base64 Uploads**: `/admin/settings` comments out its `> 2048` KB upload size check and Base64-encodes arbitrary images into a hidden `<input name="image">`; `payment-request-create` validates `size < 2048` client-side only (`"less then 2 MP"`) and transmits both raw `File` and full Base64 data URL simultaneously. |
| **`SEC-12`** | **Low** | All HTML pages (`travelnetwork.pk`) | **Missing Subresource Integrity (SRI) on External CDNs**: Loads `https://iconsax.gitlab.io/i/icons.css`, `https://use.fontawesome.com/releases/v5.15.4/css/all.css`, and `https://cdn.jsdelivr.net/npm/sweetalert2@11` (on `/login`) without `integrity` hashes, alongside Cloudflare Rocket Loader rewriting inline script MIME types. |

---

## 5. Verbatim Pacing & Read-Only Compliance Proof (`meta/pacing-audit.json`)

Every one of the **`46` live HTTP requests** executed during the `2026-12-24 UTC` forensic session (`10:31:28.410Z` → `10:50:26.331Z`) passed all `7` anti-burst and read-only safety invariants (`100%` clean):

| Metric | `travelnetwork.pk` (Phases A, B, D) | `travelsnetwork.pk` (Phase C Sanity) | Combined Session Total |
| :--- | :---: | :---: | :---: |
| **Total Live Requests** | **`42`** (`41` GET, `1` login POST) | **`4`** (`3` GET, `1` login POST) | **`46`** (`44` GET, `2` POST) |
| **HTTP Status Breakdown** | `41 × 200`, `1 × 302` | `3 × 200`, `1 × 302` | **`44 × 200`, `2 × 302`** |
| **Error / Block / Retry Counts** | **`0`** (`403`/`429`/`5xx`/retries) | **`0`** (`403`/`429`/`5xx`/retries) | **`0` errors, `0` retries** |
| **Capture Window (UTC)** | `10:31:28Z` → `10:49:01Z` (`17.56 min`) | `10:49:29Z` → `10:50:26Z` (`0.94 min`) | **`18.97 min`** |
| **Average Rate / Peak 60s Window** | **`2.39 req/min`** / **`4 req/60s`** | `4.26 req/min` / `4 req/60s` | **`2.42 req/min`** / **`4 req/60s`** (`<= 5` cap) |
| **Inter-Request Gaps (Min / Median / Max)** | **`15.66s`** / **`19.42s`** / `139.80s` | **`16.21s`** / `21.27s` / `27.63s` | **`15.66s`** / **`19.42s`** / `139.80s` |
| **Total Bytes Captured** | `9,946,792 B` (`9.95 MB`) | `115,576 B` (`115.6 KB`) | **`10,062,368 B` (`10.06 MB`)** |
| **Safety Invariants (`complianceChecks`)** | `concurrencyStrict1 = true` · `zeroLiveSaerRequests = true` · `zeroHttp403Or429Or5xx = true` · `zeroRetriesOnError = true` · `allGapsAtLeast15Sec = true` · `peakNeverExceeded5Per60s = true` · `onlyPostsWereAuthLogins = [login, Agent/login]` | All `7/7` `true` | **`7 / 7` PASSED (`0` write mutations, `0` PII leaks)** |
