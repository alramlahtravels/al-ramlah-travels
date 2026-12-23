# 03 — Authentication, Sessions, Security Headers, Ignition Leak & Pacing Proof

> **Evidence Basis**: 100% offline forensic analysis of all **`82` captured `.meta.json` HTTP header dumps**, **`request-log.jsonl`**, **`meta/pacing-audit.json`**, **`meta/capture-index.json`**, login/session HTML pages across `travelsnetwork.pk`, `travelnetwork.pk`, and `travel-network.docs.buildwithfern.com`, plus redacted HTTP `500` summary records (`captures/details/lhe-jed-travelport-{gds,ndc}.html`). Zero live fuzzing, zero exploitation, zero credential changes, zero secrets or PII stored or disclosed.

---

## 1. Dual-Domain Authentication & Session Architecture

### 1.1 `travelsnetwork.pk` ("Travel-Network-Live" — Laravel Cookie Session + `remember_B2G_*` Guard)

1. **Login Flow (`GET /Agent/login` -> `POST /Agent/login`)**:
   - Standard server-rendered Laravel form (`id="form-login"`, `novalidate`) submitting `email`, `password`, `_token` (CSRF), and `remember` (**pre-checked by default**: `<input type="checkbox" id="rememberMe" name="remember" checked>`). Zero CAPTCHA / Turnstile / 2FA challenge observed.
   - Successful authentication returns **`HTTP 302` -> `https://travelsnetwork.pk/Agent`** (`370 B`), rotates `b2_session` + `XSRF-TOKEN`, and issues a **400-day persistent Laravel remember-me cookie** bound to the custom **`B2G`** auth guard (`remember_B2G_59ba36addc2b2f9401580f014c7f58ea4e30989d`).
2. **Cookie Flags & Lifetimes (Observed Live across 65 Requests, Values Redacted)**:

| Cookie Name | `Max-Age` | `Path` | `HttpOnly` | `Secure` | `SameSite` | Purpose |
| :--- | ---: | :---: | :---: | :---: | :---: | :--- |
| **`b2_session`** | `3,600s` (`1 hr`) | `/` | **Yes** | **Yes** | `Lax` | Encrypted Laravel server-side session cookie (sliding renewal on every request). |
| **`XSRF-TOKEN`** | `3,600s` (`1 hr`) | `/` | No *(JS-readable)* | **Yes** | `Lax` | Laravel XSRF double-submit cookie paired with `<meta name="csrf-token">` and hidden `_token` inputs. |
| **`remember_B2G_59ba36addc2b2f9401580f014c7f58ea4e30989d`** | **`34,560,000s` (`400 days`)** | `/` | **Yes** | **Yes** | `Lax` | Long-lived persistent Laravel remember-me token for guard `B2G` (suffix is standard `sha1('Illuminate\Auth\SessionGuard')`). Auto-issued because `#rememberMe` is checked by default! |

3. **Background CSRF Keepalive vs. Broken Client Inactivity Modal**:
   - **15-Minute Silent Session Keepalive**: Every authenticated page injects an `848 B` inline script executing `setInterval(refreshCsrfToken, 900000)` (`15 minutes`), calling **`GET /refresh-csrf`** to overwrite `<meta name="csrf-token">` and every `input[name="_token"]`. Because `GET /refresh-csrf` touches the Laravel session on Hostinger, it slides `b2_session`'s `3,600s` TTL indefinitely while any tab remains open.
   - **60-Minute Inactivity Popup (`1,701 B` inline script on Ynex `/Agent/*` pages)**: Tracks `mousemove`, `keydown`, `click`, `scroll`, and `touchstart` with `const timeLimit = 3600000; // 5 Minutes in milliseconds (Testing ke liye 5000 )` — a mislabeled 60-minute timer (`3,600,000 ms`, NOT 5 minutes). When it fires, SweetAlert2 shows **"Session Expiring!"** where **"Continue"** redirects to `/Agent/login` and **"Logout"** executes `window.location.href = "https://travelsnetwork.pk/Agent/logout"` (**HTTP `GET`** — mismatching the actual CSRF-protected **`POST /Agent/logout`** `<form id="logout-form">`!).
4. **Guest-Only Redirect Guard**: `GET /Agent/register` bounces authenticated sessions with `HTTP 302 -> /Agent` (`370 B`).
5. **Ephemeral Flight Search Token (`POST /loading`)**: Issues an opaque `32`-char lowercase hex `token` + integer `itr` (`1`, `2`, ...) passed in both query string (`?token=<32hex>`) and custom AJAX header (`X-Search-Token`), expiring after **`10 minutes`** (`window.TOKEN_EXPIRES_AT`, checked via `GET /search/status?token=`).

### 1.2 `travelnetwork.pk` (Sister Domain — Separate Auth Database Proof & Insecure Cookie Flags)

1. **Separate Authentication Database Proof**:
   - Following coordinator approval (`0` retries), a single read-only credential verification `POST https://travelnetwork.pk/login` (using a fresh CSRF `_token` from `GET /login`) returned **`HTTP 302` -> `https://travelnetwork.pk/login`** (`733 B`).
   - Following the bounce (`GET /login`, `7,716 B`) rendered the exact Laravel validation alert:
     > **`"These credentials do not match our records."`**
   - **Verdict**: Despite sharing the identical Faisalabad corporate entity (**Travel Network & Tours**), `travelsnetwork.pk` and `travelnetwork.pk` run **completely separate user/agency authentication databases** (zero SSO, zero shared session domain).
2. **Cookie Flags on `travelnetwork.pk` (Missing `Secure` Flag!)**:

| Cookie Name | `Max-Age` | `Path` | `HttpOnly` | `Secure` | `SameSite` | Security Note |
| :--- | ---: | :---: | :---: | :---: | :---: | :--- |
| **`travel_network_tours_session`** | `7,200s` (`2 hr`) | `/` | **Yes** | **MISSING!** | `Lax` | Transmitted without `Secure` attribute despite HTTPS/Cloudflare termination! |
| **`XSRF-TOKEN`** | `7,200s` (`2 hr`) | `/` | No | **MISSING!** | `Lax` | Missing `Secure` flag; vulnerable to downgrade/MITM sniffing on cleartext HTTP requests. |

---

## 2. Cross-Domain HTTP Security Header Matrix

Compiled directly from `meta/capture-index.json` (`securityHeadersSnapshot`) and all `82` `.meta.json` response headers:

| HTTP Header | `https://travelsnetwork.pk` (Hostinger / LiteSpeed / PHP `8.3.38`) | `https://travelnetwork.pk` (Cloudflare / Legacy Laravel) | `https://travel-network.docs.buildwithfern.com` (Cloudflare / Fern `404`) |
| :--- | :--- | :--- | :--- |
| `server` | **`LiteSpeed`** | `cloudflare` | `cloudflare` |
| `x-powered-by` | **`PHP/8.3.38`** *(version leak!)* | *(absent)* | *(absent)* |
| `platform` / `panel` | **`hostinger`** / **`hpanel`** *(infra leak!)* | *(absent)* | *(absent)* |
| `strict-transport-security` | **MISSING** | **MISSING** | `max-age=63072000; includeSubDomains; preload` |
| `content-security-policy` | `upgrade-insecure-requests` *(upgrade-only; no script/object/frame restrictions!)* | **MISSING** | *(absent)* |
| `x-frame-options` | **MISSING** | **MISSING** | *(absent)* |
| `x-content-type-options` | **MISSING** | **MISSING** | `nosniff` |
| `referrer-policy` | **MISSING** | **MISSING** | `strict-origin-when-cross-origin` |
| `permissions-policy` | **MISSING** | **MISSING** | `camera=(self), microphone=(self), geolocation=()` |
| `x-robots-tag` | **MISSING** *(and `/robots.txt` is `404` HTML!)* | *(controlled by open `/robots.txt`)* | `noindex, nofollow` |
| `cache-control` | `no-cache, private` *(HTML/API)* · `public, max-age=604800` *(static assets)* | `no-cache, private` *(HTML)* · `max-age=1800` *(JS)* | `public, max-age=0, s-maxage=60, must-revalidate` |
| `content-encoding` / `alt-svc` | `br` · `h3=":443"; ma=2592000, h3-29=":443"` | `br` · `h3=":443"; ma=86400` | `br` · `h3=":443"; ma=86400` |
| `nel` / `report-to` | *(absent)* | Cloudflare NEL (`max_age=604800`) | Cloudflare NEL (`max_age=604800`) |
| `set-cookie` security | `Secure` + `SameSite=Lax` (`HttpOnly` on `b2_session` & `remember_B2G_*`) | **NO `Secure` flag** on `travel_network_tours_session` or `XSRF-TOKEN`! | `__cf_bm` (`HttpOnly; Secure; SameSite=None; Partitioned`) |

---

## 3. Critical `APP_DEBUG=true` Laravel Ignition HTTP `500` Disclosure (Redacted Summary)

During normal read-only sampling of `/traveller-details/{itr}/{itId}/{src}/{fareIndex}?token=`, passing Travelport's string `combinabilityCode` (`j1` and `SV__CC01`) where the Laravel controller expected a numeric fare array index (`0`, `1`, ...) triggered unhandled **`HTTP 500`** responses:

| Probe Request | Status | Original Response Size | Exception Class & Title | On-Disk Handling |
| :--- | :---: | ---: | :--- | :--- |
| `GET /traveller-details/1/it_1/travelport/j1?token=<REDACTED>` | **`500`** | **`2,111,942 B`** (`2.11 MB`) | `ErrorException`: `"Undefined array key 2"` | **Scrubbed immediately on disk** — replaced with `392 B` redacted JSON summary (`captures/details/lhe-jed-travelport-gds.html`) containing zero cookies, paths, env vars, or stack traces. |
| `GET /traveller-details/1/it_19/travelport/SV__CC01?token=<REDACTED>` | **`500`** | **`2,112,028 B`** (`2.11 MB`) | `ErrorException`: `"Undefined array key 2"` | **Scrubbed immediately on disk** — replaced with `392 B` redacted JSON summary (`captures/details/lhe-jed-travelport-ndc.html`). |

- **Root Cause**: Laravel's production environment on `travelsnetwork.pk` is deployed with **`APP_DEBUG=true`** enabled, causing Spatie/Laravel Ignition to serialize a **`~2.11 MB`** full interactive exception page (stack frames, request headers/cookies, server/framework context) on any unhandled `ErrorException`.
- **Remediation Required (Vendor-Side)**: Set `APP_DEBUG=false` in production `.env`, validate `{fareIndex}` as a bounded integer or allow-listed key with clean `404`/`422` error handling, and scrub exception telemetry.

---

## 4. Complete Client Storage & Cookie Inventory

| Surface | Mechanism | Key(s) / Name(s) | Retention & Purpose |
| :--- | :--- | :--- | :--- |
| `travelsnetwork.pk` | Cookie (`HttpOnly; Secure; SameSite=Lax`) | `b2_session`, `remember_B2G_59ba36addc2b2f9401580f014c7f58ea4e30989d` | `1 hr` sliding session + `400-day` remember-me guard cookie. |
| `travelsnetwork.pk` | Cookie (`Secure; SameSite=Lax`) | `XSRF-TOKEN` | `1 hr` Laravel CSRF cookie refreshed every `15 min` via `GET /refresh-csrf`. |
| `travelsnetwork.pk` | `localStorage` (`Ynex` theme scripts) | `ynexdarktheme`, `ynexrtl`, `ynexlayout`, `ynexnavstyles`, `ynexHeader`, `ynexMenu`, `ynexverticalstyles`, `primaryRGB`, `bodyBgRGB`, `bodylightRGB`, `bgimg`, etc. (`main.js` / `custom-switcher.min.js`) | Client-side Ynex admin UI theme/layout persistence (zero auth tokens stored in `localStorage`). |
| `travelsnetwork.pk` | URL Query & Custom Header | `?token=<32hex>` + `X-Search-Token` | Ephemeral `10-min` flight search session handle (`POST /loading`). |
| `travelnetwork.pk` | Cookie (`SameSite=Lax`, **no `Secure`**) | `travel_network_tours_session` (`HttpOnly`), `XSRF-TOKEN` | `2 hr` legacy Laravel session on sister domain. |
| `buildwithfern.com` | Cookie (`HttpOnly; Secure; SameSite=None; Partitioned`) | `__cf_bm` | `30 min` Cloudflare bot-management cookie on 404 docs host. |

---

## 5. Catalog of 12 Verified Security & Architecture Findings (`SEC-01`–`SEC-12`)

All findings below were verified strictly via passive HTTP response inspection and static client-side code review (zero exploitation, zero fuzzing, zero writes):

| # | Severity | Category | Surface / Location | Verified Forensic Evidence |
| :-: | :---: | :--- | :--- | :--- |
| **SEC-01** | **CRITICAL** | **CWE-209 / Production `APP_DEBUG=true` Ignition Disclosure** | `travelsnetwork.pk` (`/traveller-details/...`) | Passing a string `combinabilityCode` (`j1`, `SV__CC01`) to Travelport `/traveller-details` caused `ErrorException: Undefined array key 2` returning **`2.11 MB` full Laravel Ignition debug traces** on HTTP `500` in production (scrubbed on disk; zero secrets retained). |
| **SEC-02** | **HIGH** | **Missing Security Headers Across Both Production Domains** | `travelsnetwork.pk` & `travelnetwork.pk` | Neither domain sets `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, or `Permissions-Policy`. `travelsnetwork.pk` emits only `content-security-policy: upgrade-insecure-requests` (offering zero XSS or clickjacking protection); `travelnetwork.pk` emits no CSP at all. |
| **SEC-03** | **HIGH** | **Session & CSRF Cookies Missing `Secure` Flag** | `travelnetwork.pk` (`travel_network_tours_session`, `XSRF-TOKEN`) | Both cookies are issued without the `Secure` attribute (`Max-Age=7200; path=/; samesite=lax`) despite serving over HTTPS, risking cleartext session interception on HTTP downgrade. |
| **SEC-04** | **HIGH** | **Dangling Third-Party Subdomain Takeover Surface (Fern Docs)** | `travelnetwork.pk` footer -> `https://travel-network.docs.buildwithfern.com` | Production footer on `travelnetwork.pk` links directly to `travel-network.docs.buildwithfern.com`, which returns `HTTP 404` **`"This domain can be yours — No Fern docs site is connected here yet. Create one and claim it in minutes."`** Any third party could claim the Fern subdomain and host phishing or malicious API credentials instructions linked directly from `travelnetwork.pk`. |
| **SEC-05** | **MEDIUM** | **400-Day Persistent Remember-Me Cookie Checked by Default** | `travelsnetwork.pk/Agent/login` | `<input type="checkbox" id="rememberMe" name="remember" checked>` automatically mints a **`34,560,000s` (`400-day`)** `remember_B2G_*` cookie on every agency login unless manually unchecked — high risk on shared travel agency counters. |
| **SEC-06** | **MEDIUM** | **Zero CAPTCHA / MFA on B2B Login & Registration Forms** | `travelsnetwork.pk/Agent/login` & `travelnetwork.pk/{login,register}` | Neither portal enforces CAPTCHA, Cloudflare Turnstile, or TOTP 2FA on B2B agency login or registration endpoints. |
| **SEC-07** | **MEDIUM** | **Server/Runtime Technology Fingerprinting Headers** | `travelsnetwork.pk` (Hostinger / LiteSpeed) | Every dynamic response broadcasts `x-powered-by: PHP/8.3.38`, `server: LiteSpeed`, `platform: hostinger`, and `panel: hpanel`, giving attackers exact runtime/hosting versions. |
| **SEC-08** | **MEDIUM** | **Silent `0 RS` Booking Form Rendering on Invalid Fare Lookup** | `travelsnetwork.pk/traveller-details/{itr}/{itId}/{src}/{fareIndex}` | Passing a non-matching fare key for AirBlue (`0`), PIA (`pia_62f5e47a`), or AirSial (`as_0`) returns `HTTP 200 OK` with empty flight legs and **`Grand Total 0 RS`** plus an active `POST /booking-confirmation-success/...` submit form rather than failing closed (`404`/`422`). |
| **SEC-09** | **MEDIUM** | **Unrestricted Direct HTTP Access to Hidden `d-none` Admin Modules** | `travelsnetwork.pk` (`/Agent/Flights/index`, `/Agent/Hotels/getHotelBookings`, `/Agent/UmrahPackages/Bookings`) | Modules hidden from the sidebar strictly via CSS `class="slide d-none"` remain fully accessible via direct `GET` requests (including the legacy `129 KB` Gofly template and MOFA bookings filter). |
| **SEC-10** | **LOW** | **Indefinite Background CSRF Keepalive vs. Mislabeled Inactivity Timer & Broken GET Logout** | `travelsnetwork.pk` (`/Agent/*`) | Every page polls `GET /refresh-csrf` every `15 min` (`900,000 ms`), sliding the `1 hr` session indefinitely; meanwhile the `60 min` (`3,600,000 ms`) inactivity popup (commented as `"5 Minutes"`) triggers `window.location.href = ".../Agent/logout"` (GET) instead of submitting the CSRF-protected `POST #logout-form`. |
| **SEC-11** | **LOW** | **Predictable Numeric Agent ID in Profile Update Form URL** | `travelsnetwork.pk/Agent/Profile/profile` | Profile update form posts to `/Agent/Profile/profileUpdate/<NUMERIC_AGENT_ID>` (redacted), exposing sequential internal primary keys and requiring strict server-side ownership checks to prevent IDOR *(not tested — static observation only)*. |
| **SEC-12** | **LOW** | **Missing `/robots.txt` & `/sitemap.xml` + Search Token in URL Query String** | `travelsnetwork.pk` (`?token=<32hex>`, `/robots.txt`, `/sitemap.xml`) | `/robots.txt` and `/sitemap.xml` return `404` HTML (referencing `preview.sprukomarket.com` HTTrack comment); flight search tokens propagate in `?token=` query strings across `/flight_listing` and `/traveller-details` (leaking into browser history and `Referer` headers to third-party CDNs like `flagcdn.com` / `pics.avs.io` due to missing `Referrer-Policy`). |

---

## 6. Complete 82-Request Pacing, Rate-Limit & Compliance Audit Proof

Verified directly from `request-log.jsonl` (`82` lines) and `meta/pacing-audit.json` (`2026-12-22T15:11:16.242Z` to `2026-12-22T15:43:27.776Z`, total span **`32.19 min`**):

| Host | Total Reqs | Methods (`GET`/`POST`) | HTTP Status Breakdown | Duration (min) | Avg req/min | Peak req/min | Min Gap (s) | Median Gap (s) | Max Gap (s) | WAF / `429` / `403` Hits |
| :--- | ---: | :---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **`travelsnetwork.pk`** | **`65`** | `62` / `3` | `200`: `58`, `302`: `3`, `404`: `2`, `500`: `2` | `31.82` | **`2.04`** | **`4`** *(<= 5 cap)* | **`16.28`** | **`20.08`** | `291.99` | **`0`** |
| **`travelnetwork.pk`** | **`13`** | `12` / `1` | `200`: `11`, `302`: `1`, `404`: `1` | `22.52` | **`0.58`** | `5` | `7.23` *(18.25–21.61s on auth/late pass)* | **`18.25`** | `689.23` | **`0`** |
| **`travel-network.docs.buildwithfern.com`** | **`4`** | `4` / `0` | `404`: `4` | `0.47` | `8.60` | `4` | `9.16` | `9.19` | `9.55` | **`0`** |
| **TOTAL (All Hosts)** | **`82`** | **`78` / `4`** | **`200`: `69`, `302`: `4`, `404`: `7`, `500`: `2`** | **`32.19`** | **`2.55`** | **`7`** *(cross-host)* | `0.42` *(cross-host)* | **`19.89`** | `117.80` | **`0`** |

### Strict Audit Compliance Verification (`meta/capture-index.json`)
- **`concurrencyStrict1: true`** — Strictly serialized single-threaded execution.
- **`zeroLiveSaerRequests: true`** — **`0`** live requests made to `*.saer.pk` (cross-match performed 100% offline).
- **Only `4` POST Requests Total (Zero Bookings, Holds, Payments, or Profile Mutations)**:
  1. `POST travelsnetwork.pk/Agent/login` (`302` — single authentication)
  2. `POST travelsnetwork.pk/loading` (`200` — read-only search init `LHE -> JED 2026-12-25`)
  3. `POST travelnetwork.pk/login` (`302` — single coordinator-approved credential verification, `0` retries)
  4. `POST travelsnetwork.pk/loading` (`200` — read-only search init `ISB -> DXB 2026-12-27`)
- **`zeroRetriesOnErrors: true`** — Zero retries on `404` or `500` responses; zero `429`/`403`/WAF challenges observed across all `82` requests.
- **`secretsRedactedFromLogsAndManifest: true` & `ignition500DumpsScrubbedOnDisk: true`** — Temporary `.session.local.json` deleted; both `2.11 MB` Ignition 500 traces scrubbed from disk immediately after recording the `APP_DEBUG=true` finding.
