# 03 — Authentication, Sessions, Cross-Portal Headers & Security Forensics

> **Evidence Basis**: Pass-1 + Pass-2 live HTTP headers, storage/cookie telemetry, and 100% static decompilation across `groups.tfctours.com` (Agency SPA + `/admin-portal/` Admin SPA + Express `/api/*`), `agent.tfctours.com` (IATI Java EE), `www.tfctours.com` (Next.js 16 on Vercel), and `www.theflightcentre.pk` (AeroBilet). Zero fuzzing, zero privilege escalation, zero credential modifications performed.

---

## 1. Authentication & Session Architecture Across Portals

### 1.1 `groups.tfctours.com` (Agency SPA vs Admin Portal SPA)
1. **Stateless 7-Day HS256 Bearer JWTs in `localStorage`**:
   - Both `/auth/login` (Agency SPA) and `/admin-portal/signin` (Admin SPA) post `{ email, password }` to `POST /api/auth/login` (zero CAPTCHA, zero rate-limit headers, zero 2FA).
   - Header: `{"alg": "HS256", "typ": "JWT"}`; Payload keys: `["id", "iat", "exp"]` (**7-day / `604,800s` TTL**, zero refresh token, zero `Set-Cookie` auth headers).
   - **Agency SPA** stores `localStorage.frontend_token` + `localStorage.frontend_user` (no client idle timeout).
   - **Admin SPA (`/admin-portal/`)** stores `localStorage.admin_token` and enforces a **30-minute client-side DOM inactivity timer** (`bee = 1800 * 1000 ms` across mouse/keyboard/touch/scroll events) that deletes `admin_token` — though the underlying 7-day JWT remains valid on the server!
2. **CRITICAL Plaintext Agency Password Storage & GET URL Impersonation Flow**:
   - On `/auth/register` (`index-B5Df6QDt.js` offset `2,089,139`), there is **no password input**: React generates `Math.random().toString(36).slice(-10) + "A1!"` and posts **both `password` and `plainPassword`** to `POST /api/auth/register`.
   - On `/admin-portal/registered-agencies` (`admin_portal__index-CkmpUoJf.js` offset `1,735,576`), `GET /api/auth/users` returns `ye.plainPassword` for every registered agency, and clicking **"Login as Agency"** opens:
     `https://groups.tfctours.com/auth/login/?agentCode=<CODE>&email=<EMAIL>&password=<PLAIN_PASSWORD>&auto=true`
   - `Login` on `/auth/login` (`offset 473,963`) reads `email`, `password`, and `auto=true` from `window.location.search` and immediately logs in — exposing live agency plaintext passwords in browser history, `Referer` headers, Nginx access logs, and `/api/activity-logs`!

### 1.2 Sibling Portals Auth Summary
- **`https://agent.tfctours.com/` (IATI B2B Java EE)**: Synchronous pre-check `POST /agent/check/token/requirement` (`tokenRequired` 2FA prompt) followed by Spring Security form `POST /agent/main` (`j_username`, `j_password`, `j_token`). Sets a 1-year non-`HttpOnly` tracking/affinity cookie **`aguid=<UUID>; domain=tfctours.com; path=/; Secure`** on the parent `.tfctours.com` domain (meaning `aguid` is also sent to `groups.tfctours.com` and `www.tfctours.com`!). Forgot-password and `/agent/register` enforce `/captcha` / Google reCAPTCHA v2 (`6LcvyiwUAAAAAGIsbBThZQIhnPahro_oFouKgwPR`).
- **`https://www.tfctours.com/` (Vercel Next.js 16 B2C)**: Stateless public site; all 3 POST Route Handlers (`/api/contact`, `/api/umrah-quote`, `/api/tour-quote`) require a **Cloudflare Turnstile** `turnstileToken`.

---

## 2. Cross-Portal HTTP Security Header Audit

| Security Header | `groups.tfctours.com` & `/admin-portal/` | `agent.tfctours.com` | `www.tfctours.com` |
| :--- | :--- | :--- | :--- |
| `server` | `nginx/1.24.0 (Ubuntu)` *(version leaked)* | `b2bi20` *(IATI node leaked)* | `Vercel` |
| `x-powered-by` | `Express` *(on `/api/*`)* | *(absent)* | `Next.js` |
| `strict-transport-security` | **MISSING** | **MISSING** | **`max-age=63072000; includeSubDomains; preload`** |
| `content-security-policy` | **MISSING** | **MISSING** | **Strict per-request `'nonce-...'` CSP + `frame-ancestors 'none'`** |
| `x-frame-options` | **MISSING** | `SAMEORIGIN` | `SAMEORIGIN` |
| `x-content-type-options` | **MISSING** | **MISSING** | `nosniff` |
| `referrer-policy` | **MISSING** | **MISSING** | `strict-origin-when-cross-origin` |
| `permissions-policy` | **MISSING** | **MISSING** | `camera=(), microphone=(), geolocation=()` |

---

## 3. Complete Catalog of 13 Verified Security & Data-Exposure Findings

| # | Severity | OWASP Category | Surface / Endpoint | Verified Live / Decompiled Evidence |
| :-: | :---: | :--- | :--- | :--- |
| **1** | **CRITICAL** | **API3 / BFLA: Full ERP General Ledger Leak** | `GET /api/zip-accounts/accounts/categorized` | Shared Admin hook (`Eh()` in `/view-accounts`) exposed without Admin role check to Agency SPA: returns **886.5 KB / 718 internal Zip Accounts GL accounts** (`38` customers, `75` suppliers, `11` incomes, `62` expenses, **`639` travel agents/vendors**, `21` subheads) with `account_debit`, `account_credit`, `account_total`, `email`, `phone`, `cell`, and `address`! |
| **2** | **CRITICAL** | **CWE-256 / CWE-598: Plaintext Passwords & GET URL Auto-Login** | `POST /api/auth/register`, `GET /api/auth/users`, `/auth/login/?password=...&auto=true` | Every `Agency` password (`plainPassword`) and `SubAgent` password (`/agent-sub-users/:id/credentials`) is stored in plaintext/reversible form, and Admin impersonation transmits `password=<plainPassword>` inside a **GET query string**! |
| **3** | **HIGH** | **API3: Unauthenticated Public Leak of 357 Live Airline PNRs** | `GET /api/sector/public/groups?stream=true` | Accessible with **zero auth token**: streams 357 active group tickets (`287` MCT, `40` Al Haider, `30` Amaar Shoaib) containing **357 real 6-character airline `pnr` locators** and raw `_mct` objects to the public internet! |
| **4** | **HIGH** | **API3: Wholesale Buying Cost, Supplier & FX ROE Leakage** | `/api/hotels/all`, `/api/transport-route-rates`, `/api/ummrah-visa`, `/api/tour-visa-rates`, `/api/group-ticketing` | Raw Mongoose documents leak TFC's wholesale buying rates (`buyingPrice`, `buyingRoe: 76`, `buyingRate`, `adultVisaCost`, `adultBuyingPrice`, `price.buyingAdultPrice: 170000`) and internal supplier names (`Basma Emaar`). |
| **5** | **HIGH** | **API1 / API5: Private Inventory Exposure** | `GET /api/group-ticketing` & `GET /api/group-ticketing/:id` | Both list and `:id` detail endpoints return all **21 native TFC blocks** marked `internalStatus: "Private"` (`showSeat: false`) to ordinary `Agency` tokens. |
| **6** | **HIGH** | **XSS → 7-Day JWT Exfiltration (Agency & Admin)** | `localStorage.frontend_token` & `localStorage.admin_token` | 7-day HS256 JWTs stored in `localStorage` with **zero CSP header** while loading third-party scripts (`embed.tawk.to`, `cdn.jsdelivr.net` Tesseract worker, `cdnjs.cloudflare.com` PDFObject). |
| **7** | **MEDIUM** | **Inverted Unauthenticated Pricing Logic (`-PKR 1,000`)** | `/groups` vs `/dashboard/groups` | Because `GET /api/sector/getMargin` (+PKR 1,000) is only applied client-side when logged in, anonymous public visitors see group tickets **PKR 1,000 cheaper** than authenticated B2B agencies! |
| **8** | **MEDIUM** | **Client-Side-Only Price, Visibility & B2C Lock Controls** | `AllGroups`, `AllGroupsPackages`, `UmrahPackageCalculator` | `priceOnCall` masking, `showHideButton` disabling, the 4-tier group margin waterfall, and the B2C 1-booking lock (`localStorage.almamorah_b2c_booking_submitted`) are enforced in browser JS. |
| **9** | **MEDIUM** | **Origin VPS IP Disclosure via IATI Audit Block** | `POST /api/flight-search/search` & `/flight-detail` | Every IATI proxy response includes `"audit": { "request_ip": "72.60.193.91", "reference": "...", "service": "search" }`, exposing TFC's origin server IPv4 address. |
| **10** | **MEDIUM** | **Unhandled Mongoose `CastError` Schema Disclosure** | `GET /api/umrahpackages/:id` | Passing `ecrm_*` or `upsky_*` IDs returns raw `HTTP 500` JSON exposing Mongoose internals (`kind: "ObjectId"`, `path: "_id"`, `model: "umrahPackagemodel"`). |
| **11** | **LOW** | **Parent-Domain Non-`HttpOnly` Cookie Pollution** | `agent.tfctours.com` (`aguid`) | Sets `aguid=...; domain=tfctours.com; Secure` without `HttpOnly` or `SameSite`, leaking across all `*.tfctours.com` subdomains. |
| **12** | **LOW** | **Production `console.log` PII & Permission Dumping** | Both Agency & Admin SPAs | Agency login logs full `user` PII (`_id`, `email`, `phone`); Admin `/admin-portal/` logs `👤 User fetched from /auth/profile:` and `🔐 User permissions` on every page load. |
| **13** | **LOW** | **Comprehensive Per-Request Audit Logging (`822` logs)** | `GET /api/activity-logs?activity=all` | Zero WAF/rate-limit headers exist on `groups.tfctours.com`, **but Express logs every single authenticated API request** (`822` total logs observed for our account, including `durationMs`, `statusCode`, `userAgent`, and `500`/`404` probes) into MongoDB — reinforcing mandatory `concurrency = 1`, `4–14s` jittered drip sync! |
