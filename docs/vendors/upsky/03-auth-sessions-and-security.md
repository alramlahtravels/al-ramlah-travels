# 03 — Authentication, Sessions & Security Forensics

## 1. Authentication Architecture

UpSky uses **classic stateful PHP session authentication** (`session_start()`) without JWTs, OAuth, API keys, or MFA:

- **Entrypoint**: `POST https://upsky.pk/agent-login.php` (`application/x-www-form-urlencoded`)
- **Required Fields**:
  - `ag_code` (`type="text"`, required): Alphanumeric/numeric Agency Code (`<REDACTED>`)
  - `csemail` (`type="email"`, required): Registered agency email (`<REDACTED>`)
  - `cspass` (`type="password"`, required): Agency password (`<REDACTED>`)
  - `login_btn` (submit button)
- **Password Recovery**: Secondary modal form on `/agent-login.php` (`POST /agent-login.php`, fields: `csemail`, `sendpassword`).
- **Session Enforcement**: Unauthenticated requests to `/` return `HTTP 302` with `Location: https://upsky.pk/agent-login.php?red=1`.
- **Anti-Bot / CAPTCHA Status**: Google reCAPTCHA v2 (`https://www.google.com/recaptcha/api.js`) is present in `agent-login.php` HTML **but commented out** (`<!-- <script src="...recaptcha/api.js"> -->`). No Turnstile, Cloudflare WAF challenge, or rate-limit headers were observed during paced read-only traversal.

---

## 2. Cookie, Storage & HTTP Header Telemetry

### 2.1 Cookies Observed

| Cookie Name | Domain | Path | `HttpOnly` | `Secure` | `SameSite` | Expiry | Length | Purpose |
| :--- | :--- | :--- | :-: | :-: | :-: | :--- | :-: | :--- |
| `PHPSESSID` | `upsky.pk` | `/` | **`false`** | **`false`** | `Lax` | Session (`-1`) | 32 hex chars | Primary PHP authentication session token (`<REDACTED>`). |
| `__cf_bm` | `.pexels.com` | `/` | `true` | `true` | `None` | ~30 min | 199 | Third-party Cloudflare cookie from hotlinked Pexels media on login/dashboard. |
| `_cfuvid` | `.pexels.com` | `/` | `true` | `true` | `None` | Session | 114 | Third-party Pexels session cookie. |

- **`localStorage` / `sessionStorage`**: Completely empty (`0` keys) across login, dashboard, packages, tickets, and `newusers/`. All state is server-side PHP `$_SESSION` + DOM hidden inputs.

### 2.2 Response Header Fingerprint & Missing Security Headers

Typical PHP response headers from `upsky.pk`:

```http
server: hws
platform: hostinger
alt-svc: h3=":443"; ma=86400
cache-control: no-store, no-cache, must-revalidate
pragma: no-cache
expires: Thu, 19 Nov 1981 08:52:00 GMT
content-type: text/html; charset=UTF-8
content-encoding: br
vary: Accept-Encoding
x-processing-time: 0.008
```

| Security Header | Status on `upsky.pk` | Risk Assessment |
| :--- | :--- | :--- |
| `Strict-Transport-Security` (HSTS) | **Absent** | Downgrade/SSL-strip exposure; compounded by `PHPSESSID` missing `Secure` flag. |
| `Content-Security-Policy` (CSP) | **Absent** | High XSS blast radius (and `PHPSESSID` has `HttpOnly: false`, allowing `document.cookie` theft). |
| `X-Frame-Options` | **Absent** | Clickjacking possible on booking/top-up pages. |
| `X-Content-Type-Options` | **Absent** | MIME-sniffing risk on uploaded passport/receipt attachments. |
| `Referrer-Policy` | **Absent** | Sensitive query parameters (`confirm-package-old.php?...`, `ledpdf.php?acc_id=...`) can leak via `Referer` to third-party CDNs/hotlinked hosts (`flywingsagent.com`, `pexels.com`, `tripcdn.com`). |
| `Permissions-Policy` | **Absent** | No browser feature restrictions. |
| CSRF Tokens | **Absent** | Zero CSRF tokens observed on login, password change, profile update, payment top-up, package checkout, or group-ticket booking forms. |

---

## 3. High-Severity Application Security Findings (Read-Only Observation)

> All findings below were discovered strictly via passive HTML/JS inspection of authenticated GET responses — zero exploitation or mutating requests were attempted.

### Finding 1 — Massive Wholesale Cost, Supplier Identity & Live PNR Leakage in HTML Hidden Inputs (Critical)
1. **`package2/confirm-package-old.php`** embeds **141–165 hidden `<input>` tags** (`90–102` distinct field names, verified across 9 sampled packages) containing UpSky's confidential back-office economics directly in the agent-facing HTML:
   - Live airline group PNR (`name="pnr"`, redacted as `<REDACTED_PNR>`), plus internal UpSky staff creator ID (`name="agent_id"`, `<REDACTED>`) and staff creator full name (`name="agent_name"`, `<REDACTED_STAFF_NAME>`)
   - **10+ Upstream Supplier Accounting IDs & Names** (`supplier_acc_id`, `supplier_acc_name`, `supplier_acc_id_h[]`, `supplier_acc_id_v`, `supplier_acc_id_t[]`: `AIRSIAL ID EMD` [`5014`], `SIX SIGMA LAHORE` [`642`], `IMRAN MATCHLESS LAHORE SUB ACCOUNT` [`690`], `SAFR E IBADAT TRAVEL (HOTEL SUPP)` [`5501`], `Karam Al Hejaz Hotel Supplier 1448 H` [`8005`], `SAFEER SAKNI 1` [`7997`], `FIRDOUS 4 HOTEL MADINA` [`6409`], `MATHER AL JEWAR HOTEL` [`8440`], `JADDA AL KHALIL / LULU TAWHEED HOTEL MAKKAH (SAFR E IBADAT)` [`8452`], `Makkah Transport Co` [`0`], `VIP Luxury Transport` [`0`])
   - Exact air ticket buying cost vs selling price (`group_price=170000` vs `s_price=180000–182000`; `price_infants=30000` vs `s_price_infants=35000`)
   - Exact per-leg hotel buying SAR rate (`buying_per[]`, from `45 SAR/night` shuttle up to `425 SAR/night` 200m Madinah), exchange rate (`df_roe=75` or `76`), and PKR buying vs selling (`buying_price[]` vs `selling_price[]`)
   - Exact visa buying SAR/PKR vs selling (`visa_buy_price=520–550`, `visa_buy_roe=75–76`, `visa_buy_pkr=39520–41525` vs `visa_sell_pkr=40125–41250`; `inf_buying_pkr=34960` vs `inf_selling_pkr=37000`).
2. **`all-departure-umrah.php` (Group Tickets V1) & `ajax_view_detail.php`** expose live airline PNRs (`data-pnr_1="<REDACTED_PNR>"`), upstream seat consolidator code (`data-sup="MAHAM"` on both Saudia & Airblue), and UpSky's internal ticket buying costs (`data-adult_pkr=175000–179000`, `data-child_pkr=155000–159000`, `data-infant_pkr=27999–28000`) on **46 out of 46** live flights.
3. **`umrah_calculator.php` & `trate.php`** expose wholesale buying vs selling rates (`data-adult-buy` vs `data-adult-sell` in visa `<option>`s; `{"rate":"500.00","selling_rate":"600"}` and `{"rate":"25000.00","selling_rate":"40000"}` in `trate.php` JSON).
4. **`ajax_api_call.php` Upstream Auth Error Leakage**: Read-only `POST /ajax_api_call.php` (`test=for seats slot`) leaks raw upstream partner error JSON `{"error":"Invalid token."}` directly to the client.

### Finding 2 — Client-Controlled Pricing Trust Boundary (High)
- On `package2/index.php`, clicking any room tier executes:
  ```js
  window.location.href = `confirm-package-old.php?package_id=${packageId}&hotel_id=${hotelid}&room_type=${roomType}&price=${total}&entry_no=${entry_no}`;
  ```
- `confirm-package-old.php` echoes the URL query parameter `price` directly into both `<input type="hidden" name="price" value="...">`, `<input type="hidden" name="final_price" value="...">`, and inline JS `let price = <param>;`, and submits the entire cost/selling breakdown back from the client browser on `POST`. (Whether the server-side POST handler re-validates `price` against MySQL was intentionally **not** tested due to strict read-only rules, but passing `price` and `buying_price[]` via client form inputs is a classic parameter-tampering anti-pattern.)

### Finding 3 — Predictable Account Identifier on Printable Ledger (IDOR Risk)
- `newusers/user_ledger.php` links to `newusers/ledpdf.php?acc_id=<REDACTED_ACC_ID>&from=Tue,%2001%20Dec%202026&to=Mon,%2021%20Dec%202026`.
- Relying on a GET-supplied numeric `acc_id` rather than solely `$_SESSION['acc_id']` creates a potential horizontal IDOR surface if `ledpdf.php` fails to assert `$_GET['acc_id'] == $_SESSION['acc_id']` *(not probed against other IDs per strict read-only/access-control rules)*.

### Finding 4 — Admin-Only Modal & PHP Source Snippets Leaked in Agent DOM
- `newusers/user_ledger.php` renders a hidden admin payment-posting modal (`#exampleModal` with `voucher_id`, `agent_id`, `trash` [`Un-Posted`/`Posted`], `update_pay`).
- `package2/confirm-package-old.php` leaks raw PHP short-echo template expressions inside malformed HTML comments (`--><?//= $room['triple_total'] ?><!--`, `--><?//= $mh['buying_pkr'] ?><!--`).
- `package/index.php` loads the logo over insecure `http://upsky.pk/assets/assets-new/img/upsky-logo.png` (mixed content).

### Finding 5 — `PHPSESSID` Session Hygiene
- `PHPSESSID` is issued with `httpOnly: false` and `secure: false`, and our multi-phase testing confirmed session timeouts/invalidations happen cleanly on idle expiry (prompting a redirect back to `agent-login.php`), but session fixation protection should be verified by anyone cloning the system (always call `session_regenerate_id(true)` on login).
