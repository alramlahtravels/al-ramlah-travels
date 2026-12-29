# 04.1 — Authentication, Session, Account & Public Pages API Catalog

> **Scope**: Single-step password-only PHP session login (`/agent-login.php`), root auth gate (`/`), authenticated home (`/index.php` — also the `.htaccess` soft-404 rewrite target), agent onboarding (`/agent-registration-new.php`), AdminLTE back-office account routes (`/newusers/{index,my-profile,change-password,update_query}.php`), corporate pages (`/about-us.php`, `/contact-us.php`), crawler routes (`/robots.txt`, `/sitemap.xml`), and session teardown (`/logout.php`).
> **Reconciled Count**: **17 unique contracts** (**12 live-verified** across **`13`** live HTTP calls + **5 static-only**) from our live read-only forensic capture (2026-12-28). Zero profile updates, password changes, or registration writes were executed.
> **Key Security Posture (`AST-SEC-03`, `AST-SEC-05`)**: Unlike [Al-Saboor](../../alsaboor/04-api-catalog/auth-and-agent.md) (which requires `ag_code` + sets `HttpOnly; Secure`) and [KPT Travels](../../kpttravels/04-api-catalog/auth-and-agent.md) (mandatory Google Auth TOTP), `amaarshoaibtoursportal.com` authenticates with **email + password ONLY** (no `ag_code` field on login; assigned Agent Code `1010`), emits **ZERO cookie security flags** (`HttpOnly=false, Secure=false, SameSite=none`), confirms **Session Fixation** (`PHPSESSID` SHA-12 prefix `5aab692f2c5b` unchanged pre→post login), enforces **ZERO 2FA/OTP**, **ZERO login/registration CAPTCHA**, **ZERO CSRF tokens**, and **Grade F (`0/6`)** HTTP security headers.

---

## 1. Live-Verified Contracts (12 Contracts / 13 Live Requests)

### 1.1 `GET /` (#1)
- **Observed (Req #1)**: `HTTP 302 Found` → `Location: agent-login.php`, `1 B`, `996 ms`, `Server: Apache`, `host-header: c2hhcmVkLmJsdWVob3N0LmNvbQ==` (`shared.bluehost.com`).
- **Session Bootstrap**: Mints `Set-Cookie: PHPSESSID=<REDACTED>; path=/` (SHA-12 fingerprint `5aab692f2c5b`; missing `HttpOnly`, `Secure`, and `SameSite`).

### 1.2 `GET /agent-login.php` (#2)
- **Observed (Req #2)**: `HTTP 200`, `46,916 B`, `869 ms`, `<title>Agent Login | Amaar Shoaib Travels</title>`.
- **Embedded Forms (`2`)**:
  1. **Agent Login Form**: `POST /agent-login.php` — `csemail` (`email`), `cspass` (`password`), `login_btn` (`submit`). **No `ag_code` field**, **zero CSRF token**, **zero CAPTCHA**.
  2. **Forgot Password Form**: `POST /agent-login.php` — `csemail` (`email`), `sendpassword` (`submit`).

### 1.3 `POST /agent-login.php` (#3)
- **Observed (Req #3)**: `HTTP 302 Found` → `Location: index.php`, `0 B`, `806 ms`.
- **Request Payload** (`application/x-www-form-urlencoded`):
  ```text
  csemail=ismail%40alramlahtravels.com&cspass=<REDACTED>&login_btn=Login
  ```
- **Session Fixation Proof (`AST-SEC-03`)**: Response returns **`0` `Set-Cookie` headers**, keeping pre-auth `PHPSESSID` (`5aab692f2c5b`) active post-login across root, `/flights/`, and `/newusers/`.

### 1.4 `GET /index.php` (#4)
- **Observed (Req #4)**: `HTTP 200`, `46,395 B`, `856 ms`, `<title>Amaar Shoaib Travels</title>`.
- **Content**: Authenticated landing page rendering `6` static promotional posters (including marketing banner #3 `"All Airlines Discount — Upto 5% OFF"` — static image only, zero structured commission rules) and navbar links to `/airline-groups.php?type={ksa,uae,mus,umrah}`, `/umrah_calculator.php`, `/newusers/{all-bookings,index,change-password}.php`, `/about-us.php`, `/contact-us.php`, and `/logout.php`.
- **Soft-404 Rewrite Target**: `.htaccess` silently rewrites missing PHP/SEO paths to `/index.php` (`HTTP 200`, identical `46,395 B` body), verified on `7` absent routes (`/umrah-packages.php`, `/package2/index.php`, `/package/index.php`, `/robots.txt`, `/sitemap.xml`, `/flights/users/index.php`, `/newusers/credit-history.php`).

### 1.5 `GET /agent-registration-new.php` (#5)
- **Observed (2 live calls)**:
  1. **Authenticated (Req #59)**: `HTTP 302` → `Location: index.php`, `0 B`, `835 ms`.
  2. **Unauthenticated (Req #66)**: `HTTP 200`, `57,414 B`, `935 ms`, `<title>Amaar Shoaib Travels | Agent Registration</title>`.
- **Registration Form (`#booking` → `POST /agent-registration-new.php`)**: `8` inputs (`agency_name`, `email`, `contact_name`, `country_code` [`239` country dialing codes, `6` with `+0`], `csphno`, `city` [free text, unlike Al-Saboor's 113-city dropdown], `full_addrss`, `registration_btn`). **ZERO Google reCAPTCHA** (unlike Al-Saboor, which enforces reCAPTCHA on signup!).

### 1.6 `GET /newusers/index.php` (#6) — **Localized PHP Fatal HTTP `500` Mid-Render**
- **Observed (Req #5)**: **`HTTP 500 Internal Server Error`**, `12,738 B`, `776 ms`, `Connection: close`, `<title>User Dashboard | Amaar Shoaib Travels</title>`.
- **Root Cause**: Renders the AdminLTE sidebar and first `3` KPI dashboard cards cleanly (stopping right after card #3 `Umrah Calculator -> all-umrah_booking.php`), then terminates mid-HTML on card #4 — consistent with an uncaught PHP 8 `Error` / `mysqli_sql_exception` on a legacy Journey Online query. **Never retried**; all other `/newusers/*.php` pages return `HTTP 200`.

### 1.7 `GET /newusers/my-profile.php` (#7) & `GET /newusers/change-password.php` (#8)
- **`/newusers/my-profile.php` (Req #30)**: `HTTP 200`, `18,813 B`, `871 ms`, `<title>My Profile | Amaar Shoaib Travels</title>` — confirms `Al Ramlah Travels` / `Muhammad Ismail` / Agent Code `1010` / `Pakistan`, renders `8`-field multipart form (`name`, `email`, `first_name`, `last_name`, `now_phone`, `now_city`, `now_country`, `change_pas`) plus hidden `POST update_query.php` modal.
- **`/newusers/change-password.php` (Req #39)**: `HTTP 200`, `16,278 B`, `803 ms`, `<title>Change Password | Amaar Shoaib Travels</title>` — renders `oldpass` (`password`), `newpass` (`type="text"` — cleartext input!), `repass` (`type="text"`), `change_pas` (`submit`), zero CSRF, plus hidden `update_query.php` modal.

### 1.8 Public Corporate & Crawler Routes (#9–#12)
- **`GET /about-us.php` (#9, Req #57)**: `HTTP 200`, `20,359 B`, `609 ms`, **`<title>About Us - Fly Etimad</title>`** — untouched Fly Etimad white-label template (`AST-SEC-06`).
- **`GET /contact-us.php` (#10, Req #58)**: **`HTTP 409 Conflict`**, `83 B`, `537 ms`, `Content-Type: text/html; charset=iso-8859-1` — verbatim Bluehost shared-hosting JS cookie gate:
  ```html
  <script>document.cookie = "humans_21909=1"; document.location.reload(true)</script>
  ```
  **Strictly NOT bypassed or retried.**
- **`GET /robots.txt` (#11, Req #60)** & **`GET /sitemap.xml` (#12, Req #61)**: Both return `HTTP 200`, `46,395 B` (`558 ms` / `556 ms`), soft-404 rewritten to authenticated `/index.php` HTML (zero real `robots.txt` or XML sitemap).

---

## 2. Static-Only Contracts (5 Contracts — NEVER CALLED)

| # | Method | Path | Source Pages | Payload / Security Notes |
| :-: | :---: | :--- | :--- | :--- |
| 13 | `POST` | `/agent-registration-new.php` | `/agent-registration-new.php` | **WRITE**: Agency signup (`agency_name`, `email`, `contact_name`, `country_code`, `csphno`, `city`, `full_addrss`, `registration_btn`). Zero CAPTCHA, zero CSRF. |
| 14 | `POST` | `/newusers/my-profile.php` | `/newusers/my-profile.php` | **WRITE**: `multipart/form-data` profile edit (`name`, `email`, `first_name`, `last_name`, `now_phone`, `now_city`, `now_country`, `change_pas`). |
| 15 | `POST` | `/newusers/change-password.php` | `/newusers/change-password.php` | **WRITE**: `application/x-www-form-urlencoded` password update (`oldpass`, `newpass`, `repass`, `change_pas`). Zero CSRF. |
| 16 | `POST` | `/newusers/update_query.php` | `/newusers/{my-profile,bank-details,pay_payments,change-password}.php` | **WRITE**: Hidden Journey Online modal (`user_id:hidden`, `user_roles:hidden`, `firstname`, `lastname`, `ntn`, `stn`, `activation:select(0\|1)`, `update`). Potential privilege/activation tampering surface if trusted server-side (strictly unprobed). |
| 17 | `GET` | `/logout.php` | `/index.php`, `/newusers/*` (`../../logout.php`), `/*-group-booking.php` | Terminates `PHPSESSID` session. Note `/newusers/*` links `../../logout.php` (one level too deep; browsers clamp to `/logout.php`). |
