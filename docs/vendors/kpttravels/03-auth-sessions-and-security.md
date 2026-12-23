# 03 — Authentication, 2FA Sessions & Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed passively during our `76`-request read-only inspection (`2026-12-22 UTC`). Zero destructive tests, zero IDOR probes against other tenants, zero price-tampering submissions, and zero credential/session brute-force attempts were performed. All live PNRs, Google Maps API keys, session IDs, personal phone numbers, and tenant account IDs are redacted (`<REDACTED_*>`) throughout this document.

---

## 1. Two-Step Authentication & Mandatory Google Authenticator TOTP Flow

Unlike legacy Journey Online installations such as `upsky.pk` (single-step password-only login), KPT Travels overlays a custom two-step PHP login controller at `https://b2b-kpttravels.com/agent-login.php` with **mandatory Google Authenticator 6-digit TOTP verification** on every untrusted session:

### 1.1 Step 1 — Primary Credential Submission (`POST /agent-login.php`)

| Parameter | HTML `id` | Type | Required | Notes |
| :--- | :--- | :--- | :---: | :--- |
| `ag_code` | `kpt-agent-code` | `text` | Optional | Legacy Journey Online agency code field (`required` omitted in HTML, though supported server-side). |
| `csemail` | `kpt-email` | `email` | Yes | Registered agent email address. |
| `cspass` | `kpt-password` | `password` | Yes | Agent password. |
| `loginUser` / `login_btn` | — | `submit` | Yes | Form contains duplicate submit triggers (`login_btn`, `loginUser` button, and `<input type="submit" name="loginUser" value="Sign In">`). |

- **Missing Protections on Login**: **Zero CSRF hidden token** (`csrfTokenOnStep1: false`) and **zero CAPTCHA** (`captcha: None detected`) — even though the sibling `/agent-registration-new.php` page implements Google reCAPTCHA (`SEC-07`).
- **Response**: Returns `HTTP 200 OK` (`63,576 B`) rendering the Step 2 TOTP verification card inline on `/agent-login.php` (CSS hooks `.kpt-card-wide`, `.kpt-input-readonly`) while holding pending authentication state in server-side PHP `$_SESSION` bound to `PHPSESSID`.

### 1.2 Step 2 — Inline Google Authenticator TOTP Verification (`POST /agent-login.php`)

| Parameter | HTML `id` | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `2fa_code` | `2fa_code` | `text` | `required`, `maxlength="6"`, `pattern="\d{6}"` | 6-digit RFC 6238 TOTP code from Google Authenticator. |
| `trust_device` | `trust_device` | `checkbox` | `value="1"` (optional) | Grants a **24-hour trusted-device cookie** so subsequent logins from the same client skip Step 2 within 24h. |
| `verify_2fa_btn` | — | `submit` | — | Submits Step 2 (`background-color: orange !important`). |

- **Success Behavior (`HTTP 302` → `HTTP 500` Bug)**: Upon valid TOTP verification, `POST /agent-login.php` responds with **`HTTP 302 Found`** redirecting to `/index.php`. Following that redirect immediately triggers **`HTTP 500 Internal Server Error`** mid-render (`16,782 B`, halts at `<!-- Payment Alert Modal -->`, `SEC-06` / `KPT-BUG-01`). However, the `PHPSESSID` session is already authenticated server-side, so navigating directly to `/users/index.php` or `/package2/index.php` succeeds with `HTTP 200 OK`.
- **Password Recovery & Account Security Controls**:
  - **Forgot Password** (Form 1 on `/agent-login.php` and `/agent-registration-new.php`): `POST /agent-login.php` with `csemail` + `sendpassword` (no CSRF, no CAPTCHA).
  - **Change Password** (`/users/change-password.php`): `POST /users/change-password.php` with `oldpass`, `newpass` (tooltip `"atleast 8 Characters"`), `repass`, `change_pas` (no CSRF token).
  - **Logout**: `GET /logout.php` (never called mid-audit; unauthenticated `/my-bookings.php` returns `302` to `agent-login.php` even for authenticated sessions due to legacy B2C guard logic).

---

## 2. Session Cookie & HTTP Security Header Posture (`Grade F` on Both Domains)

Captured `.headers.json` telemetry across all `76` live requests confirms **zero modern HTTP security headers (`0/6`)** on both `b2b-kpttravels.com` and `kpttravels.com`, plus an unprotected PHP session cookie:

### 2.1 Session Cookie Telemetry (`PHPSESSID`)

| Cookie | Length & Format | Observed `Set-Cookie` Attributes | Missing Security Flags | Risk Impact |
| :--- | :--- | :--- | :--- | :--- |
| **`PHPSESSID`** | `32`-char lowercase hex (`<REDACTED_PHPSESSID>`) | `path=/` ONLY | **`HttpOnly`**, **`Secure`**, **`SameSite`** | Readable by `document.cookie` (full session hijacking on any XSS); transmissible over plaintext HTTP; vulnerable to cross-site request forgery (`SameSite` unset). |

### 2.2 HTTP Security Header Matrix (`0 / 6` = Grade F)

| Security Header | `b2b-kpttravels.com` (Hostinger `hws`) | `kpttravels.com` (Static Host) | Recommended Target |
| :--- | :---: | :---: | :--- |
| `Strict-Transport-Security` (HSTS) | **Missing** | **Missing** | `max-age=31536000; includeSubDomains` |
| `Content-Security-Policy` (CSP) | **Missing** | **Missing** | Nonce/hash-based CSP |
| `X-Frame-Options` | **Missing** | **Missing** | `DENY` / `SAMEORIGIN` |
| `X-Content-Type-Options` | **Missing** | **Missing** | `nosniff` |
| `Referrer-Policy` | **Missing** | **Missing** | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | **Missing** | **Missing** | Restrict camera/mic/geo |
| **Security Score / Grade** | **`0 / 6` (`Grade F`)** | **`0 / 6` (`Grade F`)** | `6 / 6` (`Grade A`) |

- **Observed Edge & Cache Headers**:
  - `b2b-kpttravels.com`: `server: hws`, `platform: hostinger`, `alt-svc: h3=":443"; ma=86400`, `content-encoding: br`, `cache-control: no-store, no-cache, must-revalidate`, `expires: Thu, 19 Nov 1981 08:52:00 GMT` (default PHP `session_start()` nocache limiter), `x-processing-time: 0.017–1.833`.
  - `kpttravels.com`: `alt-svc: h3=":443"; ma=2592000`, `content-encoding: br`, `cache-control: max-age=3600, must-revalidate`, `last-modified: Fri, 20 Nov 2026 13:41:42 GMT`.
  - **No WAF / Bot Challenge**: `challengeDetected: null` across all `76` requests (`0` Cloudflare/Turnstile/hCaptcha walls).

---

## 3. Verified Security Findings Registry (`SEC-01` – `SEC-10`)

| ID | Severity | Affected Route(s) | Forensic Evidence (All Sensitive Values Redacted) |
| :--- | :---: | :--- | :--- |
| **`SEC-01`** | **Critical** | `/package2/confirm-package-old.php`, `/package2/confirm-ticket-only.php`, `/quick-package/confirm-package-old.php` | **Mass Hidden-Input Disclosure (`101–137` hidden `<input>` fields) + Client-Controlled `?price=` Tampering**: Every confirmation page dumps KPT's live 6-char airline PNR (`pnr="<REDACTED_PNR>"`), contact phone (`contact_pac_phone="<REDACTED_PHONE>"`), wholesale airline buy prices (`group_price`, `adult_pkr`, `child_pkr`, `infant_pkr`), wholesale hotel nightly buy rates (`buying_per[]`, `buying_price[]`), wholesale visa buy costs (`visa_buy_price="530"`, `inf_buying_price="460"`), `df_roe="75"`, and internal supplier ledger IDs/names (`1081 SAUDI AIRLINE`, `2461 PIA PSA ADVANCE EMD 2025`, `1055 R/A AIR BLUE (GROUPS)`, `1254 Test 1`). Furthermore, the URL query string `?price=` is echoed directly into JS `let price = ...` and hidden `price` / `final_price` POST inputs (classic client-side price-tampering vector; **never exploited**). |
| **`SEC-02`** | **High** | `b2b-kpttravels.com` & `kpttravels.com` (all `76` responses) | **`Grade F` (`0/6` HTTP Security Headers) & Unprotected `PHPSESSID`**: `Set-Cookie: PHPSESSID=<REDACTED_PHPSESSID>; path=/` omits `HttpOnly`, `Secure`, and `SameSite`. Combined with zero `CSP`/`X-Frame-Options`/`HSTS`, any reflected XSS or clickjacking enables instant session takeover. |
| **`SEC-03`** | **High** | `/umrah_calculator.php` (L28, commented) & `/flights/flights_booking.php` (L2859, active `<script>`) | **2 Hardcoded Google Maps API Keys Exposed in HTML**: Both pages embed raw `https://maps.googleapis.com/maps/api/js?key=<REDACTED_GMAPS_KEY>` credentials in client-delivered HTML (one commented out in `umrah_calculator.php`, one actively loaded in `flights_booking.php`), risking unauthorized quota billing if unrestricted by HTTP referrer. |
| **`SEC-04`** | **High** | `/users/user_ledger.php` → `users/ledpdf.php?acc_id=<REDACTED_ACC_ID>` | **Unscoped Sequential Numeric IDOR Surface (Unexploited)**: `user_ledger.php` renders Print Ledger links passing the tenant's raw numeric account ID directly in the query string (`ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=...`). Identical to the Journey Online IDOR pattern audited on `upsky.pk`. **Strictly unexploited** during this read-only audit (`0` probes to other `acc_id`s). |
| **`SEC-05`** | **High** | `/users/umrah-calculator/add-umrah-booking-split.php?vtype=2\|454` | **Cross-Directory Admin Endpoint Exposure (`../../admins/umrah-calculator/*`)**: Authenticated B2B agent voucher forms invoke **6 endpoints directly inside the `/admins/` directory tree**: `../../admins/umrah-calculator/ajax_check_availability.php`, `ajax_get_floors.php`, `ajax_index.php`, `ajax_get_room_types.php`, `transport.php`, and `trate.php`. Blurring agent and admin path boundaries weakens path-based access control. |
| **`SEC-06`** | **High** | `/` & `/index.php` | **Unauthenticated & Post-2FA `HTTP 500` Fatal Crash Mid-Render**: Both `GET /` (`14,859 B`) and post-2FA `GET /index.php` (`16,782 B`) crash with `HTTP 500 Internal Server Error` immediately after emitting `<!-- Payment Alert Modal -->`, breaking the default post-login landing redirect and exposing unhandled server-side exceptions on the root entry point. |
| **`SEC-07`** | **Medium** | `/agent-login.php`, `/users/change-password.php`, `/users/pay_payments.php` | **Zero CSRF Tokens Across All Authenticated Forms & Zero Login CAPTCHA**: `/agent-login.php` (both Step 1 login and `sendpassword` reset) lacks CAPTCHA and CSRF tokens (whereas `/agent-registration-new.php` includes Google reCAPTCHA). Sensitive state-changing forms (`/users/change-password.php`, payment receipt upload, booking forms) also emit zero CSRF tokens; combined with `SameSite`-less `PHPSESSID`, authenticated actions are vulnerable to cross-site request forgery. |
| **`SEC-08`** | **Medium** | `/umrah_calculator.php`, `POST /trate.php`, `/all-departure.php`, `POST /ajax_view_detail.php` | **Secondary Wholesale Cost & Margin Leakage Outside Confirmation Forms**: `umrah_calculator.php` embeds wholesale SAR visa buy vs sell costs directly in `<option>` attributes (`data-adult-buy="680"` vs `data-adult-sell="850"`); `POST /trate.php` returns JSON `{"rate":"300.00","selling_rate":"340"}` leaking transport buy cost; `/all-departure.php` & `/ajax_view_detail.php` expose wholesale ticket buy `data-price="70000"` vs `PKR 80,000` sell on `AG-915`. |
| **`SEC-09`** | **Low** | `/package2/confirm-package-old.php` & `/package2/confirm-ticket-only.php` | **Client-Only Upload Validation Mismatch & Duplicate `title[]` Payload**: HTML passport `<input type="file" accept=".jpg,.jpeg,.png,.pdf">` advertises PDF support, while client-side JS rejects PDFs (`allowedTypes = ['image/jpeg', 'image/png', 'image/gif']`, 5 MB check client-only). Additionally, `updateCards()` injects two `name="title[]"` inputs (`Adult` readonly + `adult` hidden) for Passenger 1, risking server-side array index misalignment. |
| **`SEC-10`** | **Low** | `/hotel-details.php`, `/all-visas.php`, `/faqs.php`, `/about-us.php` | **Third-Party White-Label Domain Redirect & Hotlink Contamination**: `/hotel-details.php` contains a hardcoded JS redirect `window.location.href = "https://flyetimad.pk/hotel-details.php"`, `/faqs.php` and `/all-visas.php` hotlink assets from `https://flyetimad.pk`, and `/about-us.php` & `/all-departure.php` link to external domains (`https://agent1.pk/*`, `https://flypakistan.pk`), introducing supply-chain/domain-hijack risk if any legacy third-party domain lapses. |

---

## 4. Automation & Drip-Sync Authentication Friction Analysis

KPT's mandatory **Google Authenticator TOTP** (`2fa_code`) is the single biggest operational difference from `upsky.pk`, `jinnah`, and `rahimia`:

1. **Why Unattended Password-Only Sync Fails**: A cold `POST /agent-login.php` with `ag_code` + `csemail` + `cspass` never establishes a full session; it always stops at the inline Step 2 TOTP prompt.
2. **Viable Automated Sync Design (Requires Authorized TOTP Seed)**:
   - Provision KPT's authorized base32 TOTP secret in the local encrypted vault (`KPT_TOTP_SECRET`) and generate RFC 6238 codes locally (`otplib`) during Step 2 `POST /agent-login.php` with `trust_device=1` checked.
   - Persist both `PHPSESSID` and the 24-hour trusted-device cookie inside the local encrypted session jar (`~/.alramlah-vendor-sync/`) so subsequent 42-minute drip cycles reuse the session without hammering Step 2.
   - **Critical Post-Login Workaround**: Never treat the `302 → /index.php` `HTTP 500` response as a login failure! Immediately verify session validity via `GET /users/index.php` (`HTTP 200`, check for non-login dashboard DOM) or directly `GET /package2/index.php`.

---

## 5. 76-Request Pacing & Responsible Capture Compliance Summary (`meta/pacing-audit.json`)

- **Total Live Requests**: `76` (`73` on `b2b-kpttravels.com` spanning `40.52 min` + `3` on `kpttravels.com` spanning `0.28 min`).
- **Strict Serialization**: `concurrencyStrict1 = true`, `b2bMinGapAtLeast15s = true` (`minGapSec = 15.88s`, `medianGapSec = 18.74s`), `b2bPeakReqPerMinAtMost5 = true` (`maxReqsInAny60sWindow = 4`, `avgReqPerMin = 1.80`).
- **Zero Abuse / Zero Mutations**: `zeroForbiddenVendorRequests = true`, `zeroBookingWriteMutationRequests = true`, `zero429_403_502_503_504 = true`, `zeroRetriesOnErrors = true`.
- **Zero Secrets Retained**: Ephemeral `.creds.local.json` and `.session.local.json` deleted post-capture; `0` raw credentials, cookies, or unredacted PII exist in `request-log.jsonl`, `meta/*.json`, or any encyclopedia document.
