# 03 — Authentication, Sessions, Cross-Portal Headers & Security Forensics

> **Evidence Basis**: Live HTTP response headers across `agent.saer.pk`, `saer.pk`, and `api.saer.pk` (Phase A1/A2 captures), authenticated Chrome DevTools storage/cookie/JWT telemetry, and 100% offline static decompilation of all `agent.saer.pk` bundles (`index-1MepNEm2.js` + 7 lazy chunks) and `saer.pk` SvelteKit entry/root nodes (`entry__app.BwxDn8Me.js`, `nodes__0.BUP4vQDV.js`). Zero fuzzing, zero writes, zero exploitation, zero credential changes performed.

---

## 1. Authentication & Session Architecture Across Portals

### 1.1 `agent.saer.pk` (B2B Agency Portal — Stateless Bearer HS256 JWT + Auto-Refresh)
1. **Primary Login (`POST https://api.saer.pk/api/agencies/unified-login`)**:
   - Submits JSON `{ username, password }` (zero CAPTCHA, zero Turnstile; handles HTTP `429` *"Too many attempts. Wait a minute, then try again."*).
   - Supports three account personas returned by `user_type`:
     - `"agency"` (`agency_type`: `"full"` or `"area"`) -> proceeds into `agent.saer.pk`.
     - `"branch"` or `"employee"` -> stored under `user_type = "branch"`, then immediately blocked by `eE()` / `tE` redirecting the user to **`https://branch.saer.pk`**.
   - **Optional Mandatory 2FA (TOTP / Google Authenticator)**: If `unified-login` returns `{ two_factor: "setup_required" | "verify_required", setup_token?, challenge_token?, qr?, secret? }`, modal `Q4` (`index-1MepNEm2.js@233000..238600`) submits 6-digit `otp_code` to `POST /api/2fa/activate` or `POST /api/2fa/verify`.
2. **JWT Token Shape & Lifetime (Observed Live, Values Redacted)**:
   - **Header**: `{"alg": "HS256", "typ": "JWT"}` (observed length: `1,429` chars).
   - **Payload keys (`14` fields)**: `sub`, `email`, `full_name`, `name`, `role` (`"agency"`), `agency_id`, `branch_id`, `organization_id`, `agency_name`, `agency_type` (`"full"`), `service_charge_group_id`, `group_id`, `permissions` (array of 21 strings), `exp`.
   - **TTL**: **8 hours (`28,800s`)** from login (`09:14:15Z` -> `17:14:15Z`, no `iat` claim).
   - **Storage**: `localStorage.access_token` (zero `HttpOnly` auth cookies; `agent.saer.pk` sets **0** auth cookies — only Google Ads `_gcl_au` cookie was present on `.saer.pk`).
3. **Bearer-to-Bearer Silent Refresh (`POST /api/auth/refresh`) — Zero Idle Timeout**:
   - On every page mount (`index-1MepNEm2.js@983170`), immediately calls `POST https://api.saer.pk/api/auth/refresh` with `Authorization: Bearer <access_token>` (no refresh cookie, no separate refresh token). On failure, runs `localStorage.clear()` and renders Login.
   - While logged in (`index-1MepNEm2.js@984867`), runs `setInterval(..., 720 * 1e3)` (**every 12 minutes**) to rotate `localStorage.access_token` indefinitely as long as a tab stays open. There is **no client-side idle inactivity logout**.
4. **Global `window.fetch` 401 Interceptor (`window.__authGuardInstalled`)**:
   - Monkey-patches `window.fetch` globally (`index-1MepNEm2.js@~976000`). Any `HTTP 401` whose JSON `detail` is empty or contains `"credential"`, `"token"`, or `"not authenticated"` triggers `localStorage.clear()` and `window.location.href = "/"`.
5. **Admin Staff Impersonation (`?impersonate=<code>`)**:
   - Pre-boot hook `t3()` (`index-1MepNEm2.js@239292`) reads `?impersonate=<code>`, immediately strips it from the URL via `window.history.replaceState`, clears `localStorage`, and calls `POST /api/agencies/impersonate/exchange` `{ code }`.
   - Issued impersonation JWT contains extra claims `{ impersonated: true, impersonator, impersonator_role, imp_exp }`. When `Cd()` (`!!Nm()`) is true: (a) amber warning banner `W$` renders with live countdown, (b) agency markup (`u2`) is suppressed, (c) marketing pixels (`KN()`) and activity telemetry (`Vi()`) are suppressed, and (d) the hidden **Set Fare Offer** action (`PUT/DELETE /api/flights/:id/fare-offer`) unlocks on Group Tickets!

### 1.2 `saer.pk` (Public B2C SvelteKit Portal — Cookie + Passwordless OTP)
- **Session Cookie**: Server issues `saer_s=<REDACTED>; Max-Age=43200; Path=/; HttpOnly; Secure; SameSite=Lax` (**12-hour** `HttpOnly` session cookie, issued even on anonymous `GET /`, `/robots.txt`, and `/sitemap.xml`!).
- **Passwordless Login (`nodes__0.BUP4vQDV.js`)**: Supports **WhatsApp OTP** (`POST /api/auth/whatsapp/start` -> `POST /api/auth/whatsapp/check`), **Email OTP** (`POST /api/auth/email/start` -> `POST /api/auth/email/verify`), and `POST /api/auth/signout`.
- **Anti-Bot Scaffolding**: SvelteKit hydration env includes `PUBLIC_TURNSTILE_SITE_KEY: ""` (Cloudflare Turnstile wired in config, currently empty/disabled on homepage).

---

## 2. Cross-Portal HTTP Security & CORS Header Audit

Observed live via Phase A1/A2 probes (`phase-a1-http-headers.json` & `auto-api_*.json`):

| HTTP Header | `https://agent.saer.pk/` (LiteSpeed) | `https://saer.pk/` (Caddy + SvelteKit) | `https://api.saer.pk/api/*` (Caddy + FastAPI/Uvicorn) |
| :--- | :--- | :--- | :--- |
| `server` / `via` | `LiteSpeed` + `x-turbo-charged-by: LiteSpeed` | `via: 1.1 Caddy` (`alt-svc: h3=":443"`) | `server: uvicorn` + `via: 1.1 Caddy` (`alt-svc: h3=":443"`) |
| `strict-transport-security` | **MISSING** | `max-age=31536000` *(no `includeSubDomains`/`preload`)* | **MISSING** |
| `content-security-policy` | **MISSING** | **Strict per-request `'nonce-...'` CSP** + `frame-ancestors 'none'` + `object-src 'none'` + `form-action 'self' https://ipg1.apps.net.pk https://ipguat.apps.net.pk` | *(N/A JSON API; missing on HTML `/`)* |
| `x-frame-options` | **MISSING** | `DENY` | **MISSING** |
| `x-content-type-options` | **MISSING** | `nosniff` | **MISSING** |
| `referrer-policy` | **MISSING** | `strict-origin-when-cross-origin` | **MISSING** |
| `permissions-policy` | **MISSING** | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | **MISSING** |
| `cross-origin-opener-policy` | **MISSING** | `same-origin` | **MISSING** |
| `x-robots-tag` | **MISSING** *(and `/robots.txt` returns HTML!)* | Controlled via `/robots.txt` | `noindex, nofollow, noarchive` |
| `access-control-allow-origin` | *(same-origin static)* | *(same-origin)* | **`*` (wildcard!)** |
| `access-control-allow-credentials` | — | — | **`true` (paired with `*`!)** |
| `access-control-expose-headers` | — | — | **`*`** |
| `x-ratelimit-*` headers | *(none)* | *(none)* | **None on `200 OK` responses**; emits **`retry-after: <seconds>`** on `HTTP 429` (live observed: `retry-after: 2103` = `35m 03s`!) |

> **Security Posture Contrast**: `saer.pk` (B2C SvelteKit behind Caddy) has a **modern, hardened header stack** (per-request nonce CSP, HSTS, `X-Frame-Options: DENY`, `COOP: same-origin`, `HttpOnly` `saer_s` cookie), whereas `agent.saer.pk` (B2B agency SPA on LiteSpeed) ships **zero HTTP security headers** while holding an 8-hour auto-refreshing Bearer JWT in `localStorage`!

---

## 3. Complete Client Storage & Cookie Inventory

### 3.1 `agent.saer.pk` (`19` `localStorage` keys across all personas [`12` live on full-agency login] + `6` `sessionStorage` + `3` first-party cookies)

| Storage | Key Name | Verified Live / Decompiled Shape | Purpose & Retention |
| :--- | :--- | :--- | :--- |
| `localStorage` | `access_token` | HS256 JWT (`1,429` chars, 8h TTL, rotated every 12m) | Primary Bearer auth credential (all `api.saer.pk` calls) |
| `localStorage` | `user_type` | `"agency"` \| `"branch"` | Portal persona selector |
| `localStorage` | `agency_id`, `agency_name`, `agency_email`, `agency_phone`, `agency_type` | Strings (`"full"` \| `"area"`) | Cached profile metadata; `index.html` inline `<script>` reads `agency_name` pre-React to set `document.title` |
| `localStorage` | `branch_id`, `branch_name`, `branch_email`, `employee_id`, `employee_data` | Strings / JSON | Set on branch/employee login before redirect screen `tE` |
| `localStorage` | `umrahBoardCache` | **`1,420,644 B` (`1.42 MB`)** JSON `{ who, savedAt, data }` | 24-hour (`1440m`) cache of `GET /api/public-packages/flight-board` keyed by `organization_id\|sub\|service_charge_group_id` |
| `localStorage` | `umrahSearchData` | JSON (`638 B`) | Last Umrah search form state (dates, pax, room split, custom nights) |
| `localStorage` | `agency_markup:<sub>` | JSON `{ flights, group_tickets, umrah }` | Local mirror of `GET/PUT /api/agencies/me/markup` (client-side display markup) |
| `localStorage` | `agencyFlightForm` | JSON | Last GDS flight search form state (cleared on login/logout) |
| `localStorage` | `saer_signup_source` | JSON `{ first, last }` (`106 B`) | 30-day (`720h`) UTM/click-ID attribution (`utm_*`, `fbclid`, `gclid`, `gbraid`, `wbraid`, `ttclid`, `oppref`) |
| `localStorage` | `saer_agency_pixel_cfg` | JSON (`587 B`) | Cached response of `GET /api/marketing/pixels/public` |
| `localStorage` | `saer_gads_agency_login` | `YYYY-MM-DD` (`10 B`) | Deduplicates Google Ads `agency_login` event to once per day |
| `sessionStorage` | `umrahOrderForm:<sid>` | JSON `{ travellers, picks, notes, flight }` | Preserves in-progress Umrah passenger/passport form across reloads |
| `sessionStorage` | `saer_umrah_via:<sid>` | `"board"` \| `"search"` | Tracks whether checkout originated from All Flights Board for pixel `booking_mode` |
| `sessionStorage` | `agencyFlightView`, `agencyFlightSelected` | JSON | Active GDS flight search/selection handoff |
| `sessionStorage` | `impersonation_error` | String | One-shot error message from failed `?impersonate=` exchange |
| `sessionStorage` | `saer_pixel_debug` | `"1"` | Enabled via `?pixel_debug=1` to fire ad pixels off-production |
| Cookie (`.saer.pk`) | `_gcl_au` | Non-`HttpOnly`, `Secure: false`, `SameSite: Lax` (`90d`) | Google Ads linker cookie |
| Cookie (`agent.saer.pk`) | `_fbc`, `_gcl_aw` | Non-`HttpOnly`, `Secure` (on HTTPS), `SameSite: Lax` (`90d`) | Written by `D$()` from `?fbclid=` / `?gclid=` URL params |

### 3.2 `saer.pk` (Public B2C)
- **Cookie**: `saer_s` (`HttpOnly; Secure; SameSite=Lax; Max-Age=43200`).
- **`localStorage`**: `saer:last-search` (`nodes__3.DnvgcG5-.js`).

---

## 4. Live-Verified Auth-Boundary Matrix & 12 Security Findings

### 4.1 Live-Verified API Auth-Boundary Matrix (`api.saer.pk`)

| Endpoint | Unauthenticated Probe Result | Auth Required? | Evidence & Security Note |
| :--- | :--- | :---: | :--- |
| `GET /api/public-packages/flight-board` | **`HTTP 403`** (`30 B`: `{"detail":"Not authenticated"}`, `380 ms`) | **Yes (FastAPI `HTTPBearer`)** | Strictly Bearer-gated despite its `/public-packages/` URL prefix! Prevents anonymous scraping of the 404-flight B2B board. |
| `GET /api/public-packages/search-result/:sid` | **`HTTP 200`** (`1,468 B` full priced package snapshot, `288 ms`, `withAuth: false`) | **NO** | Unauthenticated UUIDv4 lookup (`index-1MepNEm2.js@496463` sends zero `Authorization` header); returns agency-scoped search pricing & hotel itinerary for 1 hour until `expires_at` (`410`/`404` after expiry). |
| `GET /api/agency-registration/config` | **`HTTP 200`** (`37 B`: `{"enabled":true,"auto_activate":true}`) | **NO** | Public registration feature flag (confirms auto-activation without admin approval). |
| `GET /api/marketing/pixels/public` | **`HTTP 200`** (`587 B`, `cache-control: public, max-age=300`) | **NO** | Public pixel ID & Google Ads conversion label manifest (`credentials: "omit"`). |
| `GET /api/umrah-bookings/public/voucher/:token` | *(Public QR route — zero auth header in `index-1MepNEm2.js@975714`)* | **NO** | Public voucher JSON + `/pdf` download gated strictly by token entropy. |
| `GET /openapi.json` | **`HTTP 404`** | — | FastAPI OpenAPI schema properly disabled in production. |

### 4.2 Catalog of 12 Verified Security & Architecture Findings

All findings below were verified strictly via static bundle decompilation and read-only HTTP inspection (zero active fuzzing, zero writes, zero exploitation):

| # | Severity | Category | Surface / Location | Verified Forensic Evidence |
| :-: | :---: | :--- | :--- | :--- |
| **SEC-01** | **HIGH** | **CWE-598 / Auth Token Injection via URL Query Param** | `agent.saer.pk` (`index-1MepNEm2.js@~976600`) | `const Wv = new URLSearchParams(window.location.search).get("token"); Wv && localStorage.setItem("access_token", Wv);` — accepts any Bearer JWT directly from `?token=`, writes it into `localStorage`, and **never strips it via `replaceState`**, leaking tokens into browser history, `Referer` headers, and server access logs (and enabling session fixation if combined with any link injection). |
| **SEC-02** | **HIGH** | **Zero HTTP Security Headers + `localStorage` Auto-Refreshing JWT** | `agent.saer.pk` (LiteSpeed) | Missing `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` while storing an 8h HS256 JWT (auto-refreshed every 12 min) in `localStorage.access_token` AND dynamically injecting third-party ad pixel scripts (`connect.facebook.net`, `analytics.tiktok.com`, `googletagmanager.com`) plus rendering untrusted agency/office media. Any XSS yields indefinite account takeover. |
| **SEC-03** | **HIGH** | **Potential Server-Side HTML-to-PDF/PNG SSRF Surface** | `POST /api/flight-search/render-pdf` & `/render-image` (`UmrahPackagesPage-DnMlDaQp.js@48319, 76070, 92117`) | Client builds complete raw `<!doctype html>...</html>` strings (embedding `<img src="...">` and Google Fonts `<link>`s) and posts `{ html, filename }` to `api.saer.pk` for server-side headless PDF/PNG rendering. If the backend renderer does not enforce strict egress sandboxing (blocking `169.254.169.254`, `127.0.0.1`, `file://`, internal Docker/K8s services), arbitrary HTML submission is a classic SSRF/LFI vector. *(Documented from static code only — NOT tested.)* |
| **SEC-04** | **HIGH** | **Misconfigured CORS (`ACAO: *` + `ACAC: true` + `ACEH: *`)** | `https://api.saer.pk/api/*` (FastAPI CORS middleware) | Every API response returns `access-control-allow-origin: *`, `access-control-allow-credentials: true`, and `access-control-expose-headers: *`. While browsers block credentialed cookie reads against literal `*`, combining `*` with Bearer auth allows any arbitrary third-party origin to issue uncredentialed/custom-header probes against `api.saer.pk` and read all response headers. |
| **SEC-05** | **MEDIUM** | **Client-Side Fail-Open RBAC on Empty `permissions`** | `index-1MepNEm2.js@276150` (`_x()`) | `function _x(){ if(Vm()) return true; const a=Fj(); return a.length===0 || a.includes("*"); }` — if a token has `permissions: []` or omits `permissions`, the UI assumes **full wildcard admin-equivalent portal visibility** rather than failing closed (relying solely on backend enforcement). |
| **SEC-06** | **MEDIUM** | **Auto-Activated B2B Self-Registration with Zero CAPTCHA** | `GET /api/agency-registration/config` & `POST /api/agency-registration/register` | Live config returns `{"enabled": true, "auto_activate": true}` with zero Turnstile/reCAPTCHA challenge (only rate-limit `429`), allowing automated creation of active B2B agency accounts with live B2B inventory and discount visibility. |
| **SEC-07** | **MEDIUM** | **Client-Submitted Pricing & Discount Fields on Ticket Booking POST** | `POST /api/ticket-bookings/` (`index-1MepNEm2.js@867583`) | Client computes `subtotal`, `grand_total`, `base_price_per_person`, `discount_group_id`, `discount_amount`, and passes the full `ticket_details` JSON object in the POST body. Backend must recompute and ignore client-supplied totals/discounts to prevent tampering. *(Documented from static code only — NOT tested.)* |
| **SEC-08** | **MEDIUM** | **Unauthenticated Public Voucher Lookup & PDF Endpoints** | `GET /api/umrah-bookings/public/voucher/:token` & `.../pdf` (`index-1MepNEm2.js@579771, 975714`) | Accessible with zero auth header on both `agent.saer.pk/verify-booking/:token` and `api.saer.pk`; security depends entirely on unguessable high-entropy `voucher_token` generation and strict PII minimization. |
| **SEC-09** | **LOW** | **First-Party Behavioral Telemetry Batcher (`agency-activity/events`)** | `POST /api/agency-activity/events` (`index-1MepNEm2.js@681443`) | Silently batches agency UI actions (`umrah_open`, `umrah_book_open`, `umrah_book_try`, `umrah_book_fail`, `gt_list_open`, `gt_book_try`, `gt_book_fail`) every `2s` (`keepalive: true`, max `25`/batch) on `pagehide`/`visibilitychange`. Reinforces why Al Ramlah's sync runner must stay strictly paced (`3–5 req/min`, `concurrency = 1`, zero bursts) and never mimic interactive spam. |
| **SEC-10** | **LOW** | **Competitor Portal Asset Hotlinking (`trade.newchoudhary.com`)** | `index-1MepNEm2.js` (`6` references: `5` airline PNG URLs + `1` base prefix) | Hardcodes `https://trade.newchoudhary.com/flight/images/airlines/{EK,FZ,G9,PF,QR}.png` plus the base prefix `https://trade.newchoudhary.com/flight/images/airlines/` inside the agency portal bundle — leaking agency browser `Referer` / IP telemetry to an external B2B consolidator (New Choudhary Travels) and revealing upstream supplier lineage (`nct-out-*`). |
| **SEC-11** | **LOW** | **SPA Fallback Serving HTML on `/robots.txt` + Unminified `saer_s` Cookie on Static Files** | `agent.saer.pk/robots.txt` & `saer.pk/{robots.txt,sitemap.xml}` | `agent.saer.pk/robots.txt` returns `200 OK` `text/html` (LiteSpeed SPA rewrite, no `Disallow: /`); `saer.pk` sets a fresh `Set-Cookie: saer_s=...` even on `/robots.txt` and `/sitemap.xml`, defeating CDN caching if a shared edge cache is added later. |
| **SEC-12** | **LOW** | **Unauthenticated Agency Search-Result Snapshot Access** | `GET /api/public-packages/search-result/:sid` (`25-search-result-land-only.json`) | Live verified `HTTP 200` (`1,468 B`) with zero `Authorization` header (matching `index-1MepNEm2.js@496463`). Because `sid` is an opaque UUIDv4 expiring after 1 hour (`410`/`404`), risk is low, but any leaked URL exposes agency-priced B2B package totals without session ownership validation. |

---

## 5. Live-Verified Rate-Limit Quota, Restart Window & Resilience Forensics

Observed empirically across `295` strictly paced live requests (`285` GET, `10` POST; `0` writes; `0` retries on error; `104.83 min` span; cumulative avg **`2.81 req/min`**; peak sliding 60s window **`5` reqs**; inter-request gap **`min 13,019 ms` / `median 16,355 ms`**):

| Observed Event | Timestamp (UTC) | Endpoint & Status | Verified Headers / Telemetry | Forensic Diagnosis & Sync Impact |
| :--- | :--- | :--- | :--- | :--- |
| **Application-Level Hourly Quota (`HTTP 429`)** | `2026-12-22T10:54:59Z` *(server `Date`)* / `10:55:01Z` *(client)* | `GET /api/public-packages/flight-board?flight=...` -> **`HTTP 429`** (`90 B`, `247 ms`) | `server: uvicorn`, `via: 1.1 Caddy`, **`retry-after: 2103`** (`35m 03s`, cooldown until `11:30:03Z`), `content-type: application/json` | Triggered after **`180`** `HTTP 200` `/flight-board` calls since the `10:00:22Z` restart (**`181st` blocked**) and **`200`** `HTTP 200` `/flight-board` calls in the rolling 60-min window (**`202`** total API calls). Proves FastAPI/Uvicorn enforces an application-level **`~180–200 req/hr`** quota on `/flight-board` even at `< 3 req/min` (zero `X-RateLimit-*` warning headers on `200 OK`!). **Explains historical account lockouts from full-board expansion sweeps.** |
| **Top-of-Hour Backend Restart (`HTTP 502`)** | `2026-12-22T10:00:22Z` (`15:00 PKT`) | `GET /api/public-packages/flight-board?flight=...` -> **`HTTP 502`** (`0 B`, `233 ms`) | `server: Caddy` (**`server: uvicorn` absent**) | Brief top-of-the-hour Uvicorn restart/deploy behind Caddy; recovered cleanly after a `4m 37s` cooldown (`246–303 ms` latency). Sync runner must treat `502` with `0` immediate retries and back off to the next scheduled tick. |
| **Live Flight Churn (`HTTP 404`)** | `2026-12-22T09:48:45Z` | `GET /api/public-packages/flight-board?flight=portal_6a64a79de34569f29b78f454_11314` -> **`HTTP 404`** (`50 B`, `246 ms`) | `{"detail":"This flight is no longer on the list."}` | Flight disappeared between board snapshot (`09:08Z`) and expansion (`09:48Z`). Individual `?flight=` `404`s represent normal inventory churn (not an error/block). |
| **Chrome Background-Tab Throttling** | `2026-12-22T09:30:01Z` | `GET /api/payments/?exclude_credit=true&limit=500&skip=0` -> `HTTP 200` (`188,561 ms` via Chrome CDP vs **`386 ms`** via direct Node `fetch`) | `content-length: 2` (`[]`) | Proves headless/background browser tabs on Windows can trigger massive client-side timer throttling; production sync must use direct HTTP (`fetch`) with Bearer token in RAM rather than browser `page.evaluate`. |

---

## 6. Operational Security & Pacing Rules for Al Ramlah's Sync Client

1. **Token Handling**: Authenticate via `POST /api/agencies/unified-login`, store JWT strictly in memory or encrypted vault (never in URLs or logs), and proactively refresh via `POST /api/auth/refresh` (or re-login cleanly once per cycle before the 8-hour `exp` — never retry on `401`/`403`/`429`/`5xx`).
2. **Respect Permission Boundaries**: Only call endpoints covered by Al Ramlah's **21 granted JWT permissions** (`umrah_*`, `group_*`, `discounts`, `agencies/me`, `others/flight-iata`, `public/city-iata`). Never probe `/api/flight-search/*` or `/api/public-pay/*` (`0` permissions granted).
3. **Strict Hourly Budget & Anti-Burst Drip Discipline**: Because `api.saer.pk` enforces an undocumented **`~180–200 req/hr`** quota on `/flight-board` (returning `HTTP 429` with `retry-after: ~2103s` even at `2.81 req/min`) and tracks UI telemetry (`agency-activity/events` + `landing=1/0`), Al Ramlah's incremental sync MUST enforce `concurrency = 1`, `>= 13–18s` randomized jitter, a hard budget of **`<= 25` `?flight=` expansions per 45-minute tick** (well under `<= 40 req/hr` — `< 25%` of SAER's hourly ceiling), and **zero retries + mandatory `Retry-After` cooldown** on any `429`/`403`/`5xx`!
