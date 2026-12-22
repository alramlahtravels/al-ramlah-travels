# 09 — Sibling Portals, Hidden Admin SPA & Multi-Portal Ecosystem (`agent.tfctours.com`, `www.tfctours.com`, `theflightcentre.pk`, `/admin-portal/`)

> **Evidence Basis**: Pass-2 paced read-only Playwright & HTTP inspection (`64` sequential requests, `6–7.5s` pacing, `0` retries, `0` blocks, `0` mutations) across all five TFC web properties, plus 100% static decompilation of the hidden **4.37 MB Admin Portal SPA** (`groups.tfctours.com/admin-portal/assets/index-CkmpUoJf.js`), `agent.tfctours.com` Java EE / jQuery assets (`login.js`, `disclaimer.js`, `errorLog.js`, `register.html`), and `www.tfctours.com` Next.js 16 Turbopack chunks (`17` JS bundles + `robots.txt`, `sitemap.xml`, `llms.txt`, and `llms-full.txt`).

---

## 1. The 5-Portal TFC Ecosystem Architecture

Pass-1 inspected only the B2B Agency SPA at `https://groups.tfctours.com/`. Pass-2 discovered that **The Flight Centre Travel & Tours** actually operates **five distinct web portals** spanning **three completely independent backend stacks** (Node.js/Express + MongoDB on Ubuntu Nginx, White-Labeled IATI Java EE / AeroBilet infrastructure, and Next.js 16 App Router on Vercel):

```mermaid
flowchart TD
    subgraph PublicVercel["Vercel Edge (bom1 / iad1) — Standalone B2C Marketing"]
        WWW["www.tfctours.com (Next.js 16 App Router + Turbopack, EN + UR)"]
        RESEND["Resend Email API (POST /api/contact, /api/umrah-quote, /api/tour-quote)"]
        WWW --> RESEND
    end

    subgraph GroupsOrigin["Ubuntu VPS (72.60.193.91) — nginx/1.24.0 + Express + MongoDB"]
        AGENCY["groups.tfctours.com (Agency SPA — Vite + React 19, 3.41 MB)"]
        ADMIN["groups.tfctours.com/admin-portal/ (Admin SPA — TailAdmin React, 4.37 MB)"]
        API["groups.tfctours.com/api (192 REST + NDJSON Endpoints)"]
        ZIP["Zip Accounts ERP MongoDB (718 GL Accounts)"]
        AGENCY --> API
        ADMIN --> API
        API --> ZIP
    end

    subgraph IatiCloud["IATI Cloud Infrastructure (iati.com — Office 3376 / 3800)"]
        AGENT["agent.tfctours.com (IATI B2B GDS Portal — Java EE / Spring Security, server: b2bi20)"]
        AERO["www.theflightcentre.pk (IATI AeroBilet B2C Portal — server: aerobileti102)"]
        IATIAPI["IATI Flight & Ticketing Engine (8 PCCs: SABRE TFC, GALILEO TFC, TFC NDC, PIA TFC, etc.)"]
        AGENT --> IATIAPI
        AERO --> IATIAPI
        API -->|"Proxies /api/flight-search/*"| IATIAPI
    end

    subgraph UpstreamB2B["8 External Pakistani B2B Consolidators"]
        UP["mct, upsky, al-haider, amaar-shoaib, ecrm, travel-network, skypass, al-saboor"]
        API -->|"Aggregates Unified Groups & Umrah Packages"| UP
    end

    AGENCY -->|"Multi-City Tab window.open()"| AGENT
    ADMIN -->|"Login as Agency (?password=plainPassword&auto=true)"| AGENCY
    WWW -->|"B2B Nav Links"| AGENT
    WWW -->|"Group Tickets Link"| AGENCY
    WWW -->|"FLIGHTS_URL Book Online"| AERO
```

### Cross-Portal Comparison Matrix

| Portal URL | Role & Audience | Stack & Hosting | Auth & Session Mechanism | Shared Backend / DB? | Security Header Grade |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **`https://groups.tfctours.com/`** | B2B Sub-Agency Portal (Group Tickets, Umrah Packages, IATI 1-Way/Return, Calculators, Ledger) | Vite + React 19 SPA (`3.41 MB` + 4 lazy chunks) on `nginx/1.24.0 (Ubuntu)` (`72.60.193.91`) | `localStorage.frontend_token` (7-day HS256 JWT, `Bearer` header, 0 auth cookies) | **Yes** — `groups.tfctours.com/api` (MongoDB + Zip Accounts) | **F** (No HSTS, No CSP, No XFO) |
| **`https://groups.tfctours.com/admin-portal/`** | Internal TFC Staff, Finance & Super Admin Back-Office | Vite + React 19 **TailAdmin** (`PimjoHQ`) SPA (`4.37 MB` + 2 lazy chunks + `cities.json`) on same Nginx | `localStorage.admin_token` (HS256 JWT + **30-min client idle auto-logout** `1800 * 1000 ms`) | **Yes** — exact same `groups.tfctours.com/api` (`144` endpoints used, `111` Admin-only) | **F** (No HSTS, No CSP, No XFO) |
| **`https://agent.tfctours.com/`** | Multi-City GDS / NDC / Hotel / Transfer B2B Agent Portal | White-labeled **IATI (`iati.com`)** Java EE / Spring Security + jQuery 1.6.3 / Bootstrap (`server: b2bi20`, Office `3800` / `3376`) | Form POST `/agent/main` (`j_username`, `j_password`, optional 2FA `j_token`) + `.tfctours.com` cookie `aguid` | **No** — hosted by IATI; shares TFC's IATI Office `3376` (`"TFC TOURS"`) & Tawk.to widget | **C-** (`X-Frame-Options: SAMEORIGIN`, `XSS-Protection`, but **No HSTS**, **No CSP**, non-`HttpOnly` parent-domain `aguid` cookie) |
| **`https://www.tfctours.com/`** *(308/200 from `tfctours.com`)* | Flagship Bilingual (`en` / `ur`) B2C Corporate & Lead-Gen Website | **Next.js 16 App Router (Turbopack)** on **Vercel** (`bom1`/`iad1`), `next-intl`, Motion, Cloudflare Turnstile, Plausible, Resend | Stateless public site; mutations gated by **Cloudflare Turnstile** (`turnstileToken`) | **No** — zero DB/API link to `groups.tfctours.com`; calculators use hardcoded JS arrays & email quotes via Resend | **A+** (`HSTS preload 2yr`, strict per-request **nonce CSP**, `nosniff`, `SAMEORIGIN`, `Permissions-Policy`) |
| **`https://www.theflightcentre.pk/`** | Public B2C Online Flight, Hotel & Transfer Booking Engine | White-labeled **IATI AeroBilet** B2C portal (`server: aerobileti102`, jQuery + Bugsnag) | Consumer session cookies on `theflightcentre.pk` | **No** — hosted on IATI AeroBilet cluster (`aerobileti102`) | **C** (Managed AeroBilet appliance) |

---

## 2. Companion Portal 1: Hidden Admin & Super Admin SPA (`https://groups.tfctours.com/admin-portal/`)

Discovered via string literal `window.location.href = "/admin-portal/"` inside `Login` (`index-B5Df6QDt.js` offset `473,963`) when `user.role === "Admin"`. Nginx serves a separate Vite SPA at `/admin-portal/` built from the **TailAdmin (`PimjoHQ`)** React dashboard template.

### 2.1 Bundle & Static Asset Inventory
- **Entry HTML**: `/admin-portal/` (`488 B`, `<title>` set dynamically via `PageMeta`, dark-mode class support `<body class="dark:bg-gray-900">`).
- **Main Bundle**: `/admin-portal/assets/index-CkmpUoJf.js` (**`4,366,104` bytes / `4.37 MB`** uncompressed).
- **Stylesheet**: `/admin-portal/assets/index-ZJeMDw-1.css` (`253,260` bytes).
- **Lazy Chunks (2)**:
  - `/admin-portal/assets/purify.es-BwoZCkIS.js` (`22,028` bytes — `DOMPurify`, dynamically imported by `jsPDF.html()`).
  - `/admin-portal/assets/index.es-QA7xaQME.js` (`159,161` bytes — `canvg` SVG-to-Canvas renderer, dynamically imported by `jsPDF`).
- **Static Airport Seed**: `/admin-portal/data/cities.json` (**`290,056` bytes — `465` global airports** with `{ title, airportCode, cityEn, country, countryISO, regionName, latitude, longitude, searchTerm, hasDestination, isActive }`), fetched on `/admin-portal/group-ticketing/create` and `/edit/:id` to populate sector/terminal dropdowns.
- **Axios Client (`$e`)**: `baseURL: "https://groups.tfctours.com/api"`, attaches `Authorization: Bearer ${localStorage.getItem("admin_token")}`. Unlike the Agency SPA, the Admin SPA enforces a **30-minute client-side inactivity timer** (`bee = 1800 * 1000 ms` across `mousemove`, `mousedown`, `keydown`, `touchstart`, `scroll`, `click`) that deletes `localStorage.admin_token` and redirects to `/admin-portal/signin`.

### 2.2 Complete 65-Route Admin Portal Sitemap (51 Functional + 14 Unremoved TailAdmin Demo/Fallback Routes)

| Category | Routes (`/admin-portal/...`) | Purpose & Backing API Endpoints |
| :--- | :--- | :--- |
| **Auth & Profile** (5) | `/signin`, `/signup`, `/forgot-password`, `/profile`, `/change-password` | Admin login (`POST /api/auth/login`), profile hydration (`GET /api/auth/profile`), password change/reset. |
| **Dashboard & Global Settings** (3) | `/`, `/global-settings`, `/activity-logs` | Executive KPIs, global sector margin (`POST /api/sector/applyMargin`), scrolling marquee (`PUT /api/global-settings/marquee`), **per-provider booking-hold time slabs** (`GET /api/global-settings?getAll=true`, `POST/PUT/DELETE /api/global-settings/booking-hold/time-slabs?api_key=...`), and full platform audit trail (`GET /api/activity-logs`, `GET /api/activity-logs/types`). |
| **Agency & Staff RBAC** (7) | `/registered-agencies`, `/registered-agencies/:id`, `/manage-user-passwords`, `/create-sub-user`, `/manage-sub-users`, `/edit-sub-user/:id`, `/team-contacts` | Manage up to **2,000 active agencies** (`ue = 2000` hard client cap!), approve/deactivate/soft-delete/recover agencies, toggle `priceOnCall` & `showHideButton` (single or bulk), assign Zip Accounts GL customer IDs (`assignedZipAccountId`), **one-click `"Login as Agency"` impersonation**, Excel/PDF agency export (`/api/export/users/{excel,pdf}`), force-reset agency passwords (`/api/auth/admin/change-user-password`), manage internal Admin Sub-Users (`/api/sub-users*` with **56 permission keys**), and CRUD `/api/team-contacts`. |
| **Unified API Groups & Native Group Ticketing** (8) | `/api-groups`, `/local-groups`, `/group-ticketing`, `/group-ticketing/create`, `/group-ticketing/edit/:id`, `/sector`, `/manage-sectors`, `/airline` | **`/api-groups` (`A7e`)**: Streams `GET /api/sector/getUnifiedGroups?stream=true` and layers **3-scope server-side `PricingRule` markups & hide toggles** (`GET/POST /api/pricing-rules` across `provider`, `sector`, `group`). **`/group-ticketing*`**: CRUD native TFC seat blocks (`POST/PUT/DELETE /api/group-ticketing*`). **`/sector` & `/manage-sectors`**: CRUD sectors + drag-and-drop `POST /api/sector/updateSectorOrder`. **`/airline`**: CRUD native airlines (`POST /api/airline/add`, `PUT /api/airline/:id`). |
| **Group & IATI Flight Bookings** (4) | `/all-bookings`, `/booking-detail/:id`, `/flight-bookings`, `/flight-bookings/:id` | Manage group bookings (`PATCH /status`, `/discounts`, `/extend-hold`, `/ticket-number`, `POST /refund`, `PATCH /bulkTogglePriceOnCall`). Manage IATI GDS bookings (`/api/flight-search/admin/bookings*`): manual ticket override (`PATCH /:id`), live order refresh (`POST .../orders/:orderId/refresh`), **direct IATI ticket issuance / hold cancellation** (`POST .../orders/:orderId/{book,cancel}` with `ZIP_VOUCHER_PRECHECK` & `skipZipVoucher`), and manual supplier cost posting to Zip Accounts (`GET /suppliers`, `POST /:id/ledger`). |
| **Umrah Packages & Bookings** (7) | `/create-package`, `/manage-package`, `/update-umrah-package/:id`, `/umrah-pkg-bookings`, `/umrah-booking-detail/:id`, `/umrah-package-queries`, `/umrah-booking-queries` | Create/edit native packages (`POST/PUT/DELETE /api/umrahpackages*`), toggle `Public`/`Private` (`PATCH /:id/internal-status`), **set server-side supplier & per-package margins and visibility** on `upsky` & `ecrm` (`GET /api/umrahpackages/admin`, `PUT /supplier-margin`, `PUT /package-margin`, `PUT /supplier-visibility`), and review Umrah bookings (`GET /api/umrah-bookings/admin/all`, `PATCH /overall-status`, `/visa-status`, `/hotel-status`, `/extend-hold`, `/savePassengerDiscounts`, `/payment/:id/review`). |
| **Hotels, Visas, Transport & Calculators** (12) | `/hotel`, `/visaManagement`, `/add-visa`, `/update-ummrah-visa/:id`, `/transport`, `/transport-route-rates`, `/transport-route-rates/:id`, `/umrah-calculator`, `/tour-calculator/bookings`, `/tour-calculator/visa-rates`, `/tour-calculator/visa-rates/:id`, `/special-offers` | CRUD catalog hotels (`/api/hotels/*`), package visas (`/api/visas/*`), package transports (`/api/transports/*`), calculator Umrah visas (`/api/ummrah-visa*`), tour visas (`/api/tour-visa-rates*`), transport route rates (`/api/transport-route-rates*`), city lookup (`POST /api/viewCity`), promotional banners (`/api/specialOffer/*`), and review/re-price saved Umrah & Tour Calculator inquiries (`PUT /api/{umrah,tour}-calculator/:id/{status,rates}`). |
| **Finance, Banks & Zip Accounts** (5) | `/add-bank`, `/view-payment-voucher`, `/view-payment-voucher/edit/:id`, `/ledger/:id`, `/view-accounts` | CRUD TFC bank accounts (`/api/bank/add`, `PUT/DELETE /api/bank/:id`, `PATCH /api/bank/toggleStatus/:id`), review/post agency deposit slips (`GET /api/payment`, `GET/PUT /api/payment/:id`), inspect/export any agency's ledger (`GET /api/payment/ledger/:id`, `/export/:format`), and browse the full 718-account Zip Accounts chart (`/view-accounts`). |
| **Leftover TailAdmin Template Pages** (14) | `/calendar`, `/blank`, `/test-email`, `/form-elements`, `/basic-tables`, `/alerts`, `/avatars`, `/badge`, `/buttons`, `/images`, `/videos`, `/line-chart`, `/bar-chart`, `*` | Unremoved scaffolding from PimjoHQ's TailAdmin template (including hardcoded Rickroll YouTube embed `youtube.com/embed/dQw4w9WgXcQ` in `/videos` and `PimjoHQ` social links!). |

### 2.3 The 56 Granular Admin RBAC Permission Keys
Internal staff sub-users (`POST /api/sub-users`, `user.isSubUser === true`) are gated across **56 permission strings** (`Ft(user, perm)`):
- **Dashboard (6)**: `view_dashboard`, `dashboard_agent_status_graph`, `dashboard_apply_margin`, `dashboard_copy_sector_data`, `dashboard_group_category`, `dashboard_recent_bookings`.
- **Agencies & Sub-Users (8)**: `view_register_agencies`, `agencies_top_action_buttons`, `agent_action_buttons`, `view_sub_users`, `create_sub_user`, `edit_sub_user`, `delete_sub_user`, `activate_sub_user`.
- **Groups, Sectors & Airlines (11)**: `view_groups`, `create_group`, `api_groups`, `group_ticketing_action_buttons`, `view_sectors`, `add_sector`, `manage_sectors`, `manage_sectors_sorting`, `view_airlines`, `add_airline`, `manage_airlines`.
- **Bookings (5)**: `view_bookings`, `manage_bookings`, `bookings_action_buttons`, `update_bookings_status`, `update_bookings_discount`.
- **Umrah Packages & Bookings (5)**: `view_umrah_packages`, `create_umrah_package`, `umrah_packages_action_buttons`, `view_umrah_package_bookings`, `manage_umrah_package_booking`.
- **Catalogs — Hotels, Visas, Transports, Offers, Contacts (13)**: `view_hotels`, `view_visas`, `add_visa`, `manage_visas`, `view_transports`, `add_transport`, `manage_transports`, `view_special_offers`, `add_special_offers`, `manage_special_offers`, `view_team_contacts`, `add_team_contacts`, `manage_team_contacts`.
- **Finance, Ledger & System (8)**: `view_banks`, `add_bank`, `manage_banks`, `view_payment_vouchers`, `view_ledger`, `ledger_action_buttons`, `view_activity_logs`, `global_settings`.

---

## 3. Sibling Portal 2: Multi-City B2B GDS Portal (`https://agent.tfctours.com/`)

Whenever an agent clicks the **Multi-City** tab on `/dashboard/flights` (`groups.tfctours.com`), React executes `window.open("https://agent.tfctours.com/", "_blank", "noopener,noreferrer")` because TFC's custom Express wrapper includes a hard check: `"IATI's search endpoint does not support multi-city searches."`

### 3.1 Stack, Identity & Infrastructure Forensics
- **Platform**: **100% White-Labeled IATI (`iati.com`) Enterprise Java B2B Travel Portal** — NOT built or hosted on TFC's Ubuntu Express server.
- **HTTP Fingerprint**:
  - `server: b2bi20` (IATI's B2B cluster node `20`).
  - `set-cookie: aguid=<UUID>; domain=tfctours.com; expires=... (1 year); path=/; Secure` (**Note**: scoped to parent `.tfctours.com`, meaning the browser transmits `aguid` to `groups.tfctours.com` and `www.tfctours.com` as well, and **`HttpOnly` is missing**!).
  - Security headers present: `x-frame-options: SAMEORIGIN`, `x-xss-protection: 1; mode=block`, `cache-control: no-cache, no-store, max-age=0`, `pragma: no-cache`.
  - Security headers **missing**: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`.
- **White-Label Office Identifiers**:
  - HTML `<body class="login-page 3800">` + hidden `<input name="officeId" value="3800">` on `/agent/register` (parent agency web-portal office ID `3800`, paired with IATI ticketing office `3376` `"TFC TOURS"` seen in live `/api/flight-search/search` responses; brand logo `https://img.iati.com/images/logo169238.gif`, CSS theme `/css/theme/RNMORE/bootstrap.css` + `/css/theme/RNMORE/newLogin.css?ver=1.3`).
  - Native mobile app smart-banner meta tags point directly to IATI's official mobile apps: `<meta name="apple-itunes-app" content="app-id=647249742">` and `<meta name="google-play-app" content="app-id=com.iati.agent.android">`.
  - Supports **21 UI languages** (`?Lang=tr`, `en`, `de`, `ru`, `ar`, `fa`, `ur`, `az`, `uz`, `kk`, `ky`, `tg`, `tk`, `uk`, `ro`, `bg`, `fr`, `es`, `it`, `nl`, `zh`) and embeds the **exact same Tawk.to live chat property** (`692287f803014c195ddddaef/1jane69dv`) as `groups.tfctours.com`.
  - **Separate Credentials**: Uses classic Spring Security (`j_username` / `j_password` + optional 2FA `j_token`), completely separate from `groups.tfctours.com` JWT accounts (`robots.txt` returns `HTTP 404`).

### 3.2 Complete Endpoint Catalog on `https://agent.tfctours.com` (11 Endpoints)

| # | Method | Path | Auth | Verified Status & Payload Contract |
| :-: | :---: | :--- | :---: | :--- |
| 1 | `GET` | `/` | Public | **200 Live** (`25,310 B`). Renders IATI `RNMORE` login screen, 21-language switcher, FlipClock live ticket counter, forgot-password dialog, and `/agent/register` link. |
| 2 | `GET` | `/agent/login/json` | Public | **200 Live** (`2 B`, body: `60`). Polled by login-page FlipClock widget to display live platform activity count. |
| 3 | `POST` | `/agent/check/token/requirement` | Public | Extracted from `/js/login.js?rev=1.5`. Synchronous (`async: false`) pre-login AJAX check (`{ username, password }`) returning `{ tokenRequired: "true" \| "false" }`; reveals `#showToken` 2FA input when `"true"` before submitting `#loginForm`. |
| 4 | `POST` | `/agent/main` | Public | Spring Security form login action (`application/x-www-form-urlencoded`): `j_username`, `j_password`, `j_token` (optional 2FA OTP). Authenticates into IATI's full Multi-City GDS/NDC flight, worldwide hotel, transfer, and ticket-management workspace. |
| 5 | `GET` | `/agent/register` | Public | **200 Live** (`604,522 B` — embeds full global country/city select options + Google reCAPTCHA v2 `?hl=pk`). Sub-agency onboarding form for `officeId=3800`. |
| 6 | `POST` | `/agent/register/save` | Public (reCAPTCHA) | Submits 18-field agency application: `officeId` (`3800`), `referer`, `name`, `surname`, `email`, `gsm` *(Turkish mobile field)*, `company`, `unvan` *(Turkish legal title)*, `employeeCount`, `howDidYouFindUs`, `webUrl`, `address`, `countryId`, `cityId`, `germanyCityId`, `zipCode`, `phone`, `fax`, `g-recaptcha-response`. |
| 7 | `GET` | `/captcha` | Public | Dynamic raster CAPTCHA image loaded into `#forgetPasswordCaptchaImg` when `.forgot-link` is clicked. |
| 8 | `POST` | `/agent/forgotPassword` | Public (CAPTCHA) | Serializes `#emailForPassword` form (`email` + `/captcha` code or Google reCAPTCHA sitekey `6LcvyiwUAAAAAGIsbBThZQIhnPahro_oFouKgwPR`), returning `{ success: boolean, error?: string }`. |
| 9 | `POST` | `/agent/check/cookie` | Public | Extracted from `/js/disclaimer.js?rev=2.1`. Synchronous AJAX check returning `"true"` if the PNotify legal disclaimer banner must be shown. |
| 10 | `POST` | `/agent/set/cookie` | Public | Called when user clicks `OK` on PNotify disclaimer; returns `"OK"`. |
| 11 | `POST` | `/agent/fmt/message` & `POST /agent/common/error` *(+ `GET /agent/disclaimer`)* | Public | `/agent/fmt/message` resolves i18n keys (`fmtKey: "disclaimer.msg" \| "disclaimer.link"`); `/agent/disclaimer` opens disclaimer text; `/js/errorLog.js?rev=1.5` hooks `window.onerror` (2s throttle) and posts `{ userAgent, msg }` to `POST /agent/common/error`. |

---

## 4. Sibling Portal 3: Public B2C Marketing & AI-Optimized Site (`https://www.tfctours.com/`)

`https://tfctours.com/` redirects (`308` → `https://www.tfctours.com/`) to a modern, completely separate **Next.js 16 App Router (Turbopack)** B2C storefront deployed on **Vercel** (`x-vercel-id: bom1::iad1::...`).

### 4.1 Tech Stack, SEO/GEO Maturity & Security Posture
- **Stark Contrast vs `groups.tfctours.com`**: Clearly built recently by a modern Next.js engineering team — features **bilingual English + Urdu (`next-intl`)** routing (`/` and `/ur`), `SpeakableSpecification` + `TravelAgency`/`LocalBusiness` + `FAQPage` JSON-LD, **AI crawler governance** (`robots.txt` explicitly allows `GPTBot`, `ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `Applebot-Extended`), and dedicated **`/llms.txt` (`2,981 B`)** + **`/llms-full.txt` (`10,705 B`)** entity files!
- **Corporate Identity Verified from `llms-full.txt` & JSON-LD**:
  - **Legal Name**: The Flight Centre Travel & Tours (`دی فلائٹ سینٹر ٹریول اینڈ ٹورز`), IATA-certified, 20+ years in operation, **CEO: Rana Khalid Parvez Khan**.
  - **Offices**: Main Office at `Office 36-37, Jinnah Stadium, Gujranwala, Punjab 52250` (`32.1617° N, 74.1883° E`); Branch Office at `Plaza 18, Neelum Block, DC Colony, Gujranwala`. UAN `111-786-788`, 24/7 helpdesk `+92 304 111 9786`.
- **A+ Security Headers**:
  - `strict-transport-security: max-age=63072000; includeSubDomains; preload`
  - `content-security-policy`: Per-request cryptographic nonce (`'nonce-...'`), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `connect-src 'self' https://api.resend.com https://challenges.cloudflare.com https://plausible.io`
  - `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(), microphone=(), geolocation=()`

### 4.2 Sitemap & Bilingual Route Inventory (34 Sitemap URLs + 2 Unlisted Service Spokes)
- **17 English Routes** (mirrored 1:1 under `/ur/*` = **34 URLs in `sitemap.xml`**):
  - Core: `/`, `/about`, `/contact`, `/umrah`, `/umrah-calculator`, `/tours`, `/tour-calculator`
  - Services: `/services`, `/services/ticket-booking`, `/services/umrah-packages`, `/services/tour-packages`, `/services/hotel-booking`, `/services/visit-visa`, `/services/travel-insurance`
  - Guides: `/guides`, `/guides/saudi-visa-guide`, `/guides/visit-visa-guide`
- **2 Additional Service Spokes Discovered in Turbopack Chunks & `llms-full.txt`**:
  - `/services/saudi-wakala` (B2B Saudi Wakala processing for licensed Umrah/Hajj operators)
  - `/services/work-visa` (Skilled/professional overseas work visa facilitation)

### 4.3 Static B2C Calculators vs `groups.tfctours.com` Calculators
Decompilation of `10qwba3l3f9bq.js` (Umrah Calculator) and `0d56.31gf3ge9.js` (Tour Calculator) proves **`www.tfctours.com` has ZERO API connection to `groups.tfctours.com/api`**:
- **Hardcoded Makkah Hotels (`MAKKAH_HOTELS`, 8 + `"Other"`)**: `Hassad Al-Mashaar (2000m Shuttle)`, `Hiba Hijrah-6 (1800-2000m Shuttle)`, `Dewaniya Al-Hajla (900m)`, `Nada Al-Hijrah (800-850m)`, `Hijrah Al-Khair (600-650m)`, `Jawhra Al-Hijrah (600-650m)`, `Mather Al-Jewar (500-550m)`, `Majd Munajeen (350-400m)` *(note stale summer labels `Chk/In: 25 Jun` / `01 Jul` / `10 Jul` baked into the JS bundle!)*.
- **Hardcoded Madinah Hotels (`MADINAH_HOTELS`, 5 + `"Other"`)**: `Fundaq Saeeda (1000-1100m Shuttle)`, `Najoom Al-Khair / Manazil Fouz / Majd Silver (550-600m)`, `Rowda Golden / Ikram Taibah (500-550m)`, `Mather Taibah-2/Similar (300-350m)`, `Sky View (100m)`.
- **Hardcoded SAR Transport + Visa Packages (`TRANSPORT_OPTIONS`, 10 tiers — priced in SAR, converted client-side via user-typed `exchangeRate`, e.g. `1 SAR = 75 PKR`)**:
  - `By Bus (40-47 Pax Group)`: `570 SAR` · `By Bus (30-39 Pax Group)`: `580 SAR` · `By Bus (17-29 Pax Group)`: `700 SAR`
  - `By Coaster (10-16 Pax Group)`: `750 SAR` · `By HIACE (7-9 Pax Group)`: `750 SAR` · `By STARIA/H1 (5-6 Pax Group)`: `750 SAR` · `By Car (4 Pax)`: `750 SAR`
  - `By Car (3 Pax)`: `780 SAR` · `By Car (2 Pax)`: `820 SAR` · `By Car (1 Pax)`: `950 SAR`
  - *(Notice that hotel room pricing is NOT calculated at all on `www.tfctours.com/umrah-calculator` — the review screen states: `"Hotel accommodation pricing will be confirmed separately by The Flight Centre team based on availability and room selection."`)*

### 4.4 B2C Next.js API Route Handlers on `https://www.tfctours.com` (3 Endpoints)

All 3 endpoints are Next.js App Router `POST` Route Handlers protected by **Cloudflare Turnstile** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `appearance: "interaction-only"`) and dispatched via **Resend** (`api.resend.com`):

| # | Method | Path | Turnstile Action | Request JSON Schema & Response |
| :-: | :---: | :--- | :---: | :--- |
| 1 | `POST` | `/api/contact` | `contact` | **Request**: `{ name, phone, email, service: "Ticket"\|"Visa"\|"Tours"\|"Umrah Packages"\|"Worldwide Hotels"\|"Travel Insurance Deals"\|"Agent Portal / B2B"\|"Other", message, turnstileToken }`. **Response**: `{ ok: true }` or `{ error: string }`. |
| 2 | `POST` | `/api/umrah-quote` | `umrah-quote` | **Request**: `{ passengerName, contactNumber, email, adults, children, infants, departureFlight: { airline, from, to, date, time }, returnFlight, makkahHotels: [{ roomType, hotel, rooms, checkIn, checkOut }], madinahHotels, transportVisa, coupon, ticketAdult, ticketChild, ticketInfant, exchangeRate, makkahNights, madinahNights, transportSAR, transportPKR, ticketGrandTotal, turnstileToken }`. **Response**: `{ ok: true, referenceId: string }`. |
| 3 | `POST` | `/api/tour-quote` | `tour-quote` | **Request**: `{ passengerName, contactNumber, email, adults, children, infants, countries: [{ country, hotels: [{ hotelName, pricePerNight, checkIn, checkOut }] }], flights: [{ airline, from, to, date, adultPrice, childPrice, infantPrice }], coupon, totalHotelNights, totalHotelCost, totalFlightCost, grandTotal, turnstileToken }`. **Response**: `{ ok: true, referenceId: string }`. |

---

## 5. Sibling Portal 4: B2C Online Flight Portal (`https://www.theflightcentre.pk/`)

Referenced in `www.tfctours.com` chunk `0mnyu~j-~486d.js` as `FLIGHTS_URL = "https://www.theflightcentre.pk/"` and in `llms-full.txt` under *"Related Companies"*:
- **Stack**: White-labeled **IATI AeroBilet** B2C OTA appliance (`server: aerobileti102`, `51,072 B` landing HTML, jQuery + Bugsnag telemetry).
- **Capabilities**: Direct consumer flight search (`/flights`), worldwide hotels, and airport transfers backed by IATI's AeroBilet engine — serving retail B2C customers, whereas `agent.tfctours.com` (`server: b2bi20`) serves B2B sub-agencies and `groups.tfctours.com` serves B2B group-desk & Umrah consolidator agencies.
