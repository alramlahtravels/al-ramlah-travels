# 04.1 — Auth, 2FA, Agent Dashboard & Profile API Catalog

> **Scope**: Authentication lifecycle (`agent-login.php` Step 1 + Step 2 Google Authenticator TOTP), post-login HTTP `500` defect on `/index.php`, `/users/` agent dashboard & profile mutations, agency onboarding, logout routes, and legacy `/newusers/` stubs.
> **Reconciled Count**: **18 unique contracts** (**8 live-verified** across **`10`** live HTTP requests + **10 static-only**). Zero destructive/profile mutations were executed.

---

## 1. Live-Verified Contracts (8 Contracts / 10 Live Requests)

### 1.1 `GET /agent-login.php` (#1)
- **Observed**: `HTTP 200`, `63,238 B`, `1,567 ms` (unauthenticated).
- **Response Headers**: `server: hws`, `platform: hostinger`, `alt-svc: h3=":443"; ma=86400`, `cache-control: no-store, no-cache, must-revalidate`, `Set-Cookie: PHPSESSID=<REDACTED_SESSION>; path=/` (missing `HttpOnly`, `Secure`, `SameSite`). Zero HTTP security headers (`0/6`).
- **Rendered Form (Step 1)**:
  - `method="POST" action=""` (self-POST to `/agent-login.php`).
  - Zero CSRF token, zero CAPTCHA (contrast with `/agent-registration-new.php`).
  - Fields: `ag_code` (`text`, id `kpt-agent-code`, optional), `csemail` (`email`, id `kpt-email`, required), `cspass` (`password`, id `kpt-password`, required), `loginUser` (`submit`, value `"Sign In"`).
  - Secondary Forgot Password modal form: `POST /agent-login.php` with `csemail` (`id="kpt-forgot-email"`).

### 1.2 `POST /agent-login.php` (#2)
- **Observed (3 live calls — two-step inline TOTP auth)**:
  1. **Step 1 (Credentials)**: `Content-Type: application/x-www-form-urlencoded` with `ag_code`, `csemail`, `cspass`, `loginUser=Sign+In` -> `HTTP 200` (`63,576 B`, `1,848 ms`). Does **not** redirect; mutates PHP session into pre-2FA challenge state and renders inline Step 2 form (`2fa_code` + `trust_device` checkbox).
  2. **Step 2 (TOTP challenge — expired/retry window)**: `2fa_code=<REDACTED_TOTP>&trust_device=1` -> `HTTP 200` (`63,775 B`, `2,389 ms`, re-renders inline 2FA card).
  3. **Step 2 (TOTP verified)**: `2fa_code=<REDACTED_TOTP>&trust_device=1` -> `HTTP 302` (`0 B`, `1,432 ms`), `Location: index.php`. Promotes existing `PHPSESSID` to full authenticated agent session and sets 24-hour trusted-device state when `trust_device=1` is ticked.
- **Automation Impact**: Unlike UpSky (`upsky.pk`) or Rahimia, KPT enforces mandatory Google Authenticator TOTP on every fresh login without a valid trusted-device token. Headless drip sync requires either an env-provisioned TOTP Base32 seed (`otplib`) + 24h `trust_device=1` cookie persistence, or human-refreshed session injection.

### 1.3 `GET /index.php` (#3)
- **Observed**: `HTTP 500`, `16,782 B`, `1,033 ms` (authenticated post-2FA landing target of `Location: index.php`).
- **Failure Signature**: PHP flushes `16,782` bytes of navbar, hero, and Google Maps embed HTML (`Ghausia Plaza`), then throws a fatal server error immediately after emitting `<!-- Payment Alert Modal -->`, truncating the document mid-render. Identical fatal behavior occurs unauthenticated at `GET /` (Contract #92, `14,859 B`).
- **Sync Workaround**: Bypass `/index.php` completely after Step 2 `302`; navigate directly to `/package2/index.php` or `/users/index.php`.

### 1.4 `GET /users/index.php` (#4)
- **Observed**: `HTTP 200`, `32,698 B`, `1,123 ms` (AdminLTE 3.1.0 agent dashboard).
- **Rendered Widgets**:
  - `4` active KPI shortcut cards: `One Way Groups` (`all-airline_booking.php`), `Umrah Groups` (`all-airline_booking-umrah.php`), `Umrah Calculator` (`all-umrah_booking.php`), and `Account Closing` (`Closing Balance: 0.00 Dr` -> `user_ledger.php`).
  - `5` commented-out legacy KPI cards: `Tour` (`all-tours.php`), `Visa` (`all-visabooking.php`), `Hotel` (`all-hotelbooking.php`), `Sightseeing` (`all-excrusion.php`), `Airline Circular` (`all-airline_circular.php`).
  - Embedded `Update Your Profile` form (`POST /users/index.php`) and commented-out `Update User` modal (`POST update_query.php`).

### 1.5 `GET /users/my-profile.php` (#5)
- **Observed**: `HTTP 200`, `26,122 B`, `1,694 ms`.
- **Form Fields**: `name` (Agency Name), `email`, `first_name` (Contact Person, required), `last_name`, `now_phone`, `now_city`, `now_country`, `image` (`file`, agency logo).

### 1.6 `GET /users/change-password.php` (#6)
- **Observed**: `HTTP 200`, `23,061 B`, `869 ms`.
- **Form Fields**: `oldpass`, `newpass`, `repass` (`password`, all required; zero CSRF token).

### 1.7 `GET /newusers/index.php` (#7)
- **Observed**: `HTTP 404`, `25 B`, `730 ms`.
- **Forensic Note**: Referenced by broken Journey Online navbar links in `/package/index.php` (mirroring UpSky's `/newusers/` directory, which KPT never deployed; KPT runs `/users/` instead).

### 1.8 `GET /agent-registration-new.php` (#8)
- **Observed**: `HTTP 200`, `62,982 B`, `724 ms` (public).
- **Form Fields (`#booking`, `POST /agent-registration-new.php`)**: `agency_name`, `email`, `contact_name`, `country_code`, `csphno` (mobile), `full_addrss` (typo verbatim), `city` (both `<input>` and `<select>` named `city`), `cslandline` (optional), CAPTCHA verification, `registration_btn`. Also includes a Forgot Password form (`csemail`, `sendpassword`).

---

## 2. Static-Only Contracts (10 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Purpose |
| :-: | :---: | :--- | :--- | :--- |
| 9 | `POST` | `/agent-registration-new.php` | `public/agent-registration-new.html` | **WRITE**: Agency registration (`registration_btn`) or password recovery (`sendpassword`). |
| 10 | `POST` | `/users/index.php` | `auth/users-dashboard.html` | **WRITE**: Inline dashboard profile update (`name`, `email`, `first_name`, `now_phone`, `now_city`, `now_country`). |
| 11 | `POST` | `/users/my-profile.php` | `auth/users-my-profile.html` | **WRITE**: `multipart/form-data` profile & logo image update (`image`). |
| 12 | `POST` | `/users/change-password.php` | `auth/users-change-password.html` | **WRITE**: Password change (`oldpass`, `newpass`, `repass`). |
| 13 | `POST` | `/users/update_query.php` | `auth/users-{dashboard,my-profile,change-password,topup-payments}.html` | **WRITE**: Legacy/commented user management modal (`user_id`, `user_roles`, `firstname`, `lastname`, `ntn`, `stn`, `activation`). |
| 14 | `GET` | `/logout.php` | 12+ auth pages (`../logout.php`, `../../logout.php`) | Destroys PHP session (`PHPSESSID`). |
| 15 | `GET` | `/log_out.php` | `unauth/step2-2fa.html`, `auth/step2-verify-inline.html` | Alternate logout link to abort Step 2 TOTP challenge. |
| 16 | `GET` | `/newusers/change-password.php` | `auth/package2-index.html`, `details/confirm-*.html` | Broken Journey Online link (expected `404` like `/newusers/index.php`). |
| 17 | `GET` | `/users/all-airline_circular.php` | `auth/users-dashboard.html` | Commented-out Airline Circular / announcements feed. |
| 18 | `GET` | `/users/contract-pdf.php` | All 14 `/users/*` pages | Downloadable agency agreement PDF link in sidebar. |
