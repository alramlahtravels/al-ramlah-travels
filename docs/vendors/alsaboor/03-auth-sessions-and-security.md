# 03 — Authentication, Dual-Runtime Sessions & Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed passively during our `59`-request read-only inspection (`2026-12-28 UTC`). Zero destructive tests, zero IDOR probes against other tenants, zero booking/hold mutations, zero CSRF exploits, and zero credential brute-force attempts were performed. All passwords, session cookies, live 6-char airline PNRs, bank account numbers/IBANs, ledger `acc_id` values, and personal phone numbers are strictly redacted (`<REDACTED_*>`) throughout this dossier.

---

## 1. Single-Step Authentication Flow (`POST /agent-login.php`)

Unlike KPT Travels (mandatory inline Google Authenticator TOTP 2FA — the only audited portal enforcing 2FA; both `travelnetwork.pk` and `travelsnetwork.pk` are zero-2FA), **Al-Saboor Portal (`https://alsaboorportal.com/agent-login.php`) uses a single-step password-only PHP session login** — with **NO 2FA/OTP**, **NO active login CAPTCHA**, and **NO CSRF token**:

### 1.1 Login Form Specification (`Form #1` on `/agent-login.php`)

| Parameter | Type | Required | Client Validation | Notes |
| :--- | :--- | :---: | :--- | :--- |
| `ag_code` | `text` | **Yes** | `oninput="this.value=this.value.replace(/[^0-9]/g,'')"` | Numeric agency code (`3760` for Al Ramlah Travels). Unlike KPT, `required` IS enforced in HTML. |
| `csemail` | `email` | **Yes** | HTML5 email validation | Registered agent login email (`<REDACTED_EMAIL>`). |
| `cspass` | `password` | **Yes** | None | Agent password (`<REDACTED_PASSWORD>`). |
| `login_btn` | `submit` | **Yes** | — | Form submit button. |

- **Disabled Login CAPTCHA**: Google reCAPTCHA `<script src="https://www.google.com/recaptcha/api.js" async defer></script>` and its `window.onload` `#g-recaptcha-response` requirement check are **commented out** in `/agent-login.php` (reCAPTCHA remains active **only** on `/agent-registration-new.php`).
- **Zero CSRF Protection**: Form `#1` (Login), Form `#2` (Forgot Password: `POST /agent-login.php` with `csemail` + `sendpassword`), `/newusers/change-password.php` (`oldpass`, `newpass`, `repass`, `change_pas`), `/newusers/pay_payments.php`, `/newusers/my-profile.php`, `POST /newusers/update_query.php`, and `POST /ajax-book1.php` all emit **zero CSRF tokens** (`SEC-05`).
- **Success Response**: `POST /agent-login.php` responds with **`HTTP 302 Found`** (`Location: index.php`, `0 B`, `822 ms`) and **`0` `Set-Cookie` headers** (`SEC-03` — Session Fixation!).

---

## 2. Dual-PHP Runtime Session Architecture & Cookie Forensics

Inspecting `X-Powered-By` and `Set-Cookie` headers across all `59` `.meta.json` captures reveals a rare **dual-PHP runtime deployment** on Hostinger `hpanel`/`hcdn` sharing a single PHP session cookie (`PHPSESSID`):

| Subtree | Runtime (`X-Powered-By`) | Session Cookie Behavior | Security Assessment |
| :--- | :---: | :--- | :--- |
| **Core Journey Online ERP** (`/agent-login.php`, `/index.php`, `/all-departure*.php`, `/compact_view.php`, `/package2/*`, `/newusers/*`) | **`PHP/5.6.40`** *(EOL Dec 2018!)* | `GET /agent-login.php` issues `PHPSESSID` (`path=/; HttpOnly; Secure`; **NO `SameSite`**). `POST /agent-login.php` (`302`) sends **`0` `Set-Cookie` headers** — pre-auth session ID is **NOT rotated on login (Session Fixation)**. | **Critical (`SEC-01`)** + **High (`SEC-03`)** |
| **Gondal Viaggi Live Sabre Engine** (`/flights/*`: `index.php`, `init-search.php`, `snrd.php`, `ajax_sabre_search.php`, `ajax_calendar_fares.php`, `ajax_fare_rules.php`, `booking_detail.php`, `all_bookings.php`, `flightBookingDashboard.php`) | **`PHP/8.5.14`** *(Modern)* | Reuses the exact same `PHPSESSID` cookie (`path=/`) across the PHP 5.6 → PHP 8.5 boundary! Notably, `POST /flights/ajax_sabre_search.php` and `POST /flights/ajax_sabre_alt_dates.php` explicitly re-emit `Set-Cookie: PHPSESSID=<REDACTED>; path=/; HttpOnly; Secure` (still omitting `SameSite`). | Modern PHP runtime isolated to `/flights/` (likely via Hostinger `.htaccess` handler override), but inherits missing `SameSite` and shares PHP session storage with EOL PHP 5.6. |

### Session Cookie Flags Comparison (`PHPSESSID`)

| Attribute | Al-Saboor (`alsaboorportal.com`) | KPT (`b2b-kpttravels.com`) | Best Practice |
| :--- | :---: | :---: | :---: |
| **`HttpOnly`** | **Present (`true`)** | Missing | Required |
| **`Secure`** | **Present (`true`)** | Missing | Required |
| **`SameSite`** | **Missing (`null`)** | Missing | `Lax` or `Strict` |
| **Rotation on Login (`session_regenerate_id`)** | **NO (Session Fixation Confirmed)** | N/A (2-step) | Required |

---

## 3. Unauthenticated Access Boundaries & `/umrah_calculator.php` Anomaly

Three clean unauthenticated boundary tests (fresh request context with zero session cookies) confirm **proper server-side authentication gating with zero public PNR or ledger leaks**, alongside one unexpected authenticated redirect bug:

| Test Target | Auth State | HTTP Status | `Location` Header | Runtime | Verdict |
| :--- | :---: | :---: | :--- | :---: | :--- |
| `GET /all-departure-umrah.php` | Unauthenticated | **`302`** | `https://alsaboorportal.com/agent-login.php?red=1` | `PHP/5.6.40` | **Properly gated** — `0` public PNR or inventory leak! |
| `GET /flights/index.php` | Unauthenticated | **`302`** | `login.php` | `PHP/8.5.14` | **Properly gated** — Sabre search inaccessible without session. |
| `GET /newusers/user_ledger.php` | Unauthenticated | **`302`** | `https://alsaboorportal.com/agent-login.php?red=1` | `PHP/5.6.40` | **Properly gated** — accounting ledger inaccessible without session. |
| **`GET /umrah_calculator.php`** | **Authenticated** | **`302`** | `https://alsaboorportal.com/agent-login.php?red=1` | `PHP/5.6.40` | **Auth-Loop Anomaly**: Redirects to login even with an active `Agent Code 3760` session (likely disabled module flag or legacy session-key check). |

---

## 4. HTTP Security Header Audit (`1 / 6` = Grade F)

Captured headers across all `59` responses show Hostinger CDN (`Server: hcdn`, `Platform: hostinger`, `Panel: hpanel`, `Alt-Svc: h3=":443"; ma=86400`, Brotli `Content-Encoding: br`, `X-Hcdn-Cache-Status: DYNAMIC`) passing **only `1` of `6` security headers** while leaking exact runtime and hosting internals:

| HTTP Security Header | Observed Status on `alsaboorportal.com` | Risk / Impact |
| :--- | :---: | :--- |
| **`Content-Security-Policy`** | **Partial (`upgrade-insecure-requests` ONLY)** | No `default-src`, `script-src`, or `frame-ancestors` directives; offers zero XSS or clickjacking defense. |
| **`Strict-Transport-Security` (HSTS)** | **Missing** | Vulnerable to SSL-stripping downgrade on first navigation. |
| **`X-Frame-Options`** | **Missing** | Clickjacking possible on authenticated booking/payment forms (combined with absent CSP `frame-ancestors`). |
| **`X-Content-Type-Options`** | **Missing** | MIME-sniffing risk on uploaded deposit slips / passport copies. |
| **`Referrer-Policy`** | **Missing** | Query-string parameters (`ledpdf.php?acc_id=...`, `booking_detail.php?bk_id=...`) can leak via `Referer` headers to the `45` external third-party hosts loaded across portal pages! |
| **`Permissions-Policy`** | **Missing** | Camera/microphone/geolocation policies unrestricted. |
| **Security Score / Grade** | **`1 / 6` (`Grade F`)** | — |
| **Information Disclosure Headers** | **`X-Powered-By: PHP/5.6.40`** (core ERP) / **`PHP/8.5.14`** (`/flights/`), `Platform: hostinger`, `Panel: hpanel`, `Server: hcdn` | Immediately advertises unpatched 2018-EOL PHP 5.6 runtime to automated scanners. |

- **Caching & Crawler Hygiene**: Core PHP pages send `Cache-Control: no-store, no-cache, must-revalidate` (`Expires: Thu, 19 Nov 1981 08:52:00 GMT`); Sabre AJAX helpers add private TTL caching (`ajax_airlines.php` `private, max-age=300`, `ajax_calendar_fares.php` `private, max-age=120`, `ajax_fare_rules.php` `private, max-age=60`); `/js/scripts.js` uses `public, max-age=604800`. Both `/robots.txt` and `/sitemap.xml` return **`HTTP 404`** (`4,511 B`). Zero Cloudflare/WAF/bot-challenge walls observed (`0` `403`/`429`).

---

## 5. Verified Security Findings Registry (`SEC-01` – `SEC-07`)

| ID | Severity | Affected Route(s) | Forensic Evidence (All Sensitive Values Redacted) |
| :--- | :---: | :--- | :--- |
| **`SEC-01`** | **Critical** | Entire core ERP (`/agent-login.php`, `/index.php`, `/all-departure*.php`, `/compact_view.php`, `/package2/*`, `/newusers/*`, `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/all-visas.php`) | **End-of-Life `PHP/5.6.40` Runtime Exposed**: Every core ERP response advertises `X-Powered-By: PHP/5.6.40` (official security support ended **31 December 2018** — 8+ years unpatched across dozens of public PHP CVEs). Critically, `/flights/*` on the exact same domain already runs `PHP/8.5.14`, proving Hostinger supports modern PHP but the legacy Journey Online ERP was pinned to 5.6 for backwards compatibility. |
| **`SEC-02`** | **High** | `/all-departure-umrah.php`, `/compact_view.php` | **`43 / 43` Live Saudia Airline PNRs & Upstream Supplier Names Leaked in DOM**: Every active group ticket card embeds the real 6-character Saudia airline record locator (`data-pnr_1="<REDACTED_PNR>"`, `43` unique PNRs) and hidden `<input name="pnr_1">`, alongside the upstream consolidator's identity (`data-sup="IDARA AL HARMAIN PVT LTD"`, `data-agent="43"` / `data-sup="ROD TRAVEL"`, `data-agent="44"`) for every authenticated sub-agent. Any authenticated agent can view live group PNRs prior to paying or holding a seat. |
| **`SEC-03`** | **High** | `/agent-login.php`, `/flights/ajax_sabre_search.php`, `/flights/ajax_sabre_alt_dates.php` | **Session Fixation & Missing `SameSite` Cookie Flag**: `POST /agent-login.php` returns `0` `Set-Cookie` headers on `HTTP 302` login success, elevating the pre-authentication `PHPSESSID` without calling `session_regenerate_id(true)`. Furthermore, `PHPSESSID` sets `HttpOnly; Secure` but omits `SameSite`, permitting cross-site session riding against CSRF-less endpoints. |
| **`SEC-04`** | **High** | `/newusers/user_ledger.php` → `/newusers/ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=...&to=...` | **Unscoped Sequential Numeric IDOR Surface on Ledger PDF (Unexploited)**: The `Print Ledger` link passes the agency's raw sequential integer `acc_id` in the GET query string (`ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=Tue, 01 Dec 2026&to=Mon, 28 Dec 2026`), matching the identical Journey Online IDOR pattern audited on KPT (`users/ledpdf.php`) and UpSky. **Strictly unexploited (`0` probes against other `acc_id`s or `ledpdf.php`).** |
| **`SEC-05`** | **Medium** | `/agent-login.php`, `/newusers/change-password.php`, `/newusers/pay_payments.php`, `/newusers/my-profile.php`, `/newusers/update_query.php`, `/ajax-book1.php`, `/flights/thankyou.php` | **Zero CSRF Tokens Across All Authenticated & Auth Forms**: Every state-changing POST form — including login, password reset, password change, payment slip submission, profile update, group seat booking (`ajax-book1.php`), and Sabre PNR hold (`thankyou.php`) — lacks anti-CSRF nonces. Paired with `SameSite`-less `PHPSESSID` (`SEC-03`), authenticated agents are exposed to cross-site request forgery. |
| **`SEC-06`** | **Medium** | All `59` responses, `/robots.txt`, `/sitemap.xml` | **`Grade F` HTTP Security Headers (`1 / 6`) & Missing Crawler Files**: Only `Content-Security-Policy: upgrade-insecure-requests` is emitted; `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and strict CSP are all absent. Both `/robots.txt` and `/sitemap.xml` return `404`. |
| **`SEC-07`** | **Low** | `/index.php`, `/all-departure-umrah.php`, `/all-visas.php`, `/newusers/bank-details.php`, `/newusers/pay_payments.php` | **Third-Party Domain Hotlinking / Active Redirect & Production Test Data**: `/index.php` hotlinks `https://alsaqibtravels.com/assets/img/makkah-card.jpg`; `/all-departure-umrah.php` & `/compact_view.php` hotlink `https://b2b-kpttravels.com/assets/img/loader-plane.gif`; `/all-visas.php` hotlinks `https://flyetimad.pk/assets/img/visa.gif` and contains an active JS redirect `window.location.href = "https://agent1.pk/all-visas.php"`. Live production banking tables retain a dummy test record: **`Demo Bank | Mr Demo`** (`<REDACTED_ACCOUNT>`). |

---

## 6. Automation & Drip-Sync Authentication Profile (Lowest Friction of All 4 Live GDS Portals)

Comparing Al-Saboor against Al Ramlah's other live GDS and group-ticket portals highlights its **exceptionally low authentication friction**:

| Portal | Live GDS Engine | Auth Mechanism | 2FA / OTP | Login CAPTCHA | Pure-HTTP Cookie Jar Viable? |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **Al-Saboor (`alsaboorportal.com`)** | **Sabre GDS + Sabre NDC** (`Hold: ON`) | `POST /agent-login.php` (`ag_code`, `csemail`, `cspass`) | **NO** | **NO** (commented out) | **YES — 100% Pure HTTP!** (1 cookie jar covers both PHP 5.6 group tickets & PHP 8.5 Sabre GDS) |
| **KPT (`b2b-kpttravels.com`)** | Travelport | 2-step `/agent-login.php` + TOTP | **YES (Google Auth)** | No | Requires TOTP seed + `trust_device=1` |
| **TravelsNetwork (`travelsnetwork.pk`)** | 6-provider GDS/NDC | `POST /Agent/login` Laravel cookie (`b2_session`) | **NO** | **NO** | Yes — low friction (manual desk only; non-sync) |
| **TFC (`groups.tfctours.com`)** | IATI (8 PCCs) | SPA JWT + CDP | No | No | `tfc_flights_search` currently captures `0` APIs |

- **Operational Implementation Note for `alsaboor_mcp`**:
  1. Perform `GET /agent-login.php` to seed `PHPSESSID`, then `POST /agent-login.php` (`ag_code=3760`, `csemail`, `cspass`, `login_btn=1`) with redirect check (`302 → index.php`).
  2. Respect `Set-Cookie: PHPSESSID` updates returned by `/flights/ajax_sabre_search.php` and `/flights/ajax_sabre_alt_dates.php` in the persistent cookie jar.
  3. **NEVER call `GET /umrah_calculator.php`** during automated health checks (it returns `302 → agent-login.php?red=1` even on a healthy session, which would trigger false-positive re-login loops!). Verify session health via `GET /all-departure-umrah.php` (`200` + presence of `article.departure`) or `GET /flights/index.php` (`200` without `302 login.php`).

---

## 7. 59-Request Pacing & Responsible Capture Compliance Proof (`request-log.jsonl`)

- **Total Requests**: `59` (`51` GET, `8` POST; including `3` clean unauthenticated checks).
- **Duration & Cadence**: `2026-12-28T07:43:56.556Z` → `08:08:36.394Z` (`24.66 min`), strict **`concurrency = 1`**, average **`2.39 req/min`**, peak **`4 req/60s`**, minimum gap **`14.12s`**, median gap **`16.87s`**.
- **Zero Abuse / Zero Mutations**: `45×200`, `6×302`, `8×404`; **`0` `429`/`403`/`5xx`**, **`0` Cloudflare/CAPTCHA/OTP challenges**, **`0` retries**, and **`0` write mutations** (`ajax-book1.php`, `thankyou.php`, `ajax-sabre-pnr-action.php`, `pay_payments.php` POST, `update_query.php`, and `ledpdf.php` were strictly never called).
- **Zero Secrets Retained**: `cookies.json` deleted on disk; all live PNRs, bank account numbers/IBANs, `acc_id`, and personal phone numbers scrubbed across `raw/` and JSON summaries (`0` leaks verified).
