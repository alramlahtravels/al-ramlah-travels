# 03 — Authentication, Sessions & Security Forensics

## 1. Authentication Flow (`Login.aspx` -> `LoginVerify.aspx`)

Rahimia Group uses **ASP.NET Forms Authentication** triggered via a custom jQuery AJAX call from `/CRM/Login.aspx`:

1. User enters `#username` and `#password` inside `<form id="ctl01" action="./Login.aspx">` (note: the `<form>` is never actually posted; `#btnLogin` is a `<div class="btn">`, not `<button type="submit">`).
2. Clicking `#btnLogin` (or pressing `Enter` in `#password`) runs `$.ajax(...)` **without specifying `type: "POST"`**, causing jQuery to default to **`HTTP GET`**:
   ```http
   GET /CRM/LoginVerify.aspx?Arabic=false&username=<REDACTED_USERNAME>&password=<REDACTED_PASSWORD>&rememberme=0&dt=<JS_DATE>&TZ=<OFFSET>&dtLocalDate=DD/MM/YYYY HTTP/1.1
   Host: www.rahimiagroup.pk
   ```
   - `#` characters in the password are manually escaped via `pwd.replace(/#/g, "%23")` (other URL-reserved characters like `&` or `+` are **not** `encodeURIComponent`-escaped — a bug if passwords contain `&` or `+`!).
   - Checkbox bug: HTML defines `<input id="RememberMe" name="rememberme">`, while JS checks `$('#rememberme').is(":checked")` (lowercase ID mismatch), so `rememberme` is **always `'0'`**!
3. Server responds with plain text (`200 OK`):
   - `'success'` -> sets `ASP.NET_SessionId` + `.ASPXAUTH` cookies -> client runs `window.location.replace("/CRM/Login.aspx")` -> server sees valid `.ASPXAUTH` and responds `302` -> `/CRM/Default.aspx`.
   - String containing `'PasswordChange'` -> redirects to `Profile/ChangePassword.aspx`.
   - `'updateprofile'` -> redirects to `Profile/MyProfile.aspx`.
   - `'RegionalSettingsIssues'` -> shows `"Login Failed!"` and `#divMsgDoc`.
   - Any other string -> injected raw via `.html(...)` into `#divProgress` (reflected/stored XSS sink).
4. **Anti-Bot / MFA Posture**:
   - Zero CAPTCHA (no reCAPTCHA, hCaptcha, Cloudflare Turnstile, or image CAPTCHA).
   - `defaults = { enableGoogleAuth: false }` hardcoded in login script — zero 2FA/TOTP enforcement.
   - Zero Cloudflare WAF / Bot Management layer (direct IIS 10.0 origin).

---

## 2. Session & Cookie Forensics

Observed cookies after authentication (all raw values redacted):

| Cookie Name | Domain | Path | `Expires` | `HttpOnly` | `Secure` | `SameSite` | Observed Value Length |
|---|---|---|---|---|---|---|---:|
| `ASP.NET_SessionId` | `www.rahimiagroup.pk` | `/` | Session (`-1`) | `true` | **`false`** | `Lax` | 24 chars |
| `.ASPXAUTH` | `www.rahimiagroup.pk` | `/` | Session (`-1`) | `true` | **`false`** | `Lax` | 192 chars |

- **Storage Usage**:
  - `localStorage`: **Completely empty (`{}`)** across all inspected pages.
  - `sessionStorage`: Unused on CRM WebForms pages; on `/UMR/*` and `/TIK/*` holds temporary handoff keys `selectedUmrGroup_{oid}`, `selectedUmrGroup_roomType_{oid}`, `selectedUmrGroup_baseUrl_{oid}`, `selectedTicketGroup_{oid}`, `selectedTicketGroup_baseUrl_{oid}`.
- **Session Expiry Behavior**:
  - Legacy CRM AJAX callbacks (`DevMasterCB.aspx`, `PackageCalculatorCB.aspx`, etc.) return literal string `"{Logout}"` on expired sessions, prompting client JS to redirect to `/CRM/Login.aspx?timeout=true`.
  - Authenticated MVC `/UMR/GetUmrGroupViewData` redirects (`302` -> `/CRM/Login.aspx`) when the session expires (observed returning empty opaque response under `redirect: 'manual'`).
  - Session timeout appears relatively short (standard IIS/ASP.NET `20 minutes` sliding or idle expiration observed across multi-stage test pauses).

---

## 3. Auth-Boundary Matrix (Live Unauthenticated Verification)

Fresh zero-cookie browser context probes against live endpoints revealed an **inconsistent authorization boundary** between WebForms, MVC, and Web API controllers:

| Endpoint | Unauthenticated Result | Auth Required? | Risk Assessment |
|---|---|---|---|
| `GET /` | `302` -> `/CRM/Login.aspx` | Yes | Properly gated |
| `GET /UMR/GetUmrGroupViewData` | Redirect (`302` -> Login; 0-byte manual) | **Yes** | Properly gated |
| `GET /api/UmrGroupView` | **`200 OK` — 586,368 bytes full live JSON (all 305 packages!)** | **NO** | **HIGH — Unauthenticated B2B inventory dump** |
| `GET /api/TikGroupView` | **`200 OK` — `[]` (`application/json`, 2 bytes — Pass 2)** | **NO** | **HIGH — Unauthenticated Web API ticket inventory endpoint** |
| `GET /UMR/GetRoomTypes` | **`200 OK` — 454 bytes JSON (all 6 room types)** | **NO** | Low — lookup table exposed |
| `GET /TIK/GetTicketGroupViewData` | **`200 OK` — `[]` (`application/json`)** | **NO** | **HIGH — Ticket inventory endpoint lacks `[Authorize]`** |
| `GET /Customers/SearchCustomers` | `200 OK` — `[]` | Returns empty when unauth | Guarded on MVC (unlike `Bookings.aspx` `ddlCustomer` leak!) |
| `GET /api/help` | `404` — verbose Web API JSON error (`No type was found that matches the controller named 'help'`) | **NO** | Low — confirms `IncludeErrorDetailPolicy.Always` |
| `GET /robots.txt`, `/sitemap.xml`, `/swagger` | `404` — IIS HTML error page | **NO** | Informational |

---

## 4. Security Vulnerabilities & HTTP Header Audit

### 4.1 Observed HTTP Response Headers

Captured from `/CRM/Login.aspx`, `/CRM/Default.aspx`, `/UMR/UmrahGroups`, and `/TIK/GetTicketGroupViewData`:

```http
server: Microsoft-IIS/10.0
x-aspnet-version: 4.0.30319
x-aspnetmvc-version: 5.3
x-powered-by: ASP.NET
access-control-allow-origin: *          # On WebForms (.aspx)
access-control-allow-origin: *, *       # DUPLICATED on MVC (/UMR/*, /TIK/*)!
cache-control: private
content-encoding: gzip
vary: Accept-Encoding
```

**Missing Security Headers**:
- No `Strict-Transport-Security` (HSTS)
- No `Content-Security-Policy` (CSP)
- No `X-Frame-Options` (Clickjacking possible)
- No `X-Content-Type-Options: nosniff`
- No `Referrer-Policy`

### 4.2 High-Severity Forensic Security Findings

| # | Severity | Finding | Evidence |
|---|---|---|---|
| **SEC-01** | **Critical** | **Credentials transmitted in URL query string via HTTP `GET`** | `Login.aspx` calls `GET /CRM/LoginVerify.aspx?username=...&password=...`, exposing agent credentials in IIS access logs, proxy logs, and browser history. |
| **SEC-02** | **High** | **Unauthenticated full inventory dump on Web API & Ticket MVC** | `GET /api/UmrGroupView` returns all 305 live B2B Umrah packages (586 KB JSON) with zero cookies or auth tokens. `GET /api/TikGroupView` (discovered in Pass 2) and `GET /TIK/GetTicketGroupViewData` similarly return `200 OK []` without auth. |
| **SEC-03** | **High** | **`customErrors="Off"` + XPO Criteria Injection & Type Leak** | `GET /CRM/TRV/AssignMutamer.aspx` returns HTTP `500` exposing full .NET stack trace (`CriteriaParserException`) and raw interpolated XPO filter (`"AND Customer = '<REDACTED>' AND IATA.IsDefault=1 AND (BookingNo like '%%')"`). `GET /CRM/TRV/Bookings2.aspx` leaks `Parser Error` (`eCRM.WebApp.CRM.TRV.Bookings2`, `ASP.NET Version:4.8.4813.0`), and `KSAReportsCB.aspx` leaks `System.FormatException` stack traces. |
| **SEC-04** | **High** | **Client-supplied pricing, margin & customer fields in Reservation POST** | `/UMR/Register` computes `TotalAmount`, `Margin`, `PackageDiscount`, `CustomerOid`, and `EndPoint` in browser JS (from mutable `sessionStorage`) and posts them in JSON to `POST /UMR/SaveReservation` without CSRF anti-forgery tokens. |
| **SEC-05** | **Medium** | **Cookies missing `Secure` flag** | Both `ASP.NET_SessionId` and `.ASPXAUTH` are issued with `Secure: false` despite HTTPS delivery. |
| **SEC-06** | **Medium** | **Broken / Overly Permissive CORS (`*, *`)** | IIS sets `Access-Control-Allow-Origin: *` globally, and MVC actions append a second `*`, producing invalid header `*, *`. |
| **SEC-07** | **Medium** | **Missing CSRF protection on state-changing JSON & GET endpoints** | Neither `/UMR/SaveReservation`, `/TIK/SaveReservationTyped`, nor legacy `*CB.aspx` handlers validate `__RequestVerificationToken`. |
| **SEC-08** | **Low** | **Framework & assembly version disclosure** | Server leaks exact IIS (`10.0`), ASP.NET (`4.0.30319` / `4.8.4813.0`), ASP.NET MVC (`5.3`), namespace `eCRM.WebApp.*`, and DevExpress versions in headers, `500` pages, and `DXR.axd`. |
| **SEC-09** | **High** | **Multi-tenant B2B sub-agency enumeration & IDOR surface on `Bookings.aspx` (Discovered in Pass 2)** | Unlike `Vouchers.aspx` and `PackageCalculator.aspx` (which filter `ddlCustomer` server-side to 1 item), `/CRM/TRV/Bookings.aspx` binds `ddlCustomer` (`CallbackPageSize=10`) to the global `Customers` table — shipping **10 other B2B travel agencies' XPO `Oid` GUIDs, numeric agent codes, and company names** inside `ddlCustomer_DDD_L`'s initial HTML `itemsInfo` array while relying solely on client-side `ddlCustomer.SetEnabled(false)`! |

### 4.3 Implications for Al Ramlah's Integration Client

- **Never log full URLs** when authenticating to `LoginVerify.aspx` (always mask query params in logs/telemetry because credentials are in the query string!).
- **Always authenticate via `/CRM/LoginVerify.aspx`** before calling `/UMR/GetUmrGroupViewData`, `/UMR/GetTotalDiscount/`, and `/TIK/GetTicketGroupViewData` — do **not** rely solely on the unauthenticated `/api/UmrGroupView` loophole, as Rahimia could lock it down at any time.
- Handle `302` redirects to `/CRM/Login.aspx` or literal `"{Logout}"` responses cleanly by re-authenticating once per sync cycle (never looping on `403`/`429`/`5xx`).
