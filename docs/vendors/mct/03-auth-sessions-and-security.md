# 03 — Authentication, Sessions, Hostinger/Cloudflare Edge, RBAC & Security Forensics (`mcttravels.com`)

> **Responsible Read-Only Audit Notice**: All authentication, header, RBAC, and vulnerability findings below were observed strictly passively during our **`36`-request serialized read-only capture (`2026-12-28 UTC`)** on `https://mcttravels.com` (`35` logged requests over `14.38 min` + `1` initial pre-log `GET /login`, plus `2` external Postman doc fetches and `1` public TFC stream cross-check). **Zero write mutations, zero booking submissions, zero IDOR parameter tampering, zero Postman credential testing, and zero retries on errors** were performed. All session cookies, CSRF tokens, passwords, hardcoded Postman demo credentials, live airline PNRs (`<REDACTED_PNR>`), corporate bank account numbers (`<REDACTED_ACCOUNT>`), and third-party agency/passenger PII (`SEC-01`) have been completely scrubbed — only aggregate security statistics appear below.

---

## 1. Web Session Authentication, CSRF & Official Partner REST API

### 1.1 Laravel Web Session Flow (`POST /login`)

- **Login Sequence**: `GET /login` (`200 OK`, `5,107 B`) → `POST /login` (`302 Found`, `Location: https://mcttravels.com/admin`) submitting `application/x-www-form-urlencoded` fields `_token` (40-char Laravel CSRF token), `email`, `password`, and optional `remember`.
- **Anti-Automation Posture**: **Zero CAPTCHA** (`reCAPTCHA`/`Turnstile`/`hCaptcha` absent) and **zero 2FA/TOTP/OTP** (same frictionless single-step Laravel login as `travelnetwork.pk` and `skypass.pk`, unlike KPT Travels' mandatory Google Authenticator TOTP).
- **Axios CSRF & Session-Expiry Interceptor (`04-app-bundle.js`)**:
  - Sets `window.axios.defaults.headers.common["X-Requested-With"] = "XMLHttpRequest"` and hydrates `X-CSRF-TOKEN` from `<meta name="csrf-token">`.
  - Global Axios response interceptor catches **`[401, 403, 419]`** (`[401,403,419].includes(t.response.status)`) and executes `window.location.href = "/login"` before rejecting the Promise.
- **Logout**: Uses a CSRF-protected `POST /logout` via hidden `#logout-form` triggered from the topbar profile dropdown.

### 1.2 Session Cookie Forensics (Positive Contrast vs `travelnetwork.pk`)

Captured verbatim from `01-login-headers.json`, `02-login-post-meta.json`, and `03-hop1-meta.json` (all values scrubbed):

| Cookie Name | Lifetime (`Max-Age`) | `Path` | `HttpOnly` | **`Secure`** | `SameSite` | Security Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`mct_travel_tours_session`** | `7200s` (`2h`) | `/` | **Yes** | **Yes** | `Lax` | **Properly Flagged**: Sets `HttpOnly; Secure; SameSite=Lax` across all responses (improving over sibling `travelnetwork.pk`, which omitted `Secure`!). |
| **`XSRF-TOKEN`** | `7200s` (`2h`) | `/` | No *(by design)* | **Yes** | `Lax` | **Properly Flagged**: Sets `Secure; SameSite=Lax` for Axios double-submit CSRF protection. |

### 1.3 Official Public Partner REST API (`postman-collection.json` — `10` Endpoints)

Linked directly from the public homepage footer (`https://documenter.getpostman.com/view/7529188/2sB34oAc3m`, published `2025-07-23T23:08:26Z`), MCT offers a Bearer-token JSON REST API for sub-agents/aggregators with `api_access = true`:

- **Auth Scheme**: `POST /api/login` (`multipart/form-data`: `email`, `password`; `Accept: application/json`) → returns Bearer `token`; `POST /api/logout` invalidates the token.
- **Endpoint Surface (`10` Total)**: `POST /api/login`, `POST /api/logout`, `GET /api/user`, `GET /api/available/sectors`, `GET /api/available/airlines`, `GET /api/available/seats/{groupId}`, `GET /api/available/groups?type&airline_id&sector=&dept_date`, `GET /api/group/detail/{groupId}`, `POST /api/create/booking`, and `GET /api/show/booking/{bookingId}`.
- **Account Provisioning Status**: Al Ramlah's live account (`#1450`) has **`api_access: false`** and **`umrah_api_access: 0`** — mirroring `travelnetwork.pk`'s dual partner API gating. Note also that TFC Tours consumes `/api/available/groups` (returning the deduplicated `193`-row group ticket catalog, NOT Umrah packages), whereas the authenticated Laravel session retrieves BOTH Group Tickets (`220` rows) and all **`2,625` eCRM Umrah Packages** in 2 GET requests.

---

## 2. Hostinger LiteSpeed + Cloudflare Proxy Telemetry, Headers & WebMCP Surface

### 2.1 Edge/Origin Stack & HTTP Security Headers Audit (`Grade F — 1 / 6 Partial`)

Inspecting response headers across `01-login-headers.json`, `02-login-post-meta.json`, `03-hop1-meta.json`, and `request-log.jsonl`:

| Header / Edge Attribute | Observed Value on `https://mcttravels.com` | Assessment |
| :--- | :--- | :--- |
| **CDN / Edge Proxy** | `server: cloudflare` (`cf-ray: *-SIN`, `*-NRT`, `*-MCT`; `nel` + `report-to: cf-nel`) | Active Cloudflare reverse proxy; **`0` WAF/Turnstile challenges** across `36` serialized requests. |
| **Transport & Caching** | `alt-svc: h3=":443"; ma=86400`, `content-encoding: br`, `cf-cache-status: DYNAMIC` (HTML/JSON), `HIT` (`/admin_assets/js/helpers.js`, `/js/webmcp.js`), `REVALIDATED` (`/robots.txt`) | Modern HTTP/3 + Brotli edge delivery (`cfOrigin;dur=42..124ms` on auth pages). |
| **Origin Stack Leakage (`4` Headers!)** | **`x-powered-by: PHP/8.3.38`**, **`x-turbo-charged-by: LiteSpeed`**, **`platform: hostinger`**, **`panel: hpanel`** | **MEDIUM (`SEC-05`)**: Unlike `travelnetwork.pk` (where Cloudflare strips origin headers), MCT passes `4` exact Hostinger/LiteSpeed/PHP patch-version fingerprints through to every client. |
| **`Strict-Transport-Security` (HSTS)** | **MISSING** | **FAIL** — Vulnerable to first-visit SSL stripping. |
| **`Content-Security-Policy` (CSP)** | `upgrade-insecure-requests` *(partial only — no `default-src` / `script-src` / `frame-ancestors`)* | **PARTIAL (`0.5 / 1`)** — Zero XSS or clickjacking mitigation. |
| **`X-Frame-Options`** | **MISSING** | **FAIL** — Clickjacking permitted. |
| **`X-Content-Type-Options`** | **MISSING** | **FAIL** — MIME sniffing permitted. |
| **`Referrer-Policy`** | **MISSING** | **FAIL** — Leaks query params (`active_price`, `agent_id`) on outbound links. |
| **`Permissions-Policy`** | **MISSING** | **FAIL** — Unconstrained browser features. |
| **Cloudflare JS Injections** | Web Analytics `beacon.min.js` (`"spa":2`, with `integrity` SRI) + Email Obfuscation (`email-decode.min.js` on public pages); **NO Rocket Loader** | Cleaner script execution than `travelnetwork.pk`. |
| **Overall Security Header Grade** | **`Grade F` (`1 / 6` partial; `0 / 5` core defensive headers)** | — |

### 2.2 Agentic SEO & WebMCP Posture (`/robots.txt`, `/index.md`, `/js/webmcp.js`)

- **`/robots.txt` (`109 B`)**: Declares `User-agent: *`, **`Content-Signal: search=yes, ai-train=no`**, `Disallow:`, `Sitemap: https://mcttravels.com/sitemap.xml` (`6` public URLs).
- **`/index.md` (`1,346 B`, `text/markdown`)**: Linked from `<link rel="alternate" type="text/markdown" href="/index.md">` on `/`, providing a clean Markdown business guide.
- **`/js/webmcp.js` (`1,198 B`)**: Uses the emerging browser WebMCP API (`document.modelContext || navigator.modelContext`) to register one read-only tool (`get_travel_site_guide`, `annotations: { readOnlyHint: true }`) that fetches `/index.md`. No authenticated or write tools are exposed via WebMCP.

---

## 3. Spatie RBAC (`Agent` Role) & Inline `App\Models\User` Serialization

Every `/admin/booking/create/{groupId}[/{pkgId}]` HTML page serializes the full authenticated Eloquent `App\Models\User` model — including Spatie role/permission pivot tables and partner API flags — directly into the `:user` HTML attribute of `<bookings-create>` (`26-booking-create-direct.html`; redacted verbatim schema):

```json
{
  "id": 1450,
  "name": "Al Ramlah Travels",
  "email": "<REDACTED_AGENT_EMAIL>",
  "email_verified_at": "2026-12-28T06:48:47.000000Z",
  "mobile_no": "<REDACTED_MOBILE>",
  "city": "Lahore",
  "guard_name": "web",
  "status": 10,
  "created_at": "2026-12-28T06:44:53.000000Z",
  "updated_at": "2026-12-28T06:48:47.000000Z",
  "deleted_at": null,
  "api_access": false,
  "umrah_api_access": 0,
  "permissions": [],
  "roles": [
    {
      "id": 3,
      "name": "Agent",
      "guard_name": "web",
      "permissions": [
        { "id": 6, "name": "create_bookings" },
        { "id": 9, "name": "manage_bookings" },
        { "id": 11, "name": "view_bank_detail" }
      ]
    }
  ]
}
```

- **Minimal `Agent` Permission Footprint (`3` Permissions vs `6` on `travelnetwork.pk`)**:
  - `6`: `create_bookings` — Browse Group Tickets/Umrah Packages and create HOLD bookings.
  - `9`: `manage_bookings` — View own Ticket & Umrah bookings, upload passports, print tickets/vouchers.
  - `11`: `view_bank_detail` — View corporate bank list (`/admin/bank_details`).
  - *(Note: No `view_payment_request` or `create_payment_request` permissions exist on MCT's `Agent` role — reflecting the absence of a self-service IBFT slip portal.)*
- **Template `:can` Flags Observed**: `:can="{&quot;is_super_admin&quot;:false,&quot;can_view_provider&quot;:false}"`; admin components in `04-app-bundle.js` additionally inspect `can.book_on_behalf_of_other_user`, `is_allowed_to_confirm`, and `payment_permissions`.

---

## 4. Exhaustive Registry of All `7` Verified Security Findings (`SEC-01` – `SEC-07`)

> **Zero-PII Reporting Discipline**: Every finding below reports **aggregate counts and structural mechanics ONLY**. Zero third-party agency names, passenger names, passport numbers, dates of birth, phone numbers, emails, live PNRs, or Postman demo credentials are stored anywhere in this repository.

| ID | Severity | Affected Surface / Endpoint(s) | Forensic Evidence & Impact (Aggregate Telemetry Only) | Remediation & Al Ramlah Sync Mitigation |
| :--- | :---: | :--- | :--- | :--- |
| **`SEC-01`** | **CRITICAL** *(OWASP API3 / BOLA)* | `GET /admin/booking/groups?type=0&...` (`Accept: application/json`) | **Cross-Agency Passenger PII & Passport Number Exposure**: When requested as JSON, Laravel eagerly serializes the Eloquent `bookings[]`, `passengers[]`, and `booking_details[]` relations of **ALL third-party agencies** booked on every active group ticket. A single unprivileged `Agent` `GET` exposed **`145` third-party bookings** (`105` web `direct` + `40` partner `api`), **`216` passenger records**, **`108` plaintext passport numbers**, DOB/DOE dates, agency mobile numbers, agency emails, net fares, and discounts across **`54` distinct third-party travel agencies**! *(Umrah packages JSON returned `0` leaked bookings/passengers.)* | **Vendor Fix**: Strip `bookings`, `passengers`, and `booking_details` from `Group` agent API responses using an explicit Laravel `JsonResource` DTO. **Al Ramlah Mitigation**: Any `mct_mcp` adapter MUST discard the `bookings` key in memory immediately upon `JSON.parse()` — NEVER log, cache, or persist it to disk or PostgreSQL. |
| **`SEC-02`** | **HIGH** | `GET /admin/booking/groups?type={0,UMRAH%20PACKAGE}` (JSON) & `GET /admin/booking/create/{id}/{pkgId?}` | **Wholesale Cost & Upstream Supplier Linkage Leak (`100%` Coverage)**: Every single ticket (**`220 / 220`**) and every single Umrah departure group (**`175 / 175`**) exposes raw `purchase_price`, `gms_id`, `gms_group_id`, `gms_airline_id`, `supplier`, `supplier_connection` (64-char hex hash), and `supplier_id` (UUIDv4) to sub-agents — even when `:can-view-provider="false"` is passed to the UI! This exposes MCT's exact `+1,000 PKR` flat GMS reseller markup on `200/200` rows and `-2k` to `-5k` distress losses on `11` direct Saudia blocks. | **Vendor Fix**: Omit cost and upstream supplier columns from agent DTOs server-side rather than hiding only in Vue props. **Al Ramlah Mitigation**: Never serialize `purchase_price` or vendor supplier IDs into public storefront DTOs (`CONST-SEO-03`). |
| **`SEC-03`** | **HIGH** | `GET /admin/booking/groups?type={0,UMRAH%20PACKAGE}` (JSON) & `GET /admin/booking/create/{id}/{pkgId?}` | **Pre-Booking Live Airline PNR Exposure (`100%` Coverage)**: Every single group ticket (**`220 / 220`**, 6-char GDS/airline PNRs + 1 14-char ref) and every Umrah departure group (**`175 / 175`**, 9-char eCRM `UG-*` refs) leaks raw `pnr` values in plaintext prior to booking. Combined with `SEC-01`'s passenger surnames, an adversary holds both inputs (`PNR + Surname`) required to inspect or manipulate live carrier Manage-Booking portals. | **Vendor Fix**: Remove `pnr` from pre-booking catalog endpoints and reveal only on confirmed bookings belonging to `auth()->id()`. **Al Ramlah Mitigation**: Strip/redact `pnr` on ingest; never expose in public or `staff`-visible payloads. |
| **`SEC-04`** | **HIGH** | `https://documenter.getpostman.com/view/7529188/2sB34oAc3m` *(linked in homepage footer)* | **Hardcoded Plaintext Credentials in Public Postman API Documentation**: The official public Postman collection (`MCT Travel`, published `2025-07-23`) embeds a plaintext `email` and `password` inside the `POST /api/login` `formdata` request body example (redacted to `<REDACTED_DOC_EMAIL>` / `<REDACTED_DOC_PASSWORD>` on capture; **strictly never tested**). | **Vendor Fix**: Immediately rotate the exposed account's password/tokens and replace Postman form-data values with placeholder variables (`{{email}}`, `{{password}}`). |
| **`SEC-05`** | **MEDIUM** | All HTTP responses (`Grade F`), public `POST /contact`, and `/admin/agents/ledger/report` | **Missing Core Security Headers (`0/5`), Origin Stack Disclosure & Missing Contact CSRF**: Only `CSP: upgrade-insecure-requests` is sent; HSTS, XFO, XCTO, RP, and PP are absent, while `4` origin headers leak `PHP/8.3.38`, `LiteSpeed`, `hostinger`, and `hpanel`. Additionally, public `/contact` renders `<form method="POST" action=".../contact">` without a `@csrf` `_token` field (guaranteed Laravel `419`), and `/admin/agents/ledger/report` loads outdated `https://unpkg.com/xlsx@0.15.1/dist/xlsx.full.min.js` (2019 SheetJS build with known CVEs) without SRI. | **Vendor Fix**: Enforce HSTS, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and strict CSP; disable `expose_php`; remove `xlsx@0.15.1` CDN script; add `@csrf` to `/contact`. |
| **`SEC-06`** | **MEDIUM** | `04-app-bundle.js` (`decompiled/options-index.js`, Module `1376`) | **Hardcoded Super-Admin Email Gate & Unsplit Admin SPA Bundle**: `options-index.js` evaluates `t.user && "superadmin@mcttravels.com" == t.user.email` in client JavaScript to gate the `Add Option` modal (`POST /admin/site_settings/store`) instead of checking Spatie permissions, while delivering all `24` admin/ops Vue components and `58` admin endpoint routes (`2.53 MB`) to every unprivileged `Agent`. | **Vendor Fix**: Replace hardcoded email checks with server-validated Spatie permissions and split admin chunks behind auth-gated bundles. |
| **`SEC-07`** | **LOW** | `GET /admin/booking/groups?type=0` (`airlinesMaster`) & HTML `<head>` / `<script>` tags | **Cross-Vendor Asset Hotlinking & Missing CDN SRI**: Master airline rows hotlink logos directly from competitor/upstream domains — `https://travelnetwork.pk/storage/airlines/1704459555.png` (`EK`) and `https://www.skypass.pk/uploads/airline_images/*.png` (`EY`, `XY`, `J9`, `KU`, `PK`) — leaking supply-chain provenance in every browser `Referer` / image request. External CDNs (`bootstrap-select@1.13.14`, `popper.js@1.16.0`, `waypoints@2.0.3`, `xlsx@0.15.1`) also lack Subresource Integrity (`integrity`) hashes. | **Vendor Fix**: Self-host all airline logos under `/storage/airlines/` and add SRI hashes to third-party scripts/stylesheets. |

> **Additional Unprobed Surface Observation (Ledger `agent_id`)**: `/admin/agents/ledger/report/from` renders `<input type="hidden" name="agent_id" value="1450">` inside a `GET` form targeting `/admin/agents/ledger/report?agent_id=1450&from_date=...&to_date=...`. Mirroring `travelnetwork.pk`'s hidden `customer_id` surface, this represents a potential horizontal IDOR surface if the controller fails to force `agent_id = auth()->id()` for non-admin roles — **strictly never probed** during our read-only audit.

---

## 5. Verbatim Pacing & Read-Only Safety Proof (`request-log.jsonl` & `summary.json`)

Every single HTTP request executed during the `2026-12-28 UTC` forensic session obeyed strict serialized pacing (`concurrency = 1`, zero write mutations, zero retries):

| Telemetry Metric | Measured Value (`mcttravels.com`) | Compliance Status |
| :--- | :---: | :---: |
| **Logged Requests / Total MCT Requests** | **`35` logged** (`+ 1` pre-log `GET /login` = **`36` total**) | Strictly serialized (`concurrency = 1`) |
| **External Reference Requests** | `2` Postman doc fetches + `1` public TFC stream cross-check | Zero live `saer.pk` / `skypass.pk` / `travelnetwork.pk` hits |
| **Logged Window (UTC)** | `2026-12-28T07:44:53.475Z` → `2026-12-28T07:59:16.205Z` (**`14.38 min`**) | Human-paced single session |
| **Average Rate / Peak 60s Window** | **`2.43 req/min`** / **`5 req/60s`** | **`<= 5 req/60s` PASS** |
| **Inter-Request Gaps (Min / Median / Max)** | **`11.30s`** / **`15.73s`** / `149.03s` | **Anti-burst PASS** |
| **HTTP Status Breakdown** | **`33 × 200`**, **`1 × 302`** (`POST /login`), **`1 × 404`** (`/admin/get/airlines`) | **`0` `429`/`403`/`5xx`/WAF/CAPTCHA/OTP** |
| **Total Bytes Captured** | **`8,508,245 B` (`8.51 MB`)** | Zero truncated responses |
| **Write Mutations / Retries / Disk Leaks** | **`0` write mutations** · **`0` retries** · session cookie file deleted & all PII/PNRs/accounts scrubbed | **`100%` Read-Only & Redaction Compliant** |
