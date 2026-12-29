# 04.1 — Authentication, Session & Agent Back-Office API Catalog

> **Scope**: Single-step PHP session login (`/agent-login.php`), authenticated Shell A landing (`/index.php`), public agency registration (`/agent-registration-new.php`), AdminLTE 3.1.0 back-office account routes (`/newusers/{index,my-profile,change-password,update_query}.php`), and session teardown (`/logout.php`, `/flights/log_out.php`, `/flights/login.php`).
> **Reconciled Count**: **15 unique contracts** (**7 live-verified** across **`7`** live HTTP calls + **8 static-only**). Zero profile updates, password changes, or registration writes were executed.
> **Key Security Posture (`SEC-01`, `SEC-03`, `SEC-05`)**: Unlike `b2b-kpttravels.com` (mandatory Google Authenticator TOTP), `alsaboorportal.com` uses **single-step password-only authentication** with **zero 2FA/OTP**, **zero active login CAPTCHA** (reCAPTCHA script and JS validation are commented out on `/agent-login.php`), **zero CSRF tokens**, and **confirmed Session Fixation** (`POST /agent-login.php` emits `0` `Set-Cookie` headers on `302 index.php`, reusing the pre-auth `PHPSESSID` which also omits `SameSite`).

---

## 1. Live-Verified Contracts (7 Contracts / 7 Live Requests)

### 1.1 `GET /agent-login.php` (#1)
- **Observed**: `HTTP 200`, `67,694 B`, `597 ms`, `Content-Type: text/html; charset=UTF-8`, `X-Powered-By: PHP/5.6.40`.
- **Session Bootstrap**: Sets `Set-Cookie: PHPSESSID=<REDACTED>; path=/; secure; HttpOnly` (missing `SameSite`).
- **Embedded Forms**:
  1. **Login Form**: `POST /agent-login.php` — `ag_code` (text, agency code e.g. `3760`), `csemail` (email), `cspass` (password), `login_btn` (submit). **0 CSRF tokens; reCAPTCHA disabled/commented out**.
  2. **Forgot Password Form**: `POST /agent-login.php` (`application/x-www-form-urlencoded`) — `csemail` (email), `sendpassword` (submit).
- **Corporate Metadata Exposed**: Lists `6` named sales consultants on the login screen (`MUHAMMAD ASIF BASHIR`, `SABA NISAR BUTT`, `SAMI UR REHMAN`, `TAHIR CHAUDHARY`, `WAQAS ALI`, `ZEESHAN BAIG`) alongside HQ contact details.

### 1.2 `POST /agent-login.php` (#2)
- **Observed**: `HTTP 302 Found` → `Location: index.php`, `0 B`, `822 ms`.
- **Request Payload** (`application/x-www-form-urlencoded`):
  ```text
  ag_code=3760&csemail=ismail%40alramlahtravels.com&cspass=<REDACTED>&login_btn=Login
  ```
- **Session Fixation Proof (`SEC-03`)**: Response returns **`setCookieMeta: []`** (`0` `Set-Cookie` headers), binding the authenticated agent identity directly onto the pre-authentication `PHPSESSID` issued on `GET /agent-login.php`.
- **Shared Session Across Engines**: A single `PHPSESSID` authenticated via `/agent-login.php` simultaneously authorizes **all 4 UI shells** — Shell A (`/index.php`, `/package2/*`), Shell B (`/all-departure-umrah.php`, `/compact_view.php`), Shell C (`/newusers/*`), and Shell D (`/flights/*` Gondal Viaggi Sabre GDS!).

### 1.3 `GET /index.php` (#3)
- **Observed**: `HTTP 200`, `58,286 B`, `605 ms`, `<title>AL-SABOOR GROUP | Agent Portal - B2B Premium Luxury Travel Solutions</title>`.
- **Note vs KPT**: Unlike `b2b-kpttravels.com/index.php` (which crashes with HTTP `500` at `<!-- Payment Alert Modal -->`), `alsaboorportal.com/index.php` renders cleanly (`200 OK`) and serves as the primary authenticated Shell A portal landing page, linking to `/all-departure-umrah.php`, `/compact_view.php`, `/all-departure.php`, `/package2/index.php`, `/package2/index-v2.php`, `/flights/index.php`, and `/newusers/index.php`. Hotlinks `https://alsaqibtravels.com/assets/img/makkah-card.jpg` (`SEC-07`).

### 1.4 `GET /agent-registration-new.php` (#4)
- **Observed**: `HTTP 200`, `69,192 B`, `456 ms`, `<title>AL-SABOOR GROUP | Agent Registration | Luxury Travel Partner</title>`.
- **Forms Rendered**:
  1. `#booking` (`POST /agent-registration-new.php`): `agency_name`, `email`, `contact_name`, `csphno`, `full_addrss`, `city` (`113` options encoded as `<id>,<name>`), `consultant` (`10` options, IDs `4, 5, 6, 7, 9, 11, 16, 26, 31, 32`), `registration_btn`. **Active Google reCAPTCHA** is enforced on registration only (unlike login).
  2. Forgot password (`POST /agent-registration-new.php`): `csemail`, `sendpassword`.

### 1.5 `GET /newusers/index.php` (#5)
- **Observed**: `HTTP 200`, `24,666 B`, `754 ms`, `<title>User Dashboard | AL-SABOOR GROUP</title>`.
- **Role**: AdminLTE 3.1.0 back-office home showing Al Ramlah Travels (`Agent Code 3760`, `Debit ID`, `PKR 0.00` balance, `0` bookings) and rendering two uninvoked `POST` forms: an inline multipart profile edit form (`POST /newusers/index.php`) and the hidden Journey Online user-modal form (`POST update_query.php`).

### 1.6 `GET /newusers/my-profile.php` (#6)
- **Observed**: `HTTP 200`, `21,866 B`, `695 ms`, `<title>My Profile | AL-SABOOR GROUP</title>`.
- **Fields**: `name`, `email`, `first_name`, `last_name`, `now_city`, `now_country`, `image` (`file`, agency logo), `change_pas` (submit) — plus the shared hidden `update_query.php` modal.

### 1.7 `GET /newusers/change-password.php` (#7)
- **Observed**: `HTTP 200`, `18,817 B`, `464 ms`, `<title>Change Password | AL-SABOOR GROUP</title>`.
- **Fields**: `oldpass`, `newpass`, `repass`, `change_pas` (`POST /newusers/change-password.php`, `0` CSRF tokens).

---

## 2. Static-Only Contracts (8 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Payload / Semantics |
| :-: | :---: | :--- | :--- | :--- |
| 8 | `POST` | `/agent-registration-new.php` | `28-agent-registration.html` | **WRITE**: Agency onboarding (`agency_name`, `email`, `contact_name`, `csphno`, `full_addrss`, `city`, `consultant`, `registration_btn` + reCAPTCHA) or password reset (`csemail`, `sendpassword`). |
| 9 | `POST` | `/newusers/index.php` | `04-newusers-index.html` | **WRITE**: `multipart/form-data` dashboard profile edit (`name`, `email`, `first_name`, `last_name`, `now_city`, `now_country`, `image`, `change_pas`). |
| 10 | `POST` | `/newusers/my-profile.php` | `17-newusers-my-profile.html` | **WRITE**: `multipart/form-data` profile & logo upload (identical 8 fields to #9). |
| 11 | `POST` | `/newusers/change-password.php` | `24-newusers-change-password.html` | **WRITE**: `application/x-www-form-urlencoded` password update (`oldpass`, `newpass`, `repass`, `change_pas`). Zero CSRF token (`SEC-05`). |
| 12 | `POST` | `/newusers/update_query.php` | `04/13/14/17/24-newusers-*.html` | **WRITE**: Hidden Journey Online modal (`user_id:hidden`, `user_roles:hidden`, `firstname`, `lastname`, `ntn`, `stn`, `activation`, `update`). Potential privilege/role tampering surface if `user_roles` or `activation` is trusted server-side (strictly unprobed). |
| 13 | `GET` | `/logout.php` | `03-index-auth.html`, `/newusers/*` (`../../logout.php`), `/package2/*` (`../logout.php`) | Destroys PHP session for Shell A/B/C. Note: `/newusers/*` templates link `../../logout.php` (one level too deep, resolved by browsers to `/logout.php`). |
| 14 | `GET` | `/flights/log_out.php` | `25/36/37/40/54-flights-*.html` | Gondal Viaggi `/flights/` session teardown link. |
| 15 | `GET` | `/flights/login.php` | `57-unauth-flights-index.html` | Target of `302 Location: login.php` when requesting `/flights/index.php` without an authenticated `PHPSESSID`. |
