# 03 — Authentication, Sessions, WAF Headers & Security Forensics

> **Responsible Read-Only Audit Notice**: All findings below were observed passively during our `65`-request serialized read-only capture (`2026-12-22 UTC`). Zero destructive tests, zero booking/hold mutations, zero credential brute-forcing, zero IDOR tampering, and zero exploitation of leaked PNRs were performed. Every real credential, session cookie, CSRF token, Google Maps API key, personal agent name/email, and all `11,574` leaked PNRs were scrubbed/redacted (`<REDACTED_*>`) before writing any documentation.

---

## 1. Authentication & Session Architecture (`skypass.pk` vs `skypassair.com`)

### 1.1 `skypass.pk` Laravel Authentication Flow

- **Login Route**: `GET /login` → `POST /login` (`#main_author_form`), standard Laravel session authentication submitting `_token` (CSRF), `email`, `password`, and optional `remember` checkbox.
- **Anti-Automation Friction**: **Zero CAPTCHA** (`reCAPTCHA`/`Turnstile`/`hCaptcha` absent) and **zero 2FA/TOTP** (unlike KPT Travels' mandatory Google Authenticator TOTP). `POST /login` returns `HTTP 302 Found` with `Location: https://skypass.pk/agent-dashboard` and sets rotated `XSRF-TOKEN` and `skypass_travel_tours_session` cookies.
- **Guest Middleware Redirects**: Authenticated requests to `/register` or `/forgot-password` return `HTTP 302` → `https://skypass.pk/dashboard`.
- **Logout**: `GET /logout` (not CSRF-protected POST; never invoked mid-audit).

### 1.2 Session Cookie Forensics (Critical `Secure` Flag Contrast)

| Domain | Cookie Name | Length | Lifetime (`Max-Age`) | `HttpOnly` | **`Secure`** | `SameSite` | Security Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`skypass.pk`** | `skypass_travel_tours_session` | `342` B (Laravel encrypted) | `7200s` (`2h`) | Yes | **MISSING** | `Lax` | **HIGH (`SEC-02`)**: Session cookie can leak over plaintext HTTP downgrade or misconfigured links. |
| **`skypass.pk`** | `XSRF-TOKEN` | `342` B (Laravel encrypted) | `7200s` (`2h`) | No *(by design)* | **MISSING** | `Lax` | **HIGH (`SEC-02`)**: Missing `Secure` flag over HTTPS. |
| **`www.skypassair.com`** | `b2_session` | `342` B (Laravel encrypted) | `7200s` (`2h`) | Yes | **Yes** | `Lax` | Properly secured (`Secure` + `HttpOnly` + `SameSite=Lax`). |
| **`www.skypassair.com`** | `XSRF-TOKEN` | `342` B (Laravel encrypted) | `7200s` (`2h`) | No *(by design)* | **Yes** | `Lax` | Properly secured (`Secure` + `SameSite=Lax`). |

---

## 2. WAF, Edge Infrastructure & HTTP Security Headers Comparison

Comparing captured `.meta.json` response headers across all `60` `skypass.pk` responses and `5` `www.skypassair.com` responses reveals both the distinct infrastructure stacks and the missing defensive headers:

| Header / Attribute | `https://skypass.pk` (`Sucuri/Cloudproxy`) | `https://www.skypassair.com` (Hostinger `hcdn`) |
| :--- | :--- | :--- |
| **`server` / Edge WAF** | **`Sucuri/Cloudproxy`** (`x-sucuri-id: 18012`, `x-sucuri-cache: MISS \| BYPASS`) | **`hcdn`** (`platform: hostinger`, `panel: hpanel`, `x-hcdn-cache-status: DYNAMIC`) |
| **Runtime Fingerprints** | None (`X-Powered-By` stripped by Sucuri) | **`x-powered-by: PHP/8.3.38`** (leaks exact PHP patch version) |
| **Transport & Compression** | HTTP/3 (`alt-svc: h3=":443"; ma=86400`), Brotli (`br`) | HTTP/3 (`alt-svc: h3=":443"; ma=86400`), Brotli (`br`) |
| **`Strict-Transport-Security` (HSTS)** | **Missing** | **Missing** |
| **`Content-Security-Policy` (CSP)** | Weak directive only: **`upgrade-insecure-requests;`** (zero `default-src`/`script-src`) | Weak directive only: **`upgrade-insecure-requests`** (zero `default-src`/`script-src`) |
| **`X-Frame-Options`** | **`SAMEORIGIN`** | **Missing** |
| **`X-Content-Type-Options`** | **`nosniff`** | **Missing** |
| **`Referrer-Policy`** | **Missing** | **Missing** |
| **`Permissions-Policy`** | **Missing** | **Missing** |
| **Cache-Control** | Duplicated malformed value: `max-age=0, must-revalidate, no-cache, no-store, private, private, no-store, no-cache, must-revalidate` + `pragma: no-cache, no-cache` | Clean `no-cache, private` |
| **Effective Header Score** | **`2.5 / 6` (`Grade D`)** | **`0.5 / 6` (`Grade F`)** |

- **Sucuri WAF Behavior Under Audit Pacing**: Across `60` serialized requests (`minGapSec = 16.07s`, peak `4 req/60s`), `Sucuri/Cloudproxy` returned **`0` challenges, `0` `403` blocks, and `0` `429` throttles**. However, because Sucuri actively guards `skypass.pk`, any future automated sync **MUST** remain strictly serialized (`concurrency = 1`, `<= 5 req/min`, jittered `15–20s` gaps) and obey zero-retry cooldowns on `403`/`429`.

---

## 3. Deep Dive on Critical Security & Obfuscation Failures (`skypass.pk`)

### 3.1 CRITICAL `SEC-01` — Unscoped Platform-Wide Leak of `11,574` PNRs (`524 KB`) Inside HTML Comments

On **every single one of the `7` authenticated booking list routes** (`/agents/agent-all-pending`, `/agents/agent-on-hold-partial`, `/agents/agent-all-on-hold`, `/agents/agent-credit-given`, `/agents/agent-all-on-confirm`, `/agents/agent-all-on-cancelled`, and `/agents/all-on-hold-bookings`), the server returned **`571,178–571,184 B`** of HTML for an agent account with **`0` bookings**.

Forensic inspection revealed that a developer attempted to disable the `pnr_num` filter dropdown by wrapping it in an **HTML comment (`<!-- ... -->`) instead of a Blade server-side comment (`{{-- ... --}}`)**:

```html
<!--    <select class="form-select bg_input" id="pnr_num" name="pnr_num">
<!-- [REDACTED_11574_PLATFORM_PNRS_FOR_PRIVACY_SEE_SECURITY_FINDING] -->
</select>-->
```

- **Root Cause**: The Laravel controller still executes an **unscoped database query** (missing `->where('agent_id', auth()->id())`) fetching **`11,574` live/historical PNRs across all agencies on the entire platform** and renders every `<option>` tag inside the HTML comment before delivering `524,662 B` (`524 KB`) of cross-tenant PNR data in plaintext to every logged-in agent (`571,179 B` raw → `46,517 B` after scrubbing).
- **Privacy Handling**: All `11,574` PNRs were immediately scrubbed from local capture files; zero real PNRs are stored in captures, logs, or documentation.

### 3.2 Broken Security-by-Obscurity: Encrypted URL IDs vs Plaintext `ticket_id`, `open_seats_slot` & `var av`

- On `/agents/book-group-tickets`, SkyPass obfuscates ticket IDs by passing Laravel `Crypt::encrypt()` payloads in URLs (`/agents/book-tickets/booking-details/eyJpdiI6...`, JSON `{iv, value, mac, tag}`).
- Yet the instant the page loads, `booking-details/<encryptedId>` exposes all underlying database keys in plaintext HTML and inline JavaScript:
  - Hidden `<input type="hidden" name="ticket_id" value="14362">` (the exact integer `group_id` scraped by SAER `portal_6a47f3cfcb7e30814815e0c8`).
  - Inline JS `group_id: '14362'` and `open_seats_slot: '31638'` inside both `POST /agents/check-seats-available` and `POST /agents/release-seats`.
  - Inline JS `var av = Number(35);`, `var seats_policy = Number(0);`, `var agent_overbooking = Number(0);`, `var max_child = Number(0);`, plus commented-out `// var childPriceInput = '184000'; // var infantsPriceInput = '35000';`.

### 3.3 Broken Client-Side DevTools / F12 Blocker (`24 / 24` Auth Pages)

Every authenticated page embeds `<body data-barba="wrapper" class="admin" oncontextmenu="return false;">` plus an inline `544 B` keydown handler:

```js
document.onkeydown = (e) => {
    if (e.key == 123) { e.preventDefault(); }            // BUG: e.key is "F12", never 123!
    if (e.ctrlKey && e.shiftKey && e.key == 'I') { e.preventDefault(); }
    if (e.ctrlKey && e.shiftKey && e.key == 'C') { e.preventDefault(); }
    if (e.ctrlKey && e.shiftKey && e.key == 'J') { e.preventDefault(); }
    if (e.ctrlKey && e.key == 'U') { e.preventDefault(); } // BUG: lowercase 'u' bypasses!
};
```

Because modern browsers return `e.key === "F12"` (not numeric `keyCode` `123`) and lowercase `'u'` for `Ctrl+U`, the blocker fails even against basic keyboard shortcuts — while offering zero protection against HTTP clients or DevTools menu access.

---

## 4. Complete Verified Security Findings Registry (`SEC-01` – `SEC-10`)

| ID | Severity | Host & Affected Route(s) | Forensic Evidence (All Secrets/PNRs Redacted) |
| :--- | :---: | :--- | :--- |
| **`SEC-01`** | **Critical** | `skypass.pk` — all `7` booking list pages (`/agents/agent-all-pending`, `agent-on-hold-partial`, `agent-all-on-hold`, `agent-credit-given`, `agent-all-on-confirm`, `agent-all-on-cancelled`, `all-on-hold-bookings`) | **Cross-Tenant Platform-Wide PNR Leak (`11,574` PNRs / `524 KB` per page)**: An HTML-commented (`<!-- <select name="pnr_num"> ... -->`) dropdown executes an unscoped query across all tenants and streams `11,574` PNRs to any authenticated agent, including a zero-booking account (scrubbed locally). |
| **`SEC-02`** | **High** | `skypass.pk` — all authenticated & unauthenticated responses (`60/60`) | **Missing `Secure` Flag on Session & XSRF Cookies Over HTTPS**: Both `skypass_travel_tours_session` (`HttpOnly; SameSite=Lax`) and `XSRF-TOKEN` (`SameSite=Lax`) omit the `Secure` attribute, enabling cookie disclosure on any HTTP downgrade (contrast: `skypassair.com` correctly sets `Secure` on both). |
| **`SEC-03`** | **High** | `skypass.pk` (`2.5/6`) & `skypassair.com` (`0.5/6`) | **Missing HSTS, Strict CSP, `Referrer-Policy` & `Permissions-Policy`**: Neither domain sends `Strict-Transport-Security` (compounding `SEC-02`'s missing `Secure` cookie flag) or a restrictive CSP (`upgrade-insecure-requests` only). `skypassair.com` also omits `X-Frame-Options` and `X-Content-Type-Options` and leaks `x-powered-by: PHP/8.3.38`. |
| **`SEC-04`** | **High** | `skypass.pk` — `/agents/book-tickets/booking-details/<encryptedId>` (`POST /agents/check-seats-available` & `/agents/release-seats`) | **Unbounded Seat Soft-Hold DoS / Resource Exhaustion Surface (Unexploited)**: Any authenticated agent triggering `POST /agents/check-seats-available` with plaintext `{ group_id, open_seats_slot, quantity }` locks wholesale seats for `2 × quantity` minutes (e.g., `35` seats = `70` min hold); if `release-seats` is never called, real inventory stays locked. **Strictly never called during audit.** |
| **`SEC-05`** | **Medium** | `skypass.pk` — `/agents/book-umrah-packages-api/booking-details/{tier}/{package_oid}/{group_oid}/{total_seats}` | **Client-Supplied `total_seats` in URL Path & Hidden Form Input**: Seat capacity (`21`, `9`, etc.) is passed directly as the 4th URL path segment and echoed verbatim into `<input type="hidden" name="total_seats">` and client-side JS seat-limit validation (potential capacity-check tampering if not re-verified server-side; **never tested**). |
| **`SEC-06`** | **Medium** | `skypass.pk` — all `24` captured authenticated pages | **Hardcoded Google Maps JavaScript API Key Embedded Globally**: Every authenticated Blade page loads `https://maps.googleapis.com/maps/api/js?key=<REDACTED_GMAPS_KEY>` in the shared layout even though zero agent pages render an interactive Google Map, risking quota abuse if HTTP-referrer restrictions are misconfigured. |
| **`SEC-07`** | **Medium** | `skypass.pk` — `/login`, `/register`, `/logout`, all `24` auth pages | **Zero Login CAPTCHA / Zero 2FA & Unprotected `GET /logout` + Inline CSRF Exposure**: `/login` lacks rate-limit CAPTCHA and 2FA; `/logout` is a bare `GET` link (logout CSRF); and every authenticated page duplicates the raw CSRF token across `<meta name="csrf-token">`, inline `X-CSRF-TOKEN` AJAX blocks, and hidden form inputs. |
| **`SEC-08`** | **Medium** | `skypass.pk` — `/agents/book-tickets/booking-details/<encryptedId>` | **Broken ID Obfuscation & Legacy Pricing Leakage**: Although list URLs encrypt `ticket_id` with Laravel `Crypt`, the detail page immediately exposes raw sequential integer `ticket_id`, `open_seats_slot`, live `var av`, and commented-out legacy Child/Infant wholesale rates (`childPriceInput`, `infantsPriceInput`). |
| **`SEC-09`** | **Low** | `www.skypassair.com` — `/`, `/aboutUs`, `/contactUs` | **Uncompiled Laravel Blade Directive Exposing Internal PHP Class Path**: Footer renders raw `callto:+{){ \App\Helpers\SiteHelper::website(` (curly-brace typo `{){` instead of `{{`), disclosing internal `\App\Helpers\SiteHelper` namespace and method names in public HTML. |
| **`SEC-10`** | **Low** | `skypass.pk` — all `24` auth pages + `/contact` | **Ineffective Anti-DevTools Script & Third-Party Form Action Contamination**: `onkeydown` checks `e.key == 123` (never true for `"F12"`) and case-sensitive `'U'` alongside `oncontextmenu="return false;"`; meanwhile public `/contact` submits `#contact_form_content` to external template domain `https://andit.co/projects/html/and-tour/demo/!#`. |

---

## 5. 65-Request Pacing & Responsible Capture Compliance Proof (`meta/pacing-audit.json`)

- **Total Live Requests**: **`65`** (`60` on `skypass.pk`: `52` GET + `8` POST [`1` login + `7` read-only `/agents/filter-groups`], spanning `22.45 min` [`1,346.98s`]; plus `5` public read-only GETs on `www.skypassair.com`, spanning `34.89s`).
- **Strict Serialization & Rate Caps**:
  - `concurrencyVerified = 1` (zero overlapping requests).
  - `skypass.pk`: `minGapSec = 16.07s`, `p25 = 17.33s`, `median = 18.68s`, `p75 = 20.60s`, `max = 99.59s`, `mean = 22.83s`; `avgReqPerMin = 2.67`, `maxRequestsInAny60sWindow = 4` (strictly `<= 5/min`).
  - `www.skypassair.com`: `minGapSec = 7.59s`, `median = 9.22s`, `max = 9.46s`, `0` login attempts.
- **Zero Abuse & Zero Hygiene Leaks**: `forbiddenHostRequestsCount = 0`, `blockOrErrorStatusesCount = 0` (`0` HTTP `429`/`403`/`5xx`/WAF challenges), `0` write mutations (`check-seats-available`, `release-seats`, `submit-ticket-booking`, `cancel_booking`, `adjust_payment_booking` never invoked). Ephemeral `.creds.local.json`, `.session.local.json`, and `.pacing-state.local.json` deleted; `hygieneAudit.leaks = []`.
