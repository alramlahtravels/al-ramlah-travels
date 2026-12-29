# 04.2 — Public Website, Authentication, Dashboard & User/RBAC Endpoints (`www.alhaidertravel.pk`)

> **Domain Scope**: **20 unique contracts** (**10 live-verified** across **`11` live HTTP requests** + **10 statically extracted**, zero write mutations executed other than the authenticated session login `POST /login`).
> **Reconciliation**: Matches [README.md](./README.md) rows `#13`–`#32` 1:1.

---

## 1. Domain Contract Summary (`20` Contracts)

| # | Method | Path (`www.alhaidertravel.pk`) | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 13 | `GET` | `/` | Public | **200 Live (#14: 21,729 B, 383 ms)** | Public B2C landing page; footer links Postman API Docs |
| 14 | `GET` | `/about` | Public | **200 Live (#23: 17,301 B, 474 ms)** | Static Mission & Vision copy |
| 15 | `GET` | `/packages` | Public | **200 Live (#22: 15,225 B, 569 ms)** | Empty B2C brochure cards grid (`0` published rows) |
| 16 | `GET` | `/gallery` | Public | **200 Live (#25: 15,281 B, 566 ms)** | Empty public photo gallery (`0` published photos) |
| 17 | `GET` | `/contact` | Public | **200 Live (#24: 20,375 B, 610 ms)** | Faisalabad HQ address, phone, CF-obfuscated email, form |
| 18 | `POST` | `/contact` | Public | Static (**WRITE — NEVER CALLED**) | Public contact inquiry form (`name`, `email`, `message`) |
| 19 | `GET` | `/robots.txt` | Public | **200 Live (#16: 24 B, 512 ms)** | Permissive `User-agent: * / Disallow:` |
| 20 | `GET` | `/login` | Public | **200 Live 2× (Pre-log + #1: 6,874 B, 713 ms)** | Sneat login page with CSRF `_token`; 0 CAPTCHA / 0 2FA |
| 21 | `POST` | `/login` | Public | **302 Live (#2: 753 B, 585 ms -> `/admin`)** | Standard Laravel session login; sets 3 cookies (all missing `Secure`) |
| 22 | `GET` | `/register` | Public | **200 Live (#15: 7,561 B, 383 ms)** | Self-service "Request Account" agency signup form |
| 23 | `POST` | `/register` | Public | Static (**WRITE — NEVER CALLED**) | Submits pending agency registration for admin approval |
| 24 | `GET` | `/password/reset` | Public | Static (Linked on `/login`) | Laravel password reset request UI |
| 25 | `POST` | `/logout` | Session | Static (**NEVER CALLED**) | Hidden `#logout-form` on every portal Blade layout |
| 26 | `GET` | `/admin` | Session | **200 Live (#3: 30,094 B, 527 ms)** | Agent dashboard: Sold/Hold/Canceled counters + 5 group cards + FX modal |
| 27 | `POST` | `/admin/feedbacks/store` | Session | Static (**WRITE — NEVER CALLED**) | Global `#modal-feedback` modal form (`title`, `message`) |
| 28 | `GET` | `/admin/roles/options` | Admin | Static (`users-create`/`edit`/`index`) | Spatie roles & nested permissions lookup JSON |
| 29 | `GET` | `/admin/user/edit/{id}` | Admin | Static (`users-index`) | Edit user + API access toggle + Passport Token History view |
| 30 | `POST` | `/admin/user/delete/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Soft-deletes user `{ id }` (`users-index`) |
| 31 | `POST` | `/admin/user/restore/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Restores soft-deleted user (`users-edit`) |
| 32 | `POST` | `/admin/user/update_account/{id}` | Admin | Static (**WRITE — NEVER CALLED**) | Approves (`status: 10`) or declines (`status: 40`) agency signup |

---

## 2. Live-Verified Public & Authentication Routes (`10` Contracts / `11` Calls)

### 2.1 Public B2C Marketing Shell (`/`, `/about`, `/packages`, `/gallery`, `/contact`, `/robots.txt`)
- **`GET /`** (`#14`, `21,729 B`, `200 OK`, `383 ms`): Renders marketing site (`Home | AL-HAIDER INTERNATIONAL TRAVELS & TOURS`) with top bar (`0322 8665452`, Cloudflare-obfuscated `groupsalhaider@gmail.com`, `7/8 New Civil Lines Regency Road Faisalabad.`), `BOOK NOW` button pointing to `/admin`, and a public footer link **`API Docs` → `https://documenter.getpostman.com/view/7529188/2sAYdioVWw`**. All social links (`facebook.com/#`, `twitter.com/#`, `instagram.com/#`, `#`) are unconfigured template placeholders.
- **`GET /packages`** (`#22`, `15,225 B`) & **`GET /gallery`** (`#25`, `15,281 B`): Both render completely empty template grids (`0` packages, `0` gallery images), confirming B2C CMS modules are unused in production.
- **`GET /about`** (`#23`, `17,301 B`) & **`GET /contact`** (`#24`, `20,375 B`): Static company profile and inquiry form targeting `POST /contact` (`name`, `email`, `message`, `submit` — **not invoked**). Note: the public site sets Laravel session + `XSRF-TOKEN` cookies even on anonymous GETs (except `/register` and `/robots.txt` which returned `0` `Set-Cookie` headers).
- **`GET /robots.txt`** (`#16`, `24 B`, `text/plain; charset=utf-8`): Verbatim `User-agent: *\nDisallow:\n` (no `Sitemap:` directive, no `/admin` disallow).

### 2.2 Laravel Session Authentication (`GET/POST /login`, `GET /register`)
- **`GET /login`** (`Pre-log` `07:43:53Z` `6,872 B` + `#1` `07:45:06Z` `6,874 B`, `200 OK`, `713 ms`):
  - Renders `#formAuthentication` (`POST https://www.alhaidertravel.pk/login`) with fields: hidden `_token` (`csrf-token` meta tag + form input), `email`, `password`, and optional checkbox `remember`.
  - **Zero CAPTCHA, zero Cloudflare Turnstile, zero OTP/2FA**.
  - Sets `XSRF-TOKEN` (`Max-Age=7200`, `SameSite=Lax`) and `al_haider_international_travels_tours_session` (`Max-Age=7200`, `HttpOnly`, `SameSite=Lax`) — **both missing `Secure`**.
- **`POST /login`** (`#2`, `07:45:21Z`, `302 Found` → `https://www.alhaidertravel.pk/admin`, `753 B`, `585 ms`):
  - Sets 3 cookies: `XSRF-TOKEN` (`2h`), `al_haider_international_travels_tours_session` (`2h`, `HttpOnly`), and `remember_web_59ba36addc2b2f9401580f014c7f58ea4e30989d` (**`5 years`**, `Max-Age=157680000`, `HttpOnly`, `SameSite=Lax` — **also missing `Secure`**!).
- **`GET /register`** (`#15`, `7,561 B`, `200 OK`, `383 ms`):
  - Self-service agency signup form (`POST /register`, **not invoked**) collecting `_token`, `name` (Agency Name), `mobile_no` (`v-mask="'03#########'"`), `city`, `email`, `password`, `password_confirmation`. Submitted accounts enter the admin `account_requests` queue for approval (`status: 10`) or decline (`status: 40`).

### 2.3 Authenticated Agent Dashboard (`GET /admin`)
- **Live Capture**: `#3` (`30,094 B`, `200 OK`, `527 ms`, `03-dashboard.html`).
- **Sidebar Navigation (Agent `role_id: 4` with `3` Spatie permissions)**:
  - `Dashboard` (`/admin`), `Bookings` (`/admin/bookings`), `My Ledger` (`/admin/agents/ledger/report/from`), `Banks -> View Banks` (`/admin/bank_details`), `Give Feedback!` (`#modal-feedback`), `Logout` (`POST /logout`).
- **Dashboard Content**:
  - **3 KPI Cards**: `Sold Tickets: 0`, `Hold Tickets: 0`, `Canceled Tickets: 0`.
  - **5 Group Category Launcher Cards**:
    1. `ALL GROUPS` → `/admin/booking/groups?type=0&airline_id=0`
    2. `MUSCAT (OMAN)` → `/admin/booking/groups?type=MUSCAT&airline_id=0`
    3. `UAE (UNITED ARAB EMIRATES)` → `/admin/booking/groups?type=UAE&airline_id=0`
    4. `KSA (SAUDI ARABIA)` → `/admin/booking/groups?type=KSA%20ONEWAY&airline_id=0`
    5. `UMRAH (MAKKAH & MADINA)` → `/admin/booking/groups?type=UMRAH&airline_id=0`
  - **Trade Partner Welcome Modal (`#modalInfo`, 24h `popupClosed` cookie)**: Displays USD FX escalation warning, invoice bank-account payment rule, and Faisalabad group sales numbers (`0322 8665452`, `0300 7205751`).

---

## 3. Static-Only Contracts (`10` Contracts — Never Invoked)

### 3.1 Session & Public Forms (`4` Contracts)
- **`POST /contact`**, **`POST /register`**, **`GET /password/reset`**, **`POST /logout`**, and **`POST /admin/feedbacks/store`** (`_token`, `title`, `message`): Extracted verbatim from Blade `<form>` markup in `01-login-initial.html`, `16-register.html`, `25-public-contact.html`, and `03-dashboard.html`.

### 3.2 Admin User, Role & API Access Management (`5` Contracts — Extracted from `users-create` `mod 3298`, `users-edit` `mod 8008`, `users-index` `mod 9550`)
1. **`GET /admin/roles/options`**: Returns `{ roles: [{ id, name, permissions: [{ id, name }] }] }` used to populate role dropdowns and role filter selectors.
2. **`GET /admin/user/edit/{id}`**: Renders `<users-edit :route="..." :user_info="..." :is_agent="...">` exposing:
   - Merged ledger fields: `account_title` + `account_number` (`mask: "##-##-###"`, note: *"Same title + number (##-##-###) on multiple users merges their ledger."*).
   - **"Group Tickets API Access"** checkbox (`user.api_access` boolean) and **Token History** table (`user_info.tokens[]`: `name`, `id`, `revoked`, `created_at`, `expires_at` — explicitly noting *"Token IDs identify records and are not bearer tokens"*).
3. **`POST /admin/user/delete/{id}`** (`{ id }`): Soft-deletes a user (`deleted_at` populated).
4. **`POST /admin/user/restore/{id}`**: Restores a soft-deleted user and returns `{ success, message, data: User }`.
5. **`POST /admin/user/update_account/{id}`** (`{ id, status }`): Approves (`status: 10`) or declines (`status: 40`) pending self-registered agency accounts (`type === "account_requests"`).
