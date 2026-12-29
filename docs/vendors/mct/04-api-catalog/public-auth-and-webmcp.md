# 04.1 — Public Storefront, Agentic WebMCP, Auth & Admin Settings (`mcttravels.com`)

> **Domain Scope**: **31 unique contracts** (**14 live-verified** across **`15` live HTTP calls** + **17 statically extracted**, zero profile/registration/contact/user mutations or logout invoked).
> **Reconciliation**: Matches [README.md](./README.md) rows `#1`–`#31` 1:1.

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/` | Public | **200 Live (#11: 25,181 B, 500 ms)** | Marketing homepage linking official Postman API docs in footer |
| 2 | `GET` | `/about` | Public | **200 Live (#21: 17,927 B, 488 ms)** | Retains Upheld template artifact ("Al-Marwa Trade Partner") |
| 3 | `GET` | `/packages` | Public | **200 Live (#20: 14,942 B, 501 ms)** | Empty B2C legacy packages showcase container |
| 4 | `GET` | `/gallery` | Public | **200 Live (#34: 15,733 B, 540 ms)** | Public flyer gallery (`1` image: `UK GROUPS`) |
| 5 | `GET` | `/contact` | Public | **200 Live (#22: 20,056 B, 559 ms)** | Mian Channu contacts + copy-pasted Faisalabad Regency Rd map |
| 6 | `GET` | `/terms` | Public | **200 Live (#19: 15,323 B, 606 ms)** | General terms deferring to airline fare rules & itinerary confirmation |
| 7 | `GET` | `/robots.txt` | Public | **200 Live (#25: 109 B, 455 ms)** | Includes `Content-Signal: search=yes, ai-train=no` + Sitemap |
| 8 | `GET` | `/sitemap.xml` | Public | **200 Live (#33: 754 B, 482 ms)** | Static 6-URL XML sitemap (`lastmod: 2026-11-17`) |
| 9 | `GET` | `/index.md` | Public | **200 Live (#24: 1,346 B, 551 ms)** | `text/markdown` agentic alternate guide linked via `<link rel="alternate">` |
| 10 | `GET` | `/js/webmcp.js` | Public | **200 Live (#23: 1,198 B, 487 ms)** | Registers read-only WebMCP tool `get_travel_site_guide` |
| 11 | `GET` | `/login` | Public | **200 Live 2× (#0 pre-log + #1: 5,107 B, 566 ms)** | Laravel Blade login page; issues `XSRF-TOKEN` + `mct_travel_tours_session` |
| 12 | `POST` | `/login` | Public | **302 Live (#2: 725 B, 545 ms -> `/admin`)** | Standard email+password auth; **0 CAPTCHA, 0 2FA/OTP** |
| 13 | `GET` | `/register` | Public | **200 Live (#35: 7,659 B, 482 ms)** | Self-service B2B agency registration form |
| 14 | `GET` | `/admin` | Session | **200 Live (#3: 35,532 B, 569 ms)** | Agent dashboard Blade view (stats + 2 flow cards + Travel Store header) |
| 15 | `POST` | `/register` | Public | Static (**WRITE — NEVER CALLED**) | Submits `_token`, `name`, `mobile_no`, `city`, `email`, `password`, `password_confirmation` |
| 16 | `GET` | `/password/reset` | Public | Static (Linked on `/login`) | Laravel password reset request form |
| 17 | `POST` | `/contact` | Public | Static (**WRITE — NEVER CALLED**) | Public inquiry form (`name`, `email`, `message`) |
| 18 | `POST` | `/logout` | Session | Static (**NEVER CALLED**) | Hidden `#logout-form` (`_token`) present across all admin Blade layouts |
| 19 | `POST` | `/admin/feedbacks/store` | Session | Static (**WRITE — NEVER CALLED**) | Global feedback modal (`_token`, `title`, `message`) on all admin pages |
| 20 | `GET` | `/admin/user` | Session | Static (`options-index.js`) | Returns authenticated user JSON; checked against `superadmin@mcttravels.com` (`SEC-06`) |
| 21 | `GET` | `/admin/get/users` | Admin | Static (`bookings-create.js`) | Agent search dropdown (`?search=<q>`) for admin book-on-behalf |
| 22 | `GET` | `/admin/roles/{type}/options` | Admin | Static (`users-create.js` / `edit.js`) | Spatie roles & permissions lookup scoped by guard `type` (`web`) |
| 23 | `GET` | `/admin/user/edit/{id}` | Admin | Static (`users-index.js`) | Admin user edit view |
| 24 | `POST` | `/admin/user/update_account/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates user account status (`{id, status}`: `10` Active, `20` Inactive, `50` Deleted) |
| 25 | `POST` | `/admin/user/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Soft-deletes user `{id}` |
| 26 | `POST` | `/admin/user/restore/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Restores soft-deleted user (`users-edit.js`) |
| 27 | `GET` | `/admin/site_settings` | Admin | Static (`options-index.js` & `umrah-main.js`) | Lists key-value utility/Umrah settings (`?type=umrah_setting`) |
| 28 | `POST` | `/admin/site_settings/store` | Admin | Static (**WRITE — NEVER CALLED**) | Creates site setting (`{key, value}`) |
| 29 | `POST` | `/admin/site_settings/update/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Updates site setting value |
| 30 | `POST` | `/admin/upload/image` | Admin | Static (**WRITE — NEVER CALLED**) | Uploads gallery banner (`multipart/form-data`, `gallery-create.js`) |
| 31 | `POST` | `/admin/gallery/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Deletes gallery banner `{id}` (`gallery-index.js`) |

---

## 2. Live-Verified Endpoints (`14` Contracts / `15` Requests)

### 2.1 Public Storefront & Agentic WebMCP Discovery (`#1`–`#10`)
- **Marketing Pages (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/terms`)**: Standard Laravel Blade public storefront. `/` footer links directly to MCT's official public Postman documentation (`https://documenter.getpostman.com/view/7529188/2sB34oAc3m`), `/packages` renders an empty legacy B2C container (no live inventory exposed publicly), `/about` retains Upheld Solutions template text referencing `"Al-Marwa Trade Partner"`, and `/contact` embeds an Upheld/Travel Network Google Maps iframe pointing to `40/8 6-b Regency Rd, Faisalabad` despite Mian Channu HQ contact text.
- **Agentic Discovery Stack (`/robots.txt`, `/sitemap.xml`, `/index.md`, `/js/webmcp.js`)**:
  - `GET /robots.txt`: `User-agent: *`, **`Content-Signal: search=yes, ai-train=no`**, `Disallow:`, `Sitemap: https://mcttravels.com/sitemap.xml`.
  - `GET /sitemap.xml`: `6` static public URLs (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/terms`), all stamped `lastmod: 2026-11-17`.
  - `GET /index.md` (`text/markdown; charset=utf-8`, `1,346 B`): Machine-readable agency summary listing Mian Channu office details and public links.
  - `GET /js/webmcp.js` (`1,198 B`, `cf-cache-status: HIT`): Uses `document.modelContext || navigator.modelContext` to register a single read-only WebMCP tool `get_travel_site_guide` (`annotations: { readOnlyHint: true }`) that fetches `<link rel="alternate" type="text/markdown">` (`/index.md`).

### 2.2 Authentication & Session Lifecycle (`#11`–`#14`)
- **`GET /login` & `POST /login`**:
  - Form (`action="https://mcttravels.com/login"`, `method="POST"`, `application/x-www-form-urlencoded`): `_token`, `email`, `password`, optional `remember`.
  - **Zero 2FA / Zero CAPTCHA / Zero Turnstile**: Valid credentials immediately return `HTTP 302 Found` -> `Location: https://mcttravels.com/admin`, rotating two `Secure; SameSite=Lax; Max-Age=7200` cookies: `mct_travel_tours_session` (`HttpOnly`) and `XSRF-TOKEN` (JS-readable).
- **`GET /register`**: Self-service agent onboarding form (`_token`, `name`, `mobile_no`, `city`, `email`, `password`, `password_confirmation`) awaiting back-office approval (`status: 10`).
- **`GET /admin`**: Authenticated Blade dashboard welcoming `Al Ramlah Travels` (`id: 1450`, role `Agent` `id: 3`, `3` permissions: `create_bookings` [6], `manage_bookings` [9], `view_bank_detail` [11]; `api_access: false`, `umrah_api_access: 0`, `can_view_provider: false`). Header co-brands MCT alongside `/admin_assets/images/travel-store.png` (**Travel Store International**). Presents two primary workflow entry cards: **Available Tickets** (`/admin/booking/groups?type=0&airline_id=0`) and **Umrah Packages** (`/admin/booking/groups?type=UMRAH%20PACKAGE`).

---

## 3. Static-Only Contracts (`17` Contracts — Never Invoked)

- **Public & Agent Self-Service (`#15`–`#20`)**:
  - `POST /register`, `GET /password/reset`, `POST /contact`, `POST /logout` (CSRF-protected `#logout-form`), and `POST /admin/feedbacks/store` (global modal posting `_token`, `title`, `message`).
  - `GET /admin/user`: Invoked by `options-index.js`, which explicitly checks `user.email == "superadmin@mcttravels.com"` client-side (`SEC-06`) before showing the *Add Utility Option* action.
- **Back-Office User, Role, Settings & Gallery Admin (`#21`–`#31`)**:
  - `GET /admin/get/users?search=<term>` (`bookings-create.js` admin on-behalf agency picker).
  - `GET /admin/roles/{type}/options` (`users-create.js` / `users-edit.js`; unlike `travelnetwork.pk`'s flat `/admin/roles/options`, MCT interpolates `this.user.type`, defaulting to `"web"`).
  - `GET /admin/user/edit/{id}`, `POST /admin/user/update_account/{id}` (`{id, status}`: `10` Active / `20` Inactive / `50` Deleted), `POST /admin/user/delete/{id}`, `POST /admin/user/restore/{id}` (soft-delete restore absent from `travelnetwork.pk`).
  - `GET /admin/site_settings?type=<type>` (used by `umrah-main.js` with `type=umrah_setting` to toggle the Combinations tab), `POST /admin/site_settings/store`, `POST /admin/site_settings/update/{id}`.
  - `POST /admin/upload/image` (`multipart/form-data`, default `270X200`), `POST /admin/gallery/delete/{id}`.
  - *Prop-injected admin list/form routes (not numbered separately)*: `users-index.js` (`POST this.route?page=`), `users-create.js` / `users-edit.js` (`POST this.route`), and `gallery-index.js` (`POST this.route?page=`).
