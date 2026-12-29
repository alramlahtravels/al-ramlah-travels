# 03 — Authentication, Sessions & Critical Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed passively during our `69`-request read-only forensic capture (`2026-12-28 UTC`). Zero destructive tests, zero IDOR probes against other tenants, zero price/PNR tampering submissions, zero booking/hold mutations, zero CSRF exploits, zero bot-gate bypasses (stopped cleanly on Bluehost `409`), and zero credential brute-force attempts were performed. All passwords, session cookies, live 6-char airline PNRs, bank account numbers/IBANs, `acc_id` values, and personal mobile numbers are strictly redacted (`<REDACTED_*>`) throughout.

---

## 1. Password-Only Authentication Flow (`POST /agent-login.php`)

Unlike KPT Travels (mandatory Google Authenticator TOTP 2FA) and Al-Saboor (which requires `ag_code` alongside email/password), **Amaar Shoaib (`https://amaarshoaibtoursportal.com/agent-login.php`) enforces a minimal single-step email + password login** — omitting the agent code field entirely despite issuing assigned Agent Code `1010`, and shipping **zero 2FA/OTP**, **zero login CAPTCHA**, **zero registration CAPTCHA**, and **zero CSRF protection**:

### 1.1 Login & Onboarding Form Specifications

| Form / Endpoint | Parameters | Required | Security Controls Observed |
| :--- | :--- | :---: | :--- |
| **Agent Login** (`POST /agent-login.php`) | `csemail` (`email`), `cspass` (`password`), `login_btn` (`submit`) | All | **NO `ag_code` field** (even though Agent Code `1010` is assigned); **NO 2FA/OTP**; **NO CAPTCHA**; **NO CSRF token**. Returns `HTTP 302` (`Location: index.php`, `0 B`, `806 ms`) with **`0` `Set-Cookie` headers**. |
| **Forgot Password** (`POST /agent-login.php`) | `csemail` (`email`), `sendpassword` (`submit`) | All | **NO CAPTCHA**; **NO CSRF token** (never invoked). |
| **Agent Registration** (`GET /agent-registration-new.php`, unauth) | `agency_name`, `email`, `contact_name`, `country_code` (`239` options), `csphno` (`number`), `city`, `full_addrss`, `registration_btn` | All | **NO Google reCAPTCHA** (unlike Al-Saboor, which enforces reCAPTCHA on registration); **NO CSRF token** (never submitted). Returns `302 → index.php` while authenticated. |
| **Change Password** (`POST /newusers/change-password.php`) | `oldpass` (`password`), `newpass` (**`type="text"`!**), `repass` (**`type="text"`!**), `change_pas` | All | **NO CSRF token**; `newpass` and `repass` inputs render as plaintext `type="text"` instead of `type="password"` (shoulder-surfing / browser-history exposure; never submitted). |

---

## 2. Session Fixation, Zero Cookie Flags & Bluehost Shared Runtime Forensics

Inspecting `Set-Cookie` and server response headers across all `69` captures exposes **the weakest session cookie posture of all audited Journey Online portals**:

| Attribute / Behavior | Amaar Shoaib (`amaarshoaibtoursportal.com`) | Al-Saboor (`alsaboorportal.com`) | Best Practice |
| :--- | :---: | :---: | :---: |
| **Session Cookie Name** | `PHPSESSID` (`Path=/`) | `PHPSESSID` (`Path=/`) | `__Host-` prefix |
| **`HttpOnly` Flag** | **MISSING (`false`)** — readable by `document.cookie` & any XSS / compromised 3rd-party JS (`agent1.pk`!) | Present (`true`) | **Required** |
| **`Secure` Flag** | **MISSING (`false`)** — transmissible over cleartext HTTP (compounded by HTTP mixed-content `jqueryui/1.8`!) | Present (`true`) | **Required** |
| **`SameSite` Flag** | **MISSING (`null`)** — sent on cross-site requests to CSRF-less forms | Missing (`null`) | `Lax` or `Strict` |
| **Session Rotation on Login** | **NO — Session Fixation Confirmed!** (`PHPSESSID` SHA-256 prefix `5aab692f2c5b` issued on initial `GET /` remains unchanged post-login `POST /agent-login.php` with `0` `Set-Cookie` headers) | NO (Session Fixation) | **Required (`session_regenerate_id(true)`)** |
| **Hosting Runtime** | **Bluehost Shared Hosting** (`host-header: c2hhcmVkLmJsdWVob3N0LmNvbQ==` → `shared.bluehost.com`, `Server: Apache`, `X-Powered-By` stripped; single PHP runtime across `/`, `/newusers/`, and `/flights/` — mid-render `HTTP 500` on `/newusers/index.php` indicates PHP 8 strict `Error`/`mysqli_sql_exception`) | Hostinger Dual-PHP (`5.6.40` + `8.5.14`) | Hardened single modern PHP 8.x |

> [!CAUTION]
> **COMPOUNDING CRITICAL RISK (`HttpOnly=false` + Live External `agent1.pk` JS Execution)**:
> Because `PHPSESSID` lacks `HttpOnly` (`AST-SEC-03`), **every page under `/flights/*` executes 6 live JavaScript files hosted externally on `https://agent1.pk/flight/assets/js/*` (`AST-SEC-06`)** with full read access to `document.cookie`! Any compromise or takeover of `agent1.pk` immediately grants full session hijacking across Amaar Shoaib's B2B ERP and live Sabre GDS ticketing portal.

---

## 3. Unauthenticated Access Boundaries — CRITICAL `302` Missing-`exit;` Body Leaks (`AST-SEC-01`)

Four clean unauthenticated boundary tests (fresh zero-cookie context, zero retries) uncovered **two severe server-side authorization bugs** where PHP emits `header("Location: ...")` (`HTTP 302`) but **forgets to call `exit;`**, allowing the entire downstream HTML template and MySQL inventory query to render and stream to unauthenticated clients in the `302` response body!

| Test Target (Zero Cookies) | HTTP Status | `Location` Header | Response Body Bytes | Unauth Data Exposed | Verdict |
| :--- | :---: | :--- | --: | :--- | :---: |
| **`GET /airline-groups.php`** | **`302`** | `agent-login.php` | **`288,895 B`** | **ALL `27` live Saudia Umrah blocks**, `54` `data-sup="ALTAQWA TRAVELS"` tags, wholesale `data-price` buying costs, selling `data-category` / visible PKR prices, flight numbers, dates, and live seat counts! (`0` live PNRs on this specific route) | **CRITICAL `302` BODY LEAK (`AST-SEC-01`)** |
| **`GET /newusers/user_ledger.php`** | **`302`** | `https://amaarshoaibtoursportal.com/agent-login.php?red=1` | **`23,089 B`** | **Full AdminLTE ledger HTML shell**, navigation links, forms, DataTables markup, and `ledpdf.php` link structure (`0` financial rows rendered because session is empty) | **HIGH `302` BODY LEAK (`AST-SEC-01`)** |
| `GET /umrah-group-booking.php` | `302` | `agent-login.php` | **`1 B`** | `0` bytes of inventory (`0` unauth PNR leak) | **Properly gated (`exit;` called)** |
| `GET /flights/` | `302` | `agent-login.php` | **`1 B`** | `0` bytes of Sabre search interface | **Properly gated (`exit;` called)** |
| `GET /agent-registration-new.php` | `200` | *(none)* | `57,414 B` | Public agent registration form (no CAPTCHA, no CSRF) | Intentionally public |

- **Bluehost `HTTP 409` Anti-Bot JS Gate (`/contact-us.php`)**: Requesting `GET /contact-us.php` returned **`HTTP 409 Conflict`** (`83 B`, `content-type: text/html; charset=iso-8859-1`):
  ```html
  <script>document.cookie = "humans_21909=1"; document.location.reload(true)</script>
  ```
  Per strictly read-only, anti-bypass audit rules, this challenge was **NOT solved, bypassed, or retried**. No other route out of the `69` requests triggered Bluehost's `409` gate.

---

## 4. HTTP Security Header Audit (`0 / 6` = Grade F) & `.htaccess` Soft-404 Hygiene

Captured HTTP response headers across all `69` live requests confirm **`0` of `6` standard security headers** are emitted by Bluehost Apache (`Server: Apache`, `host-header: c2hhcmVkLmJsdWVob3N0LmNvbQ==` → Base64 for `shared.bluehost.com`):

| HTTP Security Header | Observed Status on `amaarshoaibtoursportal.com` | Risk / Impact |
| :--- | :---: | :--- |
| **`Strict-Transport-Security` (HSTS)** | **Missing** | Vulnerable to SSL-stripping downgrade (compounded by `Secure=false` `PHPSESSID`). |
| **`Content-Security-Policy` (CSP)** | **Missing** | Zero defense against XSS, inline script injection, clickjacking, or unauthorized external script loads (`agent1.pk`). |
| **`X-Frame-Options`** | **Missing** | Full clickjacking exposure on booking, payment slip, and password forms. |
| **`X-Content-Type-Options`** | **Missing** | MIME-sniffing risk on uploaded deposit slips (`/newusers/pay_payments.php`). |
| **`Referrer-Policy`** | **Missing** | Query parameters (`make-booking.php?id=...`, `booking_detail.php?bk_id=...`, `ledpdf.php?acc_id=...`) can leak via `Referer` headers to the `24` external third-party hosts! |
| **`Permissions-Policy`** | **Missing** | Browser feature policies unrestricted. |
| **Security Score / Grade** | **`0 / 6` (`Grade F`)** | Worse than Al-Saboor (`1/6`); zero security headers on any route. |
| **Info Disclosure & Caching** | `Server: Apache`, `host-header: c2hhcmVkLmJsdWVob3N0LmNvbQ==` (`shared.bluehost.com`), `Cache-Control: no-store, no-cache, must-revalidate`, `Expires: Thu, 19 Nov 1981 08:52:00 GMT` | Exposes Bluehost shared-hosting substrate (`X-Powered-By` stripped). |

- **`.htaccess` Soft-404 Crawler Masking**: Requests to `/robots.txt`, `/sitemap.xml`, `/umrah-packages.php`, `/package2/index.php`, `/package/index.php`, `/flights/users/index.php`, and `/newusers/credit-history.php` all return **`HTTP 200 OK`** with byte-identical `/index.php` (`46,395 B`) instead of `404 Not Found`. Scrapers MUST NOT treat `HTTP 200` as proof of route existence without asserting page-specific DOM markers!

---

## 5. Verified Security Findings Registry (`AST-SEC-01` – `AST-SEC-07`)

| ID | Severity | Affected Route(s) | Forensic Evidence (All Sensitive Values Redacted) |
| :--- | :---: | :--- | :--- |
| **`AST-SEC-01`** | **CRITICAL** | `/airline-groups.php` (`302` + `288,895 B`), `/newusers/user_ledger.php` (`302` + `23,089 B`) | **Missing `exit;` After `header("Location:")` Leaks Full Inventory & Ledger Shell Unauthenticated**: Any HTTP client ignoring `302` redirects (`curl` without `-L`) receives all `27` live Saudia blocks, `54` `ALTAQWA TRAVELS` tags, wholesale buying costs, and selling prices without credentials on `/airline-groups.php`, plus the full AdminLTE ledger HTML shell on `/newusers/user_ledger.php`. |
| **`AST-SEC-02`** | **CRITICAL** | `/umrah-group-booking.php`, `/all-groups.php`, `/all-departure-umrah.php`, `/make-booking.php` | **Live 6-Character Saudia PNRs & Wholesale Costs Leaked in Authenticated DOM**: All `27 / 27` active blocks expose live 6-char Saudia airline PNRs (`data-pnr_1="<REDACTED_PNR>"`), wholesale buying costs (`data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`), and upstream consolidator identity (`data-sup="ALTAQWA TRAVELS"`, `agentId=53`). `/make-booking.php` additionally echoes `pnr_1`, `adult_price`, `child_price`, and `infant_price` as hidden `<form>` inputs. |
| **`AST-SEC-03`** | **HIGH** | `/`, `/agent-login.php`, all authenticated routes | **Session Fixation & Zero Cookie Security Flags on `PHPSESSID`**: Pre-authentication `PHPSESSID` (SHA-256 prefix `5aab692f2c5b`) is **not rotated** on `POST /agent-login.php` (`0` `Set-Cookie` headers), and the cookie omits **`HttpOnly`**, **`Secure`**, and **`SameSite`** (`Path=/` only). |
| **`AST-SEC-04`** | **HIGH** | `/make-booking.php`, `/ajax-book1.php`, `/flights/booking_detail.php` → `thankyou.php` / `thankyou_ndc.php` | **Client-Side Price, Agent ID & PNR Trust Without CSRF**: `/make-booking.php` posts editable hidden inputs (`adult_price`, `child_price`, `infant_price`, `s_currency`, `seats`, `agent_id=1010`, `pnr_1=<REDACTED_PNR>`, `group_id`) with zero CSRF token (never tampered/submitted). Similarly, `/flights/booking_detail.php` submits hidden fare/cabin/offer inputs without CSRF. |
| **`AST-SEC-05`** | **MEDIUM** | All `69` responses, `/agent-login.php`, `/agent-registration-new.php`, `/newusers/*` | **`Grade F` (`0 / 6`) HTTP Security Headers & Zero Auth/Registration Anti-Automation**: Zero standard security headers; zero 2FA/OTP; zero login or registration CAPTCHA; zero CSRF tokens across all forms; plaintext `type="text"` new-password fields on `/newusers/change-password.php`; Bluehost `409 humans_21909=1` gate only observed on `/contact-us.php`. |
| **`AST-SEC-06`** | **MEDIUM** | `/flights/*`, `/all-visas.php`, `/all-departure-umrah.php`, `/compact_view.php`, `/about-us.php` | **Third-Party Script Execution & Cross-Domain Redirects from `7` External Agencies**: `/flights/*` executes `6` live external JS files from `https://agent1.pk/flight/assets/js/*` (plus cleartext `http://ajax.googleapis.com/ajax/libs/jqueryui/1.8/jquery-ui.min.js`) alongside an `HttpOnly=false` session cookie! `/all-visas.php` executes `4` live redirects to `https://agent1.pk/all-visas.php`; `/flights/snrd.php` contains live redirects to `razzartravel.com` and `aryantravelagency.com` plus `113` hotlinks to `faizantravels.pk`. |
| **`AST-SEC-07`** | **MEDIUM** | `/umrah_calculator.php`, `POST /trate.php`, `/newusers/user_ledger.php` (`ledpdf.php`) | **Wholesale Buying Rates Leaked in Calculator DOM & Transport AJAX (+ Ledger PDF Parameter)**: `/umrah_calculator.php` exposes `data-adult-buy="485"` vs `data-adult-sell="500"` SAR; `POST /trate.php` returns `{"rate":"65.00","selling_rate":"85"}` SAR. `/newusers/user_ledger.php` embeds the Journey Online `ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=...&to=...` export URL pattern (empty `acc_id=` on our `0 Cr` ledger; strictly unprobed). |

---

## 6. Automation & Drip-Sync Authentication Profile (5-Portal Live GDS Comparison)

| Portal | Live GDS Engine | Auth Mechanism | 2FA / OTP | Login CAPTCHA | Pure-HTTP Cookie Jar Viable? |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Amaar Shoaib (`amaarshoaibtoursportal.com`)** | **Sabre GDS + Sabre NDC** *(EDIFACT clean; NDC `snrd.php` broken!)* | `POST /agent-login.php` (`csemail`, `cspass` — **no `ag_code`**) | **NO** | **NO** | **YES — 100% Pure HTTP!** (Single PHP runtime; 1 cookie jar covers group tickets + `/flights/`) |
| **Al-Saboor (`alsaboorportal.com`)** | **Sabre GDS + Sabre NDC** (`Hold: ON`, clean NDC!) | `POST /agent-login.php` (`ag_code`, `csemail`, `cspass`) | **NO** | **NO** | **YES — 100% Pure HTTP** (Strictly cleaner Sabre NDC engine than Amaar Shoaib!) |
| **KPT (`b2b-kpttravels.com`)** | Travelport | 2-step `/agent-login.php` + TOTP | **YES (Google Auth)** | No | Requires TOTP seed + `trust_device=1` |
| **TravelsNetwork (`travelsnetwork.pk`)** | 6-provider GDS/NDC | `POST /Agent/login` Laravel cookie | **NO** | **NO** | Yes (manual desk only; non-sync) |
| **TFC (`groups.tfctours.com`)** | IATI (8 PCCs) | SPA JWT + CDP | No | No | `tfc_flights_search` captures `0` APIs |

- **Operational Implementation Guards for Future `amaarshoaib_mcp` (`:8799`)**:
  1. **Always Authenticate Properly (NEVER Rely on `AST-SEC-01`)**: Seed `PHPSESSID` via `GET /agent-login.php`, authenticate via `POST /agent-login.php` (`csemail`, `cspass`, `login_btn=1`, assert `302 → index.php`), and scrape **`GET /umrah-group-booking.php`** (or `/all-departure-umrah.php`) — NEVER rely on `/airline-groups.php`'s unauthenticated `302` leak (which could be patched at any moment AND swaps `data-price`/`data-category`!).
  2. **Avoid Known Error / Gate Traps**: **NEVER hit `/newusers/index.php`** (`HTTP 500` PHP fatal) or **`/contact-us.php`** (Bluehost `HTTP 409 humans_21909=1` gate), and **ALWAYS validate DOM markers** (never assume `HTTP 200` means valid page due to `.htaccess` soft-404 rewrites returning `/index.php`).

---

## 7. 69-Request Pacing & Responsible Capture Compliance Proof

- **Total Requests**: **`69`** (`54` GET, `15` POST; including `5` clean unauthenticated checks).
- **Duration & Cadence**: `2026-12-28T09:20:06.405Z` → `09:44:37.043Z` (**`24.51 min`**), strict **`concurrency = 1`**, average **`2.82 req/min`**, peak **`4 req/60s`**, minimum gap **`14.55s`**, median gap **`17.09s`**, max gap `98.28s`.
- **Zero Abuse / Zero Mutations / Zero Bypasses**: `59×200`, `1×301`, `7×302`, `1×409` (stopped cleanly on Bluehost gate), `1×500` (stopped cleanly on PHP fatal); **`0` `429`/`403`**, **`0` Cloudflare/CAPTCHA/OTP challenges bypassed**, **`0` retries**, and **`0` write mutations** (`ajax-book1.php`, `make-booking.php` POST, `confirm-package.php`, `thankyou.php`, `thankyou_ndc.php`, `pay_payments.php` POST, `update_query.php`, and `ledpdf.php` were strictly never called).
- **Zero Secrets Retained**: Session cookie jar deleted; all passwords, cookies, live 6-char PNRs, bank account numbers/IBANs, `acc_id`, and personal mobile numbers scrubbed (`0` leaks verified).
